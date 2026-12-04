import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { ArrowUpRight, Lock, MapPin } from 'lucide-react';
import type { Photo } from '../../shared/types';

interface MapViewProps {
  photos: Photo[];
  theme: 'dark' | 'light';
  onOpenPhoto: (photo: Photo) => void;
}

export function MapView({ photos, theme, onOpenPhoto }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const mappedPhotos = useMemo(
    () => photos.filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number'),
    [photos]
  );

  const placeChips = useMemo(() => {
    const map = new Map<string, { name: string; count: number; photo: Photo }>();
    for (const p of mappedPhotos) {
      const name = p.place?.trim();
      if (!name) continue;
      const cur = map.get(name);
      if (cur) cur.count += 1;
      else map.set(name, { name, count: 1, photo: p });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [mappedPhotos]);

  const [selectedId, setSelectedId] = useState<string | null>(mappedPhotos[0]?.id ?? null);
  const selectedPhoto = useMemo(
    () => mappedPhotos.find((p) => p.id === selectedId) || mappedPhotos[0] || null,
    [mappedPhotos, selectedId]
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [57.5, 36.5],
      zoom: 4,
      zoomControl: true,
      attributionControl: true,
    });

    const tileGroup = L.layerGroup().addTo(map);
    const markersGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileGroupRef.current = tileGroup;
    markersLayerRef.current = markersGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = tileGroupRef.current;
    if (!group) return;

    group.clearLayers();
    L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1', {
      subdomains: '0123',
      maxZoom: 18,
      attribution: '&copy; 2GIS',
    }).addTo(group);
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (mappedPhotos.length === 0) return;

    const bounds = L.latLngBounds([]);

    for (const photo of mappedPhotos) {
      if (photo.lat === null || photo.lng === null) continue;
      const isSelected = selectedPhoto?.id === photo.id;
      const border = isSelected
        ? '#ffffff'
        : photo.isPrivate
          ? '#f45c6c'
          : 'rgba(255,255,255,0.5)';
      const size = isSelected ? 46 : 38;

      const icon = L.divIcon({
        className: 'fyr-map-pin',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `
          <div style="
            width:${size}px;
            height:${size}px;
            border-radius:14px;
            overflow:hidden;
            border:2px solid ${border};
            box-shadow:0 8px 20px rgba(0,0,0,0.45);
            background:#14161b;
            transform:${isSelected ? 'scale(1.06)' : 'scale(1)'};
            transition:transform 150ms ease;
          ">
            <img src="${photo.thumbUrl}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" />
          </div>
        `,
      });

      const marker = L.marker([photo.lat, photo.lng], {
        icon,
        zIndexOffset: isSelected ? 500 : 0,
      });

      marker.on('click', () => {
        setSelectedId(photo.id);
      });

      marker.addTo(layer);
      bounds.extend([photo.lat, photo.lng]);
    }

    if (bounds.isValid() && !map.getBounds().contains(bounds)) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 12 });
    }
  }, [mappedPhotos, selectedPhoto?.id]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mappedPhotos.length === 0) return;
    const bounds = L.latLngBounds(mappedPhotos.map((p) => [p.lat!, p.lng!] as [number, number]));
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [52, 52], maxZoom: 12 });
    }
  }, [mappedPhotos.length]);

  function focusPhoto(photo: Photo) {
    setSelectedId(photo.id);
    if (mapRef.current && photo.lat !== null && photo.lng !== null) {
      mapRef.current.flyTo([photo.lat, photo.lng], Math.max(mapRef.current.getZoom(), 11), {
        duration: 0.6,
      });
    }
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center gap-2">
        <h1 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
          карта
        </h1>
        <span
          className="text-xs font-mono px-2 py-0.5 rounded-full tabular-nums"
          style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
        >
          {mappedPhotos.length} с GPS
        </span>
      </div>

      <div
        className="fyr-dark-map relative rounded-3xl overflow-hidden border h-[calc(100vh-16rem)] md:h-[calc(100vh-13rem)] min-h-[340px]"
        style={{
          borderColor: 'var(--border)',
          backgroundColor: 'var(--surface)',
        }}
      >
        <div ref={containerRef} className="w-full h-full z-10" />

        {mappedPhotos.length === 0 && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 p-6 text-center pointer-events-none">
            <div
              className="px-4 py-3 rounded-2xl border backdrop-blur-md"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
            >
              <MapPin className="w-5 h-5 mx-auto mb-1.5" style={{ color: 'var(--muted)' }} />
              <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                Нет фото с координатами
              </div>
            </div>
          </div>
        )}

        {selectedPhoto && (
          <div
            className="animate-fade-in absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-auto sm:w-96 z-20 rounded-2xl border p-2.5 shadow-2xl backdrop-blur-xl flex items-center gap-3"
            style={{
              backgroundColor: theme === 'dark' ? 'rgba(20, 22, 27, 0.92)' : 'rgba(255, 255, 255, 0.94)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <img
              src={selectedPhoto.thumbUrl}
              alt={selectedPhoto.title}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                  {selectedPhoto.title}
                </span>
                {selectedPhoto.isPrivate && (
                  <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--danger)' }} />
                )}
              </div>
              <div className="text-xs truncate mt-0.5" style={{ color: 'var(--muted)' }}>
                {[selectedPhoto.place, selectedPhoto.camera, selectedPhoto.focalLength]
                  .filter(Boolean)
                  .join(' · ') || 'Без описания'}
              </div>
              <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--text-2)' }}>
                {selectedPhoto.lat?.toFixed(4)}, {selectedPhoto.lng?.toFixed(4)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenPhoto(selectedPhoto)}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <span>Открыть</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {placeChips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {placeChips.map((pl) => (
            <button
              key={pl.name}
              type="button"
              onClick={() => focusPhoto(pl.photo)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs cursor-pointer transition-colors hover:border-[var(--accent-border)]"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              <span>{pl.name}</span>
              <span className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                {pl.count}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
