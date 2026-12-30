const emptyFeedGraceMs = 60_000;

export function shouldRetainPreviousPositions(previousSnapshot, nextSnapshot, now = Date.now()) {
  if (!previousSnapshot?.vehicles?.length || nextSnapshot.vehicles.length > 0) return false;

  const previousFetchedAt = Date.parse(previousSnapshot.fetchedAt);
  return Number.isFinite(previousFetchedAt)
    && now >= previousFetchedAt
    && now - previousFetchedAt < emptyFeedGraceMs;
}
