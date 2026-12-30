import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareMapStyle } from './mapStyle.js';

test('map style keeps only town/city symbol labels and emphasizes regional rail lines', () => {
  const style = {
    sources: {
      openmaptiles: { type: 'vector' },
      ne2_shaded: { type: 'raster' },
    },
    layers: [
      { id: 'label_city', type: 'symbol', layout: { 'text-field': 'old city name' }, paint: {} },
      { id: 'label_city_capital', type: 'symbol', layout: {}, paint: {} },
      { id: 'label_town', type: 'symbol', layout: {}, paint: {} },
      { id: 'label_village', type: 'symbol', layout: {}, paint: {} },
      { id: 'label_other', type: 'symbol', layout: {}, paint: {} },
      { id: 'railway', type: 'line', paint: {} },
      { id: 'railway-hatching', type: 'line', paint: {} },
      { id: 'bridge-railway', type: 'line', paint: {} },
      { id: 'water', type: 'fill', paint: {} },
    ],
  };

  const result = prepareMapStyle(style);

  assert.deepEqual(result.layers.map(({ id }) => id), [
    'label_city',
    'label_city_capital',
    'label_town',
    'railway',
    'railway-hatching',
    'bridge-railway',
    'water',
  ]);
  assert.deepEqual(result.layers[0].layout['text-field'], ['coalesce', ['get', 'name:latin'], ['get', 'name']]);
  assert.equal(result.layers[0].layout['icon-image'], '');
  assert.equal(result.layers[4].minzoom, 7);
  assert.match(result.sources.openmaptiles.attribution, /OpenStreetMap/);
  assert.equal(style.sources.openmaptiles.attribution, undefined);
});

test('map style rejects missing vector source or layers', () => {
  assert.throws(() => prepareMapStyle({ sources: {}, layers: [] }), /OpenMapTiles source or layers/);
});
