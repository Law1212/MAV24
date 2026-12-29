const apiUrl = 'https://www.vagonweb.cz/api/v1/train/';
const cacheDurationMs = 6 * 60 * 60_000;
const maximumCacheEntries = 256;
const cache = new Map();
const requestsInFlight = new Map();

function createVagonWebError(message, statusCode, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function cacheResponse(key, entry) {
  cache.delete(key);
  cache.set(key, entry);
  if (cache.size > maximumCacheEntries) {
    cache.delete(cache.keys().next().value);
  }
}

export async function getVagonWebComposition({ operator, number, date }) {
  const apiKey = process.env.VAGONWEB_API_KEY;
  if (!apiKey) {
    throw createVagonWebError(
      'The VagonWeb API key is not configured on the server.',
      503,
      'not_configured',
    );
  }

  const key = `${operator}|${number}|${date}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.data;
  if (requestsInFlight.has(key)) return requestsInFlight.get(key);

  const request = (async () => {
    const url = new URL(apiUrl);
    url.search = new URLSearchParams({ operator, number, date }).toString();
    const headers = { 'X-API-Key': apiKey };
    if (cached?.etag) headers['If-None-Match'] = cached.etag;

    let response;
    try {
      response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      throw createVagonWebError(
        'The VagonWeb API could not be reached.',
        502,
        'upstream_unavailable',
      );
    }

    if (response.status === 304 && cached) {
      cacheResponse(key, { ...cached, expiresAt: Date.now() + cacheDurationMs });
      return cached.data;
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw createVagonWebError(
        'The VagonWeb API returned an invalid response.',
        502,
        'invalid_upstream_response',
      );
    }

    if (!response.ok) {
      if (response.status === 404 && payload.error?.code === 'train_not_found') {
        payload = { date, trains: [] };
      } else {
        const statusCode = response.status === 400 ? 400 : 502;
        const code = response.status === 400 ? 'invalid_lookup' : 'upstream_unavailable';
        throw createVagonWebError(
          response.status === 400
            ? 'The VagonWeb API rejected this train lookup.'
            : 'The VagonWeb API request failed.',
          statusCode,
          code,
        );
      }
    }

    if (!Array.isArray(payload.trains)) {
      throw createVagonWebError(
        'The VagonWeb API returned an invalid response.',
        502,
        'invalid_upstream_response',
      );
    }
    const hasValidFormations = payload.trains.every((train) => (
      train.formations == null
      || (Array.isArray(train.formations) && train.formations.every((formation) => (
        typeof formation.added_by === 'string'
        && formation.added_by.trim().length > 0
      )))
    ));
    if (!hasValidFormations) {
      throw createVagonWebError(
        'The VagonWeb API response is missing required source attribution.',
        502,
        'invalid_upstream_response',
      );
    }

    cacheResponse(key, {
      data: payload,
      etag: response.headers.get('etag'),
      expiresAt: Date.now() + cacheDurationMs,
    });
    return payload;
  })().finally(() => {
    requestsInFlight.delete(key);
  });

  requestsInFlight.set(key, request);
  return request;
}
