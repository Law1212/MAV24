import { useEffect, useMemo, useRef } from 'react';
import * as L from 'leaflet';
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet';
import { setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useMap } from 'react-leaflet';
import { prepareMapStyle } from './mapStyle.js';

setWorkerUrl(maplibreWorkerUrl);

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/bright';

function ensureMapPane(map, name, zIndex) {
  const pane = map.getPane(name) ?? map.createPane(name);
  pane.style.zIndex = String(zIndex);
  return name;
}

export function VectorMapLayer() {
  const map = useMap();

  useEffect(() => {
    const controller = new AbortController();
    let layer;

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
          padding: 0,
          attributionControl: {
            customAttribution: style.sources.openmaptiles.attribution,
          },
        });
        layer.addTo(map);
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.error('Unable to load the OpenFreeMap vector map:', error);
        }
      }
    }

    addVectorLayer();
    return () => {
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
    const routeLayer = L.layerGroup();
    L.polyline(coordinates.map(({ coordinate }) => coordinate), {
      pane,
      color: '#315f9d',
      weight: 4,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(routeLayer);
    for (const { coordinate, isCurrent } of coordinates) {
      L.circleMarker(coordinate, {
        pane,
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

export function AnimatedTrainMarker({ vehicle, selected, onSelect }) {
  const map = useMap();
  const markerRef = useRef(null);
  const directionMarkerRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const pane = ensureMapPane(map, 'trainMarkerPane', 650);
    const marker = L.circleMarker([vehicle.latitude, vehicle.longitude], {
      pane,
      radius: 7,
      color: '#2f7439',
      weight: selected ? 3 : 2,
      fillColor: '#54b962',
      fillOpacity: 1,
    });
    const handleClick = () => onSelectRef.current();
    marker.on('click', handleClick);
    marker.addTo(map);
    markerRef.current = marker;

    return () => {
      marker.off('click', handleClick);
      marker.remove();
      directionMarkerRef.current?.remove();
      directionMarkerRef.current = null;
      markerRef.current = null;
    };
  }, [map, vehicle.id]);

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return undefined;

    marker.setStyle({
      color: '#2f7439',
      weight: selected ? 3 : 2,
      fillColor: '#54b962',
      fillOpacity: 1,
      dashArray: undefined,
    });
    const hasBearing = Number.isFinite(vehicle.bearing)
      && vehicle.bearing >= 0
      && vehicle.bearing < 360;
    let directionMarker = directionMarkerRef.current;
    if (hasBearing && !directionMarker) {
      const directionPane = ensureMapPane(map, 'trainDirectionPane', 660);
      directionMarker = L.marker(marker.getLatLng(), {
        pane: directionPane,
        icon: L.divIcon({
          className: 'train-direction-marker',
          html: '<svg class="train-direction-cue" viewBox="0 0 22 22" aria-hidden="true"><path class="train-direction-fill" d="M16 7.5 21 11 16 14.5Z"/><path class="train-direction-outline" d="M17.5 7.5 21 11 17.5 14.5"/></svg>',
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        }),
        interactive: false,
        keyboard: false,
      }).addTo(map);
      directionMarkerRef.current = directionMarker;
    }
    if (directionMarker && hasBearing) {
      directionMarker.setLatLng(marker.getLatLng());
      directionMarker.setOpacity(1);
      const directionElement = directionMarker.getElement();
      directionElement?.style.setProperty('--train-bearing', `${vehicle.bearing}deg`);
    } else if (directionMarker) {
      directionMarker.remove();
      directionMarkerRef.current = null;
    }

    const start = marker.getLatLng();
    const target = L.latLng(vehicle.latitude, vehicle.longitude);
    if (start.equals(target)) return undefined;

    const startedAt = performance.now();
    const duration = 1000;
    let frameId;
    const animate = (now) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - ((1 - progress) ** 3);
      marker.setLatLng([
        start.lat + ((target.lat - start.lat) * eased),
        start.lng + ((target.lng - start.lng) * eased),
      ]);
      directionMarkerRef.current?.setLatLng(marker.getLatLng());
      if (progress < 1) frameId = requestAnimationFrame(animate);
    };

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, [map, selected, vehicle.bearing, vehicle.latitude, vehicle.longitude]);

  return null;
}
