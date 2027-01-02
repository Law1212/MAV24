import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { MapContainer, Popup, ZoomControl, useMap } from 'react-leaflet';
import { coachTypes, compositions, trains } from './data.js';
import { getLiveVehiclePresentation, groupVehiclesByPosition } from './compositionUtils.js';
import {
  SelectedRouteOverlay,
  SmoothWheelZoom,
  VectorMapLayer,
} from './MapLayers.jsx';
import {
  compareScheduledAndActualTime,
  findComposition,
  formatScheduledStopTime,
  getCurrentTrainSection,
  getPresentCoaches,
  getStopProgress,
  getTrainServiceType,
  includeSelectedVehicle,
  isVehiclePresentOnSection,
} from './trainUtils.js';

const trainServiceIconSources = {
  EuroCity: '/assets/trainIcons/EuroCity.png',
  EuroNight: '/assets/trainIcons/EuroNight.png',
  InterCity: '/assets/trainIcons/InterCity.png',
  InterRegio: '/assets/trainIcons/InterRe%CC%81gio%CC%81.png',
  Railjet: '/assets/trainIcons/Railjet.png',
  InterPici: '/assets/trainIcons/InterPici.png',
  Expressz: '/assets/trainIcons/Expressz.png',
  Gyors: '/assets/trainIcons/Gyors.png',
  'Személy': '/assets/trainIcons/Szeme%CC%81ly.png',
  Sebes: '/assets/trainIcons/Sebes.png',
  VIP: '/assets/trainIcons/VIP.png',
};
const hoverInfoCache = new Map();

const copy = {
  en: {
    network: 'Hungary rail network',
    liveMapLabel: 'LIVE MAP',
    about: 'About this project',
    searchLabel: 'Search trains',
    searchPlaceholder: 'Train, route or destination',
    noSearchResults: 'No live trains match that search.',
    liveSearchResult: 'LIVE',
    mapLabel: 'LIVE TRAIN POSITIONS',
    feedLoading: 'Connecting to the MÁV live feed…',
    feedUnavailable: 'Live train positions are unavailable. Check the server configuration.',
    feedNotConfigured: 'The MÁV feed key is not configured on the server.',
    feedUpdated: (time) => `Feed updated ${time ?? 'recently'} · refreshes every 15 seconds.`,
    feedStale: (time) => `Live positions temporarily unavailable · showing the last update from ${time ?? 'an unknown time'}.`,
    noLiveVehicles: (time) => `No train positions reported · last feed update ${time ?? 'unavailable'}.`,
    liveDetails: 'LIVE TRAIN',
    liveStatus: 'POSITION REPORTED',
    livePositionStale: 'POSITION TEMPORARILY UNAVAILABLE',
    livePosition: 'LIVE POSITION',
    liveNamePlaceholder: 'Train details unavailable',
    livePlaceholder: 'Not available yet',
    livePlaceholderTitle: 'Trip details coming soon',
    livePlaceholderDescription: 'Additional service and composition details are not available yet.',
    compositionLoading: 'Looking up the planned composition…',
    compositionUnavailable: 'No planned composition is listed for this train and date.',
    compositionLookupFailed: 'The planned composition could not be loaded.',
    compositionKeyMissing: 'The VagonWeb API key is not configured on the server.',
    compositionFormation: (count) => `${count} ${count === 1 ? 'vehicle' : 'vehicles'}`,
    compositionAlternative: 'Alternative',
    compositionLocked: 'Not available to passengers',
    vehicleAvailability: 'Passenger access',
    compositionAttribution: (addedBy) => `Zdroj dat: vagonWEB.cz (${addedBy})`,
    compositionSource: 'Open on VagonWeb',
    compositionAlternatives: (count) => `${count} possible variants`,
    vehiclePosition: (position) => `Position ${position}`,
    vehicleOperator: 'Operator',
    vehicleSeries: 'Series',
    vehicleClassesLabel: 'Classes',
    vehicleClasses: { first: '1st class', second: '2nd class', third: '3rd class' },
    vehicleNotes: 'Vehicle notes',
    noVehiclesListed: 'No vehicles are listed for this formation.',
    formationUpdated: 'Composition updated',
    vehiclePhotos: 'Vehicle photos on VagonWeb',
    vehicleDiagramCredit: 'Exterior diagram: vonatosszeallitas.hu',
    galleryPhotoUnavailable: 'No credited gallery photo found; showing the vehicle illustration.',
    galleryPhotoFailed: (reason) => `Could not load a VagonWeb photo: ${reason}. Showing the vehicle illustration.`,
    vagonwebFeatures: {
      air_conditioning: 'Air conditioning',
      bicycles: 'Bicycle space',
      bicycles_limited: 'Limited bicycle space',
      low_floor: 'Low floor',
      wheelchair_low_floor: 'Accessible low floor',
      wheelchair_space: 'Wheelchair space',
      wheelchair_lift: 'Wheelchair lift',
      wheelchair_ramp: 'Wheelchair ramp',
      compartments: 'Compartments',
      open_saloon: 'Open saloon',
      sleeping_car: 'Sleeping car',
      couchette_car: 'Couchette car',
      restaurant: 'Restaurant',
      bistro: 'Bistro',
      bar: 'Bar',
      vending_machine: 'Vending machine',
      play_area: 'Play area',
      family_seats: 'Family seating',
      prams: 'Pram space',
      luggage: 'Luggage space',
    },
    stationLoading: 'Loading stations from the MÁV timetable…',
    stationUnavailable: 'Station list is not available for this trip.',
    stationSource: 'Scheduled stops from the MÁV GTFS timetable.',
    stationSourceStale: 'Showing stops from the last cached MÁV GTFS timetable.',
    stationRouteNote: 'MÁV actuals when available · GTFS schedule otherwise.',
    mobileDataAvailable: 'MÁV live stop data matched this train.',
    mobileDataNoMatch: 'Live stop data did not match; showing the timetable.',
    mobileDataUnavailable: 'Live stop data unavailable; showing the timetable.',
    stopArrival: 'Arrivals',
    stopDeparture: 'Departures',
    resizeSidebar: 'Resize sidebar',
    scheduledPlatform: 'Scheduled platform',
    livePlatform: 'Live platform',
    backToMap: 'Back',
    serviceDate: 'Line start date',
    actualTime: 'Actual',
    stopOnTime: 'On time',
    stopMinutesEarly: (minutes) => `${minutes} min early`,
    stopMinutesLate: (minutes) => `${minutes} min late`,
    progressEstimated: 'Progress estimated from the live position.',
    stopPassed: 'PASSED',
    stopCurrent: 'CURRENT',
    stopNext: 'NEXT',
    stopUpcoming: 'UPCOMING',
    trainBetweenStops: (from, to) => `Train between ${from} and ${to}`,
    livePositionNote: (time) => `Reported ${time ?? 'time unavailable'} · coordinates from the live feed`,
    livePositionStaleNote: (time) => `Last reported ${time ?? 'time unavailable'} · keeping the selected train open`,
    vehicleRoute: 'Route',
    vehicleTrip: 'Trip',
    positionReported: 'Position reported',
    positionTimeUnavailable: 'Report time unavailable',
    hoverNextStop: 'Next stop',
    hoverVehicleId: 'Vehicle ID',
    hoverVehicleType: 'Vehicle type',
    hoverSpeed: 'Speed',
    hoverRouteUnavailable: 'Route details are unavailable.',
    hoverDetailsUnavailable: 'Some live details are unavailable.',
    hoverDelay: (minutes) => (
      minutes > 0
        ? `+${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
        : minutes < 0
          ? `${Math.abs(minutes)} ${Math.abs(minutes) === 1 ? 'minute' : 'minutes'} early`
          : 'On time'
    ),
    serviceOperatedBy: 'Service operated by',
    serviceOperator: 'MÁV Személyszállítási Zrt.',
    secondsAgo: (seconds) => `${seconds} seconds ago`,
    minutesAgo: (minutes) => `${minutes} minutes ago`,
    hoursAgo: (hours) => `${hours} hours ago`,
    mapAria: 'Train map',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    details: 'SCHEDULED SERVICE',
    scheduleOnly: 'NO LIVE DATA',
    closeDetails: 'Close train details',
    lineup: 'TRAIN FORMATION',
    scrollLineupLeft: 'Scroll train formation left',
    scrollLineupRight: 'Scroll train formation right',
    scheduledPosition: 'SCHEDULED POSITION',
    atStation: (station) => `At ${station}`,
    betweenStations: (from, to) => `Between ${from} and ${to}`,
    positionUnavailable: 'Scheduled position unavailable',
    positionNote: 'Timetable estimate only · no live location data',
    locomotive: 'Locomotive',
    from: 'FROM',
    to: 'TO',
    routeStations: 'STATIONS ALONG THE ROUTE',
    routeNote: 'Listed route points are indicative; check the official timetable before travel.',
    vagonwebSource: 'VagonWeb 2027 reference',
    stops: (count) => `${count} stops`,
    representativePhoto: 'REPRESENTATIVE PHOTO',
    composition: 'PLANNED COMPOSITION',
    coachOrder: 'Listed in running order',
    fullDetails: 'Vehicle details',
    coachNumber: 'Coach number',
    coachType: 'Vehicle type',
    routeSection: 'Route section',
    connection: 'Connection',
    vagonwebRating: 'VagonWeb rating',
    viewComposition: 'Full VagonWeb composition',
    planned: 'scheduled example',
    carriages: (count) => `${count} ${count === 1 ? 'carriage' : 'carriages'}`,
    seats: 'seats',
    features: {
      airConditioning: 'Air conditioning',
      wifi: 'Wi-Fi',
      powerSocket: '230 V socket',
      usb: 'USB socket',
      vacuumToilet: 'Vacuum toilet',
      wheelchairLift: 'Wheelchair lift',
      bikeSpace8: '8 bike spaces',
      bikeSpace6: '6 bike spaces',
      bikeSpace16: '16 bike spaces',
      bikeSpace2: '2 bike spaces',
      surveillance: 'Interior video surveillance',
    },
    noCoaches: 'No coaches are listed as present for this service.',
    disclaimer: 'Planned composition. The actual train may differ.',
    noComposition: 'No composition available',
    noCompositionDescription: 'There’s no planned carriage data for this train and date.',
    coachTypes: {
      beelm: ['SŽ Beelm', '2nd class'],
      bmz: ['START Bmz 2191.3', '2nd class'],
      amz: ['START Amz 1991.3', '1st class'],
      bbdpmz: ['START Bbdpmz 8491.41', '2nd class'],
      apeer: ['ZSSK Apeer', '1st class'],
      bpeer: ['ZSSK Bpeer 2970 U', '2nd class'],
      zsskBmz: ['ZSSK Bmz', '2nd class'],
      bpee: ['START Bpee 2044', '2nd class'],
      bdmpee: ['START Bdmpee', '2nd class'],
      bpmee: ['START Bpmee 2076', '2nd class'],
    },
    language: 'Language',
    switchLanguage: 'Switch language',
    documentTitle: 'Hungarian train compositions',
    metaDescription: 'Explore Hungarian trains and their planned carriage compositions.',
    locale: 'en',
  },
  hu: {
    network: 'Magyarország vasúti hálózata',
    liveMapLabel: 'ÉLŐ TÉRKÉP',
    about: 'A projektről',
    searchLabel: 'Vonatok keresése',
    searchPlaceholder: 'Vonat, útvonal vagy célállomás',
    noSearchResults: 'Nincs ilyen élő vonat.',
    liveSearchResult: 'ÉLŐ',
    mapLabel: 'ÉLŐ VONATPOZÍCIÓK',
    feedLoading: 'Kapcsolódás a MÁV élő adatfolyamához…',
    feedUnavailable: 'Az élő vonatpozíciók nem érhetők el. Ellenőrizd a szerver beállításait.',
    feedNotConfigured: 'A MÁV-adatfolyam kulcsa nincs beállítva a szerveren.',
    feedUpdated: (time) => `Adatfrissítés: ${time ?? 'nemrég'} · frissítés 15 másodpercenként.`,
    feedStale: (time) => `Az élő pozíciók átmenetileg nem érhetők el · az utolsó adat: ${time ?? 'ismeretlen időpont'}.`,
    noLiveVehicles: (time) => `Nincs jelentett vonatpozíció · utolsó adatfrissítés: ${time ?? 'nem érhető el'}.`,
    liveDetails: 'ÉLŐ VONAT',
    liveStatus: 'JELENTETT POZÍCIÓ',
    livePositionStale: 'A POZÍCIÓ ÁTMENETILEG NEM ÉRHETŐ EL',
    livePosition: 'ÉLŐ POZÍCIÓ',
    liveNamePlaceholder: 'A vonat adatai nem érhetők el',
    livePlaceholder: 'Egyelőre nem érhető el',
    livePlaceholderTitle: 'A járat további adatai később érkeznek',
    livePlaceholderDescription: 'A járat- és kocsisorrend-adatok egyelőre nem érhetők el.',
    compositionLoading: 'A tervezett kocsisorrend betöltése…',
    compositionUnavailable: 'Ehhez a vonathoz és dátumhoz nincs kocsisorrend megadva.',
    compositionLookupFailed: 'A tervezett kocsisorrendet nem sikerült betölteni.',
    compositionKeyMissing: 'A VagonWeb API-kulcs nincs beállítva a szerveren.',
    compositionFormation: (count) => `${count} jármű`,
    compositionAlternative: 'Alternatíva',
    compositionLocked: 'Utasok számára nem elérhető',
    vehicleAvailability: 'Utasforgalom',
    compositionAttribution: (addedBy) => `Zdroj dat: vagonWEB.cz (${addedBy})`,
    compositionSource: 'Megnyitás a VagonWeben',
    compositionAlternatives: (count) => `${count} lehetséges változat`,
    vehiclePosition: (position) => `${position}. hely`,
    vehicleOperator: 'Üzemeltető',
    vehicleSeries: 'Sorozat',
    vehicleClassesLabel: 'Osztályok',
    vehicleClasses: { first: '1. osztály', second: '2. osztály', third: '3. osztály' },
    vehicleNotes: 'Jármű megjegyzések',
    noVehiclesListed: 'Ehhez az összeállításhoz nincs jármű megadva.',
    formationUpdated: 'Összeállítás frissítve',
    vehiclePhotos: 'Járműfotók a VagonWeben',
    vehicleDiagramCredit: 'Külső járműábra: vonatosszeallitas.hu',
    galleryPhotoUnavailable: 'Nem található szerzővel megjelölt fotó; a jármű ábrája látható.',
    galleryPhotoFailed: (reason) => `A VagonWeb-fotó nem tölthető be: ${reason}. A jármű ábrája látható.`,
    vagonwebFeatures: {
      air_conditioning: 'Légkondicionáló',
      bicycles: 'Kerékpárhely',
      bicycles_limited: 'Korlátozott kerékpárhely',
      low_floor: 'Alacsonypadlós',
      wheelchair_low_floor: 'Kerekesszékkel használható alacsonypadló',
      wheelchair_space: 'Kerekesszékes hely',
      wheelchair_lift: 'Kerekesszék-emelő',
      wheelchair_ramp: 'Kerekesszék-rámpa',
      compartments: 'Fülkés elrendezés',
      open_saloon: 'Légterű elrendezés',
      sleeping_car: 'Hálókocsi',
      couchette_car: 'Fekvőhelyes kocsi',
      restaurant: 'Étterem',
      bistro: 'Bisztró',
      bar: 'Bár',
      vending_machine: 'Italautomata',
      play_area: 'Játszósarok',
      family_seats: 'Családi ülőhelyek',
      prams: 'Babakocsihely',
      luggage: 'Csomagtér',
    },
    stationLoading: 'Állomások betöltése a MÁV menetrendjéből…',
    stationUnavailable: 'Ehhez a járathoz nem érhető el állomáslista.',
    stationSource: 'Tervezett megállók a MÁV GTFS-menetrendből.',
    stationSourceStale: 'A MÁV GTFS-menetrend utolsó gyorsítótárazott adatai láthatók.',
    stationRouteNote: 'Tényadatok, ha elérhetők · egyébként GTFS-menetrend.',
    mobileDataAvailable: 'A MÁV élő megállóadatai ehhez a vonathoz tartoznak.',
    mobileDataNoMatch: 'Az élő adatok nem egyeztek; a menetrend látható.',
    mobileDataUnavailable: 'Az élő adatok nem érhetők el; a menetrend látható.',
    stopArrival: 'Érkezés',
    stopDeparture: 'Indulás',
    resizeSidebar: 'Oldalsáv átméretezése',
    scheduledPlatform: 'Menetrend szerinti vágány',
    livePlatform: 'Élő vágányadat',
    backToMap: 'Vissza',
    serviceDate: 'Menet kezdőnapja',
    actualTime: 'Tény',
    stopOnTime: 'Menetrend szerint',
    stopMinutesEarly: (minutes) => `${minutes} perc korábban`,
    stopMinutesLate: (minutes) => `${minutes} perc késés`,
    progressEstimated: 'A haladás az élő pozíció alapján becsült.',
    stopPassed: 'ELHAGYTA',
    stopCurrent: 'ITT ÁLL',
    stopNext: 'KÖVETKEZŐ',
    stopUpcoming: 'KÉSŐBBI',
    trainBetweenStops: (from, to) => `A vonat ${from} és ${to} között közlekedik`,
    livePositionNote: (time) => `Jelentve: ${time ?? 'az idő nem érhető el'} · élő koordináták`,
    livePositionStaleNote: (time) => `Utolsó jelentés: ${time ?? 'az idő nem érhető el'} · a kijelölt vonat adatai megmaradnak`,
    vehicleRoute: 'Viszonylat',
    vehicleTrip: 'Járat',
    positionReported: 'Pozíció ideje',
    positionTimeUnavailable: 'A jelentés ideje nem érhető el',
    hoverNextStop: 'Következő megálló',
    hoverVehicleId: 'Járműazonosító',
    hoverVehicleType: 'Járműtípus',
    hoverSpeed: 'Sebesség',
    hoverRouteUnavailable: 'Az útvonaladatok nem érhetők el.',
    hoverDetailsUnavailable: 'Néhány élő adat nem érhető el.',
    hoverDelay: (minutes) => (
      minutes > 0
        ? `+${minutes} perc késés`
        : minutes < 0
          ? `${Math.abs(minutes)} perc korábban`
          : 'Menetrend szerint'
    ),
    serviceOperatedBy: 'Üzemeltető:',
    serviceOperator: 'MÁV Személyszállítási Zrt.',
    secondsAgo: (seconds) => `${seconds} másodperce`,
    minutesAgo: (minutes) => `${minutes} perce`,
    hoursAgo: (hours) => `${hours} órája`,
    mapAria: 'Vonattérkép',
    zoomIn: 'Nagyítás',
    zoomOut: 'Kicsinyítés',
    details: 'MENETRENDI JÁRAT',
    scheduleOnly: 'NINCS ÉLŐ ADAT',
    closeDetails: 'Vonatrészletek bezárása',
    lineup: 'VONATÖSSZEÁLLÍTÁS',
    scrollLineupLeft: 'Vonatösszeállítás görgetése balra',
    scrollLineupRight: 'Vonatösszeállítás görgetése jobbra',
    scheduledPosition: 'MENETREND SZERINTI HELYZET',
    atStation: (station) => `${station} állomáson`,
    betweenStations: (from, to) => `${from} és ${to} között`,
    positionUnavailable: 'A menetrendi helyzet nem érhető el',
    positionNote: 'Menetrendi becslés · nincs élő helyadat',
    locomotive: 'Mozdony',
    from: 'INDULÁS',
    to: 'ÉRKEZÉS',
    routeStations: 'ÚTVONAL ÁLLOMÁSAI',
    routeNote: 'A felsorolt útvonal tájékoztató jellegű; utazás előtt ellenőrizd a hivatalos menetrendet.',
    vagonwebSource: 'VagonWeb 2027 adatlap',
    stops: (count) => `${count} megálló`,
    representativePhoto: 'A TÍPUS FOTÓJA',
    composition: 'TERVEZETT KOCSISORREND',
    coachOrder: 'Felsorolás sorrendben',
    fullDetails: 'Jármű adatai',
    coachNumber: 'Kocsi száma',
    coachType: 'Járműtípus',
    routeSection: 'Útvonalszakasz',
    connection: 'Csatlakozó járat',
    vagonwebRating: 'VagonWeb értékelés',
    viewComposition: 'Teljes VagonWeb összeállítás',
    planned: 'menetrendi minta',
    carriages: (count) => `${count} ${count === 1 ? 'kocsi' : 'kocsi'}`,
    seats: 'ülőhely',
    features: {
      airConditioning: 'Légkondicionáló',
      wifi: 'Wi-Fi',
      powerSocket: '230 V csatlakozó',
      usb: 'USB-csatlakozó',
      vacuumToilet: 'Vákuum-WC',
      wheelchairLift: 'Kerekesszék-emelő',
      bikeSpace8: '8 kerékpárhely',
      bikeSpace6: '6 kerékpárhely',
      bikeSpace16: '16 kerékpárhely',
      bikeSpace2: '2 kerékpárhely',
      surveillance: 'Fedélzeti kamerarendszer',
    },
    noCoaches: 'Ehhez a járathoz nincs jelenlévő kocsi megadva.',
    disclaimer: 'Tervezett kocsisorrend. A tényleges összeállítás eltérhet.',
    noComposition: 'Nincs elérhető kocsisorrend',
    noCompositionDescription: 'Ehhez a vonathoz és dátumhoz nincs tervezett kocsiadat.',
    coachTypes: {
      beelm: ['SŽ Beelm', '2. osztály'],
      bmz: ['START Bmz 2191.3', '2. osztály'],
      amz: ['START Amz 1991.3', '1. osztály'],
      bbdpmz: ['START Bbdpmz 8491.41', '2. osztály'],
      apeer: ['ZSSK Apeer', '1. osztály'],
      bpeer: ['ZSSK Bpeer 2970 U', '2. osztály'],
      zsskBmz: ['ZSSK Bmz', '2. osztály'],
      bpee: ['START Bpee 2044', '2. osztály'],
      bdmpee: ['START Bdmpee', '2. osztály'],
      bpmee: ['START Bpmee 2076', '2. osztály'],
    },
    language: 'Nyelv',
    switchLanguage: 'Nyelvváltás',
    documentTitle: 'Magyar vonatok és kocsisorrendek',
    metaDescription: 'Magyarországi vonatok és tervezett kocsisorrendjeik térképen.',
    locale: 'hu',
  },
};

function StopTimeValue({ scheduledTime, actualTime, label, text }) {
  const scheduled = formatScheduledStopTime(scheduledTime);
  const actual = formatScheduledStopTime(actualTime);
  const difference = compareScheduledAndActualTime(scheduledTime, actualTime);
  const actualStatus = difference == null ? 'actual'
    : difference < 0 ? 'early'
      : difference > 0 ? 'late'
        : 'on-time';
  const statusDescription = difference == null ? ''
    : difference < 0 ? text.stopMinutesEarly(Math.abs(difference))
      : difference > 0 ? text.stopMinutesLate(difference)
        : text.stopOnTime;

  return (
    <div
      className="station-time-value"
      title={[
        scheduled && `${label}: ${scheduled}`,
        actual && `${text.actualTime}: ${actual}`,
        statusDescription,
      ].filter(Boolean).join(' · ')}
    >
      {scheduled && actual && difference !== 0 && (
        <span className="station-time-planned is-superseded">
          {scheduled}
        </span>
      )}
      {actual ? (
        <span className={`station-time-actual is-${actualStatus}`}>{actual}</span>
      ) : (
        <span className="station-time-planned">{scheduled}</span>
      )}
    </div>
  );
}

function TrainServiceIcon({ identifiers, reportedServiceType }) {
  const serviceType = reportedServiceType
    ? getTrainServiceType(reportedServiceType)
    : getTrainServiceType(...identifiers);
  const source = trainServiceIconSources[serviceType];
  return source ? <img className="train-service-icon" src={source} alt={serviceType} /> : null;
}

function LiveTrainPanel({
  vehicle,
  serviceType,
  stops,
  stationStatus,
  liveDataStatus,
  compositionData,
  compositionStatus,
  text,
  detailCardRef,
  onClose,
}) {
  const routeSummary = stops.length > 1
    ? `${stops[0].name} – ${stops.at(-1).name}`
    : null;
  const stopProgress = getStopProgress(
    stops,
    vehicle.currentStopSequence,
    vehicle.currentStatus,
    vehicle.latitude,
    vehicle.longitude,
  );

  return (
    <article className="detail-card" ref={detailCardRef}>
      <div className="detail-topline">
        <button
          className="back-to-map"
          type="button"
          aria-label={text.closeDetails}
          onClick={onClose}
        >
          <span aria-hidden="true">←</span>{text.backToMap}
        </button>
        <div className="detail-actions">
          <span className={`running-status${vehicle.positionStale ? ' delayed' : ''}`}>
            <i />{vehicle.positionStale ? text.livePositionStale : text.liveStatus}
          </span>
        </div>
      </div>
      <div className="service-heading">
        <div className="service-identity">
          <TrainServiceIcon
            identifiers={[vehicle.routeId, vehicle.label]}
            reportedServiceType={serviceType}
          />
          <div className="service-identity-copy">
            {vehicle.routeId && <div className="service-number">{vehicle.routeId}</div>}
            <h2>{vehicle.label || text.liveNamePlaceholder}</h2>
            {routeSummary && <p className="service-route-summary">({routeSummary})</p>}
          </div>
        </div>
        <div className="service-period">
          <span>{text.serviceDate}</span>
          <strong>{getVagonWebDate(vehicle.reportedAt)}</strong>
        </div>
      </div>
      {compositionStatus === 'ready' && compositionData?.trains?.length > 0 && (
        <div className="live-composition-lineups">
          {compositionData.trains.map((train, trainIndex) => (
            (train.formations ?? []).map((formation, formationIndex) => (
              <LiveFormationLineup
                key={`${train.url}-${formation.updated ?? ''}-${formation.section ?? ''}-${trainIndex}-${formationIndex}`}
                formation={formation}
                trainName={getCompositionTrainName(train, vehicle.label)}
                text={text}
              />
            ))
          ))}
        </div>
      )}
      <div className="route-stations live-route-stations">
        <div className="route-stations-heading">
          <span>{text.stopArrival}</span>
          <span aria-hidden="true" />
          <span>{text.stopDeparture}</span>
          <small>{text.stops(stops.length)}</small>
          <span aria-hidden="true" />
        </div>
        {stationStatus === 'loading' ? (
          <p className="route-note">{text.stationLoading}</p>
        ) : stops.length > 0 ? (
          <ol>
            {stops.map((stop, index) => {
              const status = stopProgress?.statuses[index];
              const hasBetweenPosition = stopProgress?.segmentIndex === index
                && Number.isFinite(stopProgress.segmentProgress);
              const stationClassName = [
                status && `is-${status}`,
                hasBetweenPosition && 'has-train-between',
              ].filter(Boolean).join(' ');
              const statusLabel = status === 'passed' ? text.stopPassed
                : status === 'current' ? text.stopCurrent
                  : status === 'next' ? text.stopNext
                    : status === 'upcoming' ? text.stopUpcoming
                      : null;
              return (
                <li key={`${stop.name}-${index}`} className={stationClassName || undefined}>
                  <div
                    className="station-time-arrival"
                    aria-hidden={
                      !stop.arrivalTime && !stop.actualArrivalTime
                    }
                  >
                    <StopTimeValue
                      scheduledTime={stop.arrivalTime}
                      actualTime={stop.actualArrivalTime}
                      label={text.stopArrival}
                      text={text}
                    />
                  </div>
                  <span className={`station-marker${status ? ` is-${status}` : ''}`} aria-hidden="true">
                    {status === 'current' && (
                      <svg viewBox="0 0 24 24">
                        <path d="M7 3h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-1l2 3h-2l-2-3h-4l-2 3H6l2-3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm0 2v7h10V5H7Zm0 9a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm10 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" />
                      </svg>
                    )}
                  </span>
                  {hasBetweenPosition && (
                    <span
                      className="train-between-marker"
                      style={{ top: `${50 + (stopProgress.segmentProgress * 100)}%` }}
                      role="img"
                      aria-label={text.trainBetweenStops(stop.name, stops[index + 1].name)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M7 3h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-1l2 3h-2l-2-3h-4l-2 3H6l2-3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm0 2v7h10V5H7Zm0 9a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm10 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" />
                      </svg>
                    </span>
                  )}
                  <div
                    className="station-time-departure"
                    aria-hidden={
                      !stop.departureTime && !stop.actualDepartureTime
                    }
                  >
                    <StopTimeValue
                      scheduledTime={stop.departureTime}
                      actualTime={stop.actualDepartureTime}
                      label={text.stopDeparture}
                      text={text}
                    />
                  </div>
                  <div className="station-copy">
                    <strong>{stop.name}</strong>
                    {statusLabel && <small className={`stop-progress sr-only is-${status}`}>{statusLabel}</small>}
                  </div>
                  {(stop.liveDeparturePlatform || stop.liveArrivalPlatform || stop.platform) && (
                    <span
                      className="station-platform"
                      aria-label={`${stop.liveDeparturePlatform || stop.liveArrivalPlatform ? text.livePlatform : text.scheduledPlatform}: ${stop.liveDeparturePlatform || stop.liveArrivalPlatform || stop.platform}`}
                    >
                      {stop.liveDeparturePlatform || stop.liveArrivalPlatform || stop.platform}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="route-note">{text.stationUnavailable}</p>
        )}
        {stops.length > 0 && (
          <p className="route-note">
            {liveDataStatus === 'available'
              ? text.mobileDataAvailable
              : liveDataStatus === 'no_match' ? text.mobileDataNoMatch : text.mobileDataUnavailable}
            {' · '}{stopProgress?.estimated && text.progressEstimated}
            {stationStatus === 'stale' && ` · ${text.stationSourceStale}`}
          </p>
        )}
      </div>

      <div className="composition-heading">
        <div>
          <div className="detail-kicker">{text.composition}</div>
          <span className="composition-subtitle">{vehicle.label || text.liveNamePlaceholder}</span>
        </div>
      </div>
      {compositionStatus === 'ready' && compositionData?.trains?.length > 0 ? (
        <div className="vagonweb-compositions">
          {compositionData.trains.map((train, trainIndex) => {
            const trainName = getCompositionTrainName(train, vehicle.label);
            return (
              <section className="vagonweb-train" key={`${train.url}-${trainIndex}`}>
                <div className="vagonweb-train-heading">
                  <strong>{trainName || vehicle.label || text.liveNamePlaceholder}</strong>
                  {(train.origin || train.destination) && (
                    <span>{[train.origin, train.destination].filter(Boolean).join(' – ')}</span>
                  )}
                </div>
                {(train.formations ?? []).map((formation, formationIndex) => (
                  <LiveFormationDetails
                    key={`${formation.updated ?? ''}-${formation.section ?? ''}-${formationIndex}`}
                    train={train}
                    trainName={trainName}
                    formation={formation}
                    text={text}
                  />
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="no-composition">
          <span className="no-composition-icon">⌁</span>
          <strong>
            {compositionStatus === 'loading' ? text.compositionLoading
              : compositionStatus === 'notConfigured' ? text.compositionKeyMissing
                : compositionStatus === 'error' ? text.compositionLookupFailed
                  : text.noComposition}
          </strong>
          {compositionStatus !== 'loading' && (
            <span>{compositionStatus === 'ready' || compositionStatus === 'empty'
              ? text.compositionUnavailable
              : text.livePlaceholderDescription}</span>
          )}
        </div>
      )}
    </article>
  );
}

function MapResizeHandler() {
  const map = useMap();

  useEffect(() => {
    let frameId;
    const container = map.getContainer();
    const resizeObserver = new ResizeObserver(() => {
      if (frameId !== undefined) window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    });
    resizeObserver.observe(container);
    const timeoutId = window.setTimeout(() => map.invalidateSize({ pan: false }), 250);
    return () => {
      resizeObserver.disconnect();
      window.clearTimeout(timeoutId);
      if (frameId !== undefined) window.cancelAnimationFrame(frameId);
    };
  }, [map]);

  return null;
}

const featureIcons = {
  airConditioning: '/assets/vagonweb/icons/air-conditioning.svg',
  wifi: '/assets/vagonweb/icons/wifi.svg',
  powerSocket: '/assets/vagonweb/icons/power-socket.svg',
  usb: '/assets/vagonweb/icons/usb.svg',
  vacuumToilet: '/assets/vagonweb/icons/vacuum-toilet.svg',
  wheelchairLift: '/assets/vagonweb/icons/wheelchair-lift.svg',
  bikeSpace8: '/assets/vagonweb/icons/bike.svg',
  bikeSpace6: '/assets/vagonweb/icons/bike.svg',
  bikeSpace16: '/assets/vagonweb/icons/bike.svg',
  bikeSpace2: '/assets/vagonweb/icons/bike.svg',
  surveillance: '/assets/vagonweb/icons/surveillance.svg',
};

const vagonwebFeatureIcons = {
  air_conditioning: featureIcons.airConditioning,
  bicycles: featureIcons.bikeSpace8,
  bicycles_limited: featureIcons.bikeSpace8,
  wheelchair_lift: featureIcons.wheelchairLift,
  wheelchair_space: featureIcons.wheelchairLift,
};

function getCompositionTrainName(train, liveLabel) {
  const trainNumber = liveLabel?.match(/\b\d{1,6}\b/)?.[0];
  const designation = train.designations?.find((item) => item.number === trainNumber)
    ?? train.designations?.[0];
  return [
    designation?.category,
    designation?.number,
    designation?.name,
  ].filter(Boolean).join(' ') || liveLabel || '';
}

function getLiveVehicleTitle(vehicle, presentation, text) {
  const knownType = presentation.typeKey ? text.coachTypes[presentation.typeKey]?.[0] : null;
  if (knownType) return knownType;
  return [
    presentation.kind === 'locomotive' ? vehicle.operator : null,
    vehicle.type,
    vehicle.code,
    vehicle.series,
  ].filter(Boolean).join(' ') || text.liveNamePlaceholder;
}

function getHoverTrainNumber(vehicle) {
  return `${vehicle.routeId ?? ''} ${vehicle.label ?? ''}`.match(/\b\d{1,6}\b/)?.[0] ?? null;
}

function getCachedHoverData(key, url, cacheDuration) {
  const cached = hoverInfoCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const entry = { expiresAt: Date.now() + cacheDuration, promise: null };
  entry.promise = fetch(url).then(async (response) => {
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? `Hover lookup failed with HTTP ${response.status}.`);
    return payload;
  });
  hoverInfoCache.set(key, entry);
  if (hoverInfoCache.size > 128) {
    hoverInfoCache.delete(hoverInfoCache.keys().next().value);
  }
  entry.promise.catch(() => {
    if (hoverInfoCache.get(key) === entry) hoverInfoCache.delete(key);
  });
  return entry.promise;
}

function getHoverDelay(stops, vehicle) {
  if (stops.length === 0) return null;
  const progress = getStopProgress(
    stops,
    vehicle.currentStopSequence,
    vehicle.currentStatus,
    vehicle.latitude,
    vehicle.longitude,
  );
  const nextIndex = progress?.statuses.indexOf('next') ?? -1;
  const previousStops = stops.slice(0, nextIndex >= 0 ? nextIndex + 1 : stops.length).reverse();
  const candidates = [
    ...(nextIndex >= 0 ? [stops[nextIndex]] : []),
    ...previousStops,
  ];

  for (const stop of candidates) {
    const arrivalDelay = compareScheduledAndActualTime(stop.arrivalTime, stop.actualArrivalTime);
    if (arrivalDelay !== null) return arrivalDelay;
    const departureDelay = compareScheduledAndActualTime(stop.departureTime, stop.actualDepartureTime);
    if (departureDelay !== null) return departureDelay;
  }
  return null;
}

function getHoverLocomotive(composition, text) {
  const vehicles = (composition?.trains ?? [])
    .flatMap((train) => train.formations ?? [])
    .flatMap((formation) => formation.vehicles ?? []);
  const locomotive = vehicles.find((vehicle) => getLiveVehiclePresentation(vehicle).kind === 'locomotive');
  if (!locomotive) return null;
  return getLiveVehicleTitle(locomotive, getLiveVehiclePresentation(locomotive), text);
}

function LivePositionAge({ timestamp, text }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  const reportedAt = timestamp ? Date.parse(timestamp) : Number.NaN;
  if (!Number.isFinite(reportedAt)) return <>{text.positionTimeUnavailable}</>;
  const ageSeconds = Math.max(0, Math.floor((now - reportedAt) / 1000));
  if (ageSeconds < 60) return <>{text.secondsAgo(ageSeconds)}</>;
  if (ageSeconds < 3600) return <>{text.minutesAgo(Math.floor(ageSeconds / 60))}</>;
  return <>{text.hoursAgo(Math.floor(ageSeconds / 3600))}</>;
}

function getHoverPopupLayout(map, position) {
  const point = map.latLngToContainerPoint([position.latitude, position.longitude]);
  const size = map.getSize();
  const cardWidth = window.matchMedia('(max-width: 760px)').matches ? 280 : 320;
  const cardHeight = 320;
  const padding = 16;
  const canCenterHorizontally = (
    point.x >= cardWidth / 2 + padding
    && size.x - point.x >= cardWidth / 2 + padding
  );
  const fitsAbove = point.y >= cardHeight + padding + 18;
  const fitsBelow = size.y - point.y >= cardHeight + padding * 2;
  const fitsRight = size.x - point.x >= cardWidth + padding * 2;
  const fitsLeft = point.x >= cardWidth + padding * 2;

  let placement = 'top';
  if (!fitsAbove && fitsBelow) {
    placement = 'bottom';
  } else if (!fitsBelow && fitsAbove) {
    placement = 'top';
  } else if (fitsAbove && canCenterHorizontally) {
    placement = 'top';
  } else if (!canCenterHorizontally && fitsRight) {
    placement = 'right';
  } else if (!canCenterHorizontally && fitsLeft) {
    placement = 'left';
  } else if (fitsBelow) {
    placement = 'bottom';
  } else if (fitsAbove) {
    placement = 'top';
  } else if (size.x - point.x >= point.x) {
    placement = 'right';
  } else {
    placement = 'left';
  }

  const maxLeft = Math.max(padding, size.x - cardWidth - padding);
  const desiredLeft = Math.min(
    Math.max(point.x - (cardWidth / 2), padding),
    maxLeft,
  );
  const baseTop = point.y - cardHeight - 7;
  let xOffset = desiredLeft - (point.x - (cardWidth / 2));
  let yOffset = -8;
  let arrowX = Math.min(
    Math.max(point.x - desiredLeft, 12),
    cardWidth - 12,
  );
  let arrowY = cardHeight / 2;

  if (placement === 'bottom') {
    yOffset = cardHeight + 25;
  } else if (placement === 'right' || placement === 'left') {
    const desiredTop = Math.min(
      Math.max(point.y - (cardHeight / 2), padding),
      Math.max(padding, size.y - cardHeight - padding),
    );
    const desiredSideLeft = placement === 'right'
      ? point.x + padding
      : point.x - cardWidth - padding;
    xOffset = desiredSideLeft - (point.x - (cardWidth / 2));
    yOffset = desiredTop - baseTop;
    arrowY = Math.min(Math.max(point.y - desiredTop, 12), cardHeight - 12);
  } else if (xOffset !== 0) {
    yOffset = -11;
  }

  return { placement, xOffset, yOffset, arrowX, arrowY };
}

function LiveTrainHoverPopup({ vehicle, position, details, detailsKey, text }) {
  const map = useMap();
  const [layout, setLayout] = useState({
    placement: 'top',
    xOffset: 0,
    yOffset: -8,
    arrowX: 160,
    arrowY: 160,
  });
  const cardRef = useRef(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const setCardElement = useCallback((element) => {
    cardRef.current = element;
    const popupElement = element?.closest('.leaflet-popup');
    if (popupElement) {
      popupElement.style.translate = `${layoutRef.current.xOffset}px ${layoutRef.current.yOffset}px`;
    }
  }, []);

  useLayoutEffect(() => {
    if (!vehicle || !position) return undefined;
    const updateLayout = () => {
      const nextLayout = getHoverPopupLayout(map, position);
      setLayout((current) => (
        current.placement === nextLayout.placement
        && current.xOffset === nextLayout.xOffset
        && current.yOffset === nextLayout.yOffset
        && current.arrowX === nextLayout.arrowX
        && current.arrowY === nextLayout.arrowY
          ? current
          : nextLayout
      ));
    };
    updateLayout();
    map.on('move zoom resize', updateLayout);
    return () => map.off('move zoom resize', updateLayout);
  }, [map, position?.latitude, position?.longitude, vehicle?.id]);

  useLayoutEffect(() => {
    setCardElement(cardRef.current);
  }, [layout, setCardElement]);

  if (!vehicle || !position) return null;
  const currentDetails = details?.key === detailsKey ? details : null;
  const stops = currentDetails?.stations?.stops ?? [];
  const progress = getStopProgress(
    stops,
    vehicle.currentStopSequence,
    vehicle.currentStatus,
    vehicle.latitude,
    vehicle.longitude,
  );
  const nextStopIndex = progress?.statuses.indexOf('next') ?? -1;
  const nextStop = nextStopIndex >= 0 ? stops[nextStopIndex] : null;
  const delay = getHoverDelay(stops, vehicle);
  const locomotive = getHoverLocomotive(currentDetails?.composition, text);
  const vehicleId = vehicle.vehicleId || vehicle.id;
  const speedKph = Number.isFinite(vehicle.speed) && vehicle.speed >= 0
    ? Math.round(vehicle.speed * 3.6)
    : null;
  const canLookupRoute = Boolean(
    vehicle.tripId || /^\d{3,6}$/.test(getHoverTrainNumber(vehicle) ?? ''),
  );
  const routeLookupPending = (
    canLookupRoute && (!currentDetails || currentDetails.status === 'loading')
  );
  const routeUnavailable = currentDetails?.status === 'ready' && stops.length === 0;
  const compositionLookupPending = (
    /^\d{1,6}$/.test(getHoverTrainNumber(vehicle) ?? '')
    && (!currentDetails || currentDetails.status === 'loading')
  );
  const infoRows = [
    {
      icon: '▸',
      value: stops[0]?.name ?? (routeUnavailable ? text.hoverRouteUnavailable : null),
      pending: routeLookupPending,
    },
    {
      icon: '↪',
      value: nextStop ? `${text.hoverNextStop} ${nextStop.name}` : null,
      pending: routeLookupPending,
    },
    {
      icon: '◷',
      value: delay !== null ? text.hoverDelay(delay) : null,
      pending: routeLookupPending,
    },
    { icon: '☷', value: vehicleId, pending: false },
    {
      icon: '▤',
      value: locomotive ?? (currentDetails?.error ? text.hoverDetailsUnavailable : null),
      pending: compositionLookupPending,
    },
    {
      icon: '◉',
      value: speedKph !== null ? `${speedKph} km/h` : null,
      pending: false,
    },
  ];
  const shiftedTopClass = layout.placement === 'top' && layout.xOffset !== 0
    ? ' live-train-hover-popup--top-shifted'
    : '';

  return (
    <Popup
      position={[position.latitude, position.longitude]}
      className={`live-train-hover-popup live-train-hover-popup--${layout.placement}${shiftedTopClass}`}
      closeButton={false}
      closeOnClick={false}
      autoClose={false}
      autoPan={false}
      interactive={false}
      maxWidth={320}
      minWidth={280}
    >
      <article
        className="live-train-hover-card"
        ref={setCardElement}
        style={{ '--hover-arrow-x': `${layout.arrowX}px`, '--hover-arrow-y': `${layout.arrowY}px` }}
      >
        <header className="live-train-hover-heading">
          <TrainServiceIcon identifiers={[vehicle.routeId, vehicle.label]} />
          <strong>{vehicle.label || vehicle.routeId || text.liveNamePlaceholder}</strong>
        </header>
        <div className="live-train-hover-info">
          {infoRows.map(({ icon, value, pending }) => (
            <div className="live-train-hover-row" key={icon}>
              <span aria-hidden="true">{icon}</span>
              {value
                ? <span className="live-train-hover-value" title={value}>{value}</span>
                : pending
                  ? <span className="live-train-hover-placeholder" aria-hidden="true" />
                  : <span className="live-train-hover-value">—</span>}
            </div>
          ))}
        </div>
        <p className="live-train-hover-operator">
          {text.serviceOperatedBy} {text.serviceOperator}
        </p>
        <time className="live-train-hover-age" dateTime={vehicle.reportedAt ?? undefined}>
          <LivePositionAge timestamp={vehicle.reportedAt} text={text} />
        </time>
      </article>
    </Popup>
  );
}

function handleVehicleImageError(event, presentation) {
  const image = event.currentTarget;
  if (image.dataset.fallback === 'generic') return;

  const diagramUrl = new URL(presentation.image, document.baseURI).href;
  if (image.src !== diagramUrl && image.dataset.fallback !== 'diagram') {
    image.dataset.fallback = 'diagram';
    image.src = presentation.image;
    return;
  }

  image.dataset.fallback = 'generic';
  image.src = presentation.fallbackImage;
}

const galleryPhotoRequests = new Map();

function loadVagonWebGalleryPhoto(photosUrl) {
  if (!galleryPhotoRequests.has(photosUrl)) {
    const params = new URLSearchParams({ photosUrl });
    const request = fetch(`/api/vagonweb/photo?${params}`)
      .then(async (response) => {
        const contentType = response.headers.get('content-type') ?? '';
        if (!contentType.toLowerCase().includes('application/json')) {
          const reason = response.status === 200
            ? 'server returned HTML instead of JSON; restart npm run dev'
            : `photo endpoint returned HTTP ${response.status}`;
          throw new Error(reason);
        }
        if (response.status === 404) return null;
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error ?? `photo endpoint returned HTTP ${response.status}`);
        }
        return payload.photo ?? null;
      })
      .catch((error) => {
        galleryPhotoRequests.delete(photosUrl);
        throw error;
      });
    galleryPhotoRequests.set(photosUrl, request);
  }
  return galleryPhotoRequests.get(photosUrl);
}

function useVagonWebGalleryPhoto(photosUrl) {
  const [result, setResult] = useState({ photo: null, status: 'idle' });
  useEffect(() => {
    let active = true;
    if (!photosUrl) {
      setResult({ photo: null, status: 'idle' });
      return () => { active = false; };
    }

    setResult({ photo: null, status: 'loading' });
    loadVagonWebGalleryPhoto(photosUrl)
      .then((photo) => {
        if (active) setResult({ photo, status: photo ? 'ready' : 'empty' });
      })
      .catch((error) => {
        if (active) {
          setResult({
            photo: null,
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
          });
        }
      });
    return () => { active = false; };
  }, [photosUrl]);
  return result;
}

function LiveFormationLineup({ trainName, formation, text }) {
  const trackRef = useRef(null);
  const groups = groupVehiclesByPosition(formation.vehicles);
  if (groups.length === 0) return null;

  function scroll(direction) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({
      left: direction * Math.max(220, track.clientWidth * 0.8),
      behavior: 'smooth',
    });
  }

  return (
    <section className="coach-lineup" aria-label={text.lineup}>
      <div className="lineup-controls">
        <span>{[trainName, formation.section].filter(Boolean).join(' · ') || text.lineup}</span>
        <div>
          <button type="button" aria-label={text.scrollLineupLeft} onClick={() => scroll(-1)}>←</button>
          <button type="button" aria-label={text.scrollLineupRight} onClick={() => scroll(1)}>→</button>
        </div>
      </div>
      {formation.validity && <div className="vagonweb-validity">{formation.validity}</div>}
      <div className="coach-lineup-track" ref={trackRef}>
        {groups.map((group) => {
          return (
            <LiveLineupVehicle key={group.position} group={group} text={text} />
          );
        })}
      </div>
    </section>
  );
}

function LiveLineupVehicle({ group, text }) {
  const vehicle = group.vehicles[0];
  const presentation = getLiveVehiclePresentation(vehicle);
  const title = getLiveVehicleTitle(vehicle, presentation, text);
  const isLocomotive = presentation.kind === 'locomotive';
  const lineupClass = isLocomotive
    ? 'lineup-locomotive'
    : presentation.layout === 'full-trainset'
      ? 'lineup-full-trainset'
      : 'lineup-coach';
  return (
    <div className={lineupClass}>
      <img
        className="lineup-image"
        src={presentation.image}
        alt={title}
        loading="lazy"
        onError={(event) => handleVehicleImageError(event, presentation)}
      />
      <strong>{title}</strong>
      <span>{vehicle.coach_number || `#${group.position}`}</span>
      {isLocomotive && <small>{text.locomotive}</small>}
      {presentation.diagramSourceUrl && (
        <a
          className="lineup-credit"
          href={presentation.diagramSourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          {text.vehicleDiagramCredit}
        </a>
      )}
      {(group.vehicles.length > 1 || vehicle.alternative) && (
        <small className="lineup-alternatives">
          {group.vehicles.length > 1
            ? text.compositionAlternatives(group.vehicles.length)
            : text.compositionAlternative}
        </small>
      )}
    </div>
  );
}

function LiveVehicleCard({ vehicle, position, variantCount, text }) {
  const presentation = getLiveVehiclePresentation(vehicle);
  const photoResult = useVagonWebGalleryPhoto(
    presentation.photo ? null : vehicle.photos_url,
  );
  const title = getLiveVehicleTitle(vehicle, presentation, text);
  const classes = (vehicle.classes ?? []).map((name) => text.vehicleClasses[name] ?? name);
  const featureNames = (vehicle.features ?? []).map((feature) => (
    text.vagonwebFeatures[feature] ?? feature.replaceAll('_', ' ')
  ));
  const notes = Array.isArray(vehicle.notes) ? vehicle.notes.filter((note) => typeof note === 'string') : [];
  const details = [
    [text.coachNumber, vehicle.coach_number || text.vehiclePosition(position)],
    [text.coachType, vehicle.type],
    [text.vehicleOperator, vehicle.operator],
    [text.vehicleSeries, vehicle.series],
    [text.vehicleClassesLabel, classes.join(', ')],
    [text.routeSection, vehicle.section],
    [text.vehicleAvailability, vehicle.locked ? text.compositionLocked : null],
  ].filter(([, value]) => value);

  return (
    <div className="coach-row live-vehicle-row">
      <span className="coach-index">{String(position).padStart(2, '0')}</span>
      <img
        className={`coach-photo-thumb${photoResult.photo || presentation.photo ? '' : ' is-diagram'}`}
        src={photoResult.photo?.url || presentation.photo || presentation.image}
        alt={title}
        loading="lazy"
        onError={(event) => handleVehicleImageError(event, presentation)}
      />
      <div className="coach-copy">
        <strong>{title}</strong>
        <span>{[
          presentation.kind === 'locomotive' ? text.locomotive : null,
          classes.join(', '),
          vehicle.section,
        ].filter(Boolean).join(' · ') || text.vehiclePosition(position)}</span>
        {(vehicle.alternative || variantCount > 1) && (
          <small className="live-alternative-label">{text.compositionAlternative}</small>
        )}
        {vehicle.locked && <small className="live-locked-label">{text.compositionLocked}</small>}
        {(photoResult.photo?.credit || presentation.photoCredit) && (
          <span className="coach-photo-credit">{photoResult.photo?.credit || presentation.photoCredit}</span>
        )}
        {!photoResult.photo && !presentation.photo && presentation.diagramSourceUrl && (
          <a className="coach-photo-credit" href={presentation.diagramSourceUrl} target="_blank" rel="noreferrer">
            {text.vehicleDiagramCredit}
          </a>
        )}
        {vehicle.photos_url && (
          <a className="coach-photo-credit" href={vehicle.photos_url} target="_blank" rel="noreferrer">
            {text.vehiclePhotos} ↗
          </a>
        )}
        {photoResult.status === 'empty' && (
          <small className="live-photo-status">{text.galleryPhotoUnavailable}</small>
        )}
        {photoResult.status === 'error' && (
          <small className="live-photo-status">{text.galleryPhotoFailed(photoResult.error)}</small>
        )}
        {featureNames.length > 0 && (
          <div className="coach-amenities">
            {(vehicle.features ?? []).map((feature, index) => (
              <span className="coach-amenity" key={feature}>
                {vagonwebFeatureIcons[feature] && <img src={vagonwebFeatureIcons[feature]} alt="" loading="lazy" />}
                <span>{featureNames[index]}</span>
              </span>
            ))}
          </div>
        )}
        <details className="coach-details">
          <summary>{text.fullDetails}</summary>
          <dl>
            {details.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
            {(vehicle.reviews ?? []).map((review, index) => (
              <div key={`${review.part ?? 'overall'}-${index}`}>
                <dt>{text.vagonwebRating}{review.part ? ` · ${review.part}` : ''}</dt>
                <dd>{review.rating} / 10</dd>
              </div>
            ))}
          </dl>
          {notes.length > 0 && (
            <div className="live-vehicle-notes">
              <strong>{text.vehicleNotes}</strong>
              {notes.map((note, index) => <span key={`${note}-${index}`}>{note}</span>)}
            </div>
          )}
        </details>
      </div>
    </div>
  );
}

function LiveFormationDetails({ train, trainName, formation, text }) {
  const groups = groupVehiclesByPosition(formation.vehicles);
  return (
    <div className="vagonweb-formation">
      <div className="vagonweb-formation-heading">
        <strong>{formation.section || trainName || formation.validity || text.composition}</strong>
        <small>{text.compositionFormation(groups.length)}</small>
      </div>
      {formation.validity && formation.section && (
        <div className="vagonweb-validity">{formation.validity}</div>
      )}
      <div className="coach-summary">
        {text.compositionFormation(groups.length)}
        {formation.updated && <> <span>·</span> {text.formationUpdated} {formation.updated}</>}
      </div>
      {groups.length > 0 ? (
        <div className="coach-list live-vehicle-list">
          {groups.flatMap((group) => group.vehicles.map((vehicle) => (
            <LiveVehicleCard
              key={`${group.position}-${vehicle.type}-${vehicle.series ?? ''}-${vehicle.coach_number ?? ''}`}
              vehicle={vehicle}
              position={group.position}
              variantCount={group.vehicles.length}
              text={text}
            />
          )))}
        </div>
      ) : (
        <p className="route-note">{text.noVehiclesListed}</p>
      )}
      {formation.note && <p className="vagonweb-validity">{formation.note}</p>}
      <div className="vagonweb-attribution">
        {typeof formation.added_by === 'string' && formation.added_by.trim()
          ? <span>{text.compositionAttribution(formation.added_by)}</span>
          : <span>{text.compositionLookupFailed}</span>}
        {train.url && (
          <a href={train.url} target="_blank" rel="noreferrer">
            {text.compositionSource} ↗
          </a>
        )}
      </div>
    </div>
  );
}

const locomotiveImages = {
  'ELOC 193': 'https://www.vagonweb.cz/popisy/img/D-/ELOC/193-mav-a.png?v=1792838466',
  'ÖBB 2016': 'https://www.vagonweb.cz/popisy/img/OeBB/2016-a.png?v=1792838268',
};

function formatTimestamp(value, language) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(language === 'hu' ? 'hu-HU' : 'en-GB', {
    timeZone: 'Europe/Budapest',
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date);
}

function getVagonWebDate(value) {
  const date = value ? new Date(value) : new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Budapest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const dateParts = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
}

function App() {
  const [language, setLanguage] = useState('en');
  const [selectedTrainNumber, setSelectedTrainNumber] = useState(null);
  const [selectedLiveVehicle, setSelectedLiveVehicle] = useState(null);
  const [hoveredMapTarget, setHoveredMapTarget] = useState(null);
  const [hoveredTrainDetails, setHoveredTrainDetails] = useState(null);
  const [selectedDate, setSelectedDate] = useState('2027-01-15');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [clockTime, setClockTime] = useState(() => new Date());
  const [liveVehicles, setLiveVehicles] = useState([]);
  const [liveSidebarWidth, setLiveSidebarWidth] = useState(null);
  const [liveStops, setLiveStops] = useState([]);
  const [liveServiceType, setLiveServiceType] = useState(null);
  const [liveStopsVehicleKey, setLiveStopsVehicleKey] = useState(null);
  const [stationStatus, setStationStatus] = useState('idle');
  const [liveDataStatus, setLiveDataStatus] = useState('idle');
  const [liveComposition, setLiveComposition] = useState(null);
  const [compositionStatus, setCompositionStatus] = useState('idle');
  const [feedStatus, setFeedStatus] = useState('loading');
  const [feedUpdatedAt, setFeedUpdatedAt] = useState(null);
  const detailCardRef = useRef(null);
  const sidebarResizeRef = useRef(null);
  const lineupTrackRef = useRef(null);
  const hasFeedSnapshotRef = useRef(false);
  const text = copy[language];
  const selectedTrain = trains.find((train) => train.trainNumber === selectedTrainNumber);
  const selectedLiveServiceDate = selectedLiveVehicle
    ? getVagonWebDate(selectedLiveVehicle.reportedAt)
    : null;
  const selectedLiveVehicleKey = selectedLiveVehicle
    ? [
      selectedLiveVehicle.id,
      selectedLiveVehicle.tripId,
      selectedLiveVehicle.label,
      selectedLiveServiceDate,
    ].join(':')
    : null;
  const hasSelection = Boolean(selectedTrain || selectedLiveVehicle);
  const mapVehicles = selectedLiveVehicle
    ? [selectedLiveVehicle]
    : includeSelectedVehicle(liveVehicles, selectedLiveVehicle);
  const hoveredVehicle = hoveredMapTarget
    ? mapVehicles.find((vehicle) => String(vehicle.id) === String(hoveredMapTarget.id))
      ?? hoveredMapTarget.vehicle
    : null;
  const hoveredTrainNumber = hoveredVehicle ? getHoverTrainNumber(hoveredVehicle) : null;
  const hoveredServiceDate = hoveredVehicle ? getVagonWebDate(hoveredVehicle.reportedAt) : null;
  const hoveredDetailsKey = hoveredVehicle
    ? [
      hoveredVehicle.id,
      hoveredVehicle.tripId ?? '',
      hoveredTrainNumber ?? '',
      hoveredServiceDate,
    ].join(':')
    : null;
  const matchingLiveVehicles = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return liveVehicles.filter((vehicle) => {
      const trainNumber = `${vehicle.label ?? ''} ${vehicle.routeId ?? ''}`.match(/\d{3,6}/)?.[0];
      const matchingTrain = trains.find((train) => train.trainNumber.replace(/\D/g, '') === trainNumber);
      const selectedStops = selectedLiveVehicle?.id === vehicle.id ? liveStops.map((stop) => stop.name) : [];
      const searchable = [
        vehicle.label,
        vehicle.routeId,
        vehicle.tripId,
        matchingTrain?.name,
        matchingTrain?.from,
        matchingTrain?.to,
        ...(matchingTrain?.stations ?? []),
        ...selectedStops,
      ].filter(Boolean).join(' ').toLocaleLowerCase();
      return searchable.includes(needle);
    }).slice(0, 20);
  }, [liveVehicles, liveStops, query, selectedLiveVehicle?.id]);
  const firstSearchResult = matchingLiveVehicles[0] ?? null;
  const composition = selectedTrain
    ? findComposition(selectedTrain.trainNumber, selectedDate, compositions)
    : null;
  const presentCoaches = getPresentCoaches(composition);
  const currentSection = selectedTrain ? getCurrentTrainSection(selectedTrain, clockTime) : null;
  const currentCoaches = currentSection
    ? presentCoaches.filter((coach) => isVehiclePresentOnSection(
      coach.vagonwebDetails?.routeSection,
      currentSection.sectionIndex,
      selectedTrain.stations,
    ))
    : presentCoaches;
  const currentLocomotives = (composition?.locomotives ?? []).filter((locomotive) => (
    !currentSection || isVehiclePresentOnSection(
      locomotive.routeSection,
      currentSection.sectionIndex,
      selectedTrain.stations,
    )
  ));
  const scheduledPosition = !currentSection
    ? text.positionUnavailable
    : currentSection.status === 'at'
      ? text.atStation(currentSection.station)
      : text.betweenStations(currentSection.fromStation, currentSection.toStation);
  const formattedFeedTime = formatTimestamp(feedUpdatedAt, language);
  const mapFeedHint = feedStatus === 'loading'
    ? text.feedLoading
    : feedStatus === 'notConfigured'
      ? text.feedNotConfigured
      : feedStatus === 'unavailable'
        ? text.feedUnavailable
        : feedStatus === 'stale'
          ? text.feedStale(formattedFeedTime)
          : liveVehicles.length === 0
            ? text.noLiveVehicles(formattedFeedTime)
            : text.feedUpdated(formattedFeedTime);

  function selectTrain(trainNumber) {
    setSelectedTrainNumber(trainNumber);
    setSelectedLiveVehicle(null);
    setHoveredMapTarget(null);
  }

  function selectLiveVehicle(vehicle) {
    setSelectedTrainNumber(null);
    setSelectedLiveVehicle(vehicle);
    setHoveredMapTarget(null);
  }

  function handleMapTrainHover(vehicle, position) {
    setHoveredMapTarget(vehicle && position
      ? { id: vehicle.id, vehicle, position }
      : null);
  }

  function startSidebarResize(event) {
    if (event.button !== 0) return;

    const sidebar = event.currentTarget.parentElement;
    const workspace = sidebar?.parentElement;
    if (!sidebar || !workspace) return;

    const sidebarRect = sidebar.getBoundingClientRect();
    const workspaceRect = workspace.getBoundingClientRect();
    const leftInset = sidebarRect.left - workspaceRect.left;
    const maxWidth = workspaceRect.width - (leftInset * 2);
    sidebarResizeRef.current = {
      pointerId: event.pointerId,
      workspaceLeft: workspaceRect.left,
      leftInset,
      minWidth: Math.min(360, maxWidth),
      maxWidth,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function resizeSidebar(event) {
    const resize = sidebarResizeRef.current;
    if (!resize || event.pointerId !== resize.pointerId) return;

    const width = event.clientX - resize.workspaceLeft - resize.leftInset;
    setLiveSidebarWidth(Math.min(resize.maxWidth, Math.max(resize.minWidth, width)));
  }

  function stopSidebarResize() {
    sidebarResizeRef.current = null;
  }

  function resizeSidebarWithKeyboard(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

    const sidebar = event.currentTarget.parentElement;
    const workspace = sidebar?.parentElement;
    if (!sidebar || !workspace) return;

    const sidebarRect = sidebar.getBoundingClientRect();
    const workspaceRect = workspace.getBoundingClientRect();
    const leftInset = sidebarRect.left - workspaceRect.left;
    const maxWidth = workspaceRect.width - (leftInset * 2);
    const minWidth = Math.min(360, maxWidth);
    const currentWidth = liveSidebarWidth ?? sidebarRect.width;
    const step = event.shiftKey ? 50 : 20;
    const direction = event.key === 'ArrowRight' ? 1 : -1;

    event.preventDefault();
    setLiveSidebarWidth(Math.min(maxWidth, Math.max(minWidth, currentWidth + (step * direction))));
  }

  function scrollLineup(direction) {
    const track = lineupTrackRef.current;
    if (!track) return;
    track.scrollBy({
      left: direction * Math.max(220, track.clientWidth * 0.8),
      behavior: 'smooth',
    });
  }

  useEffect(() => {
    document.documentElement.lang = text.locale;
    document.title = `MÁV24 — ${text.documentTitle}`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', text.metaDescription);
  }, [text]);

  useEffect(() => {
    const detailCard = detailCardRef.current;
    detailCard?.parentElement?.scrollTo({ top: 0 });
  }, [selectedTrainNumber, selectedLiveVehicle?.id]);

  useEffect(() => {
    lineupTrackRef.current?.scrollTo({ left: 0 });
  }, [selectedTrainNumber, selectedDate, currentSection?.sectionIndex]);

  useEffect(() => {
    if (!selectedLiveVehicle) {
      setLiveStops([]);
      setLiveServiceType(null);
      setLiveStopsVehicleKey(null);
      setStationStatus('idle');
      setLiveDataStatus('idle');
      return undefined;
    }

    const trainNumber = selectedLiveVehicle.label?.match(/\b\d{3,6}\b/)?.[0];
    if (!selectedLiveVehicle.tripId && !trainNumber) {
      setLiveStops([]);
      setLiveServiceType(null);
      setLiveStopsVehicleKey(null);
      setStationStatus('unavailable');
      setLiveDataStatus('unavailable');
      return undefined;
    }

    const controller = new AbortController();
    let timeoutId;
    let isActive = true;
    setLiveStops([]);
    setLiveServiceType(null);
    setLiveStopsVehicleKey(null);
    setStationStatus('loading');
    setLiveDataStatus('loading');

    async function loadStations() {
      try {
        const params = new URLSearchParams();
        if (selectedLiveVehicle.tripId) params.set('tripId', selectedLiveVehicle.tripId);
        if (trainNumber) params.set('trainNumber', trainNumber);
        if (selectedLiveServiceDate) params.set('date', selectedLiveServiceDate);
        params.set('latitude', String(selectedLiveVehicle.latitude));
        params.set('longitude', String(selectedLiveVehicle.longitude));
        const url = `/api/trip-stations?${params}`;
        const response = await fetch(url, { signal: controller.signal });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? 'Station list is unavailable.');
        if (!Array.isArray(payload.stations) || payload.stations.some((station) => typeof station !== 'string')) {
          throw new Error('The station list response is invalid.');
        }
        if (payload.serviceType != null && typeof payload.serviceType !== 'string') {
          throw new Error('The train service type response is invalid.');
        }
        const stops = Array.isArray(payload.stops)
          && payload.stops.length === payload.stations.length
          && payload.stops.every((stop) => (
            typeof stop.name === 'string'
            && (stop.sequence == null || Number.isInteger(stop.sequence))
            && (stop.stationId == null || typeof stop.stationId === 'string')
            && (stop.latitude == null || Number.isFinite(stop.latitude))
            && (stop.longitude == null || Number.isFinite(stop.longitude))
            && (stop.platform == null || typeof stop.platform === 'string')
            && (stop.liveArrivalPlatform == null || typeof stop.liveArrivalPlatform === 'string')
            && (stop.liveDeparturePlatform == null || typeof stop.liveDeparturePlatform === 'string')
            && (stop.arrivalTime == null || typeof stop.arrivalTime === 'string')
            && (stop.departureTime == null || typeof stop.departureTime === 'string')
            && (stop.actualArrivalTime == null || typeof stop.actualArrivalTime === 'string')
            && (stop.actualDepartureTime == null || typeof stop.actualDepartureTime === 'string')
          ))
          ? payload.stops
          : payload.stations.map((name) => ({
            name,
            sequence: null,
            latitude: null,
            longitude: null,
            platform: null,
            arrivalTime: null,
            departureTime: null,
          }));
        setLiveStops(stops);
        setLiveServiceType(payload.serviceType ?? null);
        setLiveStopsVehicleKey(selectedLiveVehicleKey);
        setStationStatus(payload.stale ? 'stale' : payload.stations.length > 0 ? 'ready' : 'unavailable');
        setLiveDataStatus(
          ['available', 'no_match'].includes(payload.liveDataStatus)
            ? payload.liveDataStatus
            : 'unavailable',
        );
      } catch (error) {
        if (error.name !== 'AbortError') {
          setStationStatus('unavailable');
          setLiveDataStatus('unavailable');
        }
      } finally {
        if (isActive) timeoutId = window.setTimeout(loadStations, 60_000);
      }
    }

    loadStations();
    return () => {
      isActive = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [
    selectedLiveVehicle?.id,
    selectedLiveVehicle?.tripId,
    selectedLiveVehicle?.label,
    selectedLiveServiceDate,
    selectedLiveVehicleKey,
  ]);

  useEffect(() => {
    if (!selectedLiveVehicle) {
      setLiveComposition(null);
      setCompositionStatus('idle');
      return undefined;
    }

    const trainNumber = selectedLiveVehicle.label?.match(/\b\d{1,6}\b/)?.[0];
    if (!trainNumber) {
      setLiveComposition(null);
      setCompositionStatus('unavailable');
      return undefined;
    }

    const controller = new AbortController();
    setLiveComposition(null);
    setCompositionStatus('loading');

    async function loadComposition() {
      try {
        const params = new URLSearchParams({
          operator: 'MÁV',
          number: trainNumber,
          date: selectedLiveServiceDate,
        });
        const response = await fetch(`/api/vagonweb/composition?${params}`, {
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok) {
          const error = new Error(payload.error ?? 'Composition lookup failed.');
          error.code = payload.code;
          throw error;
        }
        if (!Array.isArray(payload.trains)) {
          throw new Error('The composition response is invalid.');
        }
        setLiveComposition(payload);
        const hasFormations = payload.trains.some((train) => (
          Array.isArray(train.formations) && train.formations.length > 0
        ));
        setCompositionStatus(hasFormations ? 'ready' : 'empty');
      } catch (error) {
        if (error.name === 'AbortError') return;
        setCompositionStatus(error.code === 'not_configured' ? 'notConfigured' : 'error');
      }
    }

    loadComposition();
    return () => controller.abort();
  }, [
    selectedLiveVehicle?.id,
    selectedLiveVehicle?.label,
    selectedLiveServiceDate,
  ]);

  useEffect(() => {
    if (!hoveredVehicle || !hoveredDetailsKey || !hoveredServiceDate) {
      setHoveredTrainDetails(null);
      return undefined;
    }

    let active = true;
    const vehicle = hoveredVehicle;
    const trainNumber = hoveredTrainNumber;
    const serviceDate = hoveredServiceDate;
    const key = hoveredDetailsKey;
    setHoveredTrainDetails({
      key,
      status: 'loading',
      stations: null,
      composition: null,
      error: false,
    });

    const timeoutId = window.setTimeout(() => {
      const requests = [];
      if (vehicle.tripId || /^\d{3,6}$/.test(trainNumber ?? '')) {
        const params = new URLSearchParams();
        if (vehicle.tripId) params.set('tripId', vehicle.tripId);
        if (/^\d{3,6}$/.test(trainNumber ?? '')) params.set('trainNumber', trainNumber);
        params.set('date', serviceDate);
        if (!vehicle.tripId) {
          params.set('latitude', String(vehicle.latitude));
          params.set('longitude', String(vehicle.longitude));
        }
        requests.push({
          name: 'stations',
          promise: getCachedHoverData(
            `hover-stations:${vehicle.tripId || trainNumber}:${serviceDate}`,
            `/api/trip-stations?${params}`,
            30_000,
          ),
        });
      }

      if (/^\d{1,6}$/.test(trainNumber ?? '')) {
        const params = new URLSearchParams({
          operator: 'MÁV',
          number: trainNumber,
          date: serviceDate,
        });
        requests.push({
          name: 'composition',
          promise: getCachedHoverData(
            `hover-composition:${trainNumber}:${serviceDate}`,
            `/api/vagonweb/composition?${params}`,
            6 * 60 * 60_000,
          ),
        });
      }

      Promise.allSettled(requests.map(({ promise }) => promise)).then((results) => {
        if (!active) return;
        const nextDetails = {
          key,
          status: 'ready',
          stations: null,
          composition: null,
          error: false,
        };
        results.forEach((result, index) => {
          if (result.status === 'rejected') {
            nextDetails.error = true;
            return;
          }
          nextDetails[requests[index].name] = result.value;
        });
        setHoveredTrainDetails(nextDetails);
      });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [hoveredDetailsKey]);

  useEffect(() => {
    const intervalId = window.setInterval(() => setClockTime(new Date()), 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    let disposed = false;
    let timeoutId;
    let controller;

    async function pollVehicles() {
      controller = new AbortController();
      try {
        const response = await fetch('/api/vehicles', { signal: controller.signal });
        const payload = await response.json();
        if (!response.ok) {
          const error = new Error(payload.error ?? 'Live train positions are unavailable.');
          error.code = payload.code;
          throw error;
        }
        if (!Array.isArray(payload.vehicles)) {
          throw new Error('The live positions response is invalid.');
        }
        if (disposed) return;
        setLiveVehicles(payload.vehicles);
        setSelectedLiveVehicle((selected) => {
          if (!selected) return null;
          return payload.vehicles.find((vehicle) => vehicle.id === selected.id)
            ?? { ...selected, positionStale: true };
        });
        setFeedUpdatedAt(payload.feedTimestamp || payload.fetchedAt || null);
        setFeedStatus(payload.stale ? 'stale' : 'live');
        hasFeedSnapshotRef.current = true;
      } catch (error) {
        if (disposed || error.name === 'AbortError') return;
        setLiveVehicles((vehicles) => vehicles.map((vehicle) => ({
          ...vehicle,
          positionStale: true,
        })));
        setSelectedLiveVehicle((selected) => (
          selected ? { ...selected, positionStale: true } : null
        ));
        setFeedStatus(hasFeedSnapshotRef.current
          ? 'stale'
          : error.code === 'not_configured' ? 'notConfigured' : 'unavailable');
      } finally {
        if (!disposed) timeoutId = window.setTimeout(pollVehicles, 15_000);
      }
    }

    pollVehicles();
    return () => {
      disposed = true;
      controller?.abort();
      window.clearTimeout(timeoutId);
    };
  }, []);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="MÁV24 home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 28 28"><path d="M8 5h12a3 3 0 0 1 3 3v10a4 4 0 0 1-4 4h-1l2 2h-3l-2-2h-2l-2 2H8l2-2H9a4 4 0 0 1-4-4V8a3 3 0 0 1 3-3Z"/><path d="M8 9h12v6H8z" className="brand-window"/><path d="M8 18h12" className="brand-detail"/></svg>
          </span>
          <span>MÁV24</span>
          <span className="brand-swatches" aria-hidden="true"><i /><i /><i /></span>
        </a>
        <div className="topbar-context">
          <span className="schedule-dot" />
          <span>{text.network}</span>
          <span className="context-divider" />
          <span className="demo-label">{text.liveMapLabel}</span>
        </div>
        <div className="topbar-actions">
          <div className="language-switch" role="group" aria-label={text.language}>
            <button type="button" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>EN</button>
            <button type="button" aria-pressed={language === 'hu'} onClick={() => setLanguage('hu')}>HU</button>
          </div>
          <a
            className="about-button"
            href="https://github.com/Law1212/MAV24"
            target="_blank"
            rel="noopener noreferrer"
          >
            {text.about} <span aria-hidden="true">↗</span>
          </a>
        </div>
      </header>

      <section className={`workspace${hasSelection ? ' has-selection' : ''}${selectedLiveVehicle ? ' live-selection' : ''}`}>
        {hasSelection && (
        <aside
          className={`train-sidebar${selectedLiveVehicle ? ' is-live' : ''}`}
          style={{
            '--live-sidebar-width': liveSidebarWidth === null ? undefined : `${liveSidebarWidth}px`,
          }}
        >
          {selectedLiveVehicle && (
            <button
              className="sidebar-resize-handle"
              type="button"
              role="separator"
              aria-orientation="vertical"
              aria-label={text.resizeSidebar}
              aria-valuemin={360}
              aria-valuemax={Math.max(360, window.innerWidth - 28)}
              aria-valuenow={Math.round(liveSidebarWidth ?? 360)}
              onPointerDown={startSidebarResize}
              onPointerMove={resizeSidebar}
              onPointerUp={stopSidebarResize}
              onPointerCancel={stopSidebarResize}
              onKeyDown={resizeSidebarWithKeyboard}
            />
          )}
          {selectedLiveVehicle ? (
            <LiveTrainPanel
              vehicle={selectedLiveVehicle}
              serviceType={liveServiceType}
              stops={liveStops}
              stationStatus={stationStatus}
              liveDataStatus={liveDataStatus}
              compositionData={liveComposition}
              compositionStatus={compositionStatus}
              text={text}
              detailCardRef={detailCardRef}
              onClose={() => setSelectedLiveVehicle(null)}
            />
          ) : selectedTrain && (
          <article className="detail-card" ref={detailCardRef}>
            <div className="detail-topline">
              <span className="detail-kicker">{text.details}</span>
              <div className="detail-actions">
                <span className="running-status"><i />{text.scheduleOnly}</span>
                <button
                  className="close-details"
                  type="button"
                  aria-label={text.closeDetails}
                  onClick={() => setSelectedTrainNumber(null)}
                >×</button>
              </div>
            </div>
            <div className="service-heading">
              <div className="service-identity">
                <TrainServiceIcon identifiers={[selectedTrain.trainNumber, selectedTrain.name]} />
                <div className="service-identity-copy">
                  <div className="service-number">{selectedTrain.trainNumber}</div>
                  <h2>{selectedTrain.name}</h2>
                </div>
              </div>
              <span className="service-period">{text.planned}</span>
            </div>
            {(currentCoaches.length > 0 || currentLocomotives.length > 0) && (
              <section className="coach-lineup" aria-label={text.lineup}>
                <div className="lineup-controls">
                  <span>{text.lineup}</span>
                  <div>
                    <button type="button" aria-label={text.scrollLineupLeft} onClick={() => scrollLineup(-1)}>←</button>
                    <button type="button" aria-label={text.scrollLineupRight} onClick={() => scrollLineup(1)}>→</button>
                  </div>
                </div>
                <div className="current-position">
                  <span>{text.scheduledPosition}</span>
                  <strong>{scheduledPosition}</strong>
                  <small>{text.positionNote}</small>
                </div>
                <div className="coach-lineup-track" ref={lineupTrackRef}>
                  {currentLocomotives.map((locomotive) => (
                    <div className="lineup-locomotive" key={`${locomotive.type}-${locomotive.routeSection}`}>
                      {locomotiveImages[locomotive.type] && (
                        <img
                          className="lineup-image"
                          src={locomotiveImages[locomotive.type]}
                          alt={locomotive.type}
                        />
                      )}
                      <strong>{locomotive.type}</strong>
                      <span>{locomotive.routeSection}</span>
                      <small>{text.locomotive}</small>
                    </div>
                  ))}
                  {currentCoaches.map((coach) => {
                    const type = coachTypes[coach.coachTypeId];
                    const coachText = text.coachTypes[type.id];
                    return (
                      <div className="lineup-coach" key={coach.coachId}>
                        <img className="lineup-image" src={type.diagram} alt={coachText[0]} />
                        <strong>{coachText[0]}</strong>
                        <span>{coach.coachId.slice(coach.coachId.lastIndexOf('-') + 1)}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            <div className="route-stations">
              <div className="route-stations-heading">
                <span>{text.routeStations}</span>
                <small>{text.stops(selectedTrain.stations.length)}</small>
              </div>
              <ol>
                {selectedTrain.stations.map((station, index) => (
                  <li key={station}>
                    <span className="station-marker" aria-hidden="true" />
                    <div className="station-copy">
                      <small>{index === 0 ? text.from : index === selectedTrain.stations.length - 1 ? text.to : ''}</small>
                      <strong>{station}</strong>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="route-note">{text.routeNote}</p>
              <a className="source-link" href={selectedTrain.sourceUrl} target="_blank" rel="noreferrer">
                {text.vagonwebSource}<span aria-hidden="true">↗</span>
              </a>
            </div>

            <div className="composition-heading">
              <div>
                <div className="detail-kicker">{text.composition}</div>
                <span className="composition-subtitle">{text.coachOrder}</span>
              </div>
              <label className="date-picker">
                <span className="sr-only">{text.composition}</span>
                <input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} />
              </label>
            </div>

            {composition ? (
              <>
                <div className="coach-summary">{text.carriages(currentCoaches.length)} <span>·</span> {text.planned}</div>
                <div className="coach-list">
                  {currentCoaches.map((coach, index) => {
                    const type = coachTypes[coach.coachTypeId];
                    const coachText = text.coachTypes[type.id];
                    const vagonwebDetails = coach.vagonwebDetails ?? {};
                    return (
                      <div className="coach-row" key={coach.coachId}>
                        <span className="coach-index">{String(index + 1).padStart(2, '0')}</span>
                        <img
                          className="coach-photo-thumb"
                          src={type.photo}
                          alt={`${coachText[0]} — ${text.representativePhoto}`}
                          loading="lazy"
                        />
                        <div className="coach-copy">
                          <strong>{coachText[0]}</strong>
                          <span>{coachText[1]} · {type.seats} {text.seats}</span>
                          <a className="coach-photo-credit" href={type.galleryUrl} target="_blank" rel="noreferrer">
                            {type.photoCredit} · VagonWeb
                          </a>
                          <div className="coach-amenities">
                            {type.features.map((feature) => (
                              <span className="coach-amenity" key={feature} title={text.features[feature]}>
                                <img src={featureIcons[feature]} alt="" loading="lazy" />
                                <span>{text.features[feature]}</span>
                              </span>
                            ))}
                          </div>
                          <details className="coach-details">
                            <summary>{text.fullDetails}</summary>
                            <dl>
                              <div><dt>{text.coachNumber}</dt><dd>{coach.coachId}</dd></div>
                              <div><dt>{text.coachType}</dt><dd>{coachText[0]}</dd></div>
                              <div><dt>{text.seats}</dt><dd>{type.seats}</dd></div>
                              {vagonwebDetails.routeSection && (
                                <div><dt>{text.routeSection}</dt><dd>{vagonwebDetails.routeSection}</dd></div>
                              )}
                              {vagonwebDetails.rating && (
                                <div><dt>{text.vagonwebRating}</dt><dd>{vagonwebDetails.rating} / 10</dd></div>
                              )}
                              {vagonwebDetails.connection && (
                                <div><dt>{text.connection}</dt><dd>{vagonwebDetails.connection}</dd></div>
                              )}
                            </dl>
                            <a href={composition.sourceUrl} target="_blank" rel="noreferrer">{text.viewComposition} ↗</a>
                          </details>
                        </div>
                      </div>
                    );
                  })}
                  {currentCoaches.length === 0 && <div className="no-coaches">{text.noCoaches}</div>}
                </div>
                <div className="composition-disclaimer"><span>ⓘ</span><span>{text.disclaimer}</span></div>
              </>
            ) : (
              <div className="no-composition">
                <span className="no-composition-icon">⌁</span>
                <strong>{text.noComposition}</strong>
                <span>{text.noCompositionDescription}</span>
              </div>
            )}
          </article>
          )}
        </aside>
        )}

        <section className="map-stage" aria-label={text.mapAria}>
          <MapContainer
            center={[47.16, 19.45]}
            zoom={8}
            minZoom={6}
            maxZoom={12}
            // Keep MapLibre synchronized with the frame-by-frame wheel zoom.
            zoomAnimation={false}
            scrollWheelZoom={false}
            zoomDelta={0.25}
            zoomSnap={0}
            zoomControl={false}
          >
            <MapResizeHandler />
            <SmoothWheelZoom />
            <VectorMapLayer
              vehicles={mapVehicles}
              selectedVehicleId={selectedLiveVehicle?.id}
              onSelect={selectLiveVehicle}
              onHover={handleMapTrainHover}
            />
            <ZoomControl position="topleft" zoomInTitle={text.zoomIn} zoomOutTitle={text.zoomOut} />
            <SelectedRouteOverlay
              stops={selectedLiveVehicleKey === liveStopsVehicleKey ? liveStops : []}
              currentStopSequence={selectedLiveVehicle?.currentStopSequence}
              focusKey={selectedLiveVehicleKey === liveStopsVehicleKey ? selectedLiveVehicleKey : null}
            />
            <LiveTrainHoverPopup
              vehicle={hoveredVehicle}
              position={hoveredMapTarget?.position}
              details={hoveredTrainDetails}
              detailsKey={hoveredDetailsKey}
              text={text}
            />
          </MapContainer>
          <div className="map-search">
            <label className="search-field">
              <span className="search-icon" aria-hidden="true" />
              <input
                aria-label={text.searchLabel}
                aria-expanded={searchOpen}
                aria-controls="train-search-results"
                autoComplete="off"
                placeholder={text.searchPlaceholder}
                value={query}
                onFocus={() => setSearchOpen(true)}
                onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setSearchOpen(false);
                  if (event.key === 'Enter' && firstSearchResult) {
                    selectLiveVehicle(firstSearchResult);
                    setQuery('');
                    setSearchOpen(false);
                  }
                }}
              />
            </label>
            {searchOpen && (
              <div className="search-results" id="train-search-results">
                {matchingLiveVehicles.map((vehicle) => {
                  const trainNumber = `${vehicle.label ?? ''} ${vehicle.routeId ?? ''}`.match(/\d{3,6}/)?.[0];
                  const matchingTrain = trains.find((train) => train.trainNumber.replace(/\D/g, '') === trainNumber);
                  return (
                    <button
                      className="search-result"
                      key={`live-${vehicle.id}`}
                      type="button"
                      onClick={() => {
                        selectLiveVehicle(vehicle);
                        setQuery('');
                        setSearchOpen(false);
                      }}
                    >
                      <strong>{vehicle.label || matchingTrain?.trainNumber || vehicle.routeId}</strong>
                      <span>{matchingTrain?.name || vehicle.routeId || text.liveSearchResult}</span>
                      <small>{matchingTrain
                        ? `${matchingTrain.from} → ${matchingTrain.to}`
                        : vehicle.routeId || vehicle.tripId || text.liveSearchResult}
                        {' · '}{text.liveSearchResult}
                      </small>
                    </button>
                  );
                })}
                {matchingLiveVehicles.length === 0 && <div className="empty-search">{text.noSearchResults}</div>}
              </div>
            )}
          </div>
          <div className="map-label"><span className="map-label-dot" />{text.mapLabel}</div>
          <div className="map-zoom-note">{mapFeedHint}</div>

        </section>
      </section>

    </main>
  );
}

export default App;
