import assert from 'node:assert/strict';
import test from 'node:test';
import { addMobileStopTimes } from './mavMobile.js';

const serviceDate = '2026-12-31';

function stationRow(stationId, overrides = {}) {
  return {
    Vonat: {
      Szam: '36423',
      Viszonylat: {
        InduloAllomasKod: '005504507',
        CelAllomasKod: '005504560',
      },
      Tipus: [{ Vonatnem: 'InterRégió' }],
      IndVagany: '3',
      ErkVagany: '2',
      ...overrides.Vonat,
    },
    Ido: {
      ErkMenetrendi: null,
      ErkTeny: null,
      IndMenetrendi: null,
      IndTeny: null,
      ...overrides.Ido,
    },
    AllomasID: stationId,
  };
}

function responseWithRows(rows) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ Menetrend: rows, Uzenetek: [] }),
  };
}

test('merges matched MÁV mobile actual times and platforms onto scheduled stops', async (t) => {
  const originalFetch = globalThis.fetch;
  const stops = [
    { stationId: '005504507', name: 'Origin', arrivalTime: null, departureTime: '08:30:00' },
    { stationId: '005504539', name: 'Middle', arrivalTime: '09:05:00', departureTime: '09:07:00' },
    { stationId: '005504560', name: 'Destination', arrivalTime: '10:00:00', departureTime: null },
  ];
  const rowsByStation = new Map([
    ['005504507', stationRow('005504507', {
      Ido: { IndMenetrendi: '08:30', IndTeny: '08:32' },
    })],
    ['005504539', stationRow('005504539', {
      Ido: { ErkMenetrendi: '09:05', ErkTeny: '09:09', IndMenetrendi: '09:07', IndTeny: '09:11' },
    })],
    ['005504560', stationRow('005504560', {
      Ido: { ErkMenetrendi: '10:00', ErkTeny: '10:04' },
    })],
  ]);
  const requestedBodies = [];
  globalThis.fetch = async (_url, options) => {
    requestedBodies.push(JSON.parse(options.body));
    const stationId = JSON.parse(options.body).AllomasID;
    return responseWithRows([rowsByStation.get(stationId)]);
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await addMobileStopTimes(stops, '36423', serviceDate);

  assert.equal(result.liveDataStatus, 'available');
  assert.equal(result.serviceType, 'InterRégió');
  assert.equal(result.stops[0].actualDepartureTime, '08:32');
  assert.equal(result.stops[0].liveDeparturePlatform, '3');
  assert.equal(result.stops[1].actualArrivalTime, '09:09');
  assert.equal(result.stops[1].actualDepartureTime, '09:11');
  assert.equal(result.stops[2].actualArrivalTime, '10:04');
  assert.equal(result.stops[2].liveArrivalPlatform, '2');
  assert.equal(requestedBodies.length, 3);
  assert.ok(requestedBodies.every((body) => body.Datum === Math.floor(Date.parse(`${serviceDate}T12:00:00Z`) / 1000)));
});

test('normalizes GTFS stop IDs before requesting mobile actual times', async (t) => {
  const originalFetch = globalThis.fetch;
  const stops = [
    { stationId: '006504507_0', name: 'Origin', arrivalTime: null, departureTime: '08:30:00' },
    { stationId: '006504560_0', name: 'Destination', arrivalTime: '10:00:00', departureTime: null },
  ];
  const requestedStationIds = [];
  globalThis.fetch = async (_url, options) => {
    const stationId = JSON.parse(options.body).AllomasID;
    requestedStationIds.push(stationId);
    const times = stationId === '006504507'
      ? { IndMenetrendi: '08:31', IndTeny: '08:32' }
      : { ErkMenetrendi: '09:59', ErkTeny: '10:04' };
    return responseWithRows([stationRow(stationId, {
      Vonat: {
        Viszonylat: {
          InduloAllomasKod: '006504507',
          CelAllomasKod: '006504560',
        },
      },
      Ido: times,
    })]);
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await addMobileStopTimes(stops, '36423', serviceDate);

  assert.equal(result.liveDataStatus, 'available');
  assert.equal(result.stops[0].actualDepartureTime, '08:32');
  assert.equal(result.stops[1].actualArrivalTime, '10:04');
  assert.deepEqual(requestedStationIds.sort(), ['006504507', '006504560']);
});

test('returns MÁV mobile train type metadata for személyvonat services', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => responseWithRows([
    stationRow('005509999', {
      Vonat: {
        Tipus: [{ Vonatnem: 'személyvonat', VonatnemRovid: 'VESz' }],
        Viszonylat: {
          InduloAllomasKod: '005509999',
          CelAllomasKod: '005509999',
        },
      },
      Ido: { IndMenetrendi: '08:30', IndTeny: '08:32' },
    }),
  ]);
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await addMobileStopTimes([
    { stationId: '005509999', name: 'Origin', departureTime: '08:30:00' },
  ], '36423', serviceDate);

  assert.equal(result.serviceType, 'személyvonat');
});

test('does not attach station-board rows for a different train', async (t) => {
  const originalFetch = globalThis.fetch;
  const stops = [
    { stationId: '005504508', name: 'Origin', arrivalTime: null, departureTime: '08:30:00' },
  ];
  globalThis.fetch = async () => responseWithRows([
    stationRow('005504508', { Vonat: { Szam: '88888' } }),
  ]);
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await addMobileStopTimes(stops, '36423', serviceDate);

  assert.equal(result.liveDataStatus, 'no_match');
  assert.deepEqual(result.stops, stops);
});

test('matches after-midnight scheduled times to the mobile API clock time', async (t) => {
  const originalFetch = globalThis.fetch;
  const stops = [
    { stationId: '005504510', name: 'Late stop', arrivalTime: null, departureTime: '25:10:00' },
  ];
  globalThis.fetch = async () => responseWithRows([
    stationRow('005504510', {
      Ido: { IndMenetrendi: '01:10', IndTeny: '01:12' },
    }),
  ]);
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await addMobileStopTimes(stops, '36423', serviceDate);

  assert.equal(result.liveDataStatus, 'available');
  assert.equal(result.stops[0].actualDepartureTime, '01:12');
});

test('keeps scheduled stops when the mobile station lookup fails', async (t) => {
  const originalFetch = globalThis.fetch;
  const stops = [
    { stationId: '005504509', name: 'Origin', arrivalTime: null, departureTime: '08:30:00' },
  ];
  globalThis.fetch = async () => {
    throw new Error('test network failure');
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const result = await addMobileStopTimes(stops, '36423', serviceDate);

  assert.equal(result.liveDataStatus, 'unavailable');
  assert.deepEqual(result.stops, stops);
});
