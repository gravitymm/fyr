import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Moon,
  Sun,
  UploadCloud,
} from 'lucide-react';
import { api, DuplicateUploadError } from './api';
import { AppNav, type AboutSubTab, type GallerySection, type MainTab } from './components/AppNav';
import { HomeView } from './components/HomeView';
import { Icon } from './components/m3/Icon';
import { Shape } from './components/m3/shapes';
import { OutlinedField } from './components/owner/AccessUi';
import { SiteFooter } from './components/SiteFooter';
import { FilterRow, matchesFilters, NO_FILTERS, OrderSwitch, type PhotoFilters, type PhotoOrder } from './components/PhotoToolbar';
import { EarlierWalks, FloatingToolbar } from './components/PhotosExtras';
import { useWalks } from './components/walks';
import { withPageTransition } from './components/m3/pageTransition';
import { PhotoGrid } from './components/PhotoGrid';
import { SelectionBar } from './components/SelectionBar';
import { Gear } from './components/search/SearchHome';
import { ShapeStyles } from './components/search/shapes';
import { AboutEditorModal } from './components/AboutEditorModal';
import { AlbumHeader, type AlbumPhotoOrder } from './components/AlbumHeader';
import { AlbumsView } from './components/AlbumsView';
import type { AlbumFormValues } from './components/albums/AlbumFormDialog';
import { SharesView } from './components/SharesView';
import { ShareModal, type ShareTarget } from './components/ShareModal';
import { MapView } from './components/MapView';
import { SearchView, type SearchTrigger } from './components/SearchView';
import { Lightbox } from './components/Lightbox';
import { AboutPage } from './components/AboutPage';
import { TrashView } from './components/TrashView';
import { FursuitProfileView } from './components/FursuitProfileView';
import { EventsView, type EventSavePayload } from './components/EventsView';
import { PhotosWithMeView } from './components/PhotosWithMeView';
import { GuestPhotoSubmitModal } from './components/GuestPhotoSubmitModal';
import {
  UploadModal,
  extractDroppedFiles,
  isArchiveFile,
  isExternalOsFileDrag,
  isUploadableImageFile,
  readSavedConcurrency,
  type UploadStartPayload,
} from './components/UploadModal';
import {
  UploadProgressWidget,
  type UploadItemState,
  type UploadJobState,
} from './components/UploadProgressWidget';
import { HiddenAuthModal } from './components/HiddenAuthModal';
import { ToastStack, type ToastMessage } from './components/Toast';
import { ZipDownloadButton } from './components/ZipDownloadButton';
import { ShortcutsModal } from './components/ShortcutsModal';
import { hasOpenModalDialog, isEditableTarget } from './utils/keyboard';
import type {
  AboutProfile,
  Album,
  AuthStatus,
  BentoTile,
  EventItem,
  GalleryCounts,
  Photo,
  PhotoWithMe,
  SharedCollection,
  ShareSummary,
  SubjectCluster,
  BatchPhotoPatch,
} from '../shared/types';

const FALLBACK_ABOUT: AboutProfile = {
  siteName: 'фыр',
  displayName: 'Фыр Фыр',
  tagline: 'Личный фотоархив',
  bio: '',
  avatarUrl: null,
  telegramHandle: '@dverka13',
  discordTag: 'fyrfyr_tag',
  gear: [],
  fursuiter: {
    characterName: 'Фыр Фыр',
    species: '',
    suitType: '',
    maker: '',
    makerUrl: '',
    refSheetUrl: null,
    suitPhotos: [],
    allowedRules: ['Обнимашки', 'Фото со мной', 'Дай пять'],
    forbiddenRules: ['Тянуть за хвост и уши', 'Подходить со спины', 'Вспышка в глаза'],
    talksInSuit: 'quiet',
    note: '',
  },
};

interface ParsedRoute {
  tab: MainTab;
  aboutSubTab: AboutSubTab;
  section: GallerySection;
  isRoot: boolean;
  albumId: string | null;
  subjectId: string | null;
  photoId: string | null;
  shareToken: string | null;
  shareColToken: string | null;
  eventId: string | null;
}

function parsePathname(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const base: ParsedRoute = {
    tab: 'gallery',
    aboutSubTab: 'overview',
    section: 'all',
    isRoot: false,
    albumId: null,
    subjectId: null,
    photoId: null,
    shareToken: null,
    shareColToken: null,
    eventId: null,
  };
  if (clean === '/') {
    return { ...base, section: 'home', isRoot: true };
  }
  if (clean === '/photos') {
    return { ...base, section: 'all' };
  }
  if (clean === '/about') {
    return { ...base, tab: 'about', aboutSubTab: 'overview' };
  }
  if (clean === '/about/fursuit') {
    return { ...base, tab: 'about', aboutSubTab: 'fursuit' };
  }
  if (clean === '/about/photos') {
    return { ...base, tab: 'about', aboutSubTab: 'photos' };
  }
  if (clean === '/about/events') {
    return { ...base, tab: 'about', aboutSubTab: 'events' };
  }
  if (clean.startsWith('/about/events/')) {
    const id = decodeURIComponent(clean.slice('/about/events/'.length));
    return { ...base, tab: 'about', aboutSubTab: 'events', eventId: id || null };
  }
  if (clean === '/favorites') {
    return { ...base, section: 'favorites' };
  }
  if (clean === '/albums') {
    return { ...base, section: 'albums' };
  }
  if (clean.startsWith('/albums/')) {
    const id = decodeURIComponent(clean.slice('/albums/'.length));
    return { ...base, section: 'albums', albumId: id || null };
  }
  if (clean === '/map') {
    return { ...base, section: 'map' };
  }
  if (clean === '/search') {
    return { ...base, section: 'search' };
  }
  if (clean.startsWith('/search/person/')) {
    const id = decodeURIComponent(clean.slice('/search/person/'.length));
    return { ...base, section: 'search', subjectId: id || null };
  }
  if (clean === '/private') {
    return { ...base, section: 'private' };
  }
  if (clean === '/shares') {
    return { ...base, section: 'shares' };
  }
  if (clean === '/trash') {
    return { ...base, section: 'trash' };
  }
  if (clean.startsWith('/photo/')) {
    const id = decodeURIComponent(clean.slice('/photo/'.length));
    return { ...base, photoId: id || null };
  }
  if (clean.startsWith('/s/')) {
    const token = decodeURIComponent(clean.slice('/s/'.length));
    return { ...base, shareToken: token || null };
  }
  if (clean.startsWith('/share/')) {
    const rest = clean.slice('/share/'.length);
    const ev = rest.match(/^([^/]+)\/about\/events\/([^/]+)$/);
    if (ev) {
      return {
        ...base,
        tab: 'about',
        aboutSubTab: 'events',
        shareColToken: decodeURIComponent(ev[1]),
        eventId: decodeURIComponent(ev[2]),
      };
    }
    if (rest.endsWith('/about/fursuit')) {
      const token = decodeURIComponent(rest.slice(0, -'/about/fursuit'.length));
      return { ...base, tab: 'about', aboutSubTab: 'fursuit', shareColToken: token || null };
    }
    if (rest.endsWith('/about/photos')) {
      const token = decodeURIComponent(rest.slice(0, -'/about/photos'.length));
      return { ...base, tab: 'about', aboutSubTab: 'photos', shareColToken: token || null };
    }
    if (rest.endsWith('/about/events')) {
      const token = decodeURIComponent(rest.slice(0, -'/about/events'.length));
      return { ...base, tab: 'about', aboutSubTab: 'events', shareColToken: token || null };
    }
    if (rest.endsWith('/about')) {
      const token = decodeURIComponent(rest.slice(0, -'/about'.length));
      return { ...base, tab: 'about', aboutSubTab: 'overview', shareColToken: token || null };
    }
    const token = decodeURIComponent(rest);
    return { ...base, shareColToken: token || null };
  }
  return base;
}

function isPhotoOverlayPath(p: string): boolean {
  return p.startsWith('/photo/') || p.startsWith('/s/');
}

function normalizeScrollKey(p: string): string {
  const clean = (p || '/').replace(/\/+$/, '') || '/';
  return clean;
}

const HOME_RHYTHM = [290, 345, 290];
const PHOTOS_RHYTHM = [380, 200, 262];

const photoIdOf = (path: string) => (path.startsWith('/photo/') ? decodeURIComponent(path.slice('/photo/'.length)) : undefined);

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');
  // Keep the underlying list/album/search/map/about view mounted behind /photo/:id Lightbox
  const [bgPathname, setBgPathname] = useState<string>(() => {
    const initial = window.location.pathname || '/';
    return isPhotoOverlayPath(initial) ? '/' : initial;
  });

  const route = useMemo(() => {
    const parsed = parsePathname(pathname);
    if (parsed.photoId) {
      const bg = parsePathname(bgPathname);
      return {
        ...bg,
        photoId: parsed.photoId,
      };
    }
    return parsed;
  }, [pathname, bgPathname]);

  // Remember last non-photo path so "Назад" from a photo returns cleanly to the list/album/map
  const returnPathRef = useRef<string>(bgPathname);
  const bgPathnameRef = useRef<string>(bgPathname);
  bgPathnameRef.current = bgPathname;
  const pathnameRef = useRef<string>(pathname);
  pathnameRef.current = pathname;
  const openedPhotoInAppRef = useRef<boolean>(false);

  // Universal scroll position memory per route + async-content-aware restoration
  const scrollPositionsRef = useRef<Map<string, number>>(new Map());
  const pendingScrollRestoreRef = useRef<{ key: string; y: number; deadline: number } | null>(null);
  const pendingScrollToTopRef = useRef<boolean>(false);

  const scheduleScrollRestore = useCallback((targetPath: string) => {
    const key = normalizeScrollKey(targetPath);
    const savedY = scrollPositionsRef.current.get(key) ?? 0;
    pendingScrollToTopRef.current = false;
    pendingScrollRestoreRef.current = {
      key,
      y: savedY,
      deadline: Date.now() + 2600,
    };
  }, []);

  const navigate = useCallback(
    (nextPath: string, options?: boolean | { replace?: boolean; restoreScroll?: boolean }) => {
      const normalized = nextPath || '/';
      const replace = typeof options === 'boolean' ? options : Boolean(options?.replace);
      const restoreScroll = typeof options === 'object' ? Boolean(options?.restoreScroll) : false;

      const curPath = pathnameRef.current;
      const curBgKey = normalizeScrollKey(bgPathnameRef.current);
      const nextIsPhoto = isPhotoOverlayPath(normalized);
      const curIsPhoto = isPhotoOverlayPath(curPath);

      // Save current scroll position before switching away from a non-photo view
      if (!curIsPhoto) {
        scrollPositionsRef.current.set(curBgKey, window.scrollY);
      }

      const apply = () => {
        if (nextIsPhoto) {
          if (!curIsPhoto) {
            openedPhotoInAppRef.current = true;
          }
        } else {
          openedPhotoInAppRef.current = false;
          returnPathRef.current = normalized;
          const nextKey = normalizeScrollKey(normalized);
          if (nextKey !== curBgKey) {
            const isReturningUpToParent =
              (curBgKey.startsWith('/search/person/') && nextKey === '/search') ||
              (curBgKey.startsWith('/albums/') && nextKey === '/albums');
            if (restoreScroll || isReturningUpToParent) {
              scheduleScrollRestore(normalized);
            } else {
              pendingScrollRestoreRef.current = null;
              pendingScrollToTopRef.current = true;
            }
            setBgPathname(normalized);
          } else if (restoreScroll) {
            scheduleScrollRestore(normalized);
          }
        }

        if (window.location.pathname !== normalized) {
          if (replace) window.history.replaceState(null, '', normalized);
          else window.history.pushState(null, '', normalized);
        }
        setPathname(normalized);
      };

      const changesView = normalizeScrollKey(normalized) !== (curIsPhoto ? normalizeScrollKey(curPath) : curBgKey);
      if (!changesView || replace || (curIsPhoto && nextIsPhoto)) apply();
      else if (nextIsPhoto) withPageTransition(apply, 'open', photoIdOf(normalized));
      else if (curIsPhoto && normalizeScrollKey(normalized) === curBgKey) withPageTransition(apply, 'close', photoIdOf(curPath));
      else withPageTransition(apply, /^\/albums\/[^/]+$/.test(normalized) ? 'expand' : 'page');
    },
    [scheduleScrollRestore]
  );

  // Take full manual control of scroll restoration so the browser never jumps to 0 on SPA transitions
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  // Continuously record scroll position of the active non-photo view (handles browser Back button!)
  useEffect(() => {
    function onScroll() {
      if (pendingScrollRestoreRef.current) return;
      if (isPhotoOverlayPath(pathnameRef.current)) return;
      scrollPositionsRef.current.set(normalizeScrollKey(bgPathnameRef.current), window.scrollY);
    }
    function cancelPendingRestore() {
      pendingScrollRestoreRef.current = null;
    }
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp' ||
        e.key === 'PageDown' ||
        e.key === 'PageUp' ||
        e.key === 'Home' ||
        e.key === 'End' ||
        e.key === ' '
      ) {
        pendingScrollRestoreRef.current = null;
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', cancelPendingRestore, { passive: true });
    window.addEventListener('touchstart', cancelPendingRestore, { passive: true });
    window.addEventListener('keydown', onKeyDown, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', cancelPendingRestore);
      window.removeEventListener('touchstart', cancelPendingRestore);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!isPhotoOverlayPath(pathname)) {
      returnPathRef.current = pathname;
    }
  }, [pathname]);

  useEffect(() => {
    function onPopState(e: PopStateEvent) {
      const nextPath = window.location.pathname || '/';
      const curBgKey = normalizeScrollKey(bgPathnameRef.current);
      const nextIsPhoto = isPhotoOverlayPath(nextPath);

      const apply = () => {
        if (!nextIsPhoto) {
          openedPhotoInAppRef.current = false;
          returnPathRef.current = nextPath;
          const nextKey = normalizeScrollKey(nextPath);
          if (nextKey !== curBgKey) {
            scheduleScrollRestore(nextPath);
            setBgPathname(nextPath);
          } else {
            // Returning from /photo/:id to the still-mounted background view: ensure exact scroll position
            const saved = scrollPositionsRef.current.get(nextKey);
            if (typeof saved === 'number' && Math.abs(window.scrollY - saved) > 2) {
              scheduleScrollRestore(nextPath);
            }
          }
        }
        setPathname(nextPath);
      };
      const curPath = pathnameRef.current;
      const curIsPhoto = isPhotoOverlayPath(curPath);
      // Телефон сам рисует жест «назад»: вторую анимацию поверх не добавляем
      if ((e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition || (curIsPhoto && nextIsPhoto)) apply();
      else if (nextIsPhoto) withPageTransition(apply, 'open', photoIdOf(nextPath));
      else if (curIsPhoto && normalizeScrollKey(nextPath) === curBgKey) withPageTransition(apply, 'close', photoIdOf(curPath));
      else withPageTransition(apply);
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [scheduleScrollRestore]);

  // Execute scroll-to-top or async-content-aware scroll restoration whenever background route changes
  useLayoutEffect(() => {
    if (pendingScrollToTopRef.current) {
      pendingScrollToTopRef.current = false;
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }

    const pending = pendingScrollRestoreRef.current;
    if (!pending || pending.key !== normalizeScrollKey(bgPathname)) return;

    let rafId = 0;
    let settledFrames = 0;

    const tryRestore = () => {
      const current = pendingScrollRestoreRef.current;
      if (!current || current.key !== normalizeScrollKey(bgPathname)) return;

      const targetY = current.y;
      window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const reached = (maxScroll >= targetY - 8 && Math.abs(window.scrollY - targetY) <= 4) || targetY === 0;

      if (reached) {
        settledFrames += 1;
        if (settledFrames >= 2) {
          pendingScrollRestoreRef.current = null;
          return;
        }
        rafId = window.requestAnimationFrame(tryRestore);
        return;
      }

      if (Date.now() > current.deadline) {
        pendingScrollRestoreRef.current = null;
      }
    };

    tryRestore();
    rafId = window.requestAnimationFrame(tryRestore);

    const ro = new ResizeObserver(() => {
      if (pendingScrollRestoreRef.current) {
        tryRestore();
      }
    });
    ro.observe(document.body);

    const timeout = window.setTimeout(() => {
      pendingScrollRestoreRef.current = null;
    }, 2700);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.clearTimeout(timeout);
    };
  }, [bgPathname]);

  const [searchTrigger, setSearchTrigger] = useState<SearchTrigger | null>(null);
  const [searchActivePhotos, setSearchActivePhotos] = useState<Photo[]>([]);

  // Selection state for batch actions (owner)
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const lastSelectedIdRef = useRef<string | null>(null);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('fyr_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [showExifOverlay, setShowExifOverlay] = useState<boolean>(() => {
    return localStorage.getItem('fyr_exif_overlay') === '1';
  });

  const [auth, setAuth] = useState<AuthStatus>({
    isOwner: false,
    telegramConfigured: false,
    devAuthEnabled: false,
    ownerName: 'Фыр Фыр',
  });
  const [authLoaded, setAuthLoaded] = useState(false);
  const [hidePrivate, setHidePrivate] = useState(false);

  const [about, setAbout] = useState<AboutProfile>(FALLBACK_ABOUT);
  const [aboutLoaded, setAboutLoaded] = useState(false);
  const [counts, setCounts] = useState<GalleryCounts>({ all: 0, favorites: 0, albums: 0, map: 0 });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [shares, setShares] = useState<ShareSummary[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [withMePhotos, setWithMePhotos] = useState<PhotoWithMe[]>([]);
  const [pendingWithMePhotos, setPendingWithMePhotos] = useState<PhotoWithMe[]>([]);
  const [selectedWithMeEventId, setSelectedWithMeEventId] = useState('');
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [loadingWithMe, setLoadingWithMe] = useState(false);
  const [submitWithMeOpen, setSubmitWithMeOpen] = useState(false);
  const [submitWithMeInitialFiles, setSubmitWithMeInitialFiles] = useState<File[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [loadingAlbums, setLoadingAlbums] = useState(false);
  const [loadingShares, setLoadingShares] = useState(false);

  // Direct/shared photo fetched when opening /photo/:id or /s/:token directly
  const [directPhoto, setDirectPhoto] = useState<Photo | null>(null);
  // Shared album / selection fetched on /share/:token
  const [sharedCollection, setSharedCollection] = useState<SharedCollection | null>(null);
  const [loadingSharedCol, setLoadingSharedCol] = useState(false);
  const [sharedColLightboxId, setSharedColLightboxId] = useState<string | null>(null);
  const [sharePassword, setSharePassword] = useState('');
  const [sharePasswordError, setSharePasswordError] = useState('');
  const [unlockingShare, setUnlockingShare] = useState(false);

  const [shareModalTarget, setShareModalTarget] = useState<ShareTarget | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadJob, setUploadJob] = useState<UploadJobState | null>(null);
  const uploadDismissTimer = useRef<number | null>(null);
  const [pageDropActive, setPageDropActive] = useState(false);
  const pageDragDepthRef = useRef(0);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [aboutEditorOpen, setAboutEditorOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, tone: 'neutral' | 'error' = 'neutral') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const effectiveSection: GallerySection = route.section;

  const activeAlbum = useMemo(
    () => (route.albumId ? albums.find((a) => a.id === route.albumId) || null : null),
    [route.albumId, albums]
  );

  // Clear selection when route changes
  useEffect(() => {
    setSelectedIds(new Set());
    setSelectionMode(false);
    lastSelectedIdRef.current = null;
  }, [route.tab, effectiveSection, route.albumId, route.subjectId]);

  // Redirect guests away from owner-only sections once auth is known
  useEffect(() => {
    if (
      authLoaded &&
      !auth.isOwner &&
      (route.section === 'private' || route.section === 'shares' || route.section === 'trash')
    ) {
      navigate('/', true);
    }
  }, [authLoaded, auth.isOwner, route.section, navigate]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('theme-switching');
    root.classList.toggle('dark', theme === 'dark');
    void root.offsetHeight;
    localStorage.setItem('fyr_theme', theme);
    const raf = window.requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
    });
    return () => {
      window.cancelAnimationFrame(raf);
      root.classList.remove('theme-switching');
    };
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('fyr_exif_overlay', showExifOverlay ? '1' : '0');
  }, [showExifOverlay]);

  useEffect(() => {
    if (route.tab === 'about') {
      if (route.aboutSubTab === 'fursuit') document.title = `${about.siteName} — персонаж`;
      else if (route.aboutSubTab === 'photos') document.title = `${about.siteName} — фото со мной`;
      else if (route.aboutSubTab === 'events') document.title = `${about.siteName} — ивенты`;
      else document.title = `${about.siteName} — обо мне`;
    } else if (effectiveSection === 'favorites') document.title = `${about.siteName} — избранное`;
    else if (effectiveSection === 'albums') document.title = `${about.siteName} — альбомы`;
    else if (effectiveSection === 'map') document.title = `${about.siteName} — карта`;
    else if (effectiveSection === 'search') document.title = `${about.siteName} — поиск`;
    else if (effectiveSection === 'private') document.title = `${about.siteName} — скрытое`;
    else if (effectiveSection === 'shares') document.title = `${about.siteName} — ссылки`;
    else if (effectiveSection === 'trash') document.title = `${about.siteName} — корзина`;
    else if (effectiveSection === 'all') document.title = `${about.siteName} — фото`;
    else document.title = about.siteName;
  }, [about.siteName, route.tab, route.aboutSubTab, effectiveSection]);

  // «Править профиль» в меню владельца
  useEffect(() => {
    if (!auth.isOwner) return;
    const open = () => setAboutEditorOpen(true);
    window.addEventListener('fyr:edit-profile', open);
    return () => {
      window.removeEventListener('fyr:edit-profile', open);
      setAboutEditorOpen(false);
    };
  }, [auth.isOwner]);

  // Global keyboard controls across the entire app (works on both RU and EN layouts via e.code)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // Secret owner login shortcut: Alt+Shift+L
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyL') {
        e.preventDefault();
        if (!auth.isOwner) setAuthModalOpen(true);
        return;
      }

      // Ctrl+K / Cmd+K: jump straight to Search and focus search box
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK') {
        if (route.shareColToken || route.shareToken) return;
        e.preventDefault();
        if (pathnameRef.current !== '/search') {
          navigate('/search');
          window.setTimeout(() => window.dispatchEvent(new Event('fyr:focus-search')), 60);
        } else {
          window.dispatchEvent(new Event('fyr:focus-search'));
        }
        return;
      }

      // Ctrl+A / Cmd+A: select all visible photos in gallery/album/search (when not typing or in modal)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyA') {
        if (isEditableTarget(e.target) || hasOpenModalDialog()) return;
        const list = activePhotoListRef.current;
        if (route.tab === 'gallery' && list.length > 0 && effectiveSection !== 'map' && effectiveSection !== 'albums' && effectiveSection !== 'home') {
          e.preventDefault();
          setSelectionMode(true);
          setSelectedIds(new Set(list.map((p) => p.id)));
        }
        return;
      }

      if (isEditableTarget(e.target)) return;

      // "?" (Shift+/) or F1 toggles keyboard shortcuts cheatsheet
      if ((e.key === '?' || (e.shiftKey && e.code === 'Slash') || e.code === 'F1') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (hasOpenModalDialog() && !shortcutsOpen) return;
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (hasOpenModalDialog()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // "/" focuses Search
      if (e.key === '/' || (e.code === 'Slash' && !e.shiftKey)) {
        if (route.shareColToken || route.shareToken) return;
        e.preventDefault();
        if (pathnameRef.current !== '/search') {
          navigate('/search');
          window.setTimeout(() => window.dispatchEvent(new Event('fyr:focus-search')), 60);
        } else {
          window.dispatchEvent(new Event('fyr:focus-search'));
        }
        return;
      }

      // Escape: clear photo selection or go up one level (preserving scroll!)
      if (e.key === 'Escape') {
        if (selectedIds.size > 0 || selectionMode) {
          e.preventDefault();
          setSelectedIds(new Set());
          setSelectionMode(false);
          return;
        }
        if (route.albumId) {
          e.preventDefault();
          navigate('/albums', { restoreScroll: true });
          return;
        }
        if (route.subjectId) {
          e.preventDefault();
          navigate('/search', { restoreScroll: true });
          return;
        }
        if (route.tab === 'about' && route.aboutSubTab !== 'overview') {
          e.preventDefault();
          const prefix = route.shareColToken ? `/share/${encodeURIComponent(route.shareColToken)}` : '';
          navigate(`${prefix}/about`, { restoreScroll: true });
          return;
        }
        return;
      }

      // Backspace: browser Back (when not typing)
      if (e.key === 'Backspace') {
        e.preventDefault();
        window.history.back();
        return;
      }

      // Delete: move selected photos to trash (owner)
      if (e.key === 'Delete' && auth.isOwner && selectedIds.size > 0 && !route.shareColToken) {
        e.preventDefault();
        void handleBatchAction({ action: 'delete' });
        return;
      }

      // Number keys 1–9: quick section switching (disabled on isolated share pages)
      if (!route.shareColToken && !route.shareToken) {
        if (e.code === 'Digit1') {
          e.preventDefault();
          navigate('/');
          return;
        }
        if (e.code === 'Digit2') {
          e.preventDefault();
          navigate('/favorites');
          return;
        }
        if (e.code === 'Digit3') {
          e.preventDefault();
          navigate('/albums');
          return;
        }
        if (e.code === 'Digit4') {
          e.preventDefault();
          navigate('/map');
          return;
        }
        if (e.code === 'Digit5') {
          e.preventDefault();
          navigate('/search');
          return;
        }
        if (e.code === 'Digit6') {
          e.preventDefault();
          navigate('/about');
          return;
        }
        if (auth.isOwner && e.code === 'Digit7') {
          e.preventDefault();
          navigate('/private');
          return;
        }
        if (auth.isOwner && e.code === 'Digit8') {
          e.preventDefault();
          navigate('/shares');
          return;
        }
        if (auth.isOwner && e.code === 'Digit9') {
          e.preventDefault();
          navigate('/trash');
          return;
        }
      }

      // Single-key toggles
      if (e.code === 'KeyT') {
        e.preventDefault();
        setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        setShowExifOverlay((v) => !v);
      } else if (e.code === 'KeyU' && auth.isOwner && !route.shareColToken) {
        e.preventDefault();
        setUploadOpen(true);
      } else if (e.code === 'KeyP' && auth.isOwner && !route.shareColToken) {
        e.preventDefault();
        setHidePrivate((v) => !v);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    auth.isOwner,
    route.tab,
    route.aboutSubTab,
    route.albumId,
    route.subjectId,
    route.shareColToken,
    route.shareToken,
    effectiveSection,
    selectedIds,
    selectionMode,
    shortcutsOpen,
    navigate,
  ]);

  const loadBootstrap = useCallback(async () => {
    try {
      const [authData, aboutData] = await Promise.all([api.getAuthStatus(), api.getAbout()]);
      setAuth(authData);
      setAbout(aboutData);
      setAboutLoaded(true);
    } catch {
      pushToast('Не удалось подключиться к серверу', 'error');
    } finally {
      setAuthLoaded(true);
    }
  }, [pushToast]);

  const loadCountsAndAlbums = useCallback(async (silent = false) => {
    if (!silent) setLoadingAlbums(true);
    try {
      const [c, a] = await Promise.all([api.getCounts(hidePrivate), api.getAlbums(hidePrivate)]);
      setCounts(c);
      setAlbums(a);
    } finally {
      if (!silent) setLoadingAlbums(false);
    }
  }, [hidePrivate]);

  const photosCacheRef = useRef<Map<string, Photo[]>>(new Map());

  const mutatePhotosLocal = useCallback((updater: (list: Photo[]) => Photo[], invalidateAllCaches = false) => {
    setPhotos((prev) => updater(prev));
    if (invalidateAllCaches) {
      photosCacheRef.current.clear();
    } else {
      for (const [k, cachedList] of photosCacheRef.current.entries()) {
        photosCacheRef.current.set(k, updater(cachedList));
      }
    }
  }, []);

  const loadPhotos = useCallback(async () => {
    const reqSection = route.albumId
      ? 'all'
      : effectiveSection === 'albums' || effectiveSection === 'search' || effectiveSection === 'home'
        ? 'all'
        : effectiveSection;
    const cacheKey = `${reqSection}|${route.albumId || ''}|${hidePrivate ? '1' : '0'}`;
    const cached = photosCacheRef.current.get(cacheKey);
    if (cached) {
      setPhotos(cached);
      setLoadingPhotos(false);
    } else {
      setLoadingPhotos(true);
    }
    try {
      const data = await api.getPhotos({
        section: reqSection,
        albumId: route.albumId || undefined,
        hidePrivate,
        sort: 'newest',
      });
      photosCacheRef.current.set(cacheKey, data);
      setPhotos(data);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Ошибка загрузки галереи', 'error');
    } finally {
      setLoadingPhotos(false);
    }
  }, [effectiveSection, route.albumId, hidePrivate, pushToast]);

  const loadShares = useCallback(async () => {
    if (!auth.isOwner) {
      setShares([]);
      return;
    }
    setLoadingShares(true);
    try {
      setShares(await api.listShares());
    } finally {
      setLoadingShares(false);
    }
  }, [auth.isOwner]);

  const loadEvents = useCallback(async () => {
    setLoadingEvents(true);
    try {
      setEvents(await api.getEvents());
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  const loadWithMe = useCallback(async () => {
    setLoadingWithMe(true);
    try {
      const approved = await api.getWithMePhotos({
        status: 'approved',
      });
      setWithMePhotos(approved);
      if (auth.isOwner) {
        const pending = await api.getWithMePhotos({ status: 'pending' });
        setPendingWithMePhotos(pending);
      } else {
        setPendingWithMePhotos([]);
      }
    } finally {
      setLoadingWithMe(false);
    }
  }, [auth.isOwner]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    void loadCountsAndAlbums();
  }, [loadCountsAndAlbums, auth.isOwner]);

  useEffect(() => {
    if (route.tab === 'about') {
      void loadEvents();
      void loadWithMe();
      // Ensure gallery photos are loaded so Bento showcase tiles have real photos even on direct /about visits
      if (photos.length === 0) {
        const cacheKey = `all||${hidePrivate ? '1' : '0'}`;
        void api
          .getPhotos({ section: 'all', hidePrivate, sort: 'newest' })
          .then((list) => {
            photosCacheRef.current.set(cacheKey, list);
            setPhotos(list);
          })
          .catch(() => undefined);
      }
    }
  }, [route.tab, loadEvents, loadWithMe, hidePrivate]);

  useEffect(() => {
    if (route.tab === 'gallery' && route.section === 'shares' && auth.isOwner) {
      void loadShares();
    }
  }, [route.tab, route.section, auth.isOwner, loadShares]);

  useEffect(() => {
    if (
      route.tab === 'gallery' &&
      !route.shareColToken &&
      !route.shareToken &&
      effectiveSection !== 'shares' &&
      effectiveSection !== 'search' &&
      (effectiveSection !== 'albums' || route.albumId)
    ) {
      void loadPhotos();
    }
  }, [route.tab, effectiveSection, route.albumId, route.shareColToken, route.shareToken, loadPhotos, auth.isOwner]);

  // Fetch shared album or multi-photo collection on /share/:token
  useEffect(() => {
    if (!route.shareColToken) {
      setSharedCollection(null);
      setSharedColLightboxId(null);
      setSharePassword('');
      setSharePasswordError('');
      return;
    }
    let cancelled = false;
    setLoadingSharedCol(true);
    setSharePassword('');
    setSharePasswordError('');
    api
      .getSharedCollection(route.shareColToken)
      .then((data) => {
        if (!cancelled) {
          setSharedCollection(data);
          if (!data.requiresPassword && data.kind === 'photo' && data.photos.length === 1 && route.tab === 'gallery') {
            setSharedColLightboxId(data.photos[0].id);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSharedCollection(null);
          pushToast(err instanceof Error ? err.message : 'Ссылка недействительна', 'error');
          navigate('/', true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSharedCol(false);
      });
    return () => {
      cancelled = true;
    };
  }, [route.shareColToken, navigate, pushToast]);

  // Fetch single photo when opening /photo/:id or /s/:token directly
  useEffect(() => {
    let cancelled = false;
    if (route.shareToken) {
      api
        .getSharedPhoto(route.shareToken)
        .then((p) => {
          if (!cancelled) setDirectPhoto(p);
        })
        .catch((err) => {
          if (!cancelled) {
            setDirectPhoto(null);
            pushToast(err instanceof Error ? err.message : 'Ссылка недействительна', 'error');
            navigate('/', true);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    if (route.photoId) {
      const inList =
        searchActivePhotos.find((p) => p.id === route.photoId) ||
        photos.find((p) => p.id === route.photoId);
      if (inList) {
        setDirectPhoto(inList);
        return;
      }
      api
        .getPhoto(route.photoId)
        .then((p) => {
          if (!cancelled) setDirectPhoto(p);
        })
        .catch(() => {
          if (!cancelled) {
            setDirectPhoto(null);
            pushToast('Фотография не найдена или недоступна', 'error');
            navigate('/', true);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    setDirectPhoto(null);
  }, [route.photoId, route.shareToken, photos, navigate, pushToast]);

  const currentLightboxPhoto = useMemo(() => {
    if (route.shareColToken && route.tab === 'gallery' && sharedColLightboxId && sharedCollection) {
      return sharedCollection.photos.find((p) => p.id === sharedColLightboxId) || null;
    }
    if (route.shareToken) return directPhoto;
    if (route.photoId) {
      return (
        searchActivePhotos.find((p) => p.id === route.photoId) ||
        photos.find((p) => p.id === route.photoId) ||
        directPhoto
      );
    }
    return null;
  }, [route.photoId, route.shareToken, route.shareColToken, sharedColLightboxId, sharedCollection, searchActivePhotos, photos, directPhoto]);

  const handleOpenPhoto = useCallback(
    (photo: Photo) => {
      navigate(`/photo/${photo.id}`);
    },
    [navigate]
  );

  function handleCloseLightbox() {
    if (openedPhotoInAppRef.current && window.history.length > 1) {
      openedPhotoInAppRef.current = false;
      window.history.back();
      return;
    }
    navigate(returnPathRef.current || '/', { restoreScroll: true });
  }

  // Порядок и фильтры: на главной и на странице «Фото» они свои
  const [homeOrder, setHomeOrder] = useState<PhotoOrder>('new');
  const [photoOrder, setPhotoOrder] = useState<PhotoOrder>('date');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [people, setPeople] = useState<SubjectCluster[]>([]);
  const [subjectPhotoIds, setSubjectPhotoIds] = useState<Set<string> | null>(null);
  const [shuffleSeed] = useState(() => Math.floor(Math.random() * 1e9));

  const [albumOrder, setAlbumOrder] = useState<AlbumPhotoOrder>('date');

  useEffect(() => setAlbumOrder('date'), [route.albumId]);

  const isPhotosPage = effectiveSection === 'all' && !route.albumId && route.tab === 'gallery';

  useEffect(() => {
    if (!isPhotosPage) return;
    void api.getSubjects({ hidePrivate }).then(setPeople).catch(() => undefined);
  }, [isPhotosPage, hidePrivate]);

  useEffect(() => {
    setSubjectPhotoIds(null);
    if (!filters.subjectId) return;
    let cancelled = false;
    api
      .getSubjectPhotos(filters.subjectId, hidePrivate)
      .then((list) => {
        if (!cancelled) setSubjectPhotoIds(new Set(list.map((p) => p.id)));
      })
      .catch(() => {
        if (!cancelled) pushToast('Не удалось отфильтровать по персонажу', 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [filters.subjectId, hidePrivate, pushToast]);

  const shuffled = useMemo(() => {
    const weight = (id: string) => {
      let h = shuffleSeed;
      for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
      return h >>> 0;
    };
    return [...photos].sort((a, b) => weight(a.id) - weight(b.id));
  }, [photos, shuffleSeed]);

  const hasFilters = Object.values(filters).some(Boolean);
  const openPhotosBy = (filter: Partial<PhotoFilters>) => {
    setFilters({ ...NO_FILTERS, ...filter });
    navigate('/photos');
  };
  const walks = useWalks(albums, photos);

  const galleryList = useMemo(() => {
    if (effectiveSection === 'home') return homeOrder === 'random' ? shuffled : photos;
    if (route.albumId) return albumOrder === 'random' ? shuffled : photos;
    if (!isPhotosPage) return photos;
    const base = photoOrder === 'random' ? shuffled : photos;
    if (!hasFilters) return base;
    return base.filter(
      (p) => matchesFilters(p, filters) && (!filters.subjectId || Boolean(subjectPhotoIds?.has(p.id)))
    );
  }, [effectiveSection, homeOrder, route.albumId, albumOrder, isPhotosPage, photoOrder, photos, shuffled, filters, hasFilters, subjectPhotoIds]);

  const homeFeed = useMemo(() => galleryList.slice(0, 24), [galleryList]);

  const activePhotoList = useMemo(() => {
    if (route.shareColToken) return sharedCollection?.photos || [];
    if (effectiveSection === 'search' || (route.photoId && returnPathRef.current.startsWith('/search'))) {
      return searchActivePhotos;
    }
    return galleryList;
  }, [route.shareColToken, sharedCollection, effectiveSection, route.photoId, searchActivePhotos, galleryList]);

  const activePhotoListRef = useRef<Photo[]>(activePhotoList);
  activePhotoListRef.current = activePhotoList;

  const handleToggleSelect = useCallback((photo: Photo, shiftKey: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastSelectedIdRef.current) {
        const list = activePhotoListRef.current;
        const idxA = list.findIndex((p) => p.id === lastSelectedIdRef.current);
        const idxB = list.findIndex((p) => p.id === photo.id);
        if (idxA >= 0 && idxB >= 0) {
          const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
          for (let i = start; i <= end; i++) {
            next.add(list[i].id);
          }
          return next;
        }
      }
      if (next.has(photo.id)) next.delete(photo.id);
      else next.add(photo.id);
      return next;
    });
    lastSelectedIdRef.current = photo.id;
  }, []);

  const handleToggleSelectGroup = useCallback((groupPhotos: Photo[]) => {
    if (groupPhotos.length === 0) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = groupPhotos.every((p) => next.has(p.id));
      if (allSelected) {
        for (const p of groupPhotos) next.delete(p.id);
      } else {
        for (const p of groupPhotos) next.add(p.id);
      }
      return next;
    });
  }, []);

  const selectedPhotos = useMemo(
    () => activePhotoList.filter((p) => selectedIds.has(p.id)),
    [activePhotoList, selectedIds]
  );

  function handleDownloadSelectedZip(list: Photo[], quality: 'original' | 'web') {
    if (list.length === 0) return;
    if (list.length === 1) {
      handleDownloadList(list);
      return;
    }
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = '/api/photos/zip';
    form.style.display = 'none';

    const idsInput = document.createElement('input');
    idsInput.type = 'hidden';
    idsInput.name = 'photoIds';
    idsInput.value = JSON.stringify(list.map((p) => p.id));
    form.appendChild(idsInput);

    const qualityInput = document.createElement('input');
    qualityInput.type = 'hidden';
    qualityInput.name = 'quality';
    qualityInput.value = quality;
    form.appendChild(qualityInput);

    document.body.appendChild(form);
    form.submit();
    form.remove();
    pushToast(`Архив (${list.length} фото) собирается и начинает скачиваться…`);
  }

  function handleDownloadList(list: Photo[]) {
    if (list.length === 0) return;
    if (list.length > 1) {
      pushToast(`Скачивание: ${list.length}`);
    }
    list.forEach((p, i) => {
      window.setTimeout(() => {
        const a = document.createElement('a');
        a.href = p.originalUrl;
        a.download = `${p.title}.jpg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, i * 240);
    });
  }

  async function handleBatchAction(payload: {
    action: 'delete' | 'restore' | 'purge' | 'favorite' | 'private' | 'album' | 'place' | 'edit';
    patch?: BatchPhotoPatch;
    value?: boolean;
    albumId?: string | null;
    place?: string;
    lat?: number | null;
    lng?: number | null;
  }) {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const prevPhotosSnapshot = photos;

    // Optimistically update UI immediately so actions feel instant
    setSelectedIds(new Set());
    setSelectionMode(false);
    photosCacheRef.current.clear();

    if (payload.action === 'delete' || payload.action === 'purge' || payload.action === 'restore') {
      setPhotos((prev) => prev.filter((p) => !idSet.has(p.id)));
      if (payload.action === 'delete') pushToast(`Перемещено в корзину: ${ids.length}`);
      else if (payload.action === 'restore') pushToast(`Восстановлено из корзины: ${ids.length}`);
      else pushToast(`Удалено навсегда: ${ids.length}`);
    } else if (payload.action === 'favorite') {
      const val = Boolean(payload.value);
      setPhotos((prev) => {
        const mapped = prev.map((p) => (idSet.has(p.id) ? { ...p, isFavorite: val } : p));
        return route.section === 'favorites' && !val ? mapped.filter((p) => !idSet.has(p.id)) : mapped;
      });
      pushToast(val ? `Добавлено в избранное: ${ids.length}` : `Убрано из избранного: ${ids.length}`);
    } else if (payload.action === 'private') {
      const val = Boolean(payload.value);
      setPhotos((prev) => {
        const mapped = prev.map((p) => (idSet.has(p.id) ? { ...p, isPrivate: val } : p));
        if ((route.section === 'private' && !val) || (hidePrivate && val)) {
          return mapped.filter((p) => !idSet.has(p.id));
        }
        return mapped;
      });
      pushToast(val ? `Переведено в скрытое: ${ids.length}` : `Сделано публичными: ${ids.length}`);
    } else if (payload.action === 'album') {
      const targetAlbum = albums.find((a) => a.id === payload.albumId) || null;
      setPhotos((prev) => {
        const mapped = prev.map((p) =>
          idSet.has(p.id) ? { ...p, albumId: targetAlbum?.id || null, albumName: targetAlbum?.name || null } : p
        );
        if (route.albumId && route.albumId !== (targetAlbum?.id || null)) {
          return mapped.filter((p) => !idSet.has(p.id));
        }
        return mapped;
      });
      pushToast(`Обновлён альбом для ${ids.length} фото`);
    } else if (payload.action === 'place') {
      setPhotos((prev) =>
        prev.map((p) =>
          idSet.has(p.id)
            ? {
                ...p,
                place: payload.place !== undefined ? payload.place : p.place,
                lat: payload.lat !== undefined ? payload.lat : p.lat,
                lng: payload.lng !== undefined ? payload.lng : p.lng,
              }
            : p
        )
      );
      pushToast(`Обновлено место для ${ids.length} фото`);
    } else if (payload.action === 'edit' && payload.patch) {
      const pt = payload.patch;
      const targetAlbum = pt.albumId !== undefined ? albums.find((a) => a.id === pt.albumId) || null : undefined;
      setPhotos((prev) => {
        const mapped = prev.map((p) => {
          if (!idSet.has(p.id)) return p;
          const nextTaken = pt.takenAt && Object.hasOwn(pt.takenAt, p.id) ? pt.takenAt[p.id] : p.takenAt;
          return {
            ...p,
            title: pt.title !== undefined ? pt.title || p.title : p.title,
            description: pt.description !== undefined ? pt.description : p.description,
            place: pt.place !== undefined ? pt.place : p.place,
            lat: pt.lat !== undefined ? pt.lat : p.lat,
            lng: pt.lng !== undefined ? pt.lng : p.lng,
            takenAt: nextTaken,
            isPrivate: pt.isPrivate !== undefined ? pt.isPrivate : p.isPrivate,
            albumId: pt.albumId !== undefined ? targetAlbum?.id || null : p.albumId,
            albumName: pt.albumId !== undefined ? targetAlbum?.name || null : p.albumName,
          };
        });
        if (route.albumId && pt.albumId !== undefined && route.albumId !== (targetAlbum?.id || null)) {
          return mapped.filter((p) => !idSet.has(p.id));
        }
        if ((route.section === 'private' && pt.isPrivate === false) || (hidePrivate && pt.isPrivate === true)) {
          return mapped.filter((p) => !idSet.has(p.id));
        }
        return mapped;
      });
      pushToast(`Изменено фото: ${ids.length}`);
    }

    setBatchBusy(true);
    try {
      await api.batchPhotos({ ids, ...payload });
      void loadCountsAndAlbums(true);
    } catch (err) {
      setPhotos(prevPhotosSnapshot);
      photosCacheRef.current.clear();
      pushToast(err instanceof Error ? err.message : 'Ошибка массового действия', 'error');
      void Promise.all([loadCountsAndAlbums(true), loadPhotos()]);
    } finally {
      setBatchBusy(false);
    }
  }

  async function handleShareSelected() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (auth.isOwner) {
      setShareModalTarget({
        kind: ids.length === 1 ? 'photo' : 'collection',
        photoIds: ids,
        label: ids.length === 1 ? 'Выбранное фото' : `Выбрано фото: ${ids.length}`,
      });
      return;
    }
    setBatchBusy(true);
    try {
      const res = await api.createCollectionShare(ids);
      const fullUrl = `${window.location.origin}${res.path}`;
      try {
        await navigator.clipboard.writeText(fullUrl);
        pushToast('Ссылка на подборку скопирована');
      } catch {
        pushToast(`Ссылка: ${fullUrl}`);
      }
      setSelectedIds(new Set());
      setSelectionMode(false);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Не удалось создать ссылку', 'error');
    } finally {
      setBatchBusy(false);
    }
  }

  async function handleShareAlbum(album: Album) {
    if (auth.isOwner) {
      setShareModalTarget({
        kind: 'album',
        albumId: album.id,
        label: `Альбом «${album.name}»`,
      });
      return;
    }
    try {
      const fullUrl = `${window.location.origin}/albums/${album.id}`;
      await navigator.clipboard.writeText(fullUrl);
      pushToast('Ссылка на альбом скопирована');
    } catch {
      pushToast('Не удалось скопировать ссылку', 'error');
    }
  }

  async function handleUnlockShare(e: React.FormEvent) {
    e.preventDefault();
    if (!route.shareColToken || !sharePassword.trim() || unlockingShare) return;
    setUnlockingShare(true);
    setSharePasswordError('');
    try {
      const data = await api.unlockSharedCollection(route.shareColToken, sharePassword);
      setSharedCollection(data);
      setSharePassword('');
      if (data.kind === 'photo' && data.photos.length === 1) {
        setSharedColLightboxId(data.photos[0].id);
      }
    } catch (err) {
      setSharePasswordError(err instanceof Error ? err.message : 'Неверный пароль');
    } finally {
      setUnlockingShare(false);
    }
  }

  async function handleDeleteShare(share: ShareSummary) {
    await api.deleteShare(share.token);
    setShares((prev) => prev.filter((s) => s.token !== share.token));
    await loadCountsAndAlbums();
    pushToast('Ссылка удалена');
  }

  async function handleRevokeAlbumShare(album: Album) {
    try {
      await api.revokeAlbumShare(album.id);
      setAlbums((prev) => prev.map((a) => (a.id === album.id ? { ...a, shareToken: null } : a)));
      pushToast('Ссылка на альбом отозвана');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Не удалось отозвать ссылку', 'error');
    }
  }

  async function handleAuthenticated() {
    setAuthModalOpen(false);
    setHidePrivate(false);
    await loadBootstrap();
    await loadCountsAndAlbums();
    await loadPhotos();
    if (route.tab === 'about') {
      await Promise.all([loadEvents(), loadWithMe()]);
    }
    pushToast('Вход владельца выполнен');
  }

  async function handleLogout() {
    await api.logout();
    setAuth((prev) => ({ ...prev, isOwner: false }));
    setHidePrivate(false);
    setSelectedIds(new Set());
    setSelectionMode(false);
    if (
      route.section === 'private' ||
      route.section === 'shares' ||
      route.section === 'trash' ||
      activeAlbum?.isPrivate ||
      route.photoId
    ) {
      navigate('/', true);
    }
    await loadCountsAndAlbums();
    await loadPhotos();
    pushToast('Вы вышли из режима владельца');
  }

  const handleToggleFavorite = useCallback(
    async (photo: Photo) => {
      if (!auth.isOwner) return;
      const nextFav = !photo.isFavorite;
      mutatePhotosLocal((prev) => {
        const mapped = prev.map((p) => (p.id === photo.id ? { ...p, isFavorite: nextFav } : p));
        if (route.section === 'favorites' && !nextFav) {
          return mapped.filter((p) => p.id !== photo.id);
        }
        return mapped;
      }, true);
      if (directPhoto?.id === photo.id) {
        setDirectPhoto((cur) => (cur ? { ...cur, isFavorite: nextFav } : cur));
      }
      setCounts((c) => ({ ...c, favorites: Math.max(0, c.favorites + (nextFav ? 1 : -1)) }));
      try {
        const updated = await api.updatePhoto(photo.id, { isFavorite: nextFav });
        setPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        void loadCountsAndAlbums(true);
      } catch (err) {
        setPhotos((prev) => prev.map((p) => (p.id === photo.id ? photo : p)));
        void loadCountsAndAlbums(true);
        pushToast(err instanceof Error ? err.message : 'Ошибка обновления', 'error');
      }
    },
    [auth.isOwner, route.section, directPhoto?.id, mutatePhotosLocal, loadCountsAndAlbums, pushToast]
  );

  const handleToggleFavoriteVoid = useCallback(
    (photo: Photo) => {
      void handleToggleFavorite(photo);
    },
    [handleToggleFavorite]
  );

  async function handleUpdatePhoto(
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      albumId: string | null;
      place: string;
      isFavorite: boolean;
      isPrivate: boolean;
      lat: number | null;
      lng: number | null;
    }>
  ) {
    const updated = await api.updatePhoto(id, patch);
    mutatePhotosLocal((prev) => prev.map((p) => (p.id === updated.id ? updated : p)), true);
    if (directPhoto?.id === updated.id) setDirectPhoto(updated);
    void loadCountsAndAlbums(true);
    pushToast('Изменения сохранены');
  }

  async function handleSharePhoto(photo: Photo) {
    if (auth.isOwner && !route.shareColToken && !route.shareToken) {
      setShareModalTarget({
        kind: 'photo',
        photoIds: [photo.id],
        label: photo.title,
      });
      return;
    }
    try {
      const fullUrl = route.shareColToken
        ? window.location.href
        : `${window.location.origin}/photo/${photo.id}`;
      await navigator.clipboard.writeText(fullUrl);
      pushToast('Ссылка скопирована');
    } catch {
      pushToast('Не удалось скопировать ссылку', 'error');
    }
  }

  async function handleRevokeShare(photo: Photo) {
    try {
      await api.revokeShareLink(photo.id);
      setPhotos((prev) => prev.map((p) => (p.id === photo.id ? { ...p, shareToken: null } : p)));
      if (directPhoto?.id === photo.id) setDirectPhoto({ ...directPhoto, shareToken: null });
      pushToast('Секретная ссылка отозвана');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Не удалось отозвать ссылку', 'error');
    }
  }

  async function handleCopyPhoto(photo: Photo) {
    try {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('load failed'));
        img.src = photo.mediumUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no canvas');
      ctx.drawImage(img, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob && 'ClipboardItem' in window && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        pushToast('Фотография скопирована в буфер обмена');
        return;
      }
      throw new Error('clipboard image unsupported');
    } catch {
      try {
        await navigator.clipboard.writeText(`${window.location.origin}/photo/${photo.id}`);
        pushToast('Ссылка на фото скопирована в буфер обмена');
      } catch {
        pushToast('Не удалось скопировать фото', 'error');
      }
    }
  }

  async function handleDeletePhoto(id: string) {
    const prevSnapshot = photos;
    mutatePhotosLocal((prev) => prev.filter((p) => p.id !== id), true);
    setCounts((c) => ({ ...c, all: Math.max(0, c.all - 1), trash: (c.trash || 0) + 1 }));
    pushToast('Фото перемещено в корзину (хранится 30 дней)');
    void api
      .deletePhoto(id, false)
      .then(() => loadCountsAndAlbums(true))
      .catch((err) => {
        setPhotos(prevSnapshot);
        photosCacheRef.current.clear();
        void loadCountsAndAlbums(true);
        pushToast(err instanceof Error ? err.message : 'Не удалось удалить фото', 'error');
      });
  }

  async function handleRestorePhoto(id: string) {
    const prevSnapshot = photos;
    mutatePhotosLocal((prev) => prev.filter((p) => p.id !== id), true);
    setCounts((c) => ({ ...c, trash: Math.max(0, (c.trash || 0) - 1), all: c.all + 1 }));
    pushToast('Фото восстановлено');
    void api
      .restorePhoto(id)
      .then(() => loadCountsAndAlbums(true))
      .catch((err) => {
        setPhotos(prevSnapshot);
        photosCacheRef.current.clear();
        void loadCountsAndAlbums(true);
        pushToast(err instanceof Error ? err.message : 'Не удалось восстановить фото', 'error');
      });
  }

  async function handleRestoreAllTrash() {
    const prevSnapshot = photos;
    const count = photos.length;
    mutatePhotosLocal(() => [], true);
    pushToast(count > 0 ? `Восстановлено фото: ${count}` : 'Корзина пуста');
    try {
      await api.restoreAllTrash();
      void loadCountsAndAlbums(true);
    } catch (err) {
      setPhotos(prevSnapshot);
      photosCacheRef.current.clear();
      pushToast(err instanceof Error ? err.message : 'Не удалось восстановить корзину', 'error');
    }
  }

  async function handleDeletePhotoPermanent(id: string) {
    const prevSnapshot = photos;
    mutatePhotosLocal((prev) => prev.filter((p) => p.id !== id), true);
    setCounts((c) => ({ ...c, trash: Math.max(0, (c.trash || 0) - 1) }));
    pushToast('Фото удалено навсегда');
    void api
      .deletePhoto(id, true)
      .then(() => loadCountsAndAlbums(true))
      .catch((err) => {
        setPhotos(prevSnapshot);
        photosCacheRef.current.clear();
        void loadCountsAndAlbums(true);
        pushToast(err instanceof Error ? err.message : 'Не удалось удалить фото', 'error');
      });
  }

  async function handleEmptyTrash() {
    const prevSnapshot = photos;
    const count = photos.length;
    mutatePhotosLocal(() => [], true);
    setCounts((c) => ({ ...c, trash: 0 }));
    pushToast(`Корзина очищена (${count})`);
    try {
      await api.emptyTrash();
      void loadCountsAndAlbums(true);
    } catch (err) {
      setPhotos(prevSnapshot);
      photosCacheRef.current.clear();
      void loadCountsAndAlbums(true);
      pushToast(err instanceof Error ? err.message : 'Не удалось очистить корзину', 'error');
    }
  }

  function handleStartUpload(payload: UploadStartPayload) {
    if (uploadDismissTimer.current) {
      window.clearTimeout(uploadDismissTimer.current);
      uploadDismissTimer.current = null;
    }

    const imageEntries = payload.files
      .filter((f) => !isArchiveFile(f))
      .map((file, i) => ({ id: `img-${Date.now()}-${i}`, file }));
    const archiveEntries = payload.files
      .filter((f) => isArchiveFile(f))
      .map((file, i) => ({ id: `arch-${Date.now()}-${i}`, file }));

    let totalUnits = imageEntries.length + archiveEntries.length;
    let doneUnits = 0;
    let skippedUnits = 0;
    let failedUnits = 0;
    const totalBytes = payload.files.reduce((acc, f) => acc + f.size, 0);
    const startedAt = Date.now();

    // Mutable local map synced into React state so concurrent workers & archive polling stay consistent
    const baseItems: UploadItemState[] = [
      ...imageEntries.map(({ id, file }) => ({
        id,
        name: file.name,
        kind: 'photo' as const,
        sizeBytes: file.size,
        loadedBytes: 0,
        pct: 0,
        status: 'queued' as const,
      })),
      ...archiveEntries.map(({ id, file }) => ({
        id,
        name: file.name,
        kind: 'archive' as const,
        sizeBytes: file.size,
        loadedBytes: 0,
        pct: 0,
        status: 'queued' as const,
      })),
    ];

    const archiveChildItems = new Map<string, UploadItemState[]>();
    const itemById = new Map<string, UploadItemState>(baseItems.map((it) => [it.id, it]));
    let lastCurrentFile = payload.files[0]?.name || '';
    let lastSyncTs = 0;

    function buildItemsList(): UploadItemState[] {
      const out: UploadItemState[] = [];
      for (const base of baseItems) {
        out.push({ ...base });
        if (base.kind === 'archive') {
          const children = archiveChildItems.get(base.id);
          if (children && children.length > 0) {
            for (const c of children) out.push({ ...c });
          }
        }
      }
      return out;
    }

    function syncJobState(finished = false, throttle = false) {
      if (throttle && !finished) {
        const now = performance.now();
        if (now - lastSyncTs < 100) return;
        lastSyncTs = now;
      } else {
        lastSyncTs = performance.now();
      }
      let loadedBytes = 0;
      let combinedSpeed = 0;
      for (const base of baseItems) {
        loadedBytes += Math.min(base.sizeBytes, base.loadedBytes);
        if (!finished && base.status === 'uploading' && base.bytesPerSec) {
          combinedSpeed += base.bytesPerSec;
        }
      }
      setUploadJob({
        active: !finished,
        total: totalUnits,
        done: doneUnits,
        skipped: skippedUnits,
        failed: failedUnits,
        currentFile: finished ? '' : lastCurrentFile,
        finished,
        startedAt,
        totalBytes,
        loadedBytes,
        bytesPerSec: finished ? 0 : combinedSpeed,
        items: buildItemsList(),
      });
    }

    syncJobState(false);

    async function sha256Hex(file: File): Promise<string | null> {
      if (!window.crypto?.subtle) return null;
      try {
        const buf = await file.arrayBuffer();
        const digest = await window.crypto.subtle.digest('SHA-256', buf);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      } catch {
        return null;
      }
    }

    void (async () => {
      // 1. Pre-check SHA-256 duplicates & upload regular image files first
      if (imageEntries.length > 0) {
        const preSkippedIds = new Set<string>();
        if (window.crypto?.subtle) {
          lastCurrentFile = 'Проверка дубликатов...';
          syncJobState(false);
          const hashByEntryId = new Map<string, string>();
          const seenInBatch = new Set<string>();
          for (const { id, file } of imageEntries) {
            const h = await sha256Hex(file);
            if (!h) continue;
            if (seenInBatch.has(h)) {
              preSkippedIds.add(id);
            } else {
              seenInBatch.add(h);
              hashByEntryId.set(id, h);
            }
          }
          if (hashByEntryId.size > 0) {
            try {
              const res = await api.checkDuplicateHashes(Array.from(hashByEntryId.values()));
              const existingSet = new Set(res.existing.map((h) => h.toLowerCase()));
              for (const [entryId, h] of hashByEntryId) {
                if (existingSet.has(h)) preSkippedIds.add(entryId);
              }
            } catch {
              // Fall back to server-side dedup during upload
            }
          }
          for (const entryId of preSkippedIds) {
            const item = itemById.get(entryId);
            if (!item) continue;
            item.status = 'skipped';
            item.stageLabel = 'Дубликат';
            item.loadedBytes = item.sizeBytes;
            item.pct = 100;
            skippedUnits += 1;
          }
          if (preSkippedIds.size > 0) {
            syncJobState(false);
          }
        }

        const toUploadImages = imageEntries.filter((e) => !preSkippedIds.has(e.id));
        if (toUploadImages.length > 0) {
          let nextIdx = 0;
          const desiredThreads = Math.max(1, Math.min(8, Math.round(payload.concurrency) || 4));
          const concurrency = Math.min(desiredThreads, toUploadImages.length);
          const isSingleImage = imageEntries.length === 1 && archiveEntries.length === 0;

          async function worker() {
            while (nextIdx < toUploadImages.length) {
              const { id, file } = toUploadImages[nextIdx++];
              const item = itemById.get(id)!;
              lastCurrentFile = file.name;
              item.status = 'uploading';
              item.pct = 0;
              syncJobState(false);

              try {
                const fd = new FormData();
                fd.append('files', file);
                if (payload.albumId) fd.append('albumId', payload.albumId);
                if (payload.place) fd.append('place', payload.place);
                if (isSingleImage && payload.title) fd.append('title', payload.title);
                if (payload.lat !== null && payload.lng !== null) {
                  fd.append('lat', String(payload.lat));
                  fd.append('lng', String(payload.lng));
                }
                fd.append('isPrivate', String(payload.isPrivate));
                fd.append('isFavorite', String(payload.isFavorite));
                fd.append('deferIndex', 'true');

                await api.uploadPhotos(fd, (prog) => {
                  item.loadedBytes = Math.min(file.size, prog.loaded);
                  item.pct = prog.pct;
                  item.bytesPerSec = prog.bytesPerSec;
                  if (prog.pct >= 100) {
                    item.status = 'processing';
                    item.bytesPerSec = 0;
                    item.stageLabel = 'Обработка...';
                  }
                  syncJobState(false, true);
                });

                item.loadedBytes = file.size;
                item.pct = 100;
                item.bytesPerSec = 0;
                item.stageLabel = undefined;
                item.status = 'done';
                doneUnits += 1;
                syncJobState(false);

                if (doneUnits % 4 === 0) {
                  void loadCountsAndAlbums();
                  void loadPhotos();
                }
              } catch (err) {
                item.bytesPerSec = 0;
                if (err instanceof DuplicateUploadError) {
                  item.status = 'skipped';
                  item.stageLabel = 'Дубликат';
                  item.loadedBytes = file.size;
                  item.pct = 100;
                  skippedUnits += 1;
                } else {
                  item.status = 'error';
                  item.stageLabel = undefined;
                  item.error = err instanceof Error ? err.message : 'Ошибка загрузки';
                  failedUnits += 1;
                }
                syncJobState(false);
              }
            }
          }

          await Promise.all(Array.from({ length: concurrency }, () => worker()));
        }
      }

      // 2. Upload & poll owner archive files sequentially
      for (const { id: archId, file: archFile } of archiveEntries) {
        const archItem = itemById.get(archId)!;
        const baseDoneBeforeArchive = doneUnits;
        const baseSkippedBeforeArchive = skippedUnits;
        const baseFailedBeforeArchive = failedUnits;
        let archiveTotalReplaced = false;
        let lastRefreshDone = 0;

        archItem.status = 'uploading';
        archItem.pct = 0;
        archItem.stageLabel = 'Отправка 0%';
        lastCurrentFile = `Отправка архива ${archFile.name}...`;
        syncJobState(false);

        try {
          const desiredThreads = Math.max(1, Math.min(8, Math.round(payload.concurrency) || 4));
          const started = await api.uploadArchive(
            archFile,
            {
              albumId: payload.albumId,
              place: payload.place,
              lat: payload.lat,
              lng: payload.lng,
              isPrivate: payload.isPrivate,
              isFavorite: payload.isFavorite,
              deferIndex: true,
            },
            (prog) => {
              archItem.loadedBytes = prog.loaded;
              archItem.pct = prog.pct;
              archItem.bytesPerSec = prog.bytesPerSec;
              archItem.stageLabel = prog.pct < 100 ? `Отправка ${prog.pct}%` : 'Запуск распаковки...';
              lastCurrentFile = `Отправка архива ${archFile.name} (${prog.pct}%)...`;
              syncJobState(false, true);
            },
            desiredThreads
          );

          archItem.loadedBytes = archFile.size;
          archItem.bytesPerSec = 0;

          let curJob = started;

          const applyArchiveJobSnapshot = () => {
            const jobSkipped = curJob.skipped || 0;
            if (curJob.total > 0 && !archiveTotalReplaced) {
              totalUnits = totalUnits - 1 + curJob.total;
              archiveTotalReplaced = true;
            }
            doneUnits = baseDoneBeforeArchive + curJob.done;
            skippedUnits = baseSkippedBeforeArchive + jobSkipped;
            failedUnits = baseFailedBeforeArchive + curJob.failed;
            const archProcessed = curJob.done + jobSkipped + curJob.failed;

            if (curJob.status === 'extracting') {
              archItem.status = 'extracting';
              archItem.pct = 100;
              archItem.stageLabel = 'Распаковка архива...';
            } else if (curJob.status === 'processing') {
              archItem.status = 'processing';
              archItem.pct = curJob.total > 0 ? Math.round((archProcessed / curJob.total) * 100) : 0;
              archItem.stageLabel = `Импорт ${archProcessed} / ${curJob.total}`;
            } else if (curJob.status === 'done') {
              archItem.status = curJob.failed > 0 && curJob.done === 0 && jobSkipped === 0 ? 'error' : 'done';
              archItem.pct = 100;
              archItem.stageLabel = [
                `${curJob.done} готово`,
                jobSkipped > 0 ? `дубликатов: ${jobSkipped}` : '',
                curJob.failed > 0 ? `ошибок: ${curJob.failed}` : '',
              ]
                .filter(Boolean)
                .join(' · ');
            } else if (curJob.status === 'error') {
              archItem.status = 'error';
              archItem.stageLabel = 'Ошибка';
              archItem.error = curJob.error || `Ошибка распаковки ${archFile.name}`;
            }

            if (Array.isArray(curJob.items) && curJob.items.length > 0) {
              archiveChildItems.set(
                archId,
                curJob.items.map((child, idx) => {
                  const dir = child.relativePath.includes('/')
                    ? child.relativePath.slice(0, child.relativePath.lastIndexOf('/'))
                    : '';
                  return {
                    id: `${archId}-item-${idx}`,
                    name: child.name,
                    subtitle: dir || archFile.name,
                    kind: 'archive-photo' as const,
                    parentArchiveName: archFile.name,
                    sizeBytes: child.sizeBytes,
                    loadedBytes: child.status === 'done' || child.status === 'skipped' ? child.sizeBytes : 0,
                    pct: child.status === 'done' || child.status === 'skipped' ? 100 : child.status === 'processing' ? 50 : 0,
                    status: child.status === 'pending' ? 'queued' : child.status,
                    stageLabel: child.status === 'skipped' ? 'Дубликат' : undefined,
                    error: child.status === 'error' || child.status === 'skipped' ? child.error : undefined,
                  };
                })
              );
            }

            lastCurrentFile = curJob.currentFile || `Распаковка ${archFile.name}...`;
            syncJobState(false);
          };

          applyArchiveJobSnapshot();

          while (curJob.status === 'extracting' || curJob.status === 'processing') {
            if (curJob.done - lastRefreshDone >= 6) {
              lastRefreshDone = curJob.done;
              void loadCountsAndAlbums();
              void loadPhotos();
            }
            await new Promise((r) => window.setTimeout(r, 650));
            curJob = await api.getArchiveJob(started.id);
            applyArchiveJobSnapshot();
          }

          if (curJob.status === 'error') {
            if (!archiveTotalReplaced) failedUnits += 1;
            pushToast(curJob.error || `Ошибка распаковки ${archFile.name}`, 'error');
          }
        } catch (err) {
          archItem.status = 'error';
          archItem.bytesPerSec = 0;
          archItem.stageLabel = 'Ошибка';
          archItem.error = err instanceof Error ? err.message : `Ошибка загрузки ${archFile.name}`;
          failedUnits += 1;
          pushToast(archItem.error, 'error');
          syncJobState(false);
        }
      }

      syncJobState(true);

      if (doneUnits > 0) {
        await Promise.all([loadCountsAndAlbums(), loadPhotos()]);
        // Start AI indexing strictly AFTER all photos and archives finish uploading
        void api.triggerReindex(false).catch(() => undefined);
      }
    })();
  }

  /** Снимки и обложка, выбранные при создании альбома. */
  async function applyAlbumPhotos(albumId: string, payload: AlbumFormValues) {
    const ids = payload.addPhotoIds ?? [];
    for (let i = 0; i < ids.length; i += 500) {
      await api.batchPhotos({ ids: ids.slice(i, i + 500), action: 'album', albumId });
    }
    if (payload.coverPhotoId) await api.updateAlbum(albumId, { coverPhotoId: payload.coverPhotoId });
  }

  async function handleCreateAlbum(payload: AlbumFormValues): Promise<Album> {
    const { name, description, isPrivate } = payload;
    const created = await api.createAlbum({ name, description, isPrivate });
    try {
      await applyAlbumPhotos(created.id, payload);
      pushToast(`Альбом «${name}» создан`);
    } catch {
      // Альбом уже есть: повторное создание сделало бы второй такой же
      pushToast(`Альбом «${name}» создан, но не все фото добавились`, 'error');
    }
    await loadCountsAndAlbums();
    return created;
  }

  async function handleUpdateAlbum(id: string, payload: AlbumFormValues) {
    const { name, description, isPrivate } = payload;
    await api.updateAlbum(id, { name, description, isPrivate });
    await loadCountsAndAlbums();
    pushToast('Альбом обновлён');
  }

  async function handleSetAlbumCover(albumId: string, photoId: string) {
    await api.updateAlbum(albumId, { coverPhotoId: photoId });
    await loadCountsAndAlbums();
    pushToast('Обложка альбома обновлена');
  }

  async function handleDeleteAlbum(album: Album) {
    await api.deleteAlbum(album.id);
    if (route.albumId === album.id) navigate('/albums');
    await Promise.all([loadCountsAndAlbums(), loadPhotos()]);
    pushToast(`Альбом «${album.name}» удалён`);
  }

  async function handleSaveAbout(next: AboutProfile) {
    const saved = await api.saveAbout(next);
    setAbout(saved);
    pushToast('Страница «Обо мне» обновлена');
  }

  async function handleSaveBentoTiles(bentoTiles: BentoTile[]) {
    if (!aboutLoaded) return;
    const profileTile = bentoTiles.find((t) => t.type === 'profile');
    const gearTile = bentoTiles.find((t) => t.type === 'gear');
    const nextProfile: AboutProfile = {
      ...about,
      ...(profileTile?.displayName?.trim() ? { displayName: profileTile.displayName.trim() } : {}),
      ...(profileTile?.tagline !== undefined ? { tagline: profileTile.tagline } : {}),
      ...(profileTile?.bio !== undefined ? { bio: profileTile.bio } : {}),
      ...(gearTile?.items && gearTile.items.length > 0
        ? {
            gear: gearTile.items.map((it) => ({
              id: it.id,
              name: it.label,
              category: it.value,
              detail: it.sub || '',
            })),
          }
        : {}),
      bentoTiles,
    };
    const saved = await api.saveAbout(nextProfile);
    setAbout(saved);
  }

  async function handleUploadAvatar(file: File) {
    const saved = await api.uploadAvatar(file);
    setAbout(saved);
    pushToast('Аватар обновлён');
  }

  async function handleDeleteAvatar() {
    const saved = await api.deleteAvatar();
    setAbout(saved);
    pushToast('Аватар удалён');
  }

  async function handleUploadRefSheet(file: File) {
    const saved = await api.uploadRefSheet(file);
    setAbout(saved);
    pushToast('Референс обновлён');
  }

  async function handleDeleteRefSheet() {
    const saved = await api.deleteRefSheet();
    setAbout(saved);
    pushToast('Референс удалён');
  }

  async function handleUploadSuitPhotos(files: File[]) {
    const saved = await api.uploadSuitPhotos(files);
    setAbout(saved);
    pushToast(`Добавлено фото сьюта: ${files.length}`);
  }

  async function handleDeleteSuitPhoto(id: string) {
    const saved = await api.deleteSuitPhoto(id);
    setAbout(saved);
    pushToast('Фото сьюта удалено');
  }

  async function handleCreateEvent(payload: EventSavePayload, coverFile?: File | null) {
    const created = await api.createEvent(payload);
    if (coverFile) {
      await api.uploadEventCover(created.id, coverFile);
    }
    await loadEvents();
    pushToast(`Ивент «${payload.title}» добавлен`);
  }

  async function handleUpdateEvent(
    id: string,
    payload: EventSavePayload,
    coverAction?: { upload?: File | null; remove?: boolean }
  ) {
    await api.updateEvent(id, payload);
    if (coverAction?.upload) {
      await api.uploadEventCover(id, coverAction.upload);
    } else if (coverAction?.remove) {
      await api.deleteEventCover(id);
    }
    await loadEvents();
    pushToast('Ивент обновлён');
  }

  async function handleDeleteEvent(ev: EventItem) {
    await api.deleteEvent(ev.id);
    if (selectedWithMeEventId === ev.id) setSelectedWithMeEventId('');
    await Promise.all([loadEvents(), loadWithMe()]);
    pushToast(`Ивент «${ev.title}» удалён`);
  }

  async function handleWithMeSubmitted(count: number, wasAutoApproved: boolean) {
    await Promise.all([loadWithMe(), loadEvents(), loadCountsAndAlbums()]);
    if (wasAutoApproved) {
      pushToast(`Добавлено фото: ${count}`);
    } else {
      pushToast(`Отправлено на проверку (${count} фото)`);
    }
  }

  async function handleApproveWithMeOne(id: string) {
    await api.approveWithMePhoto(id);
    await Promise.all([loadWithMe(), loadEvents(), loadCountsAndAlbums()]);
    pushToast('Фото опубликовано');
  }

  async function handleApproveWithMeBatch(batchId: string) {
    const res = await api.approveWithMeBatch(batchId);
    await Promise.all([loadWithMe(), loadEvents(), loadCountsAndAlbums()]);
    pushToast(`Опубликовано фото: ${res.count}`);
  }

  async function handleRejectWithMeBatch(batchId: string) {
    const res = await api.rejectWithMeBatch(batchId);
    await Promise.all([loadWithMe(), loadEvents(), loadCountsAndAlbums()]);
    pushToast(`Отклонено фото: ${res.count}`);
  }

  async function handleDeleteWithMeOne(id: string) {
    await api.deleteWithMePhoto(id);
    await Promise.all([loadWithMe(), loadEvents(), loadCountsAndAlbums()]);
    pushToast('Фото удалено');
  }

  async function handleUpdateWithMeOne(
    id: string,
    patch: Partial<{
      photographer: string;
      photographerLink: string;
      eventId: string | null;
      caption: string;
      takenAt: string | null;
    }>
  ): Promise<PhotoWithMe> {
    const updated = await api.updateWithMePhoto(id, patch);
    await Promise.all([loadWithMe(), loadEvents()]);
    pushToast('Информация обновлена');
    return updated;
  }

  const isIsolatedSharePage = Boolean(route.shareColToken || route.shareToken);
  // Цвет раздела красит всю страницу вместе с меню
  const pageTheme =
    route.tab === 'about'
      ? route.eventId
        ? 'fyr-purple'
        : route.aboutSubTab === 'fursuit'
          ? 'fyr-blue'
          : ''
      : route.subjectId && effectiveSection === 'search'
        ? 'fyr-blue'
        : activeAlbum
          ? 'fyr-album-theme'
          : '';

  const canDropToPhotosPage =
    auth.isOwner &&
    route.tab === 'gallery' &&
    (effectiveSection === 'all' || effectiveSection === 'home') &&
    !route.albumId &&
    !route.photoId &&
    !isIsolatedSharePage &&
    !uploadOpen &&
    !authModalOpen &&
    !shortcutsOpen &&
    !shareModalTarget;

  const handleStartUploadRef = useRef(handleStartUpload);
  handleStartUploadRef.current = handleStartUpload;

  const uploadActiveRef = useRef(false);
  uploadActiveRef.current = Boolean(uploadJob?.active);

  const internalDragRef = useRef(false);

  useEffect(() => {
    if (!canDropToPhotosPage) {
      pageDragDepthRef.current = 0;
      internalDragRef.current = false;
      setPageDropActive(false);
      return;
    }

    function resetDrag() {
      pageDragDepthRef.current = 0;
      internalDragRef.current = false;
      setPageDropActive(false);
    }

    function onDragStart() {
      internalDragRef.current = true;
    }

    function onDragEnter(e: DragEvent) {
      if (internalDragRef.current || !isExternalOsFileDrag(e.dataTransfer) || hasOpenModalDialog()) return;
      pageDragDepthRef.current += 1;
      setPageDropActive(true);
    }

    function onDragOver(e: DragEvent) {
      if (internalDragRef.current || !isExternalOsFileDrag(e.dataTransfer) || hasOpenModalDialog()) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      if (pageDragDepthRef.current === 0) pageDragDepthRef.current = 1;
      setPageDropActive(true);
    }

    function onDragLeave(e: DragEvent) {
      if (pageDragDepthRef.current > 0) {
        pageDragDepthRef.current -= 1;
      }
      if (pageDragDepthRef.current <= 0 || e.relatedTarget === null) {
        pageDragDepthRef.current = 0;
        setPageDropActive(false);
      }
    }

    function onDrop(e: DragEvent) {
      const wasInternal = internalDragRef.current;
      const hadExternalFiles = !wasInternal && isExternalOsFileDrag(e.dataTransfer);
      resetDrag();
      if (!hadExternalFiles || e.defaultPrevented || hasOpenModalDialog()) return;
      e.preventDefault();

      const dt = e.dataTransfer;
      void extractDroppedFiles(dt).then((dropped) => {
        if (uploadActiveRef.current) {
          pushToast('Дождитесь завершения текущей загрузки', 'error');
          return;
        }

        const accepted = dropped.filter((f) => isUploadableImageFile(f) || isArchiveFile(f));
        if (accepted.length === 0) {
          pushToast('Поддерживаются только фото и архивы', 'error');
          return;
        }

        handleStartUploadRef.current({
          files: accepted,
          albumId: null,
          place: '',
          title: '',
          isPrivate: false,
          isFavorite: false,
          lat: null,
          lng: null,
          concurrency: readSavedConcurrency(),
        });
      });
    }

    window.addEventListener('dragstart', onDragStart, true);
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', resetDrag, true);
    window.addEventListener('blur', resetDrag);
    return () => {
      window.removeEventListener('dragstart', onDragStart, true);
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', resetDrag, true);
      window.removeEventListener('blur', resetDrag);
    };
  }, [canDropToPhotosPage, pushToast]);

  function renderAboutContent(isShareContext: boolean) {
    const sharePrefix = isShareContext && route.shareColToken ? `/share/${encodeURIComponent(route.shareColToken)}` : '';
    const effectiveOwner = auth.isOwner && !isShareContext;
    if (route.aboutSubTab === 'fursuit') {
      return (
        <FursuitProfileView
          profile={about}
          photosWithMe={withMePhotos}
          isOwner={effectiveOwner}
          onSaveProfile={handleSaveAbout}
          onUploadRefSheet={handleUploadRefSheet}
          onDeleteRefSheet={handleDeleteRefSheet}
          onUploadSuitPhotos={handleUploadSuitPhotos}
          onDeleteSuitPhoto={handleDeleteSuitPhoto}
          onOpenAboutPhotos={() => {
            setSelectedWithMeEventId('');
            navigate(`${sharePrefix}/about/photos`);
          }}
          onOpenSubmitWithMe={() => setSubmitWithMeOpen(true)}
          onCopySuccess={(msg) => pushToast(msg)}
        />
      );
    }
    if (route.aboutSubTab === 'events') {
      return (
        <EventsView
          events={events}
          albums={albums}
          theme={theme}
          loading={loadingEvents}
          isOwner={effectiveOwner}
          onCreateEvent={handleCreateEvent}
          onUpdateEvent={handleUpdateEvent}
          onDeleteEvent={handleDeleteEvent}
          onOpenEventPhotos={(eventId) => {
            setSelectedWithMeEventId(eventId);
            navigate(`${sharePrefix}/about/photos`);
          }}
          onOpenAlbum={(albumId) => navigate(`/albums/${encodeURIComponent(albumId)}`)}
          eventId={route.eventId}
          onOpenEvent={(id) =>
            navigate(
              `${sharePrefix}/about/events${id ? `/${encodeURIComponent(id)}` : ''}`,
              id ? undefined : { restoreScroll: true }
            )
          }
          onOpenPhoto={(p) => navigate(`/photo/${p.id}`)}
          hidePrivate={hidePrivate}
          onSubmitEventPhotos={(eventId) => {
            setSelectedWithMeEventId(eventId);
            setSubmitWithMeOpen(true);
          }}
        />
      );
    }
    if (route.aboutSubTab === 'photos') {
      return (
        <PhotosWithMeView
          photos={withMePhotos}
          pendingPhotos={effectiveOwner ? pendingWithMePhotos : []}
          events={events}
          selectedEventId={selectedWithMeEventId}
          onSelectEventId={setSelectedWithMeEventId}
          loading={loadingWithMe}
          isOwner={effectiveOwner}
          onBack={() => navigate(`${sharePrefix}/about`, { restoreScroll: true })}
          onOpenSubmit={(droppedFiles?: File[]) => {
            if (droppedFiles && droppedFiles.length > 0) {
              setSubmitWithMeInitialFiles(droppedFiles);
            }
            setSubmitWithMeOpen(true);
          }}
          onCopySuccess={(msg) => pushToast(msg)}
          onApproveOne={handleApproveWithMeOne}
          onApproveBatch={handleApproveWithMeBatch}
          onRejectBatch={handleRejectWithMeBatch}
          onUpdateOne={handleUpdateWithMeOne}
          onDeleteOne={handleDeleteWithMeOne}
        />
      );
    }
    return (
      <AboutPage
        profile={about}
        photos={photos}
        albums={albums}
        photosWithMe={withMePhotos}
        counts={counts}
        events={events}
        isOwner={effectiveOwner}
        onSaveBentoTiles={handleSaveBentoTiles}
        onUploadAvatar={handleUploadAvatar}
        onDeleteAvatar={handleDeleteAvatar}
        onToggleFavorite={handleToggleFavorite}
        onOpenFursuitPage={() => navigate(`${sharePrefix}/about/fursuit`)}
        onOpenAboutPhotos={() => {
          setSelectedWithMeEventId('');
          navigate(`${sharePrefix}/about/photos`);
        }}
        onOpenAboutEvents={() => navigate(`${sharePrefix}/about/events`)}
        onOpenSubmitWithMe={() => setSubmitWithMeOpen(true)}
        onOpenPhotoById={(id) => navigate(`/photo/${id}`)}
        onOpenAlbumById={(id) => navigate(`/albums/${id}`)}
        onNavigatePath={(p) => navigate(p)}
        onCopySuccess={(msg) => pushToast(msg)}
      />
    );
  }

  return (
    <div
      className={`fyr-shell min-h-screen flex flex-col ${pageTheme}`}
      style={{ backgroundColor: isIsolatedSharePage ? 'var(--bg)' : 'var(--md-surface-container)', color: 'var(--text)' }}
    >
      <div
        className={`flex-1 flex flex-col min-w-0 ${isIsolatedSharePage ? '' : 'fyr-panel'}`}
        style={{ backgroundColor: 'var(--bg)' }}
      >
      {!isIsolatedSharePage && (
        <AppNav
          tab={route.tab}
          aboutSubTab={route.aboutSubTab}
          section={effectiveSection}
          counts={counts}
          pendingWithMeCount={counts.pendingWithMe || pendingWithMePhotos.length}
          onNavigate={(p) => navigate(p)}
          isOwner={auth.isOwner}
          hidePrivate={hidePrivate}
          onToggleHidePrivate={() => setHidePrivate((v) => !v)}
          onOpenUpload={() => setUploadOpen(true)}
          onOpenHiddenAuth={() => setAuthModalOpen(true)}
          onLogout={() => void handleLogout()}
          onOpenSearch={() => {
            navigate('/search');
            window.setTimeout(() => window.dispatchEvent(new Event('fyr:focus-search')), 420);
          }}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          showExifOverlay={showExifOverlay}
          onToggleExifOverlay={() => setShowExifOverlay((v) => !v)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
      )}

      {route.shareColToken ? (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Flat full-width header matching main site style */}
          <div className="sticky top-0 z-40 shrink-0">
            <header
              className="h-16 px-3 sm:px-4 md:px-5 flex items-center justify-between gap-1.5 sm:gap-3"
              style={{ background: 'var(--bg)' }}
            >
              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/');
                  }}
                  title="Перейти на основной сайт"
                  className="font-brand text-[17px] sm:text-[20px] px-1 sm:px-2 py-1 rounded-lg mr-0.5 sm:mr-2 shrink-0 max-w-[72px] sm:max-w-none truncate select-none transition-opacity hover:opacity-80"
                  style={{ color: 'var(--text)' }}
                >
                  {about.siteName || 'фыр'}
                </a>

                <nav className="flex items-center gap-0.5 sm:gap-1 shrink-0" aria-label="Навигация">
                  <a
                    href={`/share/${encodeURIComponent(route.shareColToken)}`}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(`/share/${encodeURIComponent(route.shareColToken!)}`);
                    }}
                    className="fx-chip h-10 px-3 sm:px-4 inline-flex items-center text-sm font-medium whitespace-nowrap cursor-pointer shrink-0"
                    style={
                      route.tab === 'gallery'
                        ? { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }
                        : { color: 'var(--text-2)' }
                    }
                  >
                    Галерея
                  </a>
                  <a
                    href={`/share/${encodeURIComponent(route.shareColToken)}/about`}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(`/share/${encodeURIComponent(route.shareColToken!)}/about`);
                    }}
                    className="fx-chip h-10 px-3 sm:px-4 inline-flex items-center text-sm font-medium whitespace-nowrap cursor-pointer shrink-0"
                    style={
                      route.tab === 'about'
                        ? { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }
                        : { color: 'var(--text-2)' }
                    }
                  >
                    Обо мне
                  </a>
                </nav>

                {route.tab === 'about' && (
                  <>
                    <div
                      className="hidden md:block h-5 w-px mx-2 shrink-0"
                      style={{ backgroundColor: 'var(--border-strong)' }}
                    />
                    <div className="hidden md:flex items-center gap-1 shrink-0 animate-fade">
                      {(
                        [
                          { id: 'overview', label: 'Обзор', suffix: '/about' },
                          { id: 'fursuit', label: 'Персонаж', suffix: '/about/fursuit' },
                          { id: 'photos', label: 'Фото со мной', suffix: '/about/photos' },
                          { id: 'events', label: 'Ивенты', suffix: '/about/events' },
                        ] as Array<{ id: AboutSubTab; label: string; suffix: string }>
                      ).map((item) => {
                        const active = route.aboutSubTab === item.id;
                        const href = `/share/${encodeURIComponent(route.shareColToken!)}${item.suffix}`;
                        return (
                          <a
                            key={item.id}
                            href={href}
                            onClick={(e) => {
                              e.preventDefault();
                              navigate(href);
                            }}
                            className="fx-chip h-10 px-3 sm:px-4 inline-flex items-center text-sm font-medium whitespace-nowrap cursor-pointer shrink-0"
                            style={
                              active
                                ? { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }
                                : { color: 'var(--text-2)' }
                            }
                          >
                            {item.label}
                          </a>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/');
                  }}
                  title="Открыть основной сайт"
                  aria-label="Открыть основной сайт"
                  className="inline-flex items-center justify-center gap-1.5 h-10 w-10 sm:w-auto sm:px-4 rounded-full text-sm font-medium whitespace-nowrap hover:bg-[var(--surface-hover)] cursor-pointer"
                  style={{ color: 'var(--md-primary)' }}
                >
                  <span className="hidden sm:inline">На сайт</span>
                  <ArrowUpRight className="w-5 h-5 shrink-0" />
                </a>

                {route.tab === 'gallery' &&
                  route.shareColToken &&
                  sharedCollection &&
                  !sharedCollection.requiresPassword &&
                  sharedCollection.allowDownload &&
                  sharedCollection.photos.length > 0 && (
                    <ZipDownloadButton
                      originalUrl={api.getShareZipUrl(route.shareColToken, { quality: 'original' })}
                      webUrl={api.getShareZipUrl(route.shareColToken, { quality: 'web' })}
                      count={sharedCollection.photos.length}
                      label="ZIP"
                      variant="compact"
                      iconOnlyOnMobile
                      onStartDownload={() => pushToast('Архив собирается и начинает скачиваться…')}
                    />
                  )}

                <button
                  type="button"
                  onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                  title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
                  aria-label="Сменить тему"
                  className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                  style={{ color: 'var(--md-primary)' }}
                >
                  {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                </button>
              </div>
            </header>

            {route.tab === 'about' && (
              <div
                className="md:hidden px-3 pb-2 flex items-center gap-1 overflow-x-auto no-scrollbar"
                style={{ background: 'var(--bg)' }}
              >
                {(
                  [
                    { id: 'overview', label: 'Обзор', suffix: '/about' },
                    { id: 'fursuit', label: 'Персонаж', suffix: '/about/fursuit' },
                    { id: 'photos', label: 'Фото со мной', suffix: '/about/photos' },
                    { id: 'events', label: 'Ивенты', suffix: '/about/events' },
                  ] as Array<{ id: AboutSubTab; label: string; suffix: string }>
                ).map((item) => {
                  const active = route.aboutSubTab === item.id;
                  const href = `/share/${encodeURIComponent(route.shareColToken!)}${item.suffix}`;
                  return (
                    <a
                      key={item.id}
                      href={href}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(href);
                      }}
                      className="fx-chip h-10 px-3 sm:px-4 inline-flex items-center text-sm font-medium whitespace-nowrap cursor-pointer shrink-0"
                      style={
                        active
                          ? { background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }
                          : { color: 'var(--text-2)' }
                      }
                    >
                      {item.label}
                    </a>
                  );
                })}
              </div>
            )}
          </div>

          {route.tab === 'about' ? (
            <main className="flex-1 pb-12">{renderAboutContent(true)}</main>
          ) : (
            <main className="flex-1 w-full px-3 md:px-4 py-3 space-y-3">
              {sharedCollection && !sharedCollection.requiresPassword && sharedCollection.description && (
                <p className="text-base px-1">
                  {sharedCollection.description}
                </p>
              )}

              {sharedCollection?.requiresPassword ? (
                <form
                  onSubmit={(e) => void handleUnlockShare(e)}
                  className="max-w-[420px] mx-auto mt-10 md:mt-20 rounded-[28px] p-6 flex flex-col gap-4"
                  style={{ background: 'var(--surface)' }}
                >
                  <Shape shape="cookie12" hover="sunny" className="w-20 h-20" style={{ background: 'var(--md-primary-container)' }}>
                    <span
                      className="w-full h-full flex items-center justify-center"
                      style={{ color: 'var(--md-on-primary-container)' }}
                    >
                      <Icon name="lock" size={32} />
                    </span>
                  </Shape>
                  <h1 className="font-brand text-[23px]">Доступ по паролю</h1>
                  {sharedCollection.description && <p className="text-base">{sharedCollection.description}</p>}
                  <OutlinedField
                    label="Пароль"
                    password
                    autoFocus
                    value={sharePassword}
                    onChange={(e) => setSharePassword(e.target.value)}
                  />
                  {sharePasswordError && (
                    <div className="text-sm" role="alert" style={{ color: 'var(--danger)' }}>
                      {sharePasswordError}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={unlockingShare || !sharePassword.trim()}
                    className="h-12 rounded-full text-base font-medium cursor-pointer disabled:opacity-45"
                    style={{ background: 'var(--md-primary)', color: 'var(--md-on-primary)' }}
                  >
                    {unlockingShare ? 'Проверяю...' : 'Открыть'}
                  </button>
                </form>
              ) : (
                <PhotoGrid
                  photos={sharedCollection?.photos || []}
                  loading={loadingSharedCol}
                  isOwner={false}
                  canSelect={sharedCollection?.allowDownload !== false}
                  showExifOverlay={showExifOverlay && sharedCollection?.showMetadata !== false}
                  groupMode="flat"
                  selectedIds={selectedIds}
                  selectionMode={selectionMode}
                  onOpenPhoto={(p) => setSharedColLightboxId(p.id)}
                  onToggleSelect={handleToggleSelect}
                  onToggleFavorite={() => undefined}
                  emptyTitle="Фотографий нет"
                  emptySubtitle=""
                />
              )}
            </main>
          )}
          <SiteFooter />
        </div>
      ) : route.tab === 'about' ? (
        <div className="flex-1 flex flex-col pb-20 md:pb-0">
          <main className="flex-1 w-full max-w-[1328px] mx-auto">{renderAboutContent(false)}</main>
          <SiteFooter />
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
          <main
            className={`flex-1 min-w-0 w-full mx-auto px-3 md:px-6 py-2 ${
              effectiveSection === 'map' ? 'md:py-6' : `max-w-[1328px] ${effectiveSection === 'search' ? 'md:py-6' : 'md:py-3'}`
            }`}
          >
            {effectiveSection === 'home' ? (
              <div className="space-y-8 md:space-y-10">
                <HomeView
                  about={about}
                  albums={albums}
                  photos={photos}
                  counts={counts}
                  hidePrivate={hidePrivate}
                  onNavigate={(p) => navigate(p)}
                />
                <ShapeStyles />
                <Gear
                  photos={photos}
                  cameras={[]}
                  lenses={[]}
                  onCamera={(camera) => openPhotosBy({ camera })}
                  onLens={(lens) => openPhotosBy({ lens })}
                />
                <section>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <h2 className="font-brand text-[23px] md:text-[26px] md:mr-auto">Все снимки</h2>
                    <button
                      type="button"
                      onClick={() => navigate('/photos')}
                      className="md:order-last h-10 px-4 rounded-full text-sm font-medium cursor-pointer hover:bg-[var(--accent-soft)]"
                      style={{ color: 'var(--md-primary)' }}
                    >
                      Все фото
                    </button>
                    <OrderSwitch
                      value={homeOrder}
                      onChange={(next) => {
                        if (next === 'date') {
                          setPhotoOrder('date');
                          navigate('/photos');
                        } else setHomeOrder(next);
                      }}
                    />
                  </div>
                  <PhotoGrid
                    key={homeOrder}
                    photos={homeFeed}
                    loading={loadingPhotos}
                    isOwner={auth.isOwner}
                    showExifOverlay={showExifOverlay}
                    groupMode="flat"
                    selectedIds={selectedIds}
                    selectionMode={selectionMode}
                    onOpenPhoto={handleOpenPhoto}
                    onToggleSelect={handleToggleSelect}
                    onToggleFavorite={handleToggleFavoriteVoid}
                    emptyTitle="Фотографий пока нет"
                    emptySubtitle=""
                    scrubber={false}
                    rhythm={HOME_RHYTHM}
                    maxRows={3}
                  />
                  {counts.all > homeFeed.length && (
                    <div className="flex justify-center mt-6">
                      <button
                        type="button"
                        onClick={() => navigate('/photos')}
                        className="group h-14 px-6 w-full md:w-auto inline-flex items-center justify-center gap-2 rounded-full text-base font-medium cursor-pointer"
                        style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}
                      >
                        Смотреть все {counts.all} фото
                        <span className="fx-arrow">
                          <Icon name="right" />
                        </span>
                      </button>
                    </div>
                  )}
                </section>
              </div>
            ) : effectiveSection === 'trash' && auth.isOwner ? (
              <TrashView
                photos={photos}
                loading={loadingPhotos}
                onRestorePhoto={handleRestorePhoto}
                onRestoreAll={handleRestoreAllTrash}
                onDeletePermanent={handleDeletePhotoPermanent}
                onEmptyTrash={handleEmptyTrash}
              />
            ) : effectiveSection === 'shares' && auth.isOwner ? (
              <SharesView
                shares={shares}
                loading={loadingShares}
                onCopyLink={(token) => {
                  const full = `${window.location.origin}/share/${token}`;
                  void navigator.clipboard.writeText(full).then(() => pushToast('Ссылка скопирована'));
                }}
                onOpenLink={(token) => navigate(`/share/${token}`)}
                onDeleteShare={handleDeleteShare}
                onCreated={() => void loadCountsAndAlbums()}
              />
            ) : effectiveSection === 'search' ? (
              <SearchView
                albums={albums}
                isOwner={auth.isOwner}
                hidePrivate={hidePrivate}
                showExifOverlay={showExifOverlay}
                selectedIds={selectedIds}
                selectionMode={selectionMode}
                activeSubjectId={route.subjectId}
                onSelectSubject={(id) =>
                  navigate(
                    id ? `/search/person/${encodeURIComponent(id)}` : '/search',
                    id ? undefined : { restoreScroll: true }
                  )
                }
                externalTrigger={searchTrigger}
                onConsumeTrigger={() => setSearchTrigger(null)}
                onActivePhotosChange={setSearchActivePhotos}
                onOpenPhoto={handleOpenPhoto}
                onToggleSelect={handleToggleSelect}
                onToggleSelectGroup={handleToggleSelectGroup}
                onToggleFavorite={handleToggleFavoriteVoid}
                onToast={pushToast}
              />
            ) : effectiveSection === 'albums' && !route.albumId ? (
              <AlbumsView
                albums={albums}
                loading={loadingAlbums}
                isOwner={auth.isOwner}
                hidePrivate={hidePrivate}
                onOpenAlbum={(album) => navigate(`/albums/${album.id}`)}
                onShareAlbum={handleShareAlbum}
                onCreateAlbum={handleCreateAlbum}
                onUpdateAlbum={handleUpdateAlbum}
                onDeleteAlbum={handleDeleteAlbum}
              />
            ) : effectiveSection === 'map' && !route.albumId ? (
              <MapView
                photos={photos}
                theme={theme}
                onOpenPhoto={handleOpenPhoto}
              />
            ) : (
              <div className="space-y-5">
                {isPhotosPage && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h1 className="font-brand text-[29px] md:text-[36px]">Фото</h1>
                      {auth.isOwner && counts.all > 0 && (
                        <ZipDownloadButton
                          originalUrl={`/api/photos/zip?quality=original${hidePrivate ? '&hidePrivate=1' : ''}`}
                          webUrl={`/api/photos/zip?quality=web${hidePrivate ? '&hidePrivate=1' : ''}`}
                          count={counts.all}
                          label="Скачать все"
                          iconOnlyOnMobile
                          onStartDownload={() => pushToast('Архив со всеми фото собирается и начинает скачиваться…')}
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="max-sm:order-last">
                        <FilterRow photos={photos} people={people} filters={filters} onChange={setFilters} />
                      </div>
                      <OrderSwitch value={photoOrder} onChange={setPhotoOrder} />
                    </div>
                  </div>
                )}
                {activeAlbum && (
                  <AlbumHeader
                    key={activeAlbum.id}
                    album={activeAlbum}
                    photos={photos}
                    isOwner={auth.isOwner}
                    hidePrivate={hidePrivate}
                    order={albumOrder}
                    onOrderChange={setAlbumOrder}
                    onBack={() => navigate('/albums', { restoreScroll: true })}
                    onShare={(a) => void handleShareAlbum(a)}
                    onRevokeShare={(a) => void handleRevokeAlbumShare(a)}
                    onOpenSubject={(id) => navigate(`/search/person/${encodeURIComponent(id)}`)}
                    onStartDownload={() => pushToast('Архив собирается и начинает скачиваться…')}
                  />
                )}

                <PhotoGrid
                  key={isPhotosPage ? photoOrder : route.albumId ? `album-${albumOrder}` : 'list'}
                  photos={galleryList}
                  loading={loadingPhotos || Boolean(isPhotosPage && filters.subjectId && !subjectPhotoIds)}
                  isOwner={auth.isOwner}
                  showExifOverlay={showExifOverlay}
                  groupMode={(isPhotosPage && photoOrder !== 'date') || (route.albumId && albumOrder === 'random') ? 'flat' : 'day'}
                  selectedIds={selectedIds}
                  selectionMode={selectionMode}
                  onOpenPhoto={handleOpenPhoto}
                  onToggleSelect={handleToggleSelect}
                  onToggleSelectGroup={handleToggleSelectGroup}
                  onToggleFavorite={handleToggleFavoriteVoid}
                  scrubber={!route.albumId}
                  rhythm={isPhotosPage ? PHOTOS_RHYTHM : undefined}
                  monthPanel={isPhotosPage && photoOrder === 'date'}
                  afterFirstGroup={
                    isPhotosPage && photoOrder === 'date' && !hasFilters && walks.length > 0 ? (
                      <EarlierWalks walks={walks} onOpen={navigate} />
                    ) : undefined
                  }
                  emptyTitle={
                    isPhotosPage && hasFilters
                      ? 'По этим фильтрам ничего нет'
                      : route.section === 'favorites'
                      ? 'В избранном пока пусто'
                      : route.section === 'private'
                        ? hidePrivate
                          ? 'Скрытые фото сейчас спрятаны'
                          : 'Скрытых фото пока нет'
                        : activeAlbum
                          ? 'В альбоме пока нет фото'
                          : 'Фотографий пока нет'
                  }
                  emptySubtitle={
                    route.section === 'favorites'
                      ? 'Нажми на сердечко у любого кадра, чтобы добавить его сюда'
                      : ''
                  }
                />
              </div>
            )}
          </main>
          {!['map', 'private', 'shares', 'trash'].includes(effectiveSection) && <SiteFooter />}
        </div>
      )}
      </div>

      {isPhotosPage && !isIsolatedSharePage && (
        <FloatingToolbar
          hidden={selectedIds.size > 0 || Boolean(route.photoId)}
          items={[
            {
              icon: 'check',
              label: selectionMode ? 'Закончить выбор' : 'Выбрать снимки',
              pressed: selectionMode,
              onClick: () => setSelectionMode((v) => !v),
            },
            { icon: 'heart', label: 'Избранное', onClick: () => navigate('/favorites') },
            ...(auth.isOwner
              ? [{ icon: 'upload' as const, label: 'Загрузить фото', onClick: () => setUploadOpen(true) }]
              : []),
          ]}
        />
      )}

      {route.tab === 'gallery' && (
        <SelectionBar
          selectedPhotos={selectedPhotos}
          totalCount={activePhotoList.length}
          albums={albums}
          theme={theme}
          isOwner={auth.isOwner && !route.shareColToken}
          canShare={!route.shareColToken}
          allowDownload={route.shareColToken ? sharedCollection?.allowDownload !== false : true}
          busy={batchBusy}
          onSelectAll={() => setSelectedIds(new Set(activePhotoList.map((p) => p.id)))}
          onClear={() => {
            setSelectedIds(new Set());
            setSelectionMode(false);
          }}
          onDownloadSelected={() => handleDownloadList(selectedPhotos)}
          onDownloadSelectedZip={
            auth.isOwner && !route.shareColToken
              ? (quality) => handleDownloadSelectedZip(selectedPhotos, quality)
              : undefined
          }
          onShareSelected={handleShareSelected}
          onCreateAlbum={handleCreateAlbum}
          onBatchAction={handleBatchAction}
        />
      )}

      <Lightbox
        photos={route.shareColToken ? sharedCollection?.photos || [] : route.shareToken ? [] : activePhotoList}
        currentPhoto={currentLightboxPhoto}
        albums={albums}
        theme={theme}
        isOwner={auth.isOwner && !route.shareToken && !route.shareColToken}
        allowDownload={route.shareColToken ? sharedCollection?.allowDownload !== false : true}
        allowMetadata={route.shareColToken ? sharedCollection?.showMetadata !== false : true}
        onFindSimilar={
          !route.shareColToken && !route.shareToken
            ? (p) => {
                setSearchTrigger({ kind: 'similar', photo: p, ts: Date.now() });
                navigate('/search');
              }
            : undefined
        }
        onOpenSubject={
          !route.shareColToken && !route.shareToken
            ? (clusterId) => {
                navigate(`/search/person/${encodeURIComponent(clusterId)}`);
              }
            : undefined
        }
        onClose={() => {
          if (route.shareColToken) {
            setSharedColLightboxId(null);
            if (sharedCollection?.kind === 'photo') navigate('/');
          } else {
            handleCloseLightbox();
          }
        }}
        onNavigate={(id) => {
          if (route.shareColToken) setSharedColLightboxId(id);
          else navigate(`/photo/${id}`, true);
        }}
        onSharePhoto={handleSharePhoto}
        onRevokeShare={handleRevokeShare}
        onCopyPhoto={handleCopyPhoto}
        onCreateAlbum={handleCreateAlbum}
        onUpdatePhoto={handleUpdatePhoto}
        onSetAlbumCover={handleSetAlbumCover}
        onDeletePhoto={handleDeletePhoto}
      />

      <AboutEditorModal
        open={aboutEditorOpen && auth.isOwner && aboutLoaded}
        initialTab="profile"
        profile={about}
        onClose={() => setAboutEditorOpen(false)}
        onSaveProfile={handleSaveAbout}
        onUploadAvatar={handleUploadAvatar}
        onDeleteAvatar={handleDeleteAvatar}
        onUploadRefSheet={handleUploadRefSheet}
        onDeleteRefSheet={handleDeleteRefSheet}
      />

      <ShareModal
        target={shareModalTarget}
        onClose={() => setShareModalTarget(null)}
        onCreated={() => {
          void loadCountsAndAlbums();
          if (route.section === 'shares') void loadShares();
        }}
        onCopySuccess={(msg) => pushToast(msg)}
      />

      <UploadModal
        open={uploadOpen}
        albums={albums}
        theme={theme}
        defaultAlbumId={route.albumId}
        onClose={() => setUploadOpen(false)}
        onCreateAlbum={handleCreateAlbum}
        onStartUpload={handleStartUpload}
      />

      <GuestPhotoSubmitModal
        open={submitWithMeOpen}
        events={events}
        isOwner={auth.isOwner}
        defaultEventId={selectedWithMeEventId}
        initialFiles={submitWithMeInitialFiles}
        onConsumeInitialFiles={() => setSubmitWithMeInitialFiles([])}
        onClose={() => {
          setSubmitWithMeOpen(false);
          setSubmitWithMeInitialFiles([]);
        }}
        onSubmitted={handleWithMeSubmitted}
      />

      <UploadProgressWidget
        job={uploadJob}
        onDismiss={() => setUploadJob(null)}
      />

      <HiddenAuthModal
        open={authModalOpen}
        auth={auth}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={() => void handleAuthenticated()}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        isOwner={auth.isOwner}
        onClose={() => setShortcutsOpen(false)}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {pageDropActive && canDropToPhotosPage && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-50 pointer-events-none bg-black/55 backdrop-blur-[3px] p-5 sm:p-8 flex items-center justify-center animate-fade-in"
        >
          <div
            className="w-full max-w-lg rounded-3xl border-2 border-dashed px-6 py-10 flex flex-col items-center justify-center text-center gap-3 shadow-2xl"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--accent)',
            }}
          >
            <div
              className="w-12 h-12 rounded-2xl border flex items-center justify-center"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-border)',
                color: 'var(--accent)',
              }}
            >
              <UploadCloud className="w-6 h-6" />
            </div>
            <div className="text-base font-semibold" style={{ color: 'var(--text)' }}>
              Отпустите, чтобы загрузить в галерею
            </div>
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              Фото (JPG, PNG, WEBP, AVIF), папки или архивы (.zip, .7z, .rar, .tar)
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
