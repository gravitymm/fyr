import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LightMapFilter } from '../MapPicker';
import { ArrowUpRight, Crosshair, Minus, Plus } from '../about/glyphs';
import { SHAPES } from '../about/shapes';
import { plural } from '../about/ui';
import { Brand, useBox } from './fit';
import type { Photo } from '../../../shared/types';

interface BentoMiniMapProps {
  title: string;
  photos: Photo[];
  mapCount: number;
  topPlaces: string[];
  interactive: boolean;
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

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** Точка по макету карты: у группы клевер с числом, у одного кадра снимок в «печенье». */
function pinHtml(cover: string, count: number, main: boolean): string {
  const at = (inset: number, shape: string, css: string, body = '', cls = '') =>
    `<span class="${cls}" style="inset:${inset}%;clip-path:${shape};${css}">${body}</span>`;
  const tone = main ? 'background:var(--md-primary);color:var(--md-on-primary)' : 'background:var(--md-tertiary);color:var(--md-surface)';
  if (count > 1) {
    return `<div class="bt-pin">${at(0, SHAPES.clover, 'background:var(--md-secondary-container);opacity:.92')}${at(20, SHAPES.sunny, tone, '', 'bt-pin-turn')}<span class="bt-brand" style="inset:0;display:flex;align-items:center;justify-content:center;font-size:${main ? 17 : 13}px;color:${main ? 'var(--md-on-primary)' : 'var(--md-surface)'}">${count}</span></div>`;
  }
  return `<div class="bt-pin">${at(0, SHAPES.cookie12, tone, '', 'bt-pin-turn')}${at(9, SHAPES.cookie12, 'overflow:hidden', `<img src="${esc(cover)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block" />`)}</div>`;
}

export function BentoMiniMap({
  title,
  photos,
  mapCount,
  topPlaces,
  interactive,
  onOpenMap,
  onOpenPhotoById,
}: BentoMiniMapProps) {
  const [boxRef, box] = useBox();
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
          map.fitBounds(bounds, { paddingTopLeft: [44, 84], paddingBottomRight: [76, 48], maxZoom: 12, animate });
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

    const clusters = buildPixelClusters(mappedPhotos, map, 54);
    const top = Math.max(...clusters.map((c) => c.photos.length));

    for (const cluster of clusters) {
      const cover = cluster.photos[0];
      const count = cluster.photos.length;
      const main = count > 1 && count === top;
      const size = main ? 84 : count > 1 ? 62 : 48;
      const icon = L.divIcon({
        className: 'fyr-map-pin',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: pinHtml(cover.thumbUrl, count, main),
      });

      const marker = L.marker([cluster.lat, cluster.lng], {
        icon,
        interactive,
        zIndexOffset: count,
        alt: count > 1 ? `${count} фото на карте` : 'Фото на карте',
      });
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

  const low = box.h < 260;
  const cardW = Math.min(box.w - 24 - (low ? 60 : 0), 300);
  const control = 'w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)]';
  const surface = { background: 'var(--md-surface)', color: 'var(--md-on-surface)' };

  return (
    <div ref={boxRef} className="bt group/map relative isolate w-full h-full overflow-hidden">
      <LightMapFilter />
      <div
        ref={containerRef}
        className={`fyr-dark-map fs-map absolute inset-0 w-full h-full z-0 ${
          interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
        }`}
      />

      {/* Заголовок открывает большую карту */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (interactive) onOpenMap();
        }}
        title="Открыть полную карту"
        className={`bt-head fyr-step absolute left-3 top-3 z-[410] rounded-[20px] pl-4 pr-3 py-2.5 flex items-center gap-3 text-left ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
        style={{ ...surface, maxWidth: cardW }}
      >
        <span className="min-w-0">
          <Brand text={title} w={cardW - 64} h={low ? 24 : 46} max={box.w > 500 ? 23 : 17} min={14} />
          <span className="block text-sm leading-5 truncate" style={{ color: 'var(--md-on-surface-variant)' }}>
            {mapCount > 0 ? `${mapCount} ${plural(mapCount, 'снимок', 'снимка', 'снимков')} с местом` : 'Точек пока нет'}
          </span>
        </span>
        <ArrowUpRight className="bt-go w-5 h-5" style={{ color: 'var(--md-primary)' }} />
      </button>

      {interactive && (
        <div className="absolute right-3 bottom-3 z-[410] rounded-full p-1 flex flex-col" style={surface} onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => mapRef.current?.zoomIn()} title="Приблизить" aria-label="Приблизить" className={control}>
            <Plus className="w-6 h-6" />
          </button>
          <button type="button" onClick={() => mapRef.current?.zoomOut()} title="Отдалить" aria-label="Отдалить" className={control}>
            <Minus className="w-6 h-6" />
          </button>
          {mappedPhotos.length > 0 && (
            <button type="button" onClick={() => fitAllPoints(true)} title="Показать все точки" aria-label="Показать все точки" className={control}>
              <Crosshair className="w-5 h-5" />
            </button>
          )}
        </div>
      )}

      {/* Частые места */}
      {topPlaces.length > 0 && (
        <div className="pointer-events-none absolute bottom-3 left-3 right-[72px] z-[410] flex items-end gap-1.5">
          {topPlaces.slice(0, box.w > 560 ? 3 : box.w > 400 ? 2 : 1).map((pl) => (
            <button
              key={pl}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (interactive) flyToPlace(pl);
              }}
              className={`bt-hit pointer-events-auto h-9 px-4 rounded-full text-sm font-medium min-w-0 ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
              style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
            >
              <span className="block truncate max-w-[180px]">{pl}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
