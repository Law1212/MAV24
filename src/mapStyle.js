export function prepareMapStyle(style) {
  const customizedStyle = structuredClone(style);
  if (!Array.isArray(customizedStyle.layers) || !customizedStyle.sources?.openmaptiles) {
    throw new Error('The vector map style is missing its OpenMapTiles source or layers.');
  }

  if (!customizedStyle.sources.openmaptiles.attribution) {
    customizedStyle.sources.openmaptiles.attribution = (
      '<a href="https://openfreemap.org/">OpenFreeMap</a> · '
      + '<a href="https://www.openmaptiles.org/">OpenMapTiles</a> · '
      + '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
    );
  }
  if (customizedStyle.sources.ne2_shaded && !customizedStyle.sources.ne2_shaded.attribution) {
    customizedStyle.sources.ne2_shaded.attribution = '<a href="https://www.naturalearthdata.com/">Natural Earth</a>';
  }

  return customizedStyle;
}
