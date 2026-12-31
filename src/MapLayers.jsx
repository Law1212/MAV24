import { useEffect, useMemo, useRef } from 'react';
import * as L from 'leaflet';
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet';
import { setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useMap } from 'react-leaflet';
import { prepareMapStyle } from './mapStyle.js';

setWorkerUrl(maplibreWorkerUrl);

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/bright';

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

    const routeLayer = L.layerGroup();
    L.polyline(coordinates.map(({ coordinate }) => coordinate), {
      color: '#315f9d',
      weight: 4,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(routeLayer);
    for (const { coordinate, isCurrent } of coordinates) {
      L.circleMarker(coordinate, {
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
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const marker = L.circleMarker([vehicle.latitude, vehicle.longitude], {
      radius: 7,
      color: selected ? '#3158a7' : '#24282a',
      weight: selected ? 3 : 2,
      fillColor: selected ? '#5bc96d' : '#ffcc32',
      fillOpacity: vehicle.positionStale ? 0.5 : 1,
      dashArray: vehicle.positionStale ? '3 3' : undefined,
    });
    const handleClick = () => onSelectRef.current();
    marker.on('click', handleClick);
    marker.addTo(map);
    markerRef.current = marker;

    return () => {
      marker.off('click', handleClick);
      marker.remove();
      markerRef.current = null;
    };
  }, [map, vehicle.id]);

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return undefined;

    marker.setStyle({
      color: selected ? '#3158a7' : '#24282a',
      weight: selected ? 3 : 2,
      fillColor: selected ? '#5bc96d' : '#ffcc32',
      fillOpacity: vehicle.positionStale ? 0.5 : 1,
      dashArray: vehicle.positionStale ? '3 3' : undefined,
    });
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
      if (progress < 1) frameId = requestAnimationFrame(animate);
    };

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, [selected, vehicle.latitude, vehicle.longitude, vehicle.positionStale]);

  return null;
}
