import assert from 'node:assert/strict';
import test from 'node:test';
import { getStopProgress, includeSelectedVehicle } from './trainUtils.js';

const stops = [
  { sequence: 1, name: 'A', latitude: 47, longitude: 19 },
  { sequence: 2, name: 'B', latitude: 47, longitude: 19.1 },
  { sequence: 3, name: 'C', latitude: 47, longitude: 19.2 },
  { sequence: 4, name: 'D', latitude: 47, longitude: 19.3 },
];

test('keeps a selected vehicle in the map list when the live feed omits it', () => {
  const selected = { id: 'vehicle-1', positionStale: true };
  const other = { id: 'vehicle-2' };

  assert.deepEqual(includeSelectedVehicle([other], selected), [other, selected]);
});

test('does not duplicate a selected vehicle that is still in the live feed', () => {
  const selected = { id: 'vehicle-1' };
  const vehicles = [selected, { id: 'vehicle-2' }];

  assert.equal(includeSelectedVehicle(vehicles, selected), vehicles);
});

test('marks passed, current, and upcoming stops from the live stop sequence', () => {
  assert.deepEqual(getStopProgress(stops, 2, 1, 47, 19.1), {
    estimated: false,
    statuses: ['passed', 'current', 'next', 'upcoming'],
  });
  assert.deepEqual(getStopProgress(stops, 2, 2, 47, 19.1), {
    estimated: false,
    statuses: ['passed', 'next', 'upcoming', 'upcoming'],
  });
});

test('estimates progress along the closest scheduled route segment', () => {
  assert.deepEqual(getStopProgress(stops, null, null, 47, 19.15), {
    estimated: true,
    statuses: ['passed', 'passed', 'next', 'upcoming'],
  });
});
