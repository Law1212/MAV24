export function normalizeTrainNumber(value) {
  return value.trim().replace(/\s+/g, '').toLocaleUpperCase('en');
}

export function findComposition(trainNumber, date, allCompositions) {
  const normalizedNumber = normalizeTrainNumber(trainNumber);
  const weekday = new Date(`${date}T12:00:00`).getDay();

  return allCompositions.find((composition) => (
    normalizeTrainNumber(composition.trainNumber) === normalizedNumber
    && composition.validFrom <= date
    && composition.validTo >= date
    && (!composition.daysOfOperation || composition.daysOfOperation.includes(weekday))
  ));
}

export function getPresentCoaches(composition, missingCoachIds = []) {
  if (!composition) return [];
  const missing = new Set(missingCoachIds);
  return composition.coaches.filter((coach) => !missing.has(coach.coachId));
}

export function getLocalDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
