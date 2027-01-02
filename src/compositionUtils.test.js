import assert from 'node:assert/strict';
import test from 'node:test';
import { getLiveVehiclePresentation, groupVehiclesByPosition } from './compositionUtils.js';

test('groups vehicles sharing a position as alternatives without reordering positions', () => {
  const first = { position: 1, type: '193' };
  const optionA = { position: 2, type: 'Bhv', alternative: false };
  const optionB = { position: 2, type: 'Bpee', alternative: false };
  const third = { position: 3, type: 'Bpmee' };

  assert.deepEqual(groupVehiclesByPosition([first, optionA, optionB, third]), [
    { position: 1, vehicles: [first] },
    { position: 2, vehicles: [optionA, optionB] },
    { position: 3, vehicles: [third] },
  ]);
});

test('matches coach diagrams by type and series while preserving the card photo', () => {
  assert.deepEqual(
    getLiveVehiclePresentation({ operator: 'START', type: 'Bpmee', series: '2076' }),
    {
      kind: 'coach',
      typeKey: 'bpmee',
      image: '/assets/vonatosszeallitas/kocsik/start/Bpmee_20_76.png',
      photo: '/assets/vagonweb/photos/bpmee.jpg',
      photoCredit: '© Thomas Niederl (2021)',
      diagramCredit: 'vonatosszeallitas.hu',
      diagramSourceUrl: 'http://www.vonatosszeallitas.hu/jarmuvek_mav_kocsik.html',
      fallbackImage: '/assets/vagonweb/diagrams/coach-generic.svg',
    },
  );
});

test('uses the catalog diagrams for MÁV coach types', () => {
  assert.equal(
    getLiveVehiclePresentation({ operator: 'START', type: 'ARmz', series: '8591.4' }).image,
    '/assets/vonatosszeallitas/kocsik/start/ARmz_85_91.png',
  );
  assert.equal(
    getLiveVehiclePresentation({ operator: 'START', type: 'Apee', series: '1044' }).image,
    '/assets/vonatosszeallitas/kocsik/start/Apee_10_44.png',
  );
});

test('uses credited catalog diagrams for train 5332 locomotive and Bmx coaches', () => {
  assert.deepEqual(
    getLiveVehiclePresentation({ operator: 'START', type: '431' }),
    {
      kind: 'locomotive',
      typeKey: null,
      image: '/assets/vonatosszeallitas/kocsik/start/431.png',
      photo: null,
      photoCredit: null,
      diagramCredit: 'vonatosszeallitas.hu',
      diagramSourceUrl: 'http://www.vonatosszeallitas.hu/jarmuvek_mav_mozdonyok.html',
      fallbackImage: '/assets/vagonweb/diagrams/locomotive.svg',
    },
  );
  assert.deepEqual(
    getLiveVehiclePresentation({ operator: 'START', type: 'Bmx', series: '2205' }),
    {
      kind: 'coach',
      typeKey: 'mavBmx2205',
      image: '/assets/vonatosszeallitas/kocsik/start/Bmx_22_05.png',
      photo: null,
      photoCredit: null,
      diagramCredit: 'vonatosszeallitas.hu',
      diagramSourceUrl: 'http://www.vonatosszeallitas.hu/jarmuvek_mav_motorvonatok.html',
      fallbackImage: '/assets/vagonweb/diagrams/coach-generic.svg',
    },
  );
  assert.equal(
    getLiveVehiclePresentation({ operator: 'START', type: 'Bmx', series: '2105' }).image,
    '/assets/vonatosszeallitas/kocsik/start/Bmx_21_05_regi.png',
  );
});

test('recognizes the numeric 815 type as a multiple unit, not a locomotive', () => {
  const presentation = getLiveVehiclePresentation({ operator: 'START', type: '815' });
  assert.equal(presentation.kind, 'multiple-unit');
  assert.equal(presentation.layout, 'full-trainset');
  assert.equal(
    presentation.image,
    '/assets/vonatosszeallitas/kocsik/start/815_kicsi.png',
  );
});

test('uses locomotive and generic local artwork for unmatched vehicle types', () => {
  assert.equal(
    getLiveVehiclePresentation({ operator: 'ELOC', type: '193' }).image,
    '/assets/vagonweb/diagrams/193-mav-b.png',
  );
  assert.equal(
    getLiveVehiclePresentation({ operator: 'START', type: 'UnknownCoach' }).image,
    '/assets/vagonweb/diagrams/coach-generic.svg',
  );
});
