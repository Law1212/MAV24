export function normalizeTrainNumber(value) {
  return value.trim().replace(/\s+/g, '').toLocaleUpperCase('en');
}

export function includeSelectedVehicle(vehicles, selectedVehicle) {
  if (!selectedVehicle || vehicles.some((vehicle) => vehicle.id === selectedVehicle.id)) {
    return vehicles;
  }
  return [...vehicles, selectedVehicle];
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

function minutesSinceMidnight(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function getCurrentTrainSection(train, time = new Date()) {
  if (!train.schedule || train.schedule.length < 2) return null;

  const clockParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Budapest',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(time);
  const now = Number(clockParts.find((part) => part.type === 'hour').value) * 60
    + Number(clockParts.find((part) => part.type === 'minute').value);
  const firstStop = train.schedule[0];
  if (now < minutesSinceMidnight(firstStop.departure ?? firstStop.arrival)) {
    return { status: 'at', station: firstStop.station, sectionIndex: 0 };
  }

  for (let index = 0; index < train.schedule.length - 1; index += 1) {
    const stop = train.schedule[index];
    const nextStop = train.schedule[index + 1];
    const departure = minutesSinceMidnight(stop.departure ?? stop.arrival);
    const nextArrival = minutesSinceMidnight(nextStop.arrival ?? nextStop.departure);
    const nextDeparture = minutesSinceMidnight(nextStop.departure ?? nextStop.arrival);

    if (now < departure) {
      return { status: 'at', station: stop.station, sectionIndex: index };
    }
    if (now < nextArrival) {
      return {
        status: 'between',
        fromStation: stop.station,
        toStation: nextStop.station,
        sectionIndex: index,
      };
    }
    if (now < nextDeparture) {
      return { status: 'at', station: nextStop.station, sectionIndex: index + 1 };
    }
  }

  return {
    status: 'at',
    station: train.schedule.at(-1).station,
    sectionIndex: train.schedule.length - 2,
  };
}

function findStationIndex(name, stations) {
  const normalizedName = name.trim().toLocaleLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  return stations.findIndex((station) => {
    const normalizedStation = station.toLocaleLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    return normalizedStation.startsWith(normalizedName) || normalizedName.startsWith(normalizedStation);
  });
}

export function isVehiclePresentOnSection(routeSection, sectionIndex, stations) {
  if (!routeSection) return true;

  const [startName, ...endParts] = routeSection.split(' - ');
  if (endParts.length === 0) return true;

  const endName = endParts.join(' - ').replace(/\s*\(.*$/, '').trim();
  const startIndex = findStationIndex(startName, stations);
  const endIndex = findStationIndex(endName, stations);
  if (startIndex < 0 || endIndex < 0 || startIndex >= endIndex) return true;

  return sectionIndex >= startIndex && sectionIndex < endIndex;
}

export function getStopProgress(stops, currentStopSequence, currentStatus, latitude, longitude) {
  if (!Array.isArray(stops) || stops.length === 0) return null;

  const reportedStopIndex = Number.isInteger(currentStopSequence)
    ? stops.findIndex((stop) => stop.sequence === currentStopSequence)
    : -1;
  if (reportedStopIndex >= 0) {
    const isStopped = currentStatus === 1;
    return {
      estimated: false,
      statuses: stops.map((_, index) => {
        if (index < reportedStopIndex) return 'passed';
        if (index === reportedStopIndex) return isStopped ? 'current' : 'next';
        if (isStopped && index === reportedStopIndex + 1) return 'next';
        return 'upcoming';
      }),
    };
  }

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || stops.length < 2) return null;

  let closestSegmentIndex = -1;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < stops.length - 1; index += 1) {
    const start = stops[index];
    const end = stops[index + 1];
    if (
      !Number.isFinite(start.latitude)
      || !Number.isFinite(start.longitude)
      || !Number.isFinite(end.latitude)
      || !Number.isFinite(end.longitude)
    ) continue;

    const scale = Math.cos(((start.latitude + end.latitude + latitude) / 3) * Math.PI / 180);
    const startX = start.longitude * scale;
    const startY = start.latitude;
    const segmentX = (end.longitude - start.longitude) * scale;
    const segmentY = end.latitude - start.latitude;
    const trainX = longitude * scale - startX;
    const trainY = latitude - startY;
    const segmentLengthSquared = segmentX ** 2 + segmentY ** 2;
    if (segmentLengthSquared === 0) continue;

    const progress = Math.max(0, Math.min(1, (trainX * segmentX + trainY * segmentY) / segmentLengthSquared));
    const distance = (trainX - segmentX * progress) ** 2 + (trainY - segmentY * progress) ** 2;
    if (distance < closestDistance) {
      closestDistance = distance;
      closestSegmentIndex = index;
    }
  }

  if (closestSegmentIndex < 0) return null;
  return {
    estimated: true,
    statuses: stops.map((_, index) => {
      if (index <= closestSegmentIndex) return 'passed';
      if (index === closestSegmentIndex + 1) return 'next';
      return 'upcoming';
    }),
  };
}

export function getLocalDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
