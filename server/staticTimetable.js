import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse';
import yauzl from 'yauzl';

const projectDirectory = path.dirname(fileURLToPath(import.meta.url));
const cacheDirectory = path.join(projectDirectory, '.cache');
const cacheFile = path.join(cacheDirectory, 'mav-static.json');
const lastModifiedUrl = 'https://nap.mavcsoport.hu/mav/download.php?file=gtfsMavMenetrend.zip.last-modified';
const timetableUrl = 'https://nap.mavcsoport.hu/mav/download.php?file=gtfsMavMenetrend.zip';
const checkIntervalMs = 15 * 60_000;
const downloadWindowMs = 60 * 60_000;
const maximumDownloadsPerHour = 10;
const cacheVersion = 6;

let cachePromise;
let lastCheckedAt = 0;
let lastCheckFailed = false;
let refreshInFlight;

function createTimetableError(message, statusCode, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function getTrainNumber(value) {
  const match = String(value ?? '').match(/(?:^|\D)(\d{3,6})(?:\D|$)/);
  return match?.[1] ?? null;
}

async function loadCache() {
  if (cachePromise) return cachePromise;
  cachePromise = readFile(cacheFile, 'utf8')
    .then((contents) => {
      const state = JSON.parse(contents);
      if (
        ![1, 2, 3, 4, 5, cacheVersion].includes(state.version)
        || typeof state.stationsByTrip !== 'object'
        || !Array.isArray(state.downloadAttempts)
      ) {
        throw new Error('The cached MÁV timetable has an invalid format.');
      }
      const hasTrainNumberIndex = state.version === cacheVersion
        && typeof state.stationsByTrainNumber === 'object'
        && typeof state.stopsByTrip === 'object';
      return {
        version: cacheVersion,
        initialized: Boolean(state.initialized && hasTrainNumberIndex),
        lastModified: state.lastModified ?? null,
        stationsByTrip: state.stationsByTrip,
        stopsByTrip: hasTrainNumberIndex ? state.stopsByTrip : {},
        stationsByTrainNumber: hasTrainNumberIndex ? state.stationsByTrainNumber : {},
        downloadAttempts: state.downloadAttempts,
      };
    })
    .catch((error) => {
      if (error.code === 'ENOENT') {
        return {
          version: cacheVersion,
          initialized: false,
          lastModified: null,
          stationsByTrip: {},
          stopsByTrip: {},
          stationsByTrainNumber: {},
          downloadAttempts: [],
        };
      }
      throw error;
    });
  return cachePromise;
}

async function saveCache(state) {
  await mkdir(cacheDirectory, { recursive: true });
  const temporaryFile = `${cacheFile}.${process.pid}.tmp`;
  await writeFile(temporaryFile, JSON.stringify(state));
  await rename(temporaryFile, cacheFile);
}

async function openZipEntry(zipBytes, filename) {
  return new Promise((resolve, reject) => {
    const zipBuffer = Buffer.isBuffer(zipBytes) ? zipBytes : Buffer.from(zipBytes);
    yauzl.fromBuffer(zipBuffer, { lazyEntries: true }, (openError, zipFile) => {
      if (openError) {
        reject(openError);
        return;
      }

      const cleanup = () => {
        zipFile.removeListener('entry', onEntry);
        zipFile.removeListener('end', onEnd);
        zipFile.removeListener('error', onError);
      };
      const onError = (error) => {
        cleanup();
        zipFile.close();
        reject(error);
      };
      const onEnd = () => {
        cleanup();
        zipFile.close();
        reject(new Error(`The MÁV timetable archive is missing ${filename}.`));
      };
      const onEntry = (entry) => {
        const entryName = path.posix.basename(entry.fileName).toLocaleLowerCase('en');
        if (entryName !== filename.toLocaleLowerCase('en')) {
          zipFile.readEntry();
          return;
        }

        cleanup();
        zipFile.openReadStream(entry, (streamError, stream) => {
          if (streamError) {
            zipFile.close();
            reject(streamError);
            return;
          }
          resolve({
            stream,
            close: () => zipFile.close(),
          });
        });
      };

      zipFile.on('entry', onEntry);
      zipFile.once('end', onEnd);
      zipFile.once('error', onError);
      zipFile.readEntry();
    });
  });
}

async function* csvRowsFromZip(zipBytes, filename) {
  const { stream, close } = await openZipEntry(zipBytes, filename);
  const csv = parse({ bom: true, columns: true, skip_empty_lines: true });
  stream.on('error', (error) => csv.destroy(error));
  stream.pipe(csv);

  try {
    for await (const row of csv) yield row;
  } finally {
    close();
  }
}

export async function buildTimetableIndex(zipBytes) {
  const stationNames = new Map();
  for await (const stop of csvRowsFromZip(zipBytes, 'stops.txt')) {
    if (stop.stop_id && stop.stop_name?.trim()) {
      const latitude = Number(stop.stop_lat);
      const longitude = Number(stop.stop_lon);
      stationNames.set(stop.stop_id, {
        stationId: stop.stop_id,
        name: stop.stop_name.trim(),
        latitude: Number.isFinite(latitude) ? latitude : null,
        longitude: Number.isFinite(longitude) ? longitude : null,
        platform: stop.platform_code?.trim() || null,
      });
    }
  }

  const trainNumberByTrip = new Map();
  for await (const trip of csvRowsFromZip(zipBytes, 'trips.txt')) {
    const trainNumber = getTrainNumber(trip.trip_short_name);
    if (trip.trip_id && trainNumber) trainNumberByTrip.set(trip.trip_id, trainNumber);
  }

  const stationsByTrip = new Map();
  for await (const stopTime of csvRowsFromZip(zipBytes, 'stop_times.txt')) {
    const tripId = stopTime.trip_id;
    const stop = stationNames.get(stopTime.stop_id);
    const sequence = Number(stopTime.stop_sequence);
    if (!tripId || !stop || !Number.isFinite(sequence)) continue;

    const tripStops = stationsByTrip.get(tripId) ?? [];
    tripStops.push({
      sequence,
      ...stop,
      arrivalTime: stopTime.arrival_time || null,
      departureTime: stopTime.departure_time || null,
    });
    stationsByTrip.set(tripId, tripStops);
  }

  const result = { stationsByTrip: {}, stopsByTrip: {}, stationsByTrainNumber: {} };
  for (const [tripId, tripStops] of stationsByTrip) {
    const stops = tripStops.sort((left, right) => left.sequence - right.sequence);
    result.stationsByTrip[tripId] = stops.map((stop) => stop.name);
    result.stopsByTrip[tripId] = stops.map(({
      sequence,
      stationId,
      name,
      latitude,
      longitude,
      platform,
      arrivalTime,
      departureTime,
    }) => ({
      sequence,
      stationId,
      name,
      latitude,
      longitude,
      platform,
      arrivalTime,
      departureTime,
    }));

    const trainNumber = trainNumberByTrip.get(tripId);
    if (trainNumber) {
      const candidates = result.stationsByTrainNumber[trainNumber] ?? [];
      candidates.push(stops.map(({
        sequence,
        stationId,
        name,
        latitude,
        longitude,
        platform,
        arrivalTime,
        departureTime,
      }) => ({
        sequence,
        stationId,
        name,
        latitude,
        longitude,
        platform,
        arrivalTime,
        departureTime,
      })));
      result.stationsByTrainNumber[trainNumber] = candidates;
    }
  }
  return result;
}

export async function buildStationsByTrip(zipBytes) {
  return (await buildTimetableIndex(zipBytes)).stationsByTrip;
}

async function fetchMavFile(url, timeoutMs) {
  const response = await fetch(url, {
    headers: { 'X-API-Key': process.env.MAV_API_KEY },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`MÁV timetable request failed with HTTP ${response.status}.`);
  }
  return response;
}

async function refreshCache(state) {
  if (!process.env.MAV_API_KEY) {
    throw createTimetableError('The MÁV feed key is not configured on the server.', 503, 'not_configured');
  }

  if (refreshInFlight) return refreshInFlight;
  if (Date.now() - lastCheckedAt < checkIntervalMs) return state;

  lastCheckedAt = Date.now();
  refreshInFlight = (async () => {
    const modifiedResponse = await fetchMavFile(lastModifiedUrl, 8_000);
    const modified = (await modifiedResponse.text()).trim();
    if (!modified) throw new Error('MÁV returned an empty timetable modification marker.');
    if (state.initialized && modified === state.lastModified) {
      lastCheckFailed = false;
      return state;
    }

    const now = Date.now();
    const recentAttempts = state.downloadAttempts.filter((attempt) => now - attempt < downloadWindowMs);
    if (recentAttempts.length >= maximumDownloadsPerHour) {
      throw createTimetableError(
        'The MÁV timetable download limit has been reached for this hour.',
        503,
        'timetable_download_limit',
      );
    }

    state.downloadAttempts = [...recentAttempts, now];
    await saveCache(state);
    const zipResponse = await fetchMavFile(timetableUrl, 60_000);
    const zipBytes = new Uint8Array(await zipResponse.arrayBuffer());
    const { stationsByTrip, stopsByTrip, stationsByTrainNumber } = await buildTimetableIndex(zipBytes);

    state.initialized = true;
    state.lastModified = modified;
    state.stationsByTrip = stationsByTrip;
    state.stopsByTrip = stopsByTrip;
    state.stationsByTrainNumber = stationsByTrainNumber;
    await saveCache(state);
    lastCheckFailed = false;
    return state;
  })().finally(() => {
    refreshInFlight = null;
  });

  try {
    return await refreshInFlight;
  } catch (error) {
    lastCheckFailed = true;
    throw error;
  }
}

export function findStations(state, tripId, trainNumber, latitude, longitude) {
  if (tripId && Object.hasOwn(state.stationsByTrip, tripId)) {
    return state.stationsByTrip[tripId];
  }

  const candidates = trainNumber ? state.stationsByTrainNumber[trainNumber] : null;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const distanceToRoute = (stops) => stops.reduce((closest, stop) => {
    if (latitude == null || longitude == null || stop.latitude == null || stop.longitude == null) {
      return closest;
    }
    const distance = (stop.latitude - latitude) ** 2 + (stop.longitude - longitude) ** 2;
    return Math.min(closest, distance);
  }, Number.POSITIVE_INFINITY);
  const bestCandidate = candidates.reduce((best, candidate) => (
    distanceToRoute(candidate) < distanceToRoute(best) ? candidate : best
  ));
  return bestCandidate.map((stop) => stop.name);
}

export function findStops(state, tripId, trainNumber, latitude, longitude) {
  const tripStops = tripId ? state.stopsByTrip?.[tripId] : null;
  if (Array.isArray(tripStops)) return tripStops;

  const candidates = trainNumber ? state.stationsByTrainNumber[trainNumber] : null;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const distanceToRoute = (stops) => stops.reduce((closest, stop) => {
    if (latitude == null || longitude == null || stop.latitude == null || stop.longitude == null) {
      return closest;
    }
    const distance = (stop.latitude - latitude) ** 2 + (stop.longitude - longitude) ** 2;
    return Math.min(closest, distance);
  }, Number.POSITIVE_INFINITY);
  return candidates.reduce((best, candidate) => (
    distanceToRoute(candidate) < distanceToRoute(best) ? candidate : best
  ));
}

export async function getTripStations(tripId, { trainNumber, latitude, longitude } = {}) {
  const state = await loadCache();
  try {
    await refreshCache(state);
  } catch (error) {
    const cachedStations = findStations(state, tripId, trainNumber, latitude, longitude);
    if (cachedStations) {
      return {
        stations: cachedStations,
        stops: findStops(state, tripId, trainNumber, latitude, longitude)
          ?? cachedStations.map((name) => ({
            sequence: null,
            stationId: null,
            name,
            latitude: null,
            longitude: null,
            platform: null,
            arrivalTime: null,
            departureTime: null,
          })),
        stale: true,
      };
    }
    throw error;
  }

  const stations = findStations(state, tripId, trainNumber, latitude, longitude) ?? [];
  return {
    stations,
    stops: findStops(state, tripId, trainNumber, latitude, longitude)
      ?? stations.map((name) => ({
        sequence: null,
        stationId: null,
        name,
        latitude: null,
        longitude: null,
        platform: null,
        arrivalTime: null,
        departureTime: null,
      })),
    stale: lastCheckFailed,
  };
}
