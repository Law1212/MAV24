import GtfsRealtimeBindings from 'gtfs-realtime-bindings';

const { FeedMessage } = GtfsRealtimeBindings.transit_realtime;

function timestampToIso(value) {
  if (value == null) return null;
  const seconds = Number(value.toString());
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000).toISOString();
}

export function decodeVehiclePositions(bytes) {
  const feed = FeedMessage.decode(bytes);
  const feedTimestamp = timestampToIso(feed.header?.timestamp);
  const vehicles = [];

  for (const entity of feed.entity ?? []) {
    const vehiclePosition = entity.vehicle;
    const position = vehiclePosition?.position;
    if (!position) continue;

    const latitude = Number(position.latitude);
    const longitude = Number(position.longitude);
    if (
      !Number.isFinite(latitude)
      || !Number.isFinite(longitude)
      || latitude < -90
      || latitude > 90
      || longitude < -180
      || longitude > 180
      || (latitude === 0 && longitude === 0)
    ) {
      continue;
    }

    const trip = vehiclePosition.trip;
    const vehicleDescriptor = vehiclePosition.vehicle;
    const label = vehicleDescriptor?.label?.trim()
      || trip?.routeId
      || trip?.tripId
      || vehicleDescriptor?.id
      || entity.id;

    vehicles.push({
      id: entity.id,
      vehicleId: vehicleDescriptor?.id?.trim() || null,
      label,
      routeId: trip?.routeId || null,
      tripId: trip?.tripId || null,
      latitude,
      longitude,
      bearing: Object.hasOwn(position, 'bearing')
        && Number.isFinite(position.bearing)
        && position.bearing >= 0
        && position.bearing < 360
        ? position.bearing
        : null,
      speed: Object.hasOwn(position, 'speed')
        && Number.isFinite(position.speed)
        && position.speed >= 0
        ? position.speed
        : null,
      currentStopSequence: Number.isInteger(vehiclePosition.currentStopSequence)
        ? vehiclePosition.currentStopSequence
        : null,
      currentStatus: vehiclePosition.currentStatus ?? null,
      reportedAt: timestampToIso(vehiclePosition.timestamp) ?? feedTimestamp,
    });
  }

  return {
    feedTimestamp,
    vehicles,
  };
}
