const visiblePlaceLabels = new Set([
  'label_city',
  'label_city_capital',
  'label_town',
  'place_city',
  'place_city_large',
  'place_town',
]);
const railwayLayerIds = new Set([
  'bridge-railway',
  'bridge-railway-hatching',
  'railway',
  'railway-hatching',
  'railway_dashline',
]);

export function prepareMapStyle(style) {
  const customizedStyle = structuredClone(style);
  if (!Array.isArray(customizedStyle.layers) || !customizedStyle.sources?.openmaptiles) {
    throw new Error('The vector map style is missing its OpenMapTiles source or layers.');
  }

  customizedStyle.sources.openmaptiles.attribution = (
    '<a href="https://openfreemap.org/">OpenFreeMap</a> · '
    + '<a href="https://www.openmaptiles.org/">OpenMapTiles</a> · '
    + '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
  );
  if (customizedStyle.sources.ne2_shaded) {
    customizedStyle.sources.ne2_shaded.attribution = '<a href="https://www.naturalearthdata.com/">Natural Earth</a>';
  }
  customizedStyle.layers = customizedStyle.layers
    .filter((layer) => layer.type !== 'symbol' || visiblePlaceLabels.has(layer.id))
    .map((layer) => {
      if (visiblePlaceLabels.has(layer.id)) {
        return {
          ...layer,
          layout: {
            ...layer.layout,
            'icon-image': '',
            'icon-size': 0,
            'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
            'text-transform': 'none',
          },
          paint: {
            ...layer.paint,
            'text-color': '#343b3e',
            'text-halo-color': '#f8f4f0',
            'text-halo-width': 1.5,
          },
        };
      }

      if (railwayLayerIds.has(layer.id)) {
        return {
          ...layer,
          minzoom: 7,
          paint: {
            ...layer.paint,
            'line-color': layer.id === 'railway' ? '#526d7a' : '#18262d',
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              7,
              layer.id === 'railway' ? 0.8 : 1,
              12,
              layer.id === 'railway' ? 1.2 : 1.8,
              16,
              layer.id === 'railway' ? 2.5 : 3.2,
            ],
          },
        };
      }

      return layer;
    });

  return customizedStyle;
}
