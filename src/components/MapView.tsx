import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { ArrowUpRight, ChevronLeft, ChevronRight, Lock, MapPin, X } from 'lucide-react';
import type { Photo } from '../../shared/types';

interface MapViewProps {
  photos: Photo[];
  theme: 'dark' | 'light';
  onOpenPhoto: (photo: Photo) => void;
}

interface PhotoCluster {
  key: string;
  lat: number;
  lng: number;
  photos: Photo[];
}

function formatPhotoDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function buildPixelClusters(photos: Photo[], map: L.Map, radiusPx = 48): PhotoCluster[] {
  const zoom = map.getZoom();
  const buckets: Array<{
    xSum: number;
    ySum: number;
    latSum: number;
    lngSum: number;
    cx: number;
    cy: number;
    photos: Photo[];
  }> = [];

  for (const photo of photos) {
    if (photo.lat === null || photo.lng === null) continue;
    const pt = map.project([photo.lat, photo.lng], zoom);
    let matched: (typeof buckets)[number] | null = null;
    let bestDistSq = radiusPx * radiusPx;

    for (const b of buckets) {
      const dx = pt.x - b.cx;
      const dy = pt.y - b.cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        matched = b;
      }
    }

    if (matched) {
      matched.photos.push(photo);
      matched.xSum += pt.x;
      matched.ySum += pt.y;
      matched.latSum += photo.lat;
      matched.lngSum += photo.lng;
      matched.cx = matched.xSum / matched.photos.length;
      matched.cy = matched.ySum / matched.photos.length;
    } else {
      buckets.push({
        xSum: pt.x,
        ySum: pt.y,
        latSum: photo.lat,
        lngSum: photo.lng,
        cx: pt.x,
        cy: pt.y,
        photos: [photo],
      });
    }
  }

  return buckets.map((b) => ({
    key: b.photos[0].id,
    lat: b.latSum / b.photos.length,
    lng: b.lngSum / b.photos.length,
    photos: b.photos,
  }));
}

export function MapView({ photos, theme, onOpenPhoto }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);
  const hasFittedRef = useRef(false);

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

  const [zoomVersion, setZoomVersion] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(mappedPhotos[0]?.id ?? null);
  const [cardDismissed, setCardDismissed] = useState(false);
  const [selectedClusterPhotos, setSelectedClusterPhotos] = useState<Photo[]>([]);

  const selectedPhoto = useMemo(() => {
    if (cardDismissed) return null;
    return mappedPhotos.find((p) => p.id === selectedId) || mappedPhotos[0] || null;
  }, [mappedPhotos, selectedId, cardDismissed]);

  const clusterIndex = useMemo(() => {
    if (!selectedPhoto || selectedClusterPhotos.length <= 1) return -1;
    return selectedClusterPhotos.findIndex((p) => p.id === selectedPhoto.id);
  }, [selectedPhoto, selectedClusterPhotos]);

  useEffect(() => {
    if (activeThumbRef.current) {
      activeThumbRef.current.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedPhoto?.id]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [57.5, 36.5],
      zoom: 4,
      zoomControl: true,
      attributionControl: false,
    });

    const tileGroup = L.layerGroup().addTo(map);
    const markersGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileGroupRef.current = tileGroup;
    markersLayerRef.current = markersGroup;

    const onZoomEnd = () => setZoomVersion((v) => v + 1);
    map.on('zoomend', onZoomEnd);

    return () => {
      map.off('zoomend', onZoomEnd);
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      markersLayerRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const group = tileGroupRef.current;
    if (!group) return;

    group.clearLayers();
    L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1', {
      subdomains: '0123',
      maxZoom: 18,
    }).addTo(group);
  }, [theme]);

  // Fit bounds once when mapped photos load
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mappedPhotos.length === 0) return;
    if (hasFittedRef.current) return;
    const bounds = L.latLngBounds(mappedPhotos.map((p) => [p.lat!, p.lng!] as [number, number]));
    if (bounds.isValid()) {
      hasFittedRef.current = true;
      map.fitBounds(bounds, { padding: [52, 52], maxZoom: 12, animate: false });
      setZoomVersion((v) => v + 1);
    }
  }, [mappedPhotos]);

  // Render clustered photo pins (1 crisp marker per cluster — no stacked dark shadow blobs!)
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (mappedPhotos.length === 0) return;

    const clusters = buildPixelClusters(mappedPhotos, map, 48);

    for (const cluster of clusters) {
      const selectedInCluster = selectedPhoto
        ? cluster.photos.find((p) => p.id === selectedPhoto.id) || null
        : null;
      const cover = selectedInCluster || cluster.photos[0];
      const isSelected = Boolean(selectedInCluster);
      const count = cluster.photos.length;

      const border = isSelected
        ? '#ffffff'
        : cover.isPrivate
          ? '#f45c6c'
          : 'rgba(255,255,255,0.72)';
      const size = isSelected ? 48 : 42;

      const badgeHtml =
        count > 1
          ? `<span style="
              position:absolute;
              top:-6px;
              right:-6px;
              min-width:20px;
              height:20px;
              padding:0 5px;
              border-radius:999px;
              background:${isSelected ? '#3868e8' : '#14161b'};
              color:#ffffff;
              border:1.5px solid ${isSelected ? '#ffffff' : 'rgba(255,255,255,0.75)'};
              font-size:10px;
              font-weight:700;
              font-family:Inter,system-ui,sans-serif;
              display:flex;
              align-items:center;
              justify-content:center;
              line-height:1;
              box-shadow:0 1px 4px rgba(0,0,0,0.45);
            ">${count}</span>`
          : '';

      const icon = L.divIcon({
        className: 'fyr-map-pin',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `
          <div style="
            position:relative;
            width:${size}px;
            height:${size}px;
            transform:${isSelected ? 'scale(1.06)' : 'scale(1)'};
            transition:transform 150ms ease;
          ">
            <div style="
              width:100%;
              height:100%;
              border-radius:13px;
              overflow:hidden;
              border:2px solid ${border};
              box-shadow:0 2px 8px rgba(0,0,0,0.36);
              background:#14161b;
            ">
              <img src="${cover.thumbUrl}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" />
            </div>
            ${badgeHtml}
          </div>
        `,
      });

      const marker = L.marker([cluster.lat, cluster.lng], {
        icon,
        zIndexOffset: isSelected ? 600 : count > 1 ? 200 : 100,
      });

      marker.on('click', () => {
        setCardDismissed(false);
        setSelectedId(cover.id);
        setSelectedClusterPhotos(count > 1 ? cluster.photos : []);

        if (count > 1 && map.getZoom() < 16) {
          const cBounds = L.latLngBounds(cluster.photos.map((p) => [p.lat!, p.lng!] as [number, number]));
          const spreadLat = Math.abs(cBounds.getNorth() - cBounds.getSouth());
          const spreadLng = Math.abs(cBounds.getEast() - cBounds.getWest());
          if (spreadLat > 0.0003 || spreadLng > 0.0003) {
            map.fitBounds(cBounds.pad(0.35), { maxZoom: 16, animate: true });
          }
        }
      });

      marker.addTo(layer);
    }
  }, [mappedPhotos, selectedPhoto?.id, zoomVersion]);

  function focusPhoto(photo: Photo) {
    setCardDismissed(false);
    setSelectedId(photo.id);
    setSelectedClusterPhotos([]);
    if (mapRef.current && photo.lat !== null && photo.lng !== null) {
      mapRef.current.flyTo([photo.lat, photo.lng], Math.max(mapRef.current.getZoom(), 11), {
        duration: 0.6,
      });
    }
  }

  function stepCluster(delta: -1 | 1) {
    if (selectedClusterPhotos.length <= 1 || clusterIndex < 0) return;
    const nextIdx = (clusterIndex + delta + selectedClusterPhotos.length) % selectedClusterPhotos.length;
    setSelectedId(selectedClusterPhotos[nextIdx].id);
  }

  const exifLine = selectedPhoto
    ? [selectedPhoto.camera, selectedPhoto.focalLength, selectedPhoto.aperture].filter(Boolean).join(' · ')
    : '';
  const dateLine = selectedPhoto ? formatPhotoDate(selectedPhoto.takenAt || selectedPhoto.createdAt) : '';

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
        className="fyr-dark-map relative rounded-3xl overflow-hidden border h-[calc(100vh-16rem)] md:h-[calc(100vh-13rem)] min-h-[380px]"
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
            className="animate-fade-in absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-auto sm:w-[336px] z-20 rounded-[22px] border overflow-hidden shadow-2xl backdrop-blur-2xl"
            style={{
              backgroundColor: theme === 'dark' ? 'rgba(18, 20, 26, 0.92)' : 'rgba(255, 255, 255, 0.95)',
              borderColor: 'var(--border-strong)',
            }}
          >
            {/* Full-bleed Hero Preview */}
            <div className="group/preview relative aspect-[16/10] w-full overflow-hidden bg-black/40">
              <button
                type="button"
                onClick={() => onOpenPhoto(selectedPhoto)}
                className="w-full h-full block cursor-pointer"
                aria-label="Открыть фото"
              >
                <img
                  src={selectedPhoto.mediumUrl}
                  alt={selectedPhoto.title}
                  className="w-full h-full object-cover block transition-transform duration-300 group-hover/preview:scale-[1.03]"
                />
              </button>

              <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/55 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

              {/* Top-left cluster counter & private badge */}
              <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                {selectedClusterPhotos.length > 1 && clusterIndex >= 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[11px] font-mono text-white/95 tabular-nums">
                    {clusterIndex + 1} / {selectedClusterPhotos.length}
                  </span>
                )}
                {selectedPhoto.isPrivate && (
                  <span className="w-6 h-6 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-rose-400">
                    <Lock className="w-3 h-3" />
                  </span>
                )}
              </div>

              {/* Top-right close button */}
              <button
                type="button"
                onClick={() => setCardDismissed(true)}
                aria-label="Скрыть карточку"
                className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 text-white/90 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              {/* Prev / Next arrows for multi-photo cluster */}
              {selectedClusterPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      stepCluster(-1);
                    }}
                    aria-label="Предыдущее фото"
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer opacity-85 sm:opacity-0 sm:group-hover/preview:opacity-100 transition-opacity"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      stepCluster(1);
                    }}
                    aria-label="Следующее фото"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer opacity-85 sm:opacity-0 sm:group-hover/preview:opacity-100 transition-opacity"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}

              {/* Bottom-left title / place overlay */}
              <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-white truncate drop-shadow-sm">
                    {selectedPhoto.place || selectedPhoto.title}
                  </div>
                  {exifLine && (
                    <div className="text-[11px] text-white/75 truncate">
                      {exifLine}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Footer Info + Open Action + Smooth Filmstrip */}
            <div className="p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate" style={{ color: 'var(--text)' }}>
                    {dateLine || selectedPhoto.title}
                  </div>
                  <div className="text-[10.5px] font-mono truncate" style={{ color: 'var(--muted)' }}>
                    {selectedPhoto.lat?.toFixed(4)}, {selectedPhoto.lng?.toFixed(4)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenPhoto(selectedPhoto)}
                  className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <span>Открыть</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {selectedClusterPhotos.length > 1 && (
                <div
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t"
                  style={{
                    borderColor: 'var(--border)',
                    maskImage: 'linear-gradient(to right, black 88%, transparent)',
                    WebkitMaskImage: 'linear-gradient(to right, black 88%, transparent)',
                  }}
                >
                  {selectedClusterPhotos.map((p) => {
                    const active = p.id === selectedPhoto.id;
                    return (
                      <button
                        key={p.id}
                        ref={active ? activeThumbRef : undefined}
                        type="button"
                        onClick={() => setSelectedId(p.id)}
                        className="w-11 h-11 rounded-xl overflow-hidden shrink-0 cursor-pointer transition-all"
                        style={{
                          outline: active ? '2px solid var(--accent)' : '1px solid var(--border)',
                          outlineOffset: active ? '-2px' : '0px',
                          opacity: active ? 1 : 0.62,
                        }}
                      >
                        <img
                          src={p.thumbUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover block"
                        />
                      </button>
                    );
                  })}
                  <div className="w-4 shrink-0" />
                </div>
              )}
            </div>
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
