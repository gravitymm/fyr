import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { ArrowUpRight, MapPin } from 'lucide-react';
import type { Photo } from '../../../shared/types';

interface BentoMiniMapProps {
  title: string;
  photos: Photo[];
  mapCount: number;
  topPlaces: string[];
  interactive: boolean;
  isNarrowW: boolean;
  onOpenMap: () => void;
}

interface MiniPinCluster {
  lat: number;
  lng: number;
  coverUrl: string;
  count: number;
}

function buildMiniClusters(photos: Photo[], maxClusters = 18): MiniPinCluster[] {
  const mapped = photos.filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number');
  if (mapped.length === 0) return [];

  const buckets: Array<{ latSum: number; lngSum: number; count: number; coverUrl: string }> = [];
  for (const p of mapped) {
    const lat = p.lat!;
    const lng = p.lng!;
    let hit = buckets.find((b) => {
      const bLat = b.latSum / b.count;
      const bLng = b.lngSum / b.count;
      return Math.abs(bLat - lat) < 0.015 && Math.abs(bLng - lng) < 0.025;
    });
    if (hit) {
      hit.latSum += lat;
      hit.lngSum += lng;
      hit.count += 1;
    } else {
      buckets.push({ latSum: lat, lngSum: lng, count: 1, coverUrl: p.thumbUrl });
    }
  }

  return buckets
    .sort((a, b) => b.count - a.count)
    .slice(0, maxClusters)
    .map((b) => ({
      lat: b.latSum / b.count,
      lng: b.lngSum / b.count,
      coverUrl: b.coverUrl,
      count: b.count,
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
}: BentoMiniMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);

  const clusters = useMemo(() => buildMiniClusters(photos), [photos]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [55.7558, 37.6173],
      zoom: 10,
      zoomControl: false,
      attributionControl: false,
      dragging: false,
      touchZoom: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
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

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const markers = markersRef.current;
    if (!map || !markers) return;

    markers.clearLayers();

    if (clusters.length === 0) {
      map.setView([55.7558, 37.6173], 10, { animate: false });
      return;
    }

    for (const c of clusters) {
      const badgeHtml =
        c.count > 1
          ? `<span style="position:absolute;top:-5px;right:-5px;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:#5e8eff;color:#fff;font-size:9px;font-weight:700;display:flex;align-items:center;justify-content:center;border:1.5px solid #14161b;box-shadow:0 2px 6px rgba(0,0,0,0.5);">${c.count}</span>`
          : '';

      const icon = L.divIcon({
        className: 'fyr-map-pin',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        html: `<div style="position:relative;width:34px;height:34px;border-radius:10px;border:2px solid #ffffff;background:#14161b;box-shadow:0 4px 12px rgba(0,0,0,0.55);overflow:visible;">
          <img src="${c.coverUrl.replace(/"/g, '&quot;')}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:8px;display:block;" />
          ${badgeHtml}
        </div>`,
      });

      L.marker([c.lat, c.lng], { icon, interactive: false }).addTo(markers);
    }

    const fitView = () => {
      if (clusters.length === 0) {
        map.setView([55.7558, 37.6173], 10, { animate: false });
      } else if (clusters.length === 1) {
        map.setView([clusters[0].lat, clusters[0].lng], 12, { animate: false });
      } else {
        const bounds = L.latLngBounds(clusters.map((c) => [c.lat, c.lng] as [number, number]));
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12, animate: false });
        }
      }
    };

    fitView();
    const t = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
      fitView();
    }, 150);

    return () => window.clearTimeout(t);
  }, [clusters]);

  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={() => interactive && onOpenMap()}
      onKeyDown={(e) => {
        if (interactive && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onOpenMap();
        }
      }}
      className={`group/map relative w-full h-full overflow-hidden ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
    >
      {/* Real 2GIS Leaflet map */}
      <div ref={containerRef} className="fyr-dark-map pointer-events-none absolute inset-0 w-full h-full z-0" />

      {/* Subtle top/bottom vignette for readable overlays */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-16 z-10 bg-gradient-to-b from-black/55 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 z-10 bg-gradient-to-t from-black/75 via-black/35 to-transparent" />

      {/* Top badge + open button */}
      <div className="pointer-events-none absolute top-3 inset-x-3 z-20 flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-xs font-semibold text-white/95 min-w-0 max-w-[75%]">
          <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: '#60a5fa' }} />
          <span className="truncate">{title || 'Карта съёмок'}</span>
        </div>
        {interactive && (
          <span className="w-7 h-7 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white flex items-center justify-center shrink-0 transition-transform group-hover/map:scale-105">
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        )}
      </div>

      {/* Bottom stats + places chips */}
      <div className="pointer-events-none absolute bottom-3 inset-x-3 z-20 flex items-end justify-between gap-2 flex-wrap">
        <div className="inline-flex items-baseline gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15">
          <span className="text-sm font-bold font-mono tabular-nums text-white leading-none">{mapCount}</span>
          <span className="text-[11px] text-white/80 leading-none">
            {mapCount === 1 ? 'точка' : mapCount >= 2 && mapCount <= 4 ? 'точки' : 'точек'}
          </span>
        </div>

        {topPlaces.length > 0 && (
          <div className="flex flex-wrap gap-1 justify-end">
            {topPlaces.slice(0, isNarrowW ? 2 : 3).map((pl) => (
              <span
                key={pl}
                className="px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[10px] font-medium text-white/90 truncate max-w-[130px]"
              >
                {pl}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
