import { useEffect, useMemo, useRef } from 'react';
import * as L from 'leaflet';
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet';
import { setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useMap } from 'react-leaflet';
import { prepareMapStyle } from './mapStyle.js';

setWorkerUrl(maplibreWorkerUrl);

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/bright';
const canvasRenderersByMap = new WeakMap();
const TRAIN_SOURCE_ID = 'mav24-live-trains';
const TRAIN_CIRCLE_LAYER_ID = 'mav24-live-train-circles';
const TRAIN_DIRECTION_LAYER_ID = 'mav24-live-train-directions';
const TRAIN_DIRECTION_IMAGE_ID = 'mav24-live-train-direction';

// Keep Leaflet circles on MapLibre's fractional-pixel camera instead of rounding them.
const SubpixelCircleMarker = L.CircleMarker.extend({
  _project() {
    const map = this._map;
    const containerPoint = map.project(this._latlng)
      .subtract(map.project(map.getCenter()))
      .add(map.getSize().divideBy(2));
    this._point = map.containerPointToLayerPoint(containerPoint);
    this._updateBounds();
  },
});

function ensureMapPane(map, name, zIndex) {
  const pane = map.getPane(name) ?? map.createPane(name);
  pane.style.zIndex = String(zIndex);
  return name;
}

function getPaddedCanvasRenderer(map, pane) {
  let renderers = canvasRenderersByMap.get(map);
  if (!renderers) {
    renderers = new Map();
    canvasRenderersByMap.set(map, renderers);
  }

  let renderer = renderers.get(pane);
  if (!renderer) {
    renderer = L.canvas({ pane, padding: 0.35 });
    renderer.addTo(map);
    renderers.set(pane, renderer);
  }
  return renderer;
}

function createTrainDirectionImage() {
  const canvas = document.createElement('canvas');
  canvas.width = 22;
  canvas.height = 22;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the train direction marker image.');

  context.beginPath();
  context.moveTo(16, 7.5);
  context.lineTo(21, 11);
  context.lineTo(16, 14.5);
  context.closePath();
  context.fillStyle = '#54b962';
  context.fill();

  context.beginPath();
  context.moveTo(17.5, 7.5);
  context.lineTo(21, 11);
  context.lineTo(17.5, 14.5);
  context.strokeStyle = '#2f7439';
  context.lineWidth = 1.8;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.stroke();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function advanceTrainPosition(marker, now) {
  if (marker.startedAt === null) return false;
  const progress = Math.min((now - marker.startedAt) / 1000, 1);
  const eased = 1 - ((1 - progress) ** 3);
  marker.latitude = marker.startLatitude + ((marker.targetLatitude - marker.startLatitude) * eased);
  marker.longitude = marker.startLongitude + ((marker.targetLongitude - marker.startLongitude) * eased);
  if (progress === 1) marker.startedAt = null;
  return marker.startedAt !== null;
}

export function SmoothWheelZoom() {
  const map = useMap();

  useEffect(() => {
    function updateWheelStrength() {
      const minZoom = map.getMinZoom();
      const maxZoom = map.getMaxZoom();
      const zoomRange = maxZoom - minZoom;
      const zoomProgress = Number.isFinite(zoomRange) && zoomRange > 0
        ? Math.max(0, Math.min(1, (map.getZoom() - minZoom) / zoomRange))
        : 0;
      const wheelNormalization = (L.Browser.mac ? 3 : 2) * window.devicePixelRatio;
      const wheelScale = 6 / wheelNormalization;
      map.options.wheelPxPerZoomLevel = (24 + (26 * zoomProgress)) * wheelScale;
    }

    let targetZoom = map.getZoom();
    let wheelDelta = 0;
    let wheelPoint = map.getSize().divideBy(2);
    let frameId = null;
    let lastFrameTime = null;

    function animateZoom(now) {
      frameId = null;
      if (wheelDelta !== 0) {
        const scale = map.options.wheelPxPerZoomLevel * 4;
        const scaledDelta = wheelDelta / scale;
        const zoomDelta = 4 * Math.log(2 / (1 + Math.exp(-Math.abs(scaledDelta)))) / Math.LN2;
        const direction = Math.sign(wheelDelta);
        targetZoom = Math.max(
          map.getMinZoom(),
          Math.min(map.getMaxZoom(), targetZoom + (direction * zoomDelta)),
        );
        wheelDelta = 0;
      }

      const currentZoom = map.getZoom();
      const difference = targetZoom - currentZoom;
      const elapsed = lastFrameTime === null ? 16.67 : Math.min(now - lastFrameTime, 50);
      lastFrameTime = now;
      if (Math.abs(difference) <= 0.001) {
        if (difference !== 0) {
          map.setZoomAround(wheelPoint, targetZoom, { animate: false });
        }
        lastFrameTime = null;
        return;
      }

      const nextZoom = currentZoom + (difference * (1 - Math.exp(-elapsed / 45)));
      map.setZoomAround(wheelPoint, nextZoom, { animate: false });
      frameId = requestAnimationFrame(animateZoom);
    }

    function handleWheel(event) {
      const delta = L.DomEvent.getWheelDelta(event);
      if (!delta) return;

      L.DomEvent.stop(event);
      if (frameId === null) {
        targetZoom = map.getZoom();
        lastFrameTime = null;
      }
      wheelDelta += delta;
      wheelPoint = map.mouseEventToContainerPoint(event);
      if (frameId === null) {
        frameId = requestAnimationFrame(animateZoom);
      }
    }

    updateWheelStrength();
    map.on('zoom', updateWheelStrength);
    map.getContainer().addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      map.off('zoom', updateWheelStrength);
      map.getContainer().removeEventListener('wheel', handleWheel);
      if (frameId !== null) cancelAnimationFrame(frameId);
    };
  }, [map]);

  return null;
}

export function VectorMapLayer({
  vehicles = [],
  selectedVehicleId = null,
  onSelect,
  onHover,
}) {
  const map = useMap();
  const trainDataRef = useRef({ vehicles, selectedVehicleId, onSelect, onHover });
  const syncVehiclesRef = useRef(null);
  trainDataRef.current = { vehicles, selectedVehicleId, onSelect, onHover };

  useEffect(() => {
    syncVehiclesRef.current?.();
  }, [selectedVehicleId, vehicles]);

  useEffect(() => {
    const controller = new AbortController();
    const trainMarkers = new Map();
    const state = {
      disposed: false,
      source: null,
      latestCollection: { type: 'FeatureCollection', features: [] },
      updateInFlight: false,
      sourceDirty: false,
      animationFrame: null,
      currentVehicles: new Map(),
    };
    let layer;
    let maplibreMap;
    let hoveredVehicleId = null;

    function publishTrainMarkers() {
      const source = state.source;
      if (!source || state.disposed) return;
      if (state.updateInFlight) {
        state.sourceDirty = true;
        return;
      }

      state.updateInFlight = true;
      state.sourceDirty = false;
      void source.setData(state.latestCollection).then(() => {
        state.updateInFlight = false;
        if (state.sourceDirty && !state.disposed) publishTrainMarkers();
      }).catch((error) => {
        state.updateInFlight = false;
        if (!state.disposed) {
          console.error('Unable to update live train markers:', error);
        }
      });
    }

    function renderTrainMarkers(now) {
      let hasMovingMarker = false;
      const features = [];
      for (const [id, marker] of trainMarkers) {
        hasMovingMarker = advanceTrainPosition(marker, now) || hasMovingMarker;
        const properties = {
          vehicleId: id,
          selected: marker.selected,
        };
        if (marker.bearing !== null) properties.bearing = marker.bearing;
        features.push({
          type: 'Feature',
          id,
          properties,
          geometry: {
            type: 'Point',
            coordinates: [marker.longitude, marker.latitude],
          },
        });
      }

      state.latestCollection = { type: 'FeatureCollection', features };
      publishTrainMarkers();
      if (hasMovingMarker && state.animationFrame === null) {
        state.animationFrame = requestAnimationFrame((frameTime) => {
          state.animationFrame = null;
          renderTrainMarkers(frameTime);
        });
      }
    }

    function syncVehicles() {
      if (state.disposed) return;
      const now = performance.now();
      const latestVehicles = trainDataRef.current.vehicles;
      const selectedId = trainDataRef.current.selectedVehicleId;
      const activeIds = new Set();
      const currentVehicles = new Map();

      for (const vehicle of latestVehicles) {
        if (!Number.isFinite(vehicle.latitude) || !Number.isFinite(vehicle.longitude)) continue;
        const id = String(vehicle.id);
        activeIds.add(id);
        currentVehicles.set(id, vehicle);
        let marker = trainMarkers.get(id);
        if (!marker) {
          marker = {
            latitude: vehicle.latitude,
            longitude: vehicle.longitude,
            startLatitude: vehicle.latitude,
            startLongitude: vehicle.longitude,
            targetLatitude: vehicle.latitude,
            targetLongitude: vehicle.longitude,
            startedAt: null,
            bearing: null,
            selected: false,
          };
          trainMarkers.set(id, marker);
        } else {
          advanceTrainPosition(marker, now);
          if (marker.targetLatitude !== vehicle.latitude || marker.targetLongitude !== vehicle.longitude) {
            marker.startLatitude = marker.latitude;
            marker.startLongitude = marker.longitude;
            marker.targetLatitude = vehicle.latitude;
            marker.targetLongitude = vehicle.longitude;
            marker.startedAt = now;
          }
        }

        marker.bearing = Number.isFinite(vehicle.bearing)
          && vehicle.bearing >= 0
          && vehicle.bearing < 360
          ? vehicle.bearing
          : null;
        marker.selected = id === String(selectedId);
      }

      for (const id of trainMarkers.keys()) {
        if (!activeIds.has(id)) trainMarkers.delete(id);
      }
      state.currentVehicles = currentVehicles;
      renderTrainMarkers(now);
    }

    function addTrainLayers() {
      if (controller.signal.aborted || state.disposed) return;
      maplibreMap.addImage(TRAIN_DIRECTION_IMAGE_ID, createTrainDirectionImage());
      maplibreMap.addSource(TRAIN_SOURCE_ID, {
        type: 'geojson',
        data: state.latestCollection,
      });
      maplibreMap.addLayer({
        id: TRAIN_CIRCLE_LAYER_ID,
        type: 'circle',
        source: TRAIN_SOURCE_ID,
        paint: {
          'circle-radius': 7,
          'circle-color': '#54b962',
          'circle-stroke-color': '#2f7439',
          'circle-stroke-width': ['case', ['boolean', ['get', 'selected'], false], 3, 2],
          'circle-opacity': 1,
        },
      });
      maplibreMap.addLayer({
        id: TRAIN_DIRECTION_LAYER_ID,
        type: 'symbol',
        source: TRAIN_SOURCE_ID,
        filter: ['has', 'bearing'],
        layout: {
          'icon-image': TRAIN_DIRECTION_IMAGE_ID,
          'icon-rotate': ['-', ['get', 'bearing'], 90],
          'icon-rotation-alignment': 'viewport',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
      state.source = maplibreMap.getSource(TRAIN_SOURCE_ID);
      renderTrainMarkers(performance.now());
    }

    function handleMapClick(event) {
      if (!maplibreMap?.getLayer(TRAIN_CIRCLE_LAYER_ID)) return;
      const clickPoint = maplibreMap.project([event.latlng.lng, event.latlng.lat]);
      const [feature] = maplibreMap.queryRenderedFeatures(clickPoint, {
        layers: [TRAIN_CIRCLE_LAYER_ID],
      });
      const vehicle = state.currentVehicles.get(String(feature?.properties?.vehicleId));
      if (vehicle) trainDataRef.current.onSelect?.(vehicle);
    }

    function clearHoveredVehicle() {
      if (hoveredVehicleId === null) return;
      hoveredVehicleId = null;
      map.getContainer().classList.remove('has-live-train-hover');
      trainDataRef.current.onHover?.(null, null);
    }

    function handleMapMouseMove(event) {
      if (!maplibreMap?.getLayer(TRAIN_CIRCLE_LAYER_ID)) return;
      const pointer = maplibreMap.project([event.latlng.lng, event.latlng.lat]);
      const [feature] = maplibreMap.queryRenderedFeatures(pointer, {
        layers: [TRAIN_CIRCLE_LAYER_ID],
      });
      const vehicleId = feature ? String(feature.properties.vehicleId) : null;
      if (vehicleId === hoveredVehicleId) return;

      hoveredVehicleId = vehicleId;
      map.getContainer().classList.toggle('has-live-train-hover', vehicleId !== null);
      const vehicle = vehicleId ? state.currentVehicles.get(vehicleId) : null;
      const marker = vehicleId ? trainMarkers.get(vehicleId) : null;
      trainDataRef.current.onHover?.(
        vehicle ?? null,
        marker ? { latitude: marker.latitude, longitude: marker.longitude } : null,
      );
    }

    async function addVectorLayer() {
      try {
        const response = await fetch(MAP_STYLE_URL, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`Map style request failed with HTTP ${response.status}.`);
        }

        const style = prepareMapStyle(await response.json());
        if (controller.signal.aborted) return;

        layer = maplibreGL({
          style,
          interactive: false,
          padding: 0.15,
          attributionControl: {
            customAttribution: style.sources.openmaptiles.attribution,
          },
        });
        layer.addTo(map);
        maplibreMap = layer.getMaplibreMap();
        maplibreMap.once('load', addTrainLayers);
        if (maplibreMap.loaded()) addTrainLayers();
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.error('Unable to load the OpenFreeMap vector map:', error);
        }
      }
    }

    syncVehiclesRef.current = syncVehicles;
    map.on('click', handleMapClick);
    map.on('mousemove', handleMapMouseMove);
    map.getContainer().addEventListener('mouseleave', clearHoveredVehicle);
    addVectorLayer();
    return () => {
      state.disposed = true;
      syncVehiclesRef.current = null;
      map.off('click', handleMapClick);
      map.off('mousemove', handleMapMouseMove);
      map.getContainer().removeEventListener('mouseleave', clearHoveredVehicle);
      map.getContainer().classList.remove('has-live-train-hover');
      if (maplibreMap) maplibreMap.off('load', addTrainLayers);
      if (state.animationFrame !== null) cancelAnimationFrame(state.animationFrame);
      controller.abort();
      if (layer && map.hasLayer(layer)) map.removeLayer(layer);
    };
  }, [map]);

  return null;
}

export function SelectedRouteOverlay({ stops, currentStopSequence, focusKey }) {
  const map = useMap();
  const lastFocusedRouteRef = useRef(null);
  const coordinates = useMemo(() => stops
    .filter((stop) => Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude))
    .map((stop) => ({
      coordinate: [stop.latitude, stop.longitude],
      isCurrent: stop.sequence === currentStopSequence,
    })), [currentStopSequence, stops]);
  const routeSignature = coordinates
    .map(({ coordinate }) => coordinate.join(','))
    .join('|');

  useEffect(() => {
    if (!focusKey) {
      lastFocusedRouteRef.current = null;
      return;
    }

    if (coordinates.length === 0) return;
    const focusId = `${focusKey}:${routeSignature}`;
    if (lastFocusedRouteRef.current === focusId) return;

    if (coordinates.length > 1) {
      map.fitBounds(L.latLngBounds(coordinates.map(({ coordinate }) => coordinate)), {
        padding: [32, 32],
        maxZoom: 9,
      });
    } else {
      map.setView(coordinates[0].coordinate, Math.max(map.getZoom(), 8));
    }
    lastFocusedRouteRef.current = focusId;
  }, [coordinates, focusKey, map, routeSignature]);

  useEffect(() => {
    if (coordinates.length < 2) return undefined;

    const pane = ensureMapPane(map, 'trainRoutePane', 450);
    const renderer = getPaddedCanvasRenderer(map, pane);
    const routeLayer = L.layerGroup();
    L.polyline(coordinates.map(({ coordinate }) => coordinate), {
      pane,
      renderer,
      color: '#315f9d',
      weight: 4,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(routeLayer);
    for (const { coordinate, isCurrent } of coordinates) {
      new SubpixelCircleMarker(coordinate, {
        pane,
        renderer,
        radius: isCurrent ? 8 : 5,
        color: '#3158a7',
        weight: isCurrent ? 3 : 2,
        fillColor: isCurrent ? '#5bc96d' : '#f2f5f7',
        fillOpacity: 1,
        interactive: false,
      }).addTo(routeLayer);
    }
    routeLayer.addTo(map);
    return () => routeLayer.remove();
  }, [coordinates, map]);

  return null;
}
