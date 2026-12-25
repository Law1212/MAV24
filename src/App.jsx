import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, ZoomControl } from 'react-leaflet';
import { coachTypes, compositions, trains } from './data.js';
import { findComposition, getPresentCoaches } from './trainUtils.js';

const copy = {
  en: {
    network: 'Hungary rail network',
    sampleData: 'SCHEDULED SAMPLE',
    about: 'About this project',
    trainCount: 'SCHEDULED TRAINS',
    heading: <>Find your<br />train<span className="heading-period">.</span></>,
    intro: 'Explore 2027 timetable examples and their planned carriage compositions. No live train data is included.',
    searchLabel: 'Search trains',
    searchPlaceholder: 'Train, route or destination',
    noSearchResults: 'No scheduled examples match that search.',
    mapLabel: 'SCHEDULED EXAMPLES',
    mapHint: 'Schedule-only data · no live train positions are shown',
    mapAria: 'Train map',
    mapAttribution: 'OpenStreetMap contributors',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    details: 'SCHEDULED SERVICE',
    scheduleOnly: 'NO LIVE DATA',
    from: 'FROM',
    to: 'TO',
    routeStations: 'STATIONS ALONG THE ROUTE',
    routeNote: 'Listed route points are indicative; check the official timetable before travel.',
    vagonwebSource: 'VagonWeb 2027 reference',
    stops: (count) => `${count} listed points`,
    firstCoach: 'FIRST CARRIAGE',
    representativePhoto: 'REPRESENTATIVE PHOTO',
    composition: 'PLANNED COMPOSITION',
    coachOrder: 'Listed in running order',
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
    mapCredits: 'Map data © OpenStreetMap contributors.',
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
    sampleData: 'MENETRENDI MINTA',
    about: 'A projektről',
    trainCount: 'MENETRENDI JÁRATOK',
    heading: <>Találd meg<br />a vonatod<span className="heading-period">.</span></>,
    intro: 'Fedezd fel a 2027-es menetrendi mintákat és tervezett kocsisorrendjüket. Élő vonatadatok nincsenek.',
    searchLabel: 'Vonatok keresése',
    searchPlaceholder: 'Vonat, útvonal vagy célállomás',
    noSearchResults: 'Nincs ilyen menetrendi minta.',
    mapLabel: 'MENETRENDI MINTÁK',
    mapHint: 'Csak menetrendi adatok · élő vonatpozíciók nem jelennek meg',
    mapAria: 'Vonattérkép',
    mapAttribution: 'OpenStreetMap közreműködők',
    zoomIn: 'Nagyítás',
    zoomOut: 'Kicsinyítés',
    details: 'MENETRENDI JÁRAT',
    scheduleOnly: 'NINCS ÉLŐ ADAT',
    from: 'INDULÁS',
    to: 'ÉRKEZÉS',
    routeStations: 'ÚTVONAL ÁLLOMÁSAI',
    routeNote: 'A felsorolt útvonal tájékoztató jellegű; utazás előtt ellenőrizd a hivatalos menetrendet.',
    vagonwebSource: 'VagonWeb 2027 adatlap',
    stops: (count) => `${count} felsorolt pont`,
    firstCoach: 'ELSŐ KOCSI',
    representativePhoto: 'A TÍPUS FOTÓJA',
    composition: 'TERVEZETT KOCSISORREND',
    coachOrder: 'Felsorolás sorrendben',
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
    mapCredits: 'Térképadatok: © OpenStreetMap közreműködők.',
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

function App() {
  const [language, setLanguage] = useState('en');
  const [selectedTrainNumber, setSelectedTrainNumber] = useState(trains[0].trainNumber);
  const [selectedDate, setSelectedDate] = useState('2027-01-15');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const detailCardRef = useRef(null);
  const text = copy[language];
  const selectedTrain = trains.find((train) => train.trainNumber === selectedTrainNumber) ?? trains[0];
  const matchingTrains = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return trains;
    return trains.filter((train) => (
      `${train.trainNumber} ${train.name} ${train.from} ${train.to} ${train.stations.join(' ')}`.toLocaleLowerCase().includes(needle)
    ));
  }, [language, query]);
  const composition = findComposition(selectedTrain.trainNumber, selectedDate, compositions);
  const presentCoaches = getPresentCoaches(composition);
  const firstCoach = presentCoaches[0];
  const firstCoachType = firstCoach ? coachTypes[firstCoach.coachTypeId] : null;
  const firstCoachText = firstCoachType ? text.coachTypes[firstCoachType.id] : null;

  useEffect(() => {
    document.documentElement.lang = text.locale;
    document.title = `MÁV24 — ${text.documentTitle}`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', text.metaDescription);
  }, [text]);

  useEffect(() => {
    const detailCard = detailCardRef.current;
    detailCard?.scrollTo({ top: 0 });
    detailCard?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [selectedTrainNumber]);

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
          <span className="demo-label">{text.sampleData}</span>
        </div>
        <div className="topbar-actions">
          <div className="language-switch" role="group" aria-label={text.language}>
            <button type="button" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>EN</button>
            <button type="button" aria-pressed={language === 'hu'} onClick={() => setLanguage('hu')}>HU</button>
          </div>
          <button className="about-button" type="button" onClick={() => document.getElementById('credits')?.scrollIntoView({ behavior: 'smooth' })}>
            {text.about} <span aria-hidden="true">↗</span>
          </button>
        </div>
      </header>

      <section className="workspace">
        <aside className="train-sidebar">
          <div className="sidebar-heading">
            <div className="eyebrow">{text.trainCount} <span className="count-pill">{trains.length}</span></div>
            <h1>{text.heading}</h1>
            <p>{text.intro}</p>
          </div>

          <article className="detail-card" ref={detailCardRef}>
            <div className="detail-topline">
              <span className="detail-kicker">{text.details}</span>
              <span className="running-status"><i />{text.scheduleOnly}</span>
            </div>
            <div className="service-heading">
              <div>
                <div className="service-number">{selectedTrain.trainNumber}</div>
                <h2>{selectedTrain.name}</h2>
              </div>
              <span className="service-period">{text.planned}</span>
            </div>
            {firstCoach && firstCoachType && firstCoachText && (
              <figure className="lead-coach">
                <div className="lead-coach-photo">
                  <img
                    src={firstCoachType.photo}
                    alt={`${firstCoachText[0]} — ${text.representativePhoto}`}
                    loading="eager"
                  />
                  <span className="lead-coach-order">{text.firstCoach} · {firstCoach.coachId.slice(firstCoach.coachId.lastIndexOf('-') + 1)}</span>
                  <span className="lead-photo-note">{text.representativePhoto}</span>
                </div>
                <figcaption className="lead-coach-caption">
                  <div className="lead-coach-details">
                    <strong>{firstCoachText[0]}</strong>
                    <span>{firstCoachText[1]} · {firstCoachType.seats} {text.seats}</span>
                    <a href={firstCoachType.galleryUrl} target="_blank" rel="noreferrer">
                      {firstCoachType.photoCredit} · {text.vagonwebSource}
                    </a>
                  </div>
                  <img src={firstCoachType.diagram} alt="" />
                </figcaption>
              </figure>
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
                <div className="coach-summary">{text.carriages(presentCoaches.length)} <span>·</span> {text.planned}</div>
                <div className="coach-list">
                  {presentCoaches.map((coach, index) => {
                    const type = coachTypes[coach.coachTypeId];
                    const coachText = text.coachTypes[type.id];
                    return (
                      <div className="coach-row" key={coach.coachId}>
                        <span className="coach-index">{String(index + 1).padStart(2, '0')}</span>
                        <div className="coach-visuals">
                          <img className="coach-photo-thumb" src={type.photo} alt="" loading="lazy" />
                          <img className="coach-diagram" src={type.diagram} alt="" loading="lazy" />
                        </div>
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
                        </div>
                      </div>
                    );
                  })}
                  {presentCoaches.length === 0 && <div className="no-coaches">{text.noCoaches}</div>}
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

        </aside>

        <section className="map-stage" aria-label={text.mapAria}>
          <MapContainer center={[47.16, 19.45]} zoom={7} minZoom={6} maxZoom={12} scrollWheelZoom zoomControl={false}>
            <TileLayer
              attribution={`&copy; <a href="https://www.openstreetmap.org/copyright">${text.mapAttribution}</a>`}
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <ZoomControl position="topleft" zoomInTitle={text.zoomIn} zoomOutTitle={text.zoomOut} />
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
                  if (event.key === 'Enter' && matchingTrains[0]) {
                    setSelectedTrainNumber(matchingTrains[0].trainNumber);
                    setQuery('');
                    setSearchOpen(false);
                  }
                }}
              />
            </label>
            {searchOpen && (
              <div className="search-results" id="train-search-results">
                {matchingTrains.map((train) => (
                  <button
                    className="search-result"
                    key={train.trainNumber}
                    type="button"
                    onClick={() => {
                      setSelectedTrainNumber(train.trainNumber);
                      setQuery('');
                      setSearchOpen(false);
                    }}
                  >
                    <strong>{train.trainNumber}</strong>
                    <span>{train.name}</span>
                    <small>{train.from} → {train.to}</small>
                  </button>
                ))}
                {matchingTrains.length === 0 && <div className="empty-search">{text.noSearchResults}</div>}
              </div>
            )}
          </div>
          <div className="map-label"><span className="map-label-dot" />{text.mapLabel}</div>
          <div className="map-zoom-note">{text.mapHint}</div>

        </section>
      </section>

      <footer id="credits" className="credits">
        <span>{text.mapCredits}</span>
      </footer>
    </main>
  );
}

export default App;
