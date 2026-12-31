export function normalizeTrainNumber(value) {
  return value.trim().replace(/\s+/g, '').toLocaleUpperCase('en');
}

export function getTrainServiceType(...values) {
  const searchable = values
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en');
  const services = [
    ['EuroCity', /\b(?:euro\s*city|eurocity|ec)\b/],
    ['EuroNight', /\b(?:euro\s*night|euronight|en)\b/],
    ['Railjet', /\b(?:railjet|rj)\b/],
    ['InterRegio', /\binter\s*regio\b|\bir\b/],
    ['InterCity', /\b(?:inter\s*city|intercity|ic)\b/],
    ['InterPici', /\b(?:inter\s*pici|ip)\b/],
    ['Expressz', /\b(?:expressz|expresszvonat|express|ex)\b/],
    ['Gyors', /\b(?:gyors(?:vonat)?|gy)\b/],
    ['Személy', /\b(?:szemely(?:vonat)?|sz)\b/],
    ['Sebes', /\b(?:sebes(?:vonat)?|s)\b/],
    ['VIP', /\bvip\b/],
  ];
  return services.find(([, pattern]) => pattern.test(searchable))?.[0] ?? null;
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

function projectPositionToSegment(start, end, latitude, longitude) {
  if (
    !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || !Number.isFinite(start.latitude)
    || !Number.isFinite(start.longitude)
    || !Number.isFinite(end.latitude)
    || !Number.isFinite(end.longitude)
  ) return null;

  const scale = Math.cos(((start.latitude + end.latitude + latitude) / 3) * Math.PI / 180);
  const startX = start.longitude * scale;
  const startY = start.latitude;
  const segmentX = (end.longitude - start.longitude) * scale;
  const segmentY = end.latitude - start.latitude;
  const trainX = longitude * scale - startX;
  const trainY = latitude - startY;
  const segmentLengthSquared = segmentX ** 2 + segmentY ** 2;
  if (segmentLengthSquared === 0) return null;

  const progress = Math.max(0, Math.min(1, (trainX * segmentX + trainY * segmentY) / segmentLengthSquared));
  const distance = (trainX - segmentX * progress) ** 2 + (trainY - segmentY * progress) ** 2;
  return { progress, distance };
}

export function getStopProgress(stops, currentStopSequence, currentStatus, latitude, longitude) {
  if (!Array.isArray(stops) || stops.length === 0) return null;

  const reportedStopIndex = Number.isInteger(currentStopSequence)
    ? stops.findIndex((stop) => stop.sequence === currentStopSequence)
    : -1;
  if (reportedStopIndex >= 0) {
    const isStopped = currentStatus === 1;
    const segmentIndex = !isStopped && reportedStopIndex > 0 ? reportedStopIndex - 1 : null;
    const segmentProjection = segmentIndex == null
      ? null
      : projectPositionToSegment(stops[segmentIndex], stops[reportedStopIndex], latitude, longitude);
    const segmentProgress = segmentIndex == null ? null : segmentProjection?.progress ?? 0.5;
    return {
      estimated: segmentIndex != null && segmentProjection == null,
      segmentIndex,
      segmentProgress,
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
  let closestProgress = null;
  for (let index = 0; index < stops.length - 1; index += 1) {
    const start = stops[index];
    const end = stops[index + 1];
    const projection = projectPositionToSegment(start, end, latitude, longitude);
    if (projection && projection.distance < closestDistance) {
      closestDistance = projection.distance;
      closestSegmentIndex = index;
      closestProgress = projection.progress;
    }
  }

  if (closestSegmentIndex < 0 || closestProgress == null) return null;
  return {
    estimated: true,
    segmentIndex: closestSegmentIndex,
    segmentProgress: closestProgress,
    statuses: stops.map((_, index) => {
      if (index <= closestSegmentIndex) return 'passed';
      if (index === closestSegmentIndex + 1) return 'next';
      return 'upcoming';
    }),
  };
}

export function formatScheduledStopTime(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,3}):([0-5]\d)(?::[0-5]\d)?$/.exec(value);
  if (!match) return null;

  const hours = Number(match[1]);
  const dayOffset = Math.floor(hours / 24);
  const clockTime = `${String(hours % 24).padStart(2, '0')}:${match[2]}`;
  return dayOffset > 0 ? `${clockTime} (+${dayOffset}d)` : clockTime;
}

export function compareScheduledAndActualTime(scheduledTime, actualTime) {
  const parseMinutes = (value) => {
    if (typeof value !== 'string') return null;
    const match = /^(\d{1,3}):([0-5]\d)(?::[0-5]\d)?$/.exec(value);
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  };
  const scheduledMinutes = parseMinutes(scheduledTime);
  const actualMinutes = parseMinutes(actualTime);
  if (scheduledMinutes == null || actualMinutes == null) return null;

  const alignedActualMinutes = actualMinutes
    + (Math.round((scheduledMinutes - actualMinutes) / (24 * 60)) * 24 * 60);
  return alignedActualMinutes - scheduledMinutes;
}

export function getLocalDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
