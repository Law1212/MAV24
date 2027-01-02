import assert from 'node:assert/strict';
import test from 'node:test';
import GtfsRealtimeBindings from 'gtfs-realtime-bindings';
import { decodeVehiclePositions } from './gtfs.js';

const { FeedMessage } = GtfsRealtimeBindings.transit_realtime;

function encodeFeed(entities) {
  return FeedMessage.encode({
    header: {
      gtfsRealtimeVersion: '2.0',
      timestamp: 1_798_000_000,
    },
    entity: entities,
  }).finish();
}

test('decodes positioned vehicles and falls back to the feed timestamp', () => {
  const feed = encodeFeed([
    {
      id: 'entity-1',
      vehicle: {
        trip: { tripId: 'trip-1', routeId: 'IC' },
        position: { latitude: 47.5, longitude: 19.1, bearing: 135, speed: 33.5 },
        currentStopSequence: 2,
        currentStatus: 2,
        vehicle: { id: 'vehicle-1', label: 'IC 123' },
      },
    },
  ]);

  const result = decodeVehiclePositions(feed);

  assert.equal(result.vehicles.length, 1);
  const { longitude, ...vehicle } = result.vehicles[0];
  assert.deepEqual(vehicle, {
    id: 'entity-1',
    vehicleId: 'vehicle-1',
    label: 'IC 123',
    routeId: 'IC',
    tripId: 'trip-1',
    latitude: 47.5,
    bearing: 135,
    speed: 33.5,
    currentStopSequence: 2,
    currentStatus: 2,
    reportedAt: result.feedTimestamp,
  });
  assert.ok(Math.abs(longitude - 19.1) < 0.00001);
  assert.ok(result.feedTimestamp);
});

test('omits missing vehicle IDs and invalid position speeds', () => {
  const feed = encodeFeed([{
    id: 'entity-2',
    vehicle: {
      position: { latitude: 47.5, longitude: 19.1, speed: -1 },
      vehicle: { id: '  ' },
    },
  }]);

  const [vehicle] = decodeVehiclePositions(feed).vehicles;
  assert.equal(vehicle.vehicleId, null);
  assert.equal(vehicle.speed, null);
});

test('ignores entities without valid vehicle positions', () => {
  const feed = encodeFeed([
    { id: 'no-position', vehicle: { trip: { tripId: 'trip-2' } } },
    { id: 'invalid-position', vehicle: { position: { latitude: 91, longitude: 19 } } },
    { id: 'no-coordinates', vehicle: { position: { latitude: 0, longitude: 0 } } },
  ]);

  assert.deepEqual(decodeVehiclePositions(feed).vehicles, []);
});

test('omits missing or out-of-range position bearings', () => {
  const feed = encodeFeed([
    {
      id: 'missing-bearing',
      vehicle: { position: { latitude: 47.5, longitude: 19.1 } },
    },
    {
      id: 'invalid-bearing',
      vehicle: { position: { latitude: 47.5, longitude: 19.1, bearing: 360 } },
    },
  ]);

  assert.deepEqual(
    decodeVehiclePositions(feed).vehicles.map(({ id, bearing }) => ({ id, bearing })),
    [
      { id: 'missing-bearing', bearing: null },
      { id: 'invalid-bearing', bearing: null },
    ],
  );
});
