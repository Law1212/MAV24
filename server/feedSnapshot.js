const missingPositionGraceMs = 60_000;

export function mergeRecentPositions(previousSnapshot, nextSnapshot, now = Date.now()) {
  const lastSeenAt = new Date(now).toISOString();
  const vehicles = nextSnapshot.vehicles.map((vehicle) => ({
    ...vehicle,
    lastSeenAt,
    positionStale: false,
  }));
  const seenIds = new Set(vehicles.map((vehicle) => vehicle.id));
  let retainedPosition = false;

  for (const vehicle of previousSnapshot?.vehicles ?? []) {
    if (seenIds.has(vehicle.id) || vehicle.id == null) continue;

    const previousLastSeenAt = Date.parse(vehicle.lastSeenAt ?? previousSnapshot.fetchedAt);
    if (
      !Number.isFinite(previousLastSeenAt)
      || now < previousLastSeenAt
      || now - previousLastSeenAt >= missingPositionGraceMs
    ) {
      continue;
    }

    vehicles.push({
      ...vehicle,
      lastSeenAt: new Date(previousLastSeenAt).toISOString(),
      positionStale: true,
    });
    retainedPosition = true;
  }

  return {
    ...nextSnapshot,
    vehicles,
    stale: Boolean(nextSnapshot.stale || (nextSnapshot.vehicles.length === 0 && retainedPosition)),
  };
}
