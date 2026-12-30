import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeRecentPositions } from './feedSnapshot.js';

const now = Date.parse('2026-12-30T09:15:00.000Z');

test('retains briefly missing vehicles when a feed update is partial', () => {
  const previous = {
    fetchedAt: new Date(now - 15_000).toISOString(),
    vehicles: [
      { id: 'vehicle-1', latitude: 47.5, longitude: 19.1 },
      { id: 'vehicle-2', latitude: 47.6, longitude: 19.2 },
    ],
  };

  const snapshot = mergeRecentPositions(previous, {
    fetchedAt: new Date(now).toISOString(),
    vehicles: [{ id: 'vehicle-1', latitude: 47.51, longitude: 19.11 }],
  }, now);

  assert.deepEqual(snapshot.vehicles, [
    {
      id: 'vehicle-1',
      latitude: 47.51,
      longitude: 19.11,
      lastSeenAt: new Date(now).toISOString(),
      positionStale: false,
    },
    {
      id: 'vehicle-2',
      latitude: 47.6,
      longitude: 19.2,
      lastSeenAt: new Date(now - 15_000).toISOString(),
      positionStale: true,
    },
  ]);
  assert.equal(snapshot.stale, false);
});

test('retains recent positions when the latest feed snapshot is empty', () => {
  const previous = {
    fetchedAt: new Date(now - 60_000).toISOString(),
    vehicles: [{ id: 'vehicle-1' }],
  };

  const snapshot = mergeRecentPositions(previous, { vehicles: [] }, now - 1);
  assert.equal(snapshot.vehicles.length, 1);
  assert.equal(snapshot.stale, true);
});

test('refreshes a vehicle position when it reappears in the feed', () => {
  const previous = {
    fetchedAt: new Date(now - 15_000).toISOString(),
    vehicles: [{
      id: 'vehicle-1',
      latitude: 47.5,
      longitude: 19.1,
      lastSeenAt: new Date(now - 15_000).toISOString(),
      positionStale: true,
    }],
  };

  const snapshot = mergeRecentPositions(previous, {
    fetchedAt: new Date(now).toISOString(),
    vehicles: [{ id: 'vehicle-1', latitude: 47.51, longitude: 19.11 }],
  }, now);

  assert.equal(snapshot.vehicles.length, 1);
  assert.equal(snapshot.vehicles[0].latitude, 47.51);
  assert.equal(snapshot.vehicles[0].positionStale, false);
  assert.equal(snapshot.vehicles[0].lastSeenAt, new Date(now).toISOString());
});

test('drops positions after the missing-position grace period', () => {
  const previous = {
    fetchedAt: new Date(now - 60_000).toISOString(),
    vehicles: [{ id: 'vehicle-1' }],
  };

  const snapshot = mergeRecentPositions(previous, { vehicles: [] }, now);
  assert.deepEqual(snapshot.vehicles, []);
  assert.equal(snapshot.stale, false);
});

test('does not extend a missing vehicle grace period with later partial updates', () => {
  const previous = {
    fetchedAt: new Date(now - 30_000).toISOString(),
    vehicles: [{
      id: 'vehicle-1',
      lastSeenAt: new Date(now - 30_000).toISOString(),
    }],
  };

  const snapshot = mergeRecentPositions(previous, {
    fetchedAt: new Date(now).toISOString(),
    vehicles: [{ id: 'vehicle-2' }],
  }, now);
  assert.deepEqual(snapshot.vehicles.map((vehicle) => vehicle.id), ['vehicle-2', 'vehicle-1']);
  assert.equal(snapshot.vehicles[1].positionStale, true);

  const expiredSnapshot = mergeRecentPositions(snapshot, {
    fetchedAt: new Date(now + 31_000).toISOString(),
    vehicles: [{ id: 'vehicle-2' }],
  }, now + 31_000);
  assert.deepEqual(expiredSnapshot.vehicles.map((vehicle) => vehicle.id), ['vehicle-2']);
});
