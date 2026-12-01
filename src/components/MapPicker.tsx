import { useEffect, useRef } from 'react';
import L from 'leaflet';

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
        fillColor: '#141418',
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
    <div
      ref={containerRef}
      className={`fyr-dark-map w-full ${heightClass} rounded-xl overflow-hidden border`}
      style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface-2)' }}
    />
  );
}
