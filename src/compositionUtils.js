import { coachTypes } from './data.js';
import { vehicleDiagrams } from './vehicleDiagramCatalog.js';

const coachDiagramPaths = {
  beelm: 'beelm.png',
  bmz: 'bmz.png',
  amz: 'amz.png',
  bbdpmz: 'bbdpmz.png',
  apeer: 'apeer.png',
  bpeer: 'bpeer.png',
  zsskBmz: 'zssk-bmz.png',
  bpee: 'bpee.png',
  bdmpee: 'bdmpee.png',
  bpmee: 'bpmee.png',
  armz: 'https://www.vagonweb.cz/popisy/img/START/ARmz-8591-4-a.png',
  apee: 'https://www.vagonweb.cz/popisy/img/START/Apee-1044-a.png',
  mavBmx2205: 'https://www.vagonweb.cz/popisy/img/START/Bpmee_2205_m-a.png',
};

const locomotiveDiagramPaths = {
  '193': '/assets/vagonweb/diagrams/193-mav-b.png',
  '431': 'https://www.vagonweb.cz/popisy/img/START/431-a.png',
};

const coachTypeAliases = [
  ['beelm', /^beelm$/i],
  ['bmz', /^bmz$/i],
  ['amz', /^amz$/i],
  ['bbdpmz', /^bbdpmz$/i],
  ['apeer', /^apeer$/i],
  ['bpeer', /^bpeer$/i],
  ['bpee', /^bpee$/i],
  ['bdmpee', /^bdmpee$/i],
  ['bpmee', /^bpmee$/i],
  ['armz', /^armz$/i],
  ['apee', /^apee$/i],
];

function getVehicleTypePrefix(value) {
  return /^\(?([\p{L}\d]+)/u.exec(String(value ?? '').trim())?.[1].toLowerCase() ?? '';
}

function getVehicleTypeDigits(value) {
  return String(value ?? '')
    .replace(/^\(?[\p{L}\d]+\)?/u, '')
    .replace(/\D/g, '');
}

function findVehicleDiagram(type, series, category) {
  const typePrefix = getVehicleTypePrefix(type);
  const matches = vehicleDiagrams.filter((diagram) => (
    diagram.category === category && getVehicleTypePrefix(diagram.type) === typePrefix
  ));
  if (!matches.length) return null;

  const seriesDigits = String(series ?? '').replace(/\D/g, '');
  if (!seriesDigits) return matches[0];

  const exactSeries = matches.find((diagram) => {
    const diagramSeriesDigits = getVehicleTypeDigits(diagram.type);
    return diagramSeriesDigits
      && (diagramSeriesDigits.includes(seriesDigits) || seriesDigits.includes(diagramSeriesDigits));
  });
  if (exactSeries) return exactSeries;
  return matches.some((diagram) => getVehicleTypeDigits(diagram.type)) ? null : matches[0];
}

function getDiagramAttribution(diagram) {
  return diagram
    ? { diagramCredit: 'vonatosszeallitas.hu', diagramSourceUrl: diagram.sourceUrl }
    : { diagramCredit: null, diagramSourceUrl: null };
}

export function groupVehiclesByPosition(vehicles = []) {
  const groups = new Map();
  vehicles.forEach((vehicle, index) => {
    const position = Number.isInteger(vehicle.position) ? vehicle.position : index + 1;
    const group = groups.get(position) ?? [];
    group.push(vehicle);
    groups.set(position, group);
  });
  return [...groups].map(([position, items]) => ({ position, vehicles: items }));
}

export function getLiveVehiclePresentation(vehicle) {
  const type = String(vehicle.type ?? '').trim();
  const series = String(vehicle.series ?? '').trim();
  const operator = String(vehicle.operator ?? '').trim().toUpperCase();
  const classes = Array.isArray(vehicle.classes) ? vehicle.classes : [];
  const locomotiveDiagram = findVehicleDiagram(type, series, 'locomotive');
  const multipleUnitDiagram = findVehicleDiagram(type, series, 'multiple-unit');
  const isLocomotive = ['ELOC', 'DLOC', 'PARNI'].includes(operator)
    || Boolean(locomotiveDiagram)
    || (!multipleUnitDiagram
      && !classes.length
      && !vehicle.locked
      && !vehicle.photos_url
      && /^\d{3,4}$/.test(type));

  if (isLocomotive) {
    const fallbackImage = '/assets/vagonweb/diagrams/locomotive.svg';
    return {
      kind: 'locomotive',
      typeKey: null,
      image: locomotiveDiagram?.image ?? locomotiveDiagramPaths[type] ?? fallbackImage,
      photo: null,
      photoCredit: null,
      ...getDiagramAttribution(locomotiveDiagram),
      fallbackImage,
    };
  }

  if (multipleUnitDiagram) {
    return {
      kind: 'multiple-unit',
      layout: multipleUnitDiagram.layout,
      typeKey: null,
      image: multipleUnitDiagram.image,
      photo: null,
      photoCredit: null,
      ...getDiagramAttribution(multipleUnitDiagram),
      fallbackImage: '/assets/vagonweb/diagrams/multiple-unit.svg',
    };
  }

  const typeKey = type.toLocaleLowerCase() === 'bmz' && operator === 'ZSSK'
    ? 'zsskBmz'
    : type.toLocaleLowerCase() === 'bmx' && series === '2205'
      ? 'mavBmx2205'
      : coachTypeAliases.find(([, pattern]) => pattern.test(type))?.[0] ?? null;
  const knownType = typeKey ? coachTypes[typeKey] : null;
  const diagramPath = typeKey ? coachDiagramPaths[typeKey] : null;
  const coachDiagram = findVehicleDiagram(type, series, 'coach');
  if (typeKey || coachDiagram) {
    const fallbackImage = diagramPath
      ? diagramPath.startsWith('https://')
        ? diagramPath
        : `/assets/vagonweb/diagrams/${diagramPath}`
      : '/assets/vagonweb/diagrams/coach-generic.svg';
    return {
      kind: 'coach',
      typeKey,
      image: coachDiagram?.image ?? fallbackImage,
      photo: knownType?.photo ?? null,
      photoCredit: knownType?.photoCredit ?? null,
      ...getDiagramAttribution(coachDiagram),
      fallbackImage: '/assets/vagonweb/diagrams/coach-generic.svg',
    };
  }

  const isMultipleUnit = /^\d{3,4}$/.test(type) || /mot$/i.test(type);
  const fallbackImage = `/assets/vagonweb/diagrams/${isMultipleUnit ? 'multiple-unit' : 'coach-generic'}.svg`;
  return {
    kind: isMultipleUnit ? 'multiple-unit' : 'coach',
    typeKey: null,
    image: fallbackImage,
    photo: null,
    photoCredit: null,
    ...getDiagramAttribution(null),
    fallbackImage,
  };
}
