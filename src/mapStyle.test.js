import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareMapStyle } from './mapStyle.js';

test('preserves custom map layers and existing source attributions', () => {
  const style = {
    sources: {
      openmaptiles: { type: 'vector', attribution: 'Custom map attribution' },
      ne2_shaded: { type: 'raster', attribution: 'Custom raster attribution' },
      'hu-mask': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'label_water', type: 'symbol', layout: { visibility: 'visible' } },
      { id: 'railway', type: 'line', paint: { 'line-color': '#d12' } },
      { id: 'hu-mask', type: 'fill', source: 'hu-mask' },
    ],
  };

  const result = prepareMapStyle(style);

  assert.deepEqual(result.layers, style.layers);
  assert.equal(result.sources.openmaptiles.attribution, 'Custom map attribution');
  assert.equal(result.sources.ne2_shaded.attribution, 'Custom raster attribution');
  assert.notEqual(result, style);
  assert.equal(style.sources.openmaptiles.attribution, 'Custom map attribution');
});

test('adds fallback attributions only when a source does not define one', () => {
  const result = prepareMapStyle({
    sources: {
      openmaptiles: { type: 'vector' },
      ne2_shaded: { type: 'raster' },
    },
    layers: [],
  });

  assert.match(result.sources.openmaptiles.attribution, /OpenStreetMap/);
  assert.match(result.sources.ne2_shaded.attribution, /Natural Earth/);
});

test('map style rejects missing vector source or layers', () => {
  assert.throws(() => prepareMapStyle({ sources: {}, layers: [] }), /OpenMapTiles source or layers/);
});
