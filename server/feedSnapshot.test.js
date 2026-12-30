import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldRetainPreviousPositions } from './feedSnapshot.js';

const now = Date.parse('2026-12-30T09:15:00.000Z');

test('retains recent positions when the latest feed snapshot is empty', () => {
  const previous = {
    fetchedAt: new Date(now - 15_000).toISOString(),
    vehicles: [{ id: 'vehicle-1' }],
  };

  assert.equal(shouldRetainPreviousPositions(previous, { vehicles: [] }, now), true);
});

test('does not retain positions beyond the empty-feed grace period', () => {
  const previous = {
    fetchedAt: new Date(now - 60_000).toISOString(),
    vehicles: [{ id: 'vehicle-1' }],
  };

  assert.equal(shouldRetainPreviousPositions(previous, { vehicles: [] }, now), false);
});

test('accepts a populated feed snapshot immediately', () => {
  const previous = {
    fetchedAt: new Date(now - 15_000).toISOString(),
    vehicles: [{ id: 'vehicle-1' }],
  };

  assert.equal(
    shouldRetainPreviousPositions(previous, { vehicles: [{ id: 'vehicle-2' }] }, now),
    false,
  );
});
