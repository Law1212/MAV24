import assert from 'node:assert/strict';
import test from 'node:test';
import { getVagonWebComposition } from './vagonweb.js';

test('fetches a train composition on the server and caches it by train and date', async () => {
  const previousKey = process.env.VAGONWEB_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.VAGONWEB_API_KEY = 'test-vagonweb-key';
  let requestCount = 0;
  globalThis.fetch = async (url, options) => {
    requestCount += 1;
    assert.equal(url.origin, 'https://www.vagonweb.cz');
    assert.equal(url.pathname, '/api/v1/train/');
    assert.equal(url.searchParams.get('operator'), 'MÁV');
    assert.equal(url.searchParams.get('number'), '987654');
    assert.equal(url.searchParams.get('date'), '2026-12-29');
    assert.equal(options.headers['X-API-Key'], 'test-vagonweb-key');
    return new Response(JSON.stringify({
      date: '2026-12-29',
      trains: [{
        url: 'https://www.vagonweb.cz/razeni/2027/H/MÁV/IC/987654',
        designations: [{ operator: 'MÁV', category: 'IC', number: '987654' }],
        formations: [{
          added_by: 'contributor',
          vehicles: [{ position: 1, type: 'Bpmz' }],
        }],
      }],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ETag: '"formation-1"' },
    });
  };

  try {
    const lookup = { operator: 'MÁV', number: '987654', date: '2026-12-29' };
    const first = await getVagonWebComposition(lookup);
    const second = await getVagonWebComposition(lookup);

    assert.deepEqual(second, first);
    assert.equal(requestCount, 1);
    assert.equal(first.trains[0].formations[0].added_by, 'contributor');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.VAGONWEB_API_KEY;
    else process.env.VAGONWEB_API_KEY = previousKey;
  }
});

test('does not make upstream requests when the VagonWeb key is missing', async () => {
  const previousKey = process.env.VAGONWEB_API_KEY;
  const previousFetch = globalThis.fetch;
  delete process.env.VAGONWEB_API_KEY;
  let requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    throw new Error('Unexpected upstream request');
  };

  try {
    await assert.rejects(
      getVagonWebComposition({
        operator: 'MÁV',
        number: '987655',
        date: '2026-12-29',
      }),
      { code: 'not_configured', statusCode: 503 },
    );
    assert.equal(requestCount, 0);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey !== undefined) process.env.VAGONWEB_API_KEY = previousKey;
  }
});
