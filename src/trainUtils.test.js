import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareScheduledAndActualTime,
  formatScheduledStopTime,
  getStopProgress,
  getTrainServiceType,
  includeSelectedVehicle,
} from './trainUtils.js';

const stops = [
  { sequence: 1, name: 'A', latitude: 47, longitude: 19 },
  { sequence: 2, name: 'B', latitude: 47, longitude: 19.1 },
  { sequence: 3, name: 'C', latitude: 47, longitude: 19.2 },
  { sequence: 4, name: 'D', latitude: 47, longitude: 19.3 },
];

test('formats exact GTFS stop times including after-midnight service times', () => {
  assert.equal(formatScheduledStopTime('08:05:00'), '08:05');
  assert.equal(formatScheduledStopTime('25:14:00'), '01:14 (+1d)');
  assert.equal(formatScheduledStopTime(null), null);
  assert.equal(formatScheduledStopTime('25:99:00'), null);
});

test('compares actual stop times with the planned time across midnight', () => {
  assert.equal(compareScheduledAndActualTime('12:00:00', '12:08'), 8);
  assert.equal(compareScheduledAndActualTime('12:00', '11:58:00'), -2);
  assert.equal(compareScheduledAndActualTime('12:00', '12:00'), 0);
  assert.equal(compareScheduledAndActualTime('23:55', '00:05'), 10);
  assert.equal(compareScheduledAndActualTime('invalid', '12:05'), null);
});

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

test('identifies train service types from service names and abbreviations', () => {
  assert.equal(getTrainServiceType('143 TISZA - SZAMOS EuroCity'), 'EuroCity');
  assert.equal(getTrainServiceType('EN 476'), 'EuroNight');
  assert.equal(getTrainServiceType('InterCity 352'), 'InterCity');
  assert.equal(getTrainServiceType('railjet 62'), 'Railjet');
  assert.equal(getTrainServiceType('személyvonat'), 'Személy');
  assert.equal(getTrainServiceType('InterRégió'), 'InterRegio');
  assert.equal(getTrainServiceType('Hernád'), null);
});

test('marks passed, current, and upcoming stops from the live stop sequence', () => {
  const stopped = getStopProgress(stops, 2, 1, 47, 19.1);
  assert.equal(stopped.estimated, false);
  assert.equal(stopped.segmentIndex, null);
  assert.equal(stopped.segmentProgress, null);
  assert.deepEqual(stopped.statuses, ['passed', 'current', 'next', 'upcoming']);

  const inTransit = getStopProgress(stops, 2, 2, 47, 19.05);
  assert.equal(inTransit.estimated, false);
  assert.equal(inTransit.segmentIndex, 0);
  assert.ok(Math.abs(inTransit.segmentProgress - 0.5) < 1e-6);
  assert.deepEqual(inTransit.statuses, ['passed', 'next', 'upcoming', 'upcoming']);

  const withoutCoordinates = getStopProgress(stops, 2, 2, null, null);
  assert.equal(withoutCoordinates.segmentIndex, 0);
  assert.equal(withoutCoordinates.segmentProgress, 0.5);
  assert.equal(withoutCoordinates.estimated, true);
});

test('estimates progress along the closest scheduled route segment', () => {
  const progress = getStopProgress(stops, null, null, 47, 19.15);
  assert.equal(progress.estimated, true);
  assert.equal(progress.segmentIndex, 1);
  assert.ok(Math.abs(progress.segmentProgress - 0.5) < 1e-6);
  assert.deepEqual(progress.statuses, ['passed', 'passed', 'next', 'upcoming']);
});
