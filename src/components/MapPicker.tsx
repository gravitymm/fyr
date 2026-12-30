import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/** Цвета карты в светлой теме: лес почти белый, вода остаётся голубой. Включается в index.css */
export function LightMapFilter() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
      <filter id="fyr-light-map" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feColorMatrix values="0.618 0.674 -0.278 0 -0.034  -0.016 1.184 -0.178 0 0.001  -0.183 1.209 -0.040 0 0.002  0 0 0 1 0" />
      </filter>
    </svg>
  );
}

interface MapPickerProps {
  lat: number | null;
  lng: number | null;
  theme: 'dark' | 'light';
  readOnly?: boolean;
  heightClass?: string;
  onChange?: (coords: { lat: number; lng: number }) => void;
}

export function MapPicker({
  lat,
  lng,
  theme,
  readOnly = false,
  heightClass = 'h-48',
  onChange,
}: MapPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: lat !== null && lng !== null ? [lat, lng] : [55.75, 37.62],
      zoom: lat !== null && lng !== null ? (readOnly ? 13 : 11) : 5,
      zoomControl: !readOnly,
      dragging: !readOnly,
      scrollWheelZoom: !readOnly,
      doubleClickZoom: !readOnly,
      touchZoom: !readOnly,
      attributionControl: false,
    });

    const tileGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileGroupRef.current = tileGroup;

    if (!readOnly) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onChangeRef.current?.({
          lat: Number(e.latlng.lat.toFixed(5)),
          lng: Number(e.latlng.lng.toFixed(5)),
        });
      });
    }

    const timer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      markerRef.current = null;
    };
  }, [readOnly]);

  useEffect(() => {
    const group = tileGroupRef.current;
    if (!group) return;
    group.clearLayers();

    L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1', {
      subdomains: '0123',
      maxZoom: 18,
    }).addTo(group);
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (lat === null || lng === null) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      return;
    }

    if (!markerRef.current) {
      markerRef.current = L.circleMarker([lat, lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#00695c',
        fillOpacity: 1,
      }).addTo(map);
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }

    if (readOnly) {
      map.setView([lat, lng], 13, { animate: false });
    }
  }, [lat, lng, readOnly]);

  return (
    <>
      <LightMapFilter />
      <div
        ref={containerRef}
        className={`fyr-dark-map w-full ${heightClass} rounded-2xl overflow-hidden`}
        style={{ backgroundColor: 'var(--surface-2)' }}
      />
    </>
  );
}
