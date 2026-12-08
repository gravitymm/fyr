import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { ArrowUpRight, Crosshair, MapPin, Minus, Plus } from 'lucide-react';
import type { Photo } from '../../../shared/types';

interface BentoMiniMapProps {
  title: string;
  photos: Photo[];
  mapCount: number;
  topPlaces: string[];
  interactive: boolean;
  isNarrowW: boolean;
  onOpenMap: () => void;
  onOpenPhotoById: (id: string) => void;
}

interface MiniPinCluster {
  key: string;
  lat: number;
  lng: number;
  photos: Photo[];
}

function buildPixelClusters(photos: Photo[], map: L.Map, radiusPx = 42): MiniPinCluster[] {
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
    if (typeof photo.lat !== 'number' || typeof photo.lng !== 'number') continue;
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

export function BentoMiniMap({
  title,
  photos,
  mapCount,
  topPlaces,
  interactive,
  isNarrowW,
  onOpenMap,
  onOpenPhotoById,
}: BentoMiniMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const hasFittedRef = useRef(false);
  const [zoomVersion, setZoomVersion] = useState(0);

  const mappedPhotos = useMemo(
    () => photos.filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number'),
    [photos]
  );

  const fitAllPoints = useCallback(
    (animate = false) => {
      const map = mapRef.current;
      if (!map) return;
      if (mappedPhotos.length === 0) {
        map.setView([55.7558, 37.6173], 10, { animate });
      } else if (mappedPhotos.length === 1) {
        map.setView([mappedPhotos[0].lat!, mappedPhotos[0].lng!], 12, { animate });
      } else {
        const bounds = L.latLngBounds(mappedPhotos.map((p) => [p.lat!, p.lng!] as [number, number]));
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [38, 38], maxZoom: 12, animate });
        }
      }
      setZoomVersion((v) => v + 1);
    },
    [mappedPhotos]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [55.7558, 37.6173],
      zoom: 10,
      zoomControl: false,
      attributionControl: false,
      dragging: interactive,
      touchZoom: interactive,
      doubleClickZoom: interactive,
      scrollWheelZoom: false,
      boxZoom: false,
      keyboard: false,
    });

    L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1', {
      subdomains: '0123',
      maxZoom: 18,
    }).addTo(map);

    const markers = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersRef.current = markers;

    const onZoomEnd = () => setZoomVersion((v) => v + 1);
    map.on('zoomend', onZoomEnd);

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);

    return () => {
      map.off('zoomend', onZoomEnd);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  // Sync interactive dragging/zooming when toggling Edit Mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (interactive) {
      map.dragging.enable();
      map.touchZoom.enable();
      map.doubleClickZoom.enable();
    } else {
      map.dragging.disable();
      map.touchZoom.disable();
      map.doubleClickZoom.disable();
    }
  }, [interactive]);

  // Fit bounds once when mapped photos arrive
  useEffect(() => {
    const map = mapRef.current;
    if (!map || hasFittedRef.current) return;
    if (mappedPhotos.length > 0) hasFittedRef.current = true;
    fitAllPoints(false);
    const t = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
      fitAllPoints(false);
    }, 150);
    return () => window.clearTimeout(t);
  }, [mappedPhotos, fitAllPoints]);

  // Render live clustered photo pins on zoom / photos change
  useEffect(() => {
    const map = mapRef.current;
    const markers = markersRef.current;
    if (!map || !markers) return;

    markers.clearLayers();
    if (mappedPhotos.length === 0) return;

    const clusters = buildPixelClusters(mappedPhotos, map, 42);

    for (const cluster of clusters) {
      const cover = cluster.photos[0];
      const count = cluster.photos.length;
      const badgeHtml =
        count > 1
          ? `<span style="position:absolute;top:-5px;right:-5px;min-width:17px;height:17px;padding:0 4px;border-radius:999px;background:#5e8eff;color:#fff;font-size:9px;font-weight:700;display:flex;align-items:center;justify-content:center;border:1.5px solid #14161b;box-shadow:0 2px 6px rgba(0,0,0,0.5);">${count}</span>`
          : '';

      const icon = L.divIcon({
        className: 'fyr-map-pin',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        html: `<div style="position:relative;width:36px;height:36px;border-radius:10px;border:2px solid #ffffff;background:#14161b;box-shadow:0 4px 12px rgba(0,0,0,0.55);overflow:visible;cursor:${interactive ? 'pointer' : 'default'};transition:transform 150ms ease;">
          <img src="${cover.thumbUrl.replace(/"/g, '&quot;')}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:8px;display:block;" />
          ${badgeHtml}
        </div>`,
      });

      const marker = L.marker([cluster.lat, cluster.lng], { icon, interactive });
      if (interactive) {
        marker.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          if (count > 1 && map.getZoom() < 15) {
            map.flyTo([cluster.lat, cluster.lng], Math.min(16, map.getZoom() + 2), { duration: 0.45 });
          } else {
            onOpenPhotoById(cover.id);
          }
        });
      }
      marker.addTo(markers);
    }
  }, [mappedPhotos, zoomVersion, interactive, onOpenPhotoById]);

  function flyToPlace(placeName: string) {
    const map = mapRef.current;
    if (!map) return;
    const pts = mappedPhotos.filter((p) => (p.place || '').trim() === placeName);
    if (pts.length === 0) return;
    if (pts.length === 1) {
      map.flyTo([pts[0].lat!, pts[0].lng!], 13, { duration: 0.5 });
    } else {
      const bounds = L.latLngBounds(pts.map((p) => [p.lat!, p.lng!] as [number, number]));
      if (bounds.isValid()) map.flyToBounds(bounds, { padding: [36, 36], maxZoom: 13, duration: 0.5 });
    }
  }

  return (
    <div className="group/map relative isolate w-full h-full overflow-hidden">
      {/* Real interactive 2GIS Leaflet map */}
      <div
        ref={containerRef}
        className={`fyr-dark-map absolute inset-0 w-full h-full z-0 ${
          interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
        }`}
      />

      {/* Subtle top/bottom vignette for readable overlays */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-14 z-[400] bg-gradient-to-b from-black/55 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 z-[400] bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

      {/* Top badge + Open Full Map button */}
      <div className="pointer-events-none absolute top-3 inset-x-3 z-[410] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (interactive) onOpenMap();
          }}
          className={`pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-xs font-semibold text-white/95 min-w-0 max-w-[75%] transition-colors ${
            interactive ? 'cursor-pointer hover:border-white/35' : 'cursor-default'
          }`}
        >
          <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: '#60a5fa' }} />
          <span className="truncate">{title || 'Карта съёмок'}</span>
        </button>

        {interactive && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenMap();
            }}
            title="Открыть полную карту"
            aria-label="Открыть полную карту"
            className="pointer-events-auto w-7 h-7 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center justify-center shrink-0 cursor-pointer transition-transform hover:scale-105 hover:border-white/35"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Interactive Zoom / Fit controls (right side) */}
      {interactive && (
        <div
          className="absolute right-3 bottom-3 z-[410] flex flex-col gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            title="Приблизить"
            aria-label="Приблизить"
            className="w-7 h-7 rounded-lg bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer hover:bg-black/80 hover:border-white/35 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            title="Отдалить"
            aria-label="Отдалить"
            className="w-7 h-7 rounded-lg bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer hover:bg-black/80 hover:border-white/35 transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          {mappedPhotos.length > 0 && (
            <button
              type="button"
              onClick={() => fitAllPoints(true)}
              title="Показать все точки"
              aria-label="Показать все точки"
              className="w-7 h-7 rounded-lg bg-black/65 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer hover:bg-black/80 hover:border-white/35 transition-colors"
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Bottom stats + clickable place chips */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-12 z-[410] flex items-end gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (interactive) fitAllPoints(true);
          }}
          className={`pointer-events-auto inline-flex items-baseline gap-1.5 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 ${
            interactive ? 'cursor-pointer hover:border-white/35' : 'cursor-default'
          }`}
        >
          <span className="text-sm font-bold font-mono tabular-nums text-white leading-none">{mapCount}</span>
          <span className="text-[11px] text-white/80 leading-none">
            {mapCount === 1 ? 'точка' : mapCount >= 2 && mapCount <= 4 ? 'точки' : 'точек'}
          </span>
        </button>

        {topPlaces.length > 0 &&
          topPlaces.slice(0, isNarrowW ? 1 : 3).map((pl) => (
            <button
              key={pl}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (interactive) flyToPlace(pl);
              }}
              className={`pointer-events-auto px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[10px] font-medium text-white/90 truncate max-w-[130px] ${
                interactive ? 'cursor-pointer hover:border-white/35' : 'cursor-default'
              }`}
            >
              {pl}
            </button>
          ))}
      </div>
    </div>
  );
}
