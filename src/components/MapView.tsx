import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LightMapFilter } from './MapPicker';
import { ChevronLeft, ChevronRight, Loader2, Lock, MapPin, Minus, Plus, X } from './search/icons';
import { CountUp, Reveal } from './search/motion';
import { ShapeStyles } from './search/shapes';
import { filled, iconBtn, pill, plural, tonal } from './search/ui';
import { hasOpenModalDialog, isEditableTarget } from '../utils/keyboard';
import type { Photo } from '../../shared/types';
import { mainCity } from './cities';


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

const PAGE = 60;
const isDesktop = () => window.matchMedia('(min-width: 768px)').matches;

/** Самое частое место среди снимков скопления; если место не подписано, город по координатам. */
function placeOf(photos: Photo[]): string {
  const counts = new Map<string, number>();
  for (const p of photos) {
    const name = p.place?.trim();
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  }
  let best = '';
  for (const [name, n] of counts) if (!best || n > counts.get(best)!) best = name;
  return best || mainCity(photos)?.name || '';
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Отступы, чтобы снимки не прятались под заголовком и панелью. */
function framePadding(map: L.Map): L.FitBoundsOptions {
  const { x, y } = map.getSize();
  if (isDesktop()) {
    return {
      paddingTopLeft: [Math.min(64, x * 0.1), Math.min(130, y * 0.2)],
      paddingBottomRight: [Math.min(500, x * 0.55), Math.min(64, y * 0.1)],
    };
  }
  return { paddingTopLeft: [x * 0.14, y * 0.18], paddingBottomRight: [x * 0.14, y * 0.46] };
}

export function MapView({ photos, theme, onOpenPhoto }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);
  const animatedZoomRef = useRef(-1);
  const touchStartRef = useRef<number | null>(null);
  const hasFittedRef = useRef(false);

  const mappedPhotos = useMemo(
    () => photos.filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number'),
    [photos]
  );

  const placeChips = useMemo(() => {
    const map = new Map<string, { name: string; photos: Photo[] }>();
    for (const p of mappedPhotos) {
      const name = p.place?.trim();
      if (!name) continue;
      const cur = map.get(name);
      if (cur) cur.photos.push(p);
      else map.set(name, { name, photos: [p] });
    }
    return Array.from(map.values()).sort((a, b) => b.photos.length - a.photos.length);
  }, [mappedPhotos]);

  const [zoomVersion, setZoomVersion] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(mappedPhotos[0]?.id ?? null);
  const [cardDismissed, setCardDismissed] = useState(() => !isDesktop());
  const [selectedClusterPhotos, setSelectedClusterPhotos] = useState<Photo[]>([]);
  const [loadedPreviewUrl, setLoadedPreviewUrl] = useState<string | null>(null);

  const [expanded, setExpanded] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const selectedPhoto = useMemo(() => {
    if (cardDismissed) return null;
    return mappedPhotos.find((p) => p.id === selectedId) || mappedPhotos[0] || null;
  }, [mappedPhotos, selectedId, cardDismissed]);

  const clusterIndex = useMemo(() => {
    if (!selectedPhoto || selectedClusterPhotos.length <= 1) return -1;
    return selectedClusterPhotos.findIndex((p) => p.id === selectedPhoto.id);
  }, [selectedPhoto, selectedClusterPhotos]);

  const panelPhotos = selectedPhoto ? (selectedClusterPhotos.length > 1 ? selectedClusterPhotos : [selectedPhoto]) : [];
  const panelPlace = useMemo(
    () => (selectedClusterPhotos.length > 1 ? placeOf(selectedClusterPhotos) : selectedPhoto ? placeOf([selectedPhoto]) : ''),
    [selectedClusterPhotos, selectedPhoto]
  );

  // Новое скопление открывается свёрнутым
  useEffect(() => {
    setExpanded(false);
    setLimit(PAGE);
  }, [selectedClusterPhotos]);

  // Карта занимает всё место под шапкой и до нижнего меню
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const nav = document.querySelector<HTMLElement>('.fyr-bottomnav')?.offsetHeight || 0;
      el.style.height = `${Math.max(420, window.innerHeight - top - (nav || 12))}px`;
      // Нижний отступ страницы на телефоне рассчитан на меню, лишнее убираем
      el.style.marginBottom = nav ? `${nav - 88}px` : '0px';
      mapRef.current?.invalidateSize();
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    if (activeThumbRef.current) {
      activeThumbRef.current.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedPhoto?.id]);

  // Keyboard navigation on Map: Left/Right browse cluster photos, Enter opens Lightbox, +/- zooms map, Esc dismisses card
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isEditableTarget(e.target) || hasOpenModalDialog()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        e.preventDefault();
        mapRef.current?.zoomIn();
        return;
      }
      if (e.key === '-' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        mapRef.current?.zoomOut();
        return;
      }
      if (e.key === 'Escape' && selectedPhoto) {
        e.preventDefault();
        setCardDismissed(true);
        return;
      }
      if (e.key === 'Enter' && selectedPhoto) {
        e.preventDefault();
        onOpenPhoto(selectedPhoto);
        return;
      }
      if (e.key === 'ArrowLeft' || e.code === 'KeyA' || e.key === 'ArrowRight' || e.code === 'KeyD') {
        const list = selectedClusterPhotos.length > 1 ? selectedClusterPhotos : mappedPhotos;
        if (list.length <= 1) return;
        e.preventDefault();
        const curIdx = selectedPhoto ? list.findIndex((p) => p.id === selectedPhoto.id) : -1;
        const delta = e.key === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 1;
        const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + list.length) % list.length;
        const nextPhoto = list[nextIdx];
        if (nextPhoto) {
          setCardDismissed(false);
          setSelectedId(nextPhoto.id);
          if (selectedClusterPhotos.length <= 1 && nextPhoto.lat !== null && nextPhoto.lng !== null) {
            mapRef.current?.panTo([nextPhoto.lat, nextPhoto.lng], { animate: true });
          }
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPhoto, selectedClusterPhotos, mappedPhotos, onOpenPhoto]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [57.5, 36.5],
      zoom: 4,
      zoomControl: false,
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
      map.fitBounds(bounds, { ...framePadding(map), maxZoom: 12, animate: false });
      // Сразу показываем самое большое скопление
      const largest = buildPixelClusters(mappedPhotos, map, 56).sort((a, b) => b.photos.length - a.photos.length)[0];
      if (largest) {
        setSelectedId(largest.photos[0].id);
        setSelectedClusterPhotos(largest.photos.length > 1 ? largest.photos : []);
        if (!isDesktop()) setCardDismissed(true);
      }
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

    const clusters = buildPixelClusters(mappedPhotos, map, 56);
    const biggest = Math.max(...clusters.map((c) => c.photos.length));
    // Метки влетают только при смене масштаба, а не при листании снимков
    const fresh = animatedZoomRef.current !== zoomVersion;
    animatedZoomRef.current = zoomVersion;
    let order = 0;

    for (const cluster of clusters) {
      const selectedInCluster = selectedPhoto
        ? cluster.photos.find((p) => p.id === selectedPhoto.id) || null
        : null;
      const cover = selectedInCluster || cluster.photos[0];
      const isSelected = Boolean(selectedInCluster);
      const count = cluster.photos.length;

      const place = placeOf(cluster.photos);
      const main = isSelected || count === biggest;
      const size = count === 1 ? (isSelected ? 80 : 68) : count === biggest ? 84 : count > 9 ? 64 : 52;
      const tone = cover.isPrivate ? 'var(--danger)' : 'var(--md-primary)';
      const label =
        place && count > 1
          ? `<span style="position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:${main ? 26 : 8}px;padding:4px 12px;border-radius:999px;background:var(--md-surface);color:var(--md-on-surface);font:500 14px/20px 'Roboto Variable',Roboto,sans-serif;white-space:nowrap">${escapeHtml(place)}</span>`
          : '';
      const halo = main
        ? `<span class="${fresh ? 'fs-halo' : ''}" style="position:absolute;inset:-32%"><span class="fs-clover fs-spin" style="position:absolute;inset:0;background:var(--md-secondary-container)"></span></span>`
        : '';
      const inner =
        count > 1
          ? `${halo}<span class="${main ? 'fs-sunny' : 'fs-cookie12'}" style="position:absolute;inset:0;background:${
              main ? 'var(--md-primary)' : 'var(--md-tertiary)'
            }"></span><span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:${
              main ? 'var(--md-on-primary)' : 'var(--md-surface)'
            };font:${
              main
                ? `700 ${count > 999 ? 14 : 17}px 'Unbounded Variable','Roboto Variable',sans-serif`
                : `400 ${size > 60 ? 22 : 16}px 'Roboto Variable',Roboto,sans-serif`
            }">${count}</span>`
          : `<span style="position:absolute;left:50%;bottom:-12px;width:22px;height:22px;margin-left:-11px;transform:rotate(45deg);border-radius:4px;background:${tone}"></span><span class="fs-cookie12" style="position:absolute;inset:0;background:${tone}"></span><img class="fs-cookie12" src="${escapeHtml(cover.thumbUrl)}" alt="" style="position:absolute;inset:5px;width:${size - 10}px;height:${size - 10}px;max-width:none;object-fit:cover" />`;

      const icon = L.divIcon({
        className: 'fyr-map-pin',
        iconSize: [size, size],
        // У одиночного снимка есть хвостик, он и указывает на точку
        iconAnchor: count > 1 ? [size / 2, size / 2] : [size / 2, size + 14],
        html: `<div class="fs-pin${fresh ? ' fs-pin-new' : ''}" style="width:${size}px;height:${size}px;animation-delay:${
          Math.min(order++, 14) * 40
        }ms"><div class="fs-pin-body">${inner}</div>${label}</div>`,
      });

      const marker = L.marker([cluster.lat, cluster.lng], {
        icon,
        title: count > 1 ? `${place ? `${place}, ` : ''}${count} фото` : cover.place || cover.title,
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
            map.fitBounds(cBounds.pad(0.1), { ...framePadding(map), maxZoom: 16, animate: true });
          }
        }
      });

      marker.addTo(layer);
    }
  }, [mappedPhotos, selectedPhoto?.id, zoomVersion]);

  function focusPlace(list: Photo[]) {
    setCardDismissed(false);
    setSelectedId(list[0].id);
    setSelectedClusterPhotos(list.length > 1 ? list : []);
    const map = mapRef.current;
    if (!map) return;
    const bounds = L.latLngBounds(list.map((p) => [p.lat!, p.lng!] as [number, number]));
    map.flyToBounds(bounds, { ...framePadding(map), maxZoom: Math.max(map.getZoom(), 13), duration: 0.8 });
  }

  const showEverything = useCallback(() => {
    const map = mapRef.current;
    if (!map || mappedPhotos.length === 0) return;
    const bounds = L.latLngBounds(mappedPhotos.map((p) => [p.lat!, p.lng!] as [number, number]));
    map.flyToBounds(bounds, { ...framePadding(map), maxZoom: 12, duration: 0.8 });
  }, [mappedPhotos]);

  function stepCluster(delta: -1 | 1) {
    if (selectedClusterPhotos.length <= 1 || clusterIndex < 0) return;
    const nextIdx = (clusterIndex + delta + selectedClusterPhotos.length) % selectedClusterPhotos.length;
    setSelectedId(selectedClusterPhotos[nextIdx].id);
  }

  const exifLine = selectedPhoto
    ? [selectedPhoto.camera, selectedPhoto.focalLength, selectedPhoto.aperture].filter(Boolean).join(' · ')
    : '';
  const dateLine = selectedPhoto ? formatPhotoDate(selectedPhoto.takenAt || selectedPhoto.createdAt) : '';
  const total = panelPhotos.length;
  const shotWord = plural(total, 'снимок', 'снимка', 'снимков');
  const panelKey = panelPhotos.length > 1 ? `${panelPhotos[0].id}-${total}` : selectedPhoto?.id;
  const loadMore = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const nearEnd =
      el.scrollHeight - el.scrollTop - el.clientHeight < 600 && el.scrollWidth - el.scrollLeft - el.clientWidth < 600;
    if (nearEnd && limit < total) setLimit((n) => n + PAGE);
  };
  const zoomBtn = 'fs-press w-12 h-12 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]';
  const stepBtn = `${iconBtn} absolute top-1/2 -mt-5 opacity-0 group-hover/preview:opacity-100 focus:opacity-100`;

  return (
    <div
      ref={wrapRef}
      className="fyr-dark-map fs-map relative isolate -mx-3 -mt-2 md:mx-0 md:mt-0 md:rounded-[28px] overflow-hidden h-[calc(100dvh-140px)] md:h-[calc(100vh-80px)]"
      style={{ background: 'var(--md-surface-container)' }}
    >
      <ShapeStyles />
      <LightMapFilter />
      <div ref={containerRef} className="w-full h-full z-0" />

      <div
        className="fs-expand pointer-events-none absolute left-4 top-4 md:left-6 md:top-6 z-10 rounded-[28px] px-5 py-3.5 md:px-7 md:py-5"
        style={{ background: theme === 'light' ? 'var(--md-surface)' : 'var(--md-surface-container)' }}
      >
        <h1 className="font-brand text-[17px] md:text-[26px]">Карта</h1>
        <p className="text-sm md:text-base font-medium mt-0.5" style={{ color: 'var(--text-2)' }}>
          {mappedPhotos.length > 0 ? (
            <>
              <CountUp value={mappedPhotos.length} /> {plural(mappedPhotos.length, 'снимок', 'снимка', 'снимков')} с местом
            </>
          ) : (
            'Пока нет снимков с местом'
          )}
        </p>
      </div>

      <div
        className={`absolute right-4 top-4 md:top-auto md:bottom-4 z-10 rounded-full p-2 flex flex-col gap-1 ${
          selectedPhoto ? 'md:-translate-x-[356px] lg:-translate-x-[416px]' : ''
        }`}
        style={{ background: theme === 'light' ? 'var(--md-surface)' : 'var(--md-surface-container)', transition: 'translate 560ms var(--fs-spring)' }}
      >
        <button type="button" aria-label="Приблизить" onClick={() => mapRef.current?.zoomIn()} className={zoomBtn}>
          <Plus className="w-6 h-6" />
        </button>
        <button type="button" aria-label="Отдалить" onClick={() => mapRef.current?.zoomOut()} className={zoomBtn}>
          <Minus className="w-6 h-6" />
        </button>
        <button type="button" title="Показать все снимки" aria-label="Показать все снимки" onClick={showEverything} className={zoomBtn}>
          <MapPin className="w-6 h-6" />
        </button>
      </div>

      {placeChips.length > 0 && (
        <div
          className={`absolute left-0 bottom-4 z-10 overflow-x-auto no-scrollbar px-4 md:px-6 ${
            selectedPhoto ? 'hidden md:block right-[452px] lg:right-[512px]' : 'right-0 md:right-24'
          }`}
        >
          <Reveal className="flex gap-2">
            {placeChips.map((pl) => (
              <button
                key={pl.name}
                type="button"
                onClick={() => focusPlace(pl.photos)}
                className="fs-press h-8 px-3 rounded-lg inline-flex items-center gap-2 text-sm font-medium cursor-pointer shrink-0 hover:bg-[var(--md-secondary-container)]!"
                style={{ background: 'var(--md-surface)', color: 'var(--text)' }}
              >
                <span>{pl.name}</span>
                <span className="tabular-nums" style={{ color: 'var(--text-2)' }}>
                  {pl.photos.length}
                </span>
              </button>
            ))}
          </Reveal>
        </div>
      )}

      {selectedPhoto && (
        <section
          aria-label="Снимки в этом месте"
          className={`${
            expanded ? 'fs-sheet-up h-[78%]' : 'fs-sheet h-[290px]'
          } absolute z-20 inset-x-0 bottom-0 md:left-auto md:right-4 md:top-4 md:bottom-4 md:w-[340px] lg:w-[400px] md:h-auto! flex flex-col rounded-t-[28px] md:rounded-[28px] overflow-hidden`}
          style={{ background: 'var(--md-surface)' }}
        >
          <div
            className="shrink-0 px-4 md:pl-6 md:pr-4 pb-3 md:pt-4 md:pb-4 touch-none md:touch-auto"
            onTouchStart={(e) => {
              touchStartRef.current = e.touches[0].clientY;
            }}
            onTouchEnd={(e) => {
              const start = touchStartRef.current;
              touchStartRef.current = null;
              if (start === null || isDesktop()) return;
              const dy = e.changedTouches[0].clientY - start;
              if (dy < -40 && total > 1) setExpanded(true);
              else if (dy > 40) {
                if (expanded) setExpanded(false);
                else setCardDismissed(true);
              }
            }}
          >
            <button
              type="button"
              onClick={() => total > 1 && setExpanded((v) => !v)}
              aria-label={expanded ? 'Свернуть панель' : 'Развернуть панель'}
              className="md:hidden w-full h-8 flex items-center justify-center cursor-pointer"
            >
              <span className="w-8 h-1 rounded-full" style={{ background: 'var(--md-outline)' }} />
            </button>
            <div className="flex items-center gap-2">
              <div key={panelKey} className="fs-text flex-1 min-w-0">
                <h2 className="font-brand text-[17px] truncate">
                  {panelPlace || 'Снимки рядом'}
                  <span className="hidden md:inline">
                    , {total} {shotWord}
                  </span>
                </h2>
                <p className="md:hidden text-base" style={{ color: 'var(--text-2)' }}>
                  <CountUp value={total} /> {shotWord}
                </p>
              </div>
              <button
                type="button"
                onClick={() => (total > 1 ? setExpanded((v) => !v) : onOpenPhoto(selectedPhoto))}
                className={`fs-press md:hidden ${pill}`}
                style={filled}
              >
                {total === 1 ? 'Открыть' : expanded ? 'Свернуть' : `Все ${total}`}
              </button>
              <button
                type="button"
                onClick={() => setCardDismissed(true)}
                aria-label="Скрыть панель"
                className={`fs-press ${iconBtn} hover:bg-[var(--surface-2)]`}
              >
                <X className="w-6 h-6" />
              </button>
            </div>
          </div>

          <div
            onScroll={loadMore}
            className={`flex-1 min-h-0 px-4 md:px-6 pb-4 no-scrollbar md:overflow-y-auto md:overflow-x-hidden ${
              expanded ? 'overflow-y-auto' : 'overflow-x-auto overflow-y-hidden'
            }`}
          >
            {/* Крупный снимок, только на компьютере */}
            <div className="hidden md:block">
              <div
                className="group/preview relative aspect-[1.42] rounded-[28px] overflow-hidden"
                style={{ background: 'var(--surface-2)' }}
              >
                <button
                  type="button"
                  onClick={() => onOpenPhoto(selectedPhoto)}
                  className="w-full h-full block cursor-pointer"
                  aria-label="Открыть фото"
                >
                  {loadedPreviewUrl !== selectedPhoto.mediumUrl && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                      style={{ color: 'var(--md-primary)' }}
                    >
                      <Loader2 className="w-8 h-8 animate-spin" />
                    </span>
                  )}
                  <img
                    key={selectedPhoto.id}
                    ref={(el) => {
                      if (el && el.complete && el.naturalWidth > 0 && loadedPreviewUrl !== selectedPhoto.mediumUrl) {
                        setLoadedPreviewUrl(selectedPhoto.mediumUrl);
                      }
                    }}
                    src={selectedPhoto.mediumUrl}
                    alt={selectedPhoto.title}
                    onLoad={() => setLoadedPreviewUrl(selectedPhoto.mediumUrl)}
                    onError={() => setLoadedPreviewUrl(selectedPhoto.mediumUrl)}
                    className={`w-full h-full object-cover block transition-all duration-500 group-hover/preview:scale-[1.04] ${
                      loadedPreviewUrl === selectedPhoto.mediumUrl ? 'opacity-100' : 'opacity-0 scale-110'
                    }`}
                  />
                </button>
                {selectedPhoto.isPrivate && (
                  <span
                    className="absolute top-3 left-3 w-8 h-8 rounded-full flex items-center justify-center"
                    style={{ background: 'var(--md-surface)', color: 'var(--danger)' }}
                  >
                    <Lock className="w-5 h-5" />
                  </span>
                )}
                {total > 1 && (
                  <>
                    <button type="button" onClick={() => stepCluster(-1)} aria-label="Предыдущее фото" className={`${stepBtn} left-3`} style={tonal}>
                      <ChevronLeft className="w-6 h-6" />
                    </button>
                    <button type="button" onClick={() => stepCluster(1)} aria-label="Следующее фото" className={`${stepBtn} right-3`} style={tonal}>
                      <ChevronRight className="w-6 h-6" />
                    </button>
                  </>
                )}
              </div>
              <div key={selectedPhoto.id} className="fs-text py-4">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-base font-medium truncate">{selectedPhoto.title}</span>
                  {clusterIndex >= 0 && (
                    <span className="text-sm tabular-nums shrink-0" style={{ color: 'var(--text-2)' }}>
                      {clusterIndex + 1} из {total}
                    </span>
                  )}
                </div>
                <div className="text-sm truncate" style={{ color: 'var(--text-2)' }}>
                  {[selectedPhoto.albumName || 'Без альбома', dateLine].filter(Boolean).join(', ')}
                </div>
                {exifLine && (
                  <div className="text-sm truncate" style={{ color: 'var(--text-2)' }}>
                    {exifLine}
                  </div>
                )}
                <div className="text-sm tabular-nums" style={{ color: 'var(--text-2)' }}>
                  {selectedPhoto.lat?.toFixed(4)}, {selectedPhoto.lng?.toFixed(4)}
                </div>
              </div>
            </div>

            <Reveal
              key={panelKey}
              className={`md:grid md:grid-cols-3 md:auto-rows-[158px] md:h-auto gap-2 ${
                expanded ? 'grid grid-cols-3 auto-rows-[140px]' : 'flex h-[170px]'
              } ${total === 1 ? 'md:hidden!' : ''}`}
            >
              {panelPhotos.slice(0, limit).map((p, i) => {
                const active = p.id === selectedPhoto.id;
                // Ряды по макету: узкий и широкий, затем широкий и узкий
                const wide = i % 4 === 1 || i % 4 === 2;
                return (
                  <button
                    key={p.id}
                    ref={active ? activeThumbRef : undefined}
                    type="button"
                    aria-label={p.title}
                    onClick={() => {
                      setSelectedId(p.id);
                      if (active || !isDesktop()) onOpenPhoto(p);
                    }}
                    className={`group fs-press shrink-0 overflow-hidden cursor-pointer md:w-auto! ${wide ? 'col-span-2' : ''} ${
                      i >= 8 && !expanded ? 'md:hidden' : ''
                    }`}
                    style={{
                      width: expanded ? undefined : p.width >= p.height ? 255 : 113,
                      borderRadius: active ? 28 : 16,
                      background: active && total > 1 ? 'var(--md-primary)' : 'var(--surface-2)',
                      padding: active && total > 1 ? 3 : 0,
                    }}
                  >
                    <img
                      src={wide || !expanded ? p.mediumUrl : p.thumbUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover block transition-transform duration-500 group-hover:scale-105"
                      style={{ borderRadius: active ? 25 : 16 }}
                    />
                  </button>
                );
              })}
            </Reveal>
          </div>

          <div
            className="hidden md:flex shrink-0 items-center gap-2 px-6 py-4 border-t"
            style={{ borderColor: 'var(--md-outline-variant)' }}
          >
            <button type="button" onClick={() => onOpenPhoto(selectedPhoto)} className={`fs-press ${pill}`} style={filled}>
              Открыть фото
            </button>
            {total > 8 && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className={`fs-press ${pill} border hover:bg-[var(--surface-2)]`}
                style={{ borderColor: 'var(--md-outline-variant)', color: 'var(--text-2)' }}
              >
                {expanded ? 'Свернуть' : `Все ${total}`}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
