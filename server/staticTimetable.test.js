import assert from 'node:assert/strict';
import test from 'node:test';
import yazl from 'yazl';
import { buildStationsByTrip, buildTimetableIndex, findStations, findStops } from './staticTimetable.js';

function createArchive(files) {
  return new Promise((resolve, reject) => {
    const archive = new yazl.ZipFile();
    const chunks = [];
    archive.outputStream.on('data', (chunk) => chunks.push(chunk));
    archive.outputStream.on('error', reject);
    archive.outputStream.on('end', () => resolve(Buffer.concat(chunks)));
    for (const [filename, contents] of Object.entries(files)) {
      archive.addBuffer(Buffer.from(contents), filename);
    }
    archive.end();
  });
}

test('builds ordered station lists from GTFS stops and stop_times', async () => {
  const zip = await createArchive({
    'MAV/stops.txt': [
      'stop_id,stop_name,stop_lat,stop_lon,platform_code',
      's1,"Budapest, Keleti",47.498,19.040,6',
      's2,Győr,47.684,17.635,4',
      's3,Szeged,46.253,20.141,',
      's4,,0,0,',
    ].join('\n'),
    'MAV/trips.txt': [
      'route_id,service_id,trip_id,trip_short_name',
      'r1,svc,trip-1,36423',
      'r2,svc,trip-2,36423',
    ].join('\n'),
    'MAV/stop_times.txt': [
      'trip_id,stop_id,stop_sequence,arrival_time,departure_time',
      'trip-1,s2,2,09:05:00,09:07:00',
      'trip-2,s3,1,25:10:00,25:10:00',
      'trip-1,s1,1,,08:30:00',
      'trip-1,s4,3,,',
    ].join('\n'),
  });

  assert.deepEqual(await buildStationsByTrip(zip), {
    'trip-1': ['Budapest, Keleti', 'Győr'],
    'trip-2': ['Szeged'],
  });

  const index = await buildTimetableIndex(zip);
  assert.equal(index.stationsByTrainNumber['36423'].length, 2);
  assert.deepEqual(index.stopsByTrip['trip-1'], [
    {
      sequence: 1,
      stationId: 's1',
      name: 'Budapest, Keleti',
      latitude: 47.498,
      longitude: 19.04,
      platform: '6',
      arrivalTime: null,
      departureTime: '08:30:00',
    },
    {
      sequence: 2,
      stationId: 's2',
      name: 'Győr',
      latitude: 47.684,
      longitude: 17.635,
      platform: '4',
      arrivalTime: '09:05:00',
      departureTime: '09:07:00',
    },
  ]);
  assert.equal(index.stopsByTrip['trip-2'][0].arrivalTime, '25:10:00');
  assert.equal(index.stopsByTrip['trip-2'][0].platform, null);
  assert.deepEqual(
    findStations(index, null, '36423', 47.50, 19.05),
    ['Budapest, Keleti', 'Győr'],
  );
  assert.deepEqual(
    findStops(index, 'trip-1', '36423', 47.50, 19.05),
    index.stopsByTrip['trip-1'],
  );
  assert.deepEqual(
    findStops(index, null, '36423', 47.50, 19.05),
    index.stopsByTrip['trip-1'],
  );
});

test('builds station lists when the archive is a Uint8Array', async () => {
  const zip = await createArchive({
    'MAV/stops.txt': 'stop_id,stop_name,stop_lat,stop_lon,platform_code\ns1,Budapest,47.498,19.040,',
    'MAV/trips.txt': 'route_id,service_id,trip_id,trip_short_name\nr1,svc,trip-1,36423',
    'MAV/stop_times.txt': 'trip_id,stop_id,stop_sequence,arrival_time,departure_time\ntrip-1,s1,1,08:00:00,08:00:00',
  });

  assert.deepEqual(await buildStationsByTrip(new Uint8Array(zip)), {
    'trip-1': ['Budapest'],
  });
});
