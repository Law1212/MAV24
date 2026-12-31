import 'dotenv/config';
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeVehiclePositions } from './gtfs.js';
import { mergeRecentPositions } from './feedSnapshot.js';
import { addMobileStopTimes } from './mavMobile.js';
import { getTripStations } from './staticTimetable.js';
import { getVagonWebComposition } from './vagonweb.js';
import { getVagonWebGalleryPhoto } from './vagonwebPhotos.js';

const app = express();
const refreshIntervalMs = 15_000;
const feedUrl = 'https://nap.mavcsoport.hu/mav/download.php?file=VehiclePositions.pb';
const projectDirectory = path.dirname(fileURLToPath(import.meta.url));
const distDirectory = path.join(projectDirectory, '..', 'dist');

let cachedSnapshot = null;
let lastAttemptAt = 0;
let lastRefreshStale = false;
let refreshInFlight = null;

function getBudapestServiceDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Budapest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

class FeedError extends Error {
  constructor(message, statusCode, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function refreshFeed() {
  const response = await fetch(feedUrl, {
    headers: {
      'X-API-Key': process.env.MAV_API_KEY,
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) {
    throw new FeedError('The MÁV feed request failed.', 502, 'feed_unavailable');
  }

  const decodedFeed = decodeVehiclePositions(new Uint8Array(await response.arrayBuffer()));
  return {
    ...decodedFeed,
    fetchedAt: new Date().toISOString(),
    stale: false,
  };
}

async function getFeedSnapshot() {
  if (!process.env.MAV_API_KEY) {
    throw new FeedError('The MÁV feed key is not configured on the server.', 503, 'not_configured');
  }

  if (refreshInFlight) return refreshInFlight;

  if (Date.now() - lastAttemptAt < refreshIntervalMs) {
    if (cachedSnapshot) {
      return { ...cachedSnapshot, stale: lastRefreshStale };
    }
    throw new FeedError('The feed is temporarily unavailable; retry shortly.', 503, 'retry_later');
  }

  lastAttemptAt = Date.now();
  refreshInFlight = refreshFeed()
    .then((snapshot) => {
      const mergedSnapshot = mergeRecentPositions(cachedSnapshot, snapshot);
      cachedSnapshot = mergedSnapshot;
      lastRefreshStale = mergedSnapshot.stale;
      return mergedSnapshot;
    })
    .catch((error) => {
      lastRefreshStale = true;
      console.error('MÁV GTFS-RT refresh failed:', error.message);
      if (cachedSnapshot) {
        cachedSnapshot = mergeRecentPositions(cachedSnapshot, {
          ...cachedSnapshot,
          vehicles: [],
          stale: true,
        });
        return { ...cachedSnapshot, stale: true };
      }
      if (error instanceof FeedError) throw error;
      throw new FeedError('The MÁV live feed is currently unavailable.', 502, 'feed_unavailable');
    })
    .finally(() => {
      refreshInFlight = null;
    });

  return refreshInFlight;
}

app.get('/api/vehicles', async (_request, response) => {
  response.set('Cache-Control', 'no-store');
  try {
    response.json(await getFeedSnapshot());
  } catch (error) {
    if (error instanceof FeedError) {
      response.status(error.statusCode).json({ code: error.code, error: error.message });
      return;
    }
    console.error('MÁV GTFS-RT request failed:', error);
    response.status(500).json({ code: 'server_error', error: 'Unable to load live train positions.' });
  }
});

app.get('/api/trip-stations', async (request, response) => {
  response.set('Cache-Control', 'no-store');
  const tripId = request.query.tripId;
  const trainNumber = request.query.trainNumber;
  const serviceDate = request.query.date;
  const latitude = request.query.latitude === undefined ? null : Number(request.query.latitude);
  const longitude = request.query.longitude === undefined ? null : Number(request.query.longitude);
  const validTripId = typeof tripId === 'string' && tripId.trim().length > 0 && tripId.length <= 256;
  const validTrainNumber = typeof trainNumber === 'string' && /^\d{3,6}$/.test(trainNumber);
  const validServiceDate = typeof serviceDate === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(serviceDate)
    && !Number.isNaN(Date.parse(`${serviceDate}T00:00:00Z`))
    && new Date(`${serviceDate}T00:00:00Z`).toISOString().slice(0, 10) === serviceDate;
  const hasCoordinates = request.query.latitude !== undefined || request.query.longitude !== undefined;
  if (
    (!validTripId && !validTrainNumber)
    || (serviceDate !== undefined && !validServiceDate)
    || (hasCoordinates && (
      !Number.isFinite(latitude)
      || !Number.isFinite(longitude)
      || latitude < -90
      || latitude > 90
      || longitude < -180
      || longitude > 180
    ))
  ) {
    response.status(400).json({ code: 'invalid_trip_lookup', error: 'A valid trip ID or train number is required.' });
    return;
  }

  try {
    const timetable = await getTripStations(validTripId ? tripId : null, {
      trainNumber: validTrainNumber ? trainNumber : null,
      latitude,
      longitude,
    });
    const mobileData = await addMobileStopTimes(
      timetable.stops,
      validTrainNumber ? trainNumber : null,
      validServiceDate ? serviceDate : getBudapestServiceDate(),
    );
    response.json({
      tripId: validTripId ? tripId : null,
      ...timetable,
      ...mobileData,
    });
  } catch (error) {
    if (Number.isInteger(error.statusCode)) {
      response.status(error.statusCode).json({ code: error.code, error: error.message });
      return;
    }
    console.error('MÁV station lookup failed:', error);
    response.status(500).json({ code: 'server_error', error: 'Unable to load stations for this train.' });
  }
});

app.get('/api/vagonweb/composition', async (request, response) => {
  response.set('Cache-Control', 'private, max-age=300');
  const { operator, number, date } = request.query;
  const validOperator = typeof operator === 'string' && /^[\p{L}\d.-]{2,20}$/u.test(operator);
  const validNumber = typeof number === 'string' && /^\d{1,6}$/.test(number);
  const validDate = typeof date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && !Number.isNaN(Date.parse(`${date}T00:00:00Z`))
    && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
  if (!validOperator || !validNumber || !validDate) {
    response.status(400).json({
      code: 'invalid_composition_lookup',
      error: 'A valid operator, train number, and YYYY-MM-DD date are required.',
    });
    return;
  }

  try {
    response.json(await getVagonWebComposition({ operator, number, date }));
  } catch (error) {
    if (Number.isInteger(error.statusCode)) {
      response.status(error.statusCode).json({ code: error.code, error: error.message });
      return;
    }
    console.error('VagonWeb composition lookup failed:', error);
    response.status(500).json({
      code: 'server_error',
      error: 'Unable to load this train composition.',
    });
  }
});

app.get('/api/vagonweb/photo', async (request, response) => {
  response.set('Cache-Control', 'private, max-age=300');
  try {
    const photo = await getVagonWebGalleryPhoto(request.query.photosUrl);
    if (!photo) {
      response.status(404).json({
        code: 'gallery_photo_not_found',
        error: 'No credited photo was found in this VagonWeb gallery.',
      });
      return;
    }
    response.json({ photo });
  } catch (error) {
    if (Number.isInteger(error.statusCode)) {
      response.status(error.statusCode).json({ code: error.code, error: error.message });
      return;
    }
    console.error('VagonWeb photo lookup failed:', error);
    response.status(500).json({
      code: 'server_error',
      error: 'Unable to load a VagonWeb gallery photo.',
    });
  }
});

app.use(express.static(distDirectory));
app.get('*', (_request, response, next) => {
  const indexFile = path.join(distDirectory, 'index.html');
  if (!existsSync(indexFile)) {
    response.status(503).send('Build the frontend with npm run build before starting the production server.');
    return;
  }
  response.sendFile(indexFile, (error) => {
    if (error) next(error);
  });
});

app.use((error, _request, response, _next) => {
  console.error('Application request failed:', error.message);
  response.status(500).send('The application could not complete this request.');
});

const port = process.env.PORT ? Number(process.env.PORT) : 3001;
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

app.listen(port, () => {
  console.log(`MÁV24 server listening on port ${port}.`);
});
