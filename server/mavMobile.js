const MOBILE_API_BASE_URL = process.env.MAV_MOBILE_API_BASE_URL
  || 'https://vim.mav-start.hu/VIM/PR/20250529/MobileService.svc/rest';
const MOBILE_API_UAID = process.env.MAV_MOBILE_API_UAID
  || '2Juija1mabqr24Blkx1qkXxJ105j';
const stationCache = new Map();
const stationCacheTtlMs = 45_000;
const stationRequestTimeoutMs = 8_000;
const stationRequestConcurrency = 4;

function getTrainNumber(value) {
  return String(value ?? '').match(/(?:^|\D)(\d{3,6})(?:\D|$)/)?.[1] ?? null;
}

function getTimeMinutes(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,3}):([0-5]\d)(?::[0-5]\d)?$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function timesMatch(scheduled, reported) {
  const scheduledMinutes = getTimeMinutes(scheduled);
  const reportedMinutes = getTimeMinutes(reported);
  if (scheduledMinutes == null || reportedMinutes == null) return false;
  return scheduledMinutes % (24 * 60) === reportedMinutes % (24 * 60);
}

function readText(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  return text || null;
}

function getTrainServiceType(train) {
  if (Array.isArray(train?.Tipus)) {
    return train.Tipus.map((type) => readText(type?.Vonatnem)).find(Boolean) ?? null;
  }
  return readText(train?.Tipus);
}

function getMobileStationId(stationId) {
  if (typeof stationId !== 'string') return null;
  return /^(\d{6,12})(?:_\d+)?$/.exec(stationId)?.[1] ?? null;
}

function findMatchingTrain(rows, stops, stopIndex, trainNumber) {
  const firstStopId = getMobileStationId(stops[0]?.stationId);
  const lastStopId = getMobileStationId(stops.at(-1)?.stationId);
  const stop = stops[stopIndex];
  const candidates = [];

  for (const row of rows) {
    const train = row.Vonat;
    const times = row.Ido;
    if (getTrainNumber(train?.Szam) !== trainNumber) continue;

    const route = train.Viszonylat;
    const routeMatches = Boolean(
      firstStopId
      && lastStopId
      && route?.InduloAllomasKod === firstStopId
      && route?.CelAllomasKod === lastStopId
    );
    const scheduleMatches = Number(timesMatch(stop.arrivalTime, times?.ErkMenetrendi))
      + Number(timesMatch(stop.departureTime, times?.IndMenetrendi));
    const score = (routeMatches ? 10 : 0) + scheduleMatches;
    if (score > 0) candidates.push({ row, score });
  }

  if (candidates.length === 0) return null;
  candidates.sort((left, right) => right.score - left.score);
  if (candidates[1]?.score === candidates[0].score) return null;
  return candidates[0].row;
}

async function fetchStationInfo(stationId, date) {
  const cacheKey = `${date}:${stationId}`;
  const cached = stationCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const dateTimestamp = Math.floor(Date.parse(`${date}T12:00:00Z`) / 1000);
  const promise = (async () => {
    const response = await fetch(`${MOBILE_API_BASE_URL}/GetAllomasInfo`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        AllomasID: stationId,
        Datum: dateTimestamp,
        Nyelv: 'HU',
        UAID: MOBILE_API_UAID,
      }),
      signal: AbortSignal.timeout(stationRequestTimeoutMs),
    });
    const payload = await response.json();
    if (!response.ok || (Array.isArray(payload.Uzenetek) && payload.Uzenetek.length > 0)) {
      throw new Error(`MÁV station-info request failed with HTTP ${response.status}.`);
    }
    if (!Array.isArray(payload.Menetrend)) {
      throw new Error('MÁV station-info response did not contain a timetable.');
    }
    return payload.Menetrend;
  })();

  stationCache.set(cacheKey, { expiresAt: Date.now() + stationCacheTtlMs, promise });
  promise.catch(() => {
    if (stationCache.get(cacheKey)?.promise === promise) stationCache.delete(cacheKey);
  });
  return promise;
}

function pruneStationCache() {
  const now = Date.now();
  for (const [key, value] of stationCache) {
    if (value.expiresAt <= now) stationCache.delete(key);
  }
}

export async function addMobileStopTimes(stops, trainNumber, date) {
  pruneStationCache();
  const validTrainNumber = getTrainNumber(trainNumber);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(`${date}T12:00:00Z`));
  const stationIds = [...new Set(stops
    .map((stop) => getMobileStationId(stop.stationId))
    .filter(Boolean))];
  if (!validTrainNumber || !validDate || stationIds.length === 0) {
    return { stops, liveDataStatus: 'unavailable' };
  }

  const stationResults = new Map();
  let nextIndex = 0;
  let serviceType = null;
  const workers = Array.from({ length: Math.min(stationRequestConcurrency, stationIds.length) }, async () => {
    while (nextIndex < stationIds.length) {
      const stationId = stationIds[nextIndex];
      nextIndex += 1;
      try {
        stationResults.set(stationId, await fetchStationInfo(stationId, date));
      } catch {
        stationResults.set(stationId, null);
      }
    }
  });
  await Promise.all(workers);

  let successfulStationCount = 0;
  let matchedStopCount = 0;
  const enrichedStops = stops.map((stop, index) => {
    const mobileStationId = getMobileStationId(stop.stationId);
    const rows = stationResults.get(mobileStationId);
    if (!Array.isArray(rows)) return stop;
    successfulStationCount += 1;
    const match = findMatchingTrain(rows, stops, index, validTrainNumber);
    if (!match) return stop;
    matchedStopCount += 1;
    serviceType ??= getTrainServiceType(match.Vonat);

    return {
      ...stop,
      actualArrivalTime: readText(match.Ido?.ErkTeny),
      actualDepartureTime: readText(match.Ido?.IndTeny),
      liveArrivalPlatform: readText(match.Vonat?.ErkVagany),
      liveDeparturePlatform: readText(match.Vonat?.IndVagany),
    };
  });

  return {
    stops: enrichedStops,
    serviceType,
    liveDataStatus: matchedStopCount > 0
      ? 'available'
      : successfulStationCount > 0 ? 'no_match' : 'unavailable',
  };
}
