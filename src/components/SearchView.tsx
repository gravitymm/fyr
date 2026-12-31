import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, ArrowUpRight, Check, ChevronLeft, ChevronRight, Columns2, Cpu, Eye, EyeOff, GitMerge,
  ImagePlus, Layers, Link2, Loader2, PawPrint, Pencil, RefreshCw, Scan, Scissors, Search, SlidersHorizontal, Sparkles,
  Star, Tag, Trash2, Upload, Users, X,
} from './search/icons';
import { CharacterOverview } from './about/CharacterOverview';
import { CharacterHero } from './search/CharacterHero';
import { FindByPhoto, Gear, PeoplePanel, Places, useArchive, usePlaces } from './search/SearchHome';
import { CountUp, Reveal } from './search/motion';
import { PeopleShapeStyles, assignShapes } from './search/peopleShapes';
import { ShapeStyles } from './search/shapes';
import { QueryBanner, Segmented, filled, iconBtn, panel, pill, tonal } from './search/ui';
import { api } from '../api';
import { CustomSelect } from './CustomSelect';
import { PhotoGrid } from './PhotoGrid';
import { useConfirm } from './ConfirmDialog';
import { portraitUrl } from './portrait';
import { ZipDownloadButton } from './ZipDownloadButton';
import { hasOpenModalDialog, isEditableTarget } from '../utils/keyboard';

const CharacterRecapModal = lazy(() =>
  import('./CharacterRecapModal').then((m) => ({ default: m.CharacterRecapModal }))
);
import type {
  Album,
  CustomModelSlot,
  CustomModelsStatus,
  Photo,
  PhotoSubjectDetection,
  PlaceCard,
  SearchIndexStatus,
  SearchResultItem,
  SubjectCategory,
  SubjectCluster,
  SubjectReport,
  SubjectReportKind,
  SubjectSuggestion,
} from '../../shared/types';

const REPORT_KIND_META: Record<SubjectReportKind, { label: string; short: string; desc: string }> = {
  wrong_merge: {
    label: 'Лишние фото / разные люди в группе',
    short: 'Смешение / лишние фото',
    desc: 'В эту группу попали фото другого человека или персонажа',
  },
  duplicate_group: {
    label: 'Дубликат (этот человек есть в другой группе)',
    short: 'Дубликат группы',
    desc: 'Один и тот же персонаж разбит на две разные группы',
  },
  bad_detection: {
    label: 'Ошибка обнаружения / не персонаж',
    short: 'Ошибка обнаружения',
    desc: 'Нейросеть приняла фон, предмет или случайный объект за лицо',
  },
};

function getOrderedNavClusters(
  allSubjects: SubjectCluster[],
  current: SubjectCluster | null,
  isOwner: boolean,
  showSingletons: boolean
): SubjectCluster[] {
  if (!current) return [];
  const cat: SubjectCategory = current.category || 'person';
  if (cat !== 'person') {
    return allSubjects.filter((s) => s.category === cat);
  }
  const allInCat = allSubjects.filter((s) => (s.category || 'person') === 'person');
  const primary = allInCat.filter((s) => s.photoCount >= 2 || Boolean(s.name) || s.isHidden);
  const base = (isOwner && showSingletons) || primary.length === 0 ? allInCat : primary;
  if (base.some((s) => s.id === current.id)) return base;
  return allInCat;
}

const SUBJECT_CATEGORY_LABELS: Record<SubjectCategory, { short: string; section: string; to: string }> = {
  person: { short: 'Люди', section: 'люди', to: 'в люди' },
  animal: { short: 'Животные', section: 'животные', to: 'в животные' },
  other: { short: 'Другое', section: 'другое', to: 'в другое' },
};

function normalizeProfileLink(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('@') && s.length > 1) return `https://t.me/${s.slice(1).replace(/[^a-zA-Z0-9_]/g, '')}`;
  if (/^t\.me\//i.test(s)) return `https://${s}`;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return `https://${s}`;
  return null;
}

function formatLinkLabel(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (s.startsWith('@')) return s;
  const tgMatch = s.match(/^(?:https?:\/\/)?(?:www\.)?t\.me\/([a-zA-Z0-9_]+)\/?$/i);
  if (tgMatch) return `@${tgMatch[1]}`;
  return s.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/+$/, '');
}

// Keep last viewed subject cluster + photos in memory so returning from Lightbox is instant
const clusterViewCache = new Map<string, { cluster: SubjectCluster; photos: Photo[]; hidePrivate: boolean }>();

type ResultOrder = 'best' | 'new' | 'random' | 'date';

const RANK_WORDS = ['первый', 'второй', 'третий', 'четвёртый', 'пятый', 'шестой', 'седьмой', 'восьмой', 'девятый', 'десятый'];

// Сколько снимков раскрыто кнопкой «Показать ещё»; помним, чтобы возврат из просмотра не сбивал место
const RESULTS_STEP = 48;
const resultLimits = new Map<string, number>();

const ORDER_ITEMS: Array<{ id: ResultOrder; label: string }> = [
  { id: 'best', label: 'Подходящие' },
  { id: 'new', label: 'Новые' },
  { id: 'random', label: 'Случайные' },
  { id: 'date', label: 'По датам' },
];

function seededHash(id: string, seed: number): number {
  let h = 2166136261 ^ Math.imul(seed, 16777619);
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

export interface SearchTrigger {
  kind: 'similar' | 'subject';
  photo?: Photo;
  clusterId?: string;
  ts: number;
}

interface SearchViewProps {
  albums: Album[];
  isOwner: boolean;
  hidePrivate: boolean;
  showExifOverlay: boolean;
  selectedIds: Set<string>;
  selectionMode: boolean;
  activeSubjectId: string | null;
  onSelectSubject: (clusterId: string | null) => void;
  externalTrigger: SearchTrigger | null;
  onConsumeTrigger: () => void;
  onActivePhotosChange: (photos: Photo[]) => void;
  onOpenPhoto: (photo: Photo) => void;
  onToggleSelect: (photo: Photo, shiftKey: boolean) => void;
  onToggleSelectGroup: (groupPhotos: Photo[]) => void;
  onToggleFavorite: (photo: Photo) => void;
  onToggleLike?: (photo: Photo) => void;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

export function SearchView({
  albums,
  isOwner,
  hidePrivate,
  showExifOverlay,
  selectedIds,
  selectionMode,
  activeSubjectId,
  onSelectSubject,
  externalTrigger,
  onConsumeTrigger,
  onActivePhotosChange,
  onOpenPhoto,
  onToggleSelect,
  onToggleSelectGroup,
  onToggleFavorite,
  onToggleLike,
  onToast,
}: SearchViewProps) {
  const confirm = useConfirm();
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktopViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const peopleListRef = useRef<HTMLDivElement>(null);
  const searchSeqRef = useRef(0);

  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'auto' | 'semantic' | 'text'>('auto');
  const [albumId, setAlbumId] = useState('');
  const [camera, setCamera] = useState('');
  const [lens, setLens] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [facets, setFacets] = useState<{
    cameras: string[];
    lenses: string[];
    places: string[];
    placeCards: PlaceCard[];
  }>({
    cameras: [],
    lenses: [],
    places: [],
    placeCards: [],
  });

  const [status, setStatus] = useState<SearchIndexStatus | null>(null);
  const [subjects, setSubjects] = useState<SubjectCluster[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(true);
  const [showHiddenSubjects, setShowHiddenSubjects] = useState(false);
  const [showSingletons, setShowSingletons] = useState(false);
  const [showAllPlaces, setShowAllPlaces] = useState(false);
  // null: владелец видит весь список сразу, гость открывает его сам
  const [showAllPeople, setShowAllPeople] = useState<boolean | null>(null);
  const [order, setOrder] = useState<ResultOrder>('best');
  const [shuffleSeed, setShuffleSeed] = useState(0);

  const initialCachedCluster = activeSubjectId ? clusterViewCache.get(activeSubjectId) : undefined;

  // Active filter mode: text/facets, subject cluster, uploaded image, or similar photo
  const [activeCluster, setActiveCluster] = useState<SubjectCluster | null>(() =>
    initialCachedCluster
      ? initialCachedCluster.cluster
      : activeSubjectId
        ? {
            id: activeSubjectId,
            name: '',
            link: '',
            category: 'person',
            isHidden: false,
            coverCropUrl: '',
            photoCount: 0,
            createdAt: '',
          }
        : null
  );
  const [similarSourcePhoto, setSimilarSourcePhoto] = useState<Photo | null>(null);
  const [queryImagePreview, setQueryImagePreview] = useState<string | null>(null);
  const [queryImageName, setQueryImageName] = useState<string>('');
  const [draggingOver, setDraggingOver] = useState(false);

  const [results, setResults] = useState<SearchResultItem[]>(() =>
    initialCachedCluster && initialCachedCluster.hidePrivate === hidePrivate
      ? initialCachedCluster.photos.map((photo) => ({ photo, score: 1, matchReason: 'subject' }))
      : []
  );
  const [searching, setSearching] = useState(() =>
    Boolean(activeSubjectId && (!initialCachedCluster || initialCachedCluster.hidePrivate !== hidePrivate))
  );
  const [hasSearched, setHasSearched] = useState(() => Boolean(activeSubjectId));

  // Owner cluster editing
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [linkDraft, setLinkDraft] = useState('');
  const [merging, setMerging] = useState(false);
  const [mergeCandidates, setMergeCandidates] = useState<Array<SubjectCluster & { similarity?: number }>>([]);
  const [loadingSimilar, setLoadingSimilar] = useState(false);
  const [mergeTab, setMergeTab] = useState<'similar' | 'all'>('similar');
  const [mergeSearch, setMergeSearch] = useState('');
  const [mergeCategoryFilter, setMergeCategoryFilter] = useState<'all' | SubjectCategory>('all');
  const [compareCandidateId, setCompareCandidateId] = useState<string | null>(null);
  const [previewDetectionsMap, setPreviewDetectionsMap] = useState<
    Record<string, Array<PhotoSubjectDetection & { photoTitle: string; photoThumbUrl: string }>>
  >({});
  const [loadingPreviewIds, setLoadingPreviewIds] = useState<Set<string>>(new Set());
  const [selectedMergeIds, setSelectedMergeIds] = useState<Set<string>>(new Set());
  const [batchMergeMode, setBatchMergeMode] = useState(false);
  const [selectedPeopleMergeIds, setSelectedPeopleMergeIds] = useState<Set<string>>(new Set());
  const [detachMode, setDetachMode] = useState(false);
  const [deleteCropMode, setDeleteCropMode] = useState(false);
  const [quickDeletePeopleMode, setQuickDeletePeopleMode] = useState(false);
  const [quickCategoryMode, setQuickCategoryMode] = useState(false);
  const [quickCategoryTarget, setQuickCategoryTarget] = useState<SubjectCategory>('animal');
  const [clusterViewMode, setClusterViewMode] = useState<'photos' | 'frames'>('photos');
  const [clusterDetections, setClusterDetections] = useState<
    Array<PhotoSubjectDetection & { photoTitle: string; photoThumbUrl: string }>
  >([]);
  const [loadingDetections, setLoadingDetections] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Guest name/link suggestions + owner moderation queue
  const [pendingSuggestions, setPendingSuggestions] = useState<SubjectSuggestion[]>([]);
  const [suggestModalOpen, setSuggestModalOpen] = useState(false);
  const [suggestName, setSuggestName] = useState('');
  const [suggestLink, setSuggestLink] = useState('');
  const [suggestNote, setSuggestNote] = useState('');
  const [submittingSuggest, setSubmittingSuggest] = useState(false);

  // Guest detection/merge error reports + owner report queue
  const [pendingReports, setPendingReports] = useState<SubjectReport[]>([]);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportKind, setReportKind] = useState<SubjectReportKind>('wrong_merge');
  const [reportTargetClusterId, setReportTargetClusterId] = useState<string>('');
  const [reportTargetSearch, setReportTargetSearch] = useState('');
  const [reportPhotoIds, setReportPhotoIds] = useState<Set<string>>(new Set());
  const [reportNote, setReportNote] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  // Owner custom ONNX models modal
  const [modelsModalOpen, setModelsModalOpen] = useState(false);

  // Public Character Year-in-Review ("Итоги года") modal
  const [recapModalOpen, setRecapModalOpen] = useState(false);
  const [recapInitialClusterId, setRecapInitialClusterId] = useState<string | null>(null);
  const openRecapModal = useCallback((clusterId: string | null) => {
    setRecapInitialClusterId(clusterId);
    setRecapModalOpen(true);
  }, []);
  const [modelsStatus, setModelsStatus] = useState<CustomModelsStatus | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<CustomModelSlot | null>(null);
  const [modelUploadPct, setModelUploadPct] = useState<number | null>(null);
  const modelFileInputRef = useRef<HTMLInputElement>(null);
  const pendingModelSlotRef = useRef<CustomModelSlot>('yolo');

  const loadSubjectsAndStatus = useCallback(async () => {
    try {
      const [st, subs, fac, suggs, reps] = await Promise.all([
        api.getSearchStatus(),
        api.getSubjects({ hidePrivate, includeHidden: isOwner && showHiddenSubjects }),
        api.getSearchFacets(hidePrivate),
        isOwner ? api.getSubjectSuggestions().catch(() => [] as SubjectSuggestion[]) : Promise.resolve([] as SubjectSuggestion[]),
        isOwner ? api.getSubjectReports().catch(() => [] as SubjectReport[]) : Promise.resolve([] as SubjectReport[]),
      ]);
      setStatus(st);
      setSubjects(subs);
      setFacets(fac);
      setPendingSuggestions(suggs);
      setPendingReports(reps);
      setActiveCluster((prev) => (prev ? subs.find((s) => s.id === prev.id) || prev : null));
    } catch {
      // ignore transient errors
    } finally {
      setLoadingSubjects(false);
    }
  }, [hidePrivate, isOwner, showHiddenSubjects]);

  const ensurePreviewDetections = useCallback(
    (clusterId: string) => {
      if (!clusterId) return;
      if (previewDetectionsMap[clusterId]) return;
      setLoadingPreviewIds((prev) => {
        if (prev.has(clusterId)) return prev;
        const next = new Set(prev);
        next.add(clusterId);
        return next;
      });
      void api
        .getSubjectDetections(clusterId, hidePrivate)
        .then((list) => {
          setPreviewDetectionsMap((prev) => ({ ...prev, [clusterId]: list }));
        })
        .catch(() => {
          setPreviewDetectionsMap((prev) => ({ ...prev, [clusterId]: [] }));
        })
        .finally(() => {
          setLoadingPreviewIds((prev) => {
            if (!prev.has(clusterId)) return prev;
            const next = new Set(prev);
            next.delete(clusterId);
            return next;
          });
        });
    },
    [hidePrivate, previewDetectionsMap]
  );

  const navClusterList = useMemo(
    () => getOrderedNavClusters(subjects, activeCluster, isOwner, showSingletons),
    [subjects, activeCluster, isOwner, showSingletons]
  );

  const activeClusterNavIndex = useMemo(
    () => (activeCluster ? navClusterList.findIndex((s) => s.id === activeCluster.id) : -1),
    [navClusterList, activeCluster]
  );

  const prevNavCluster = activeClusterNavIndex > 0 ? navClusterList[activeClusterNavIndex - 1] : null;
  const nextNavCluster =
    activeClusterNavIndex >= 0 && activeClusterNavIndex + 1 < navClusterList.length
      ? navClusterList[activeClusterNavIndex + 1]
      : null;

  useEffect(() => {
    void loadSubjectsAndStatus();
  }, [loadSubjectsAndStatus]);

  // Poll status smoothly while background indexing is active
  useEffect(() => {
    if (!status?.isIndexing && !(status && status.pendingPhotos > 0 && status.totalPhotos > 0)) return;
    const timer = window.setInterval(() => {
      void loadSubjectsAndStatus();
    }, 2600);
    return () => window.clearInterval(timer);
  }, [status?.isIndexing, status?.pendingPhotos, status?.totalPhotos, loadSubjectsAndStatus]);

  // Cleanup query image object URL on unmount
  useEffect(() => {
    return () => {
      if (queryImagePreview) URL.revokeObjectURL(queryImagePreview);
    };
  }, [queryImagePreview]);

  // Снимки в том порядке и с теми фильтрами, которые видит человек
  const specialMode = Boolean(activeCluster || similarSourcePhoto || queryImagePreview);
  const shownOrder: ResultOrder = activeCluster && order === 'best' ? 'new' : order;
  const photosList = useMemo(() => {
    let list = results.map((r) => r.photo);
    // Обычный запрос фильтрует сервер, подборку персонажа или похожих кадров сужаем на месте
    if (specialMode) {
      list = list.filter(
        (p) =>
          (!albumId || p.albumId === albumId) &&
          (!camera || p.camera?.trim() === camera) &&
          (!lens || p.lens?.trim() === lens)
      );
    }
    if (shownOrder === 'best') return list;
    if (shownOrder === 'random') {
      const rank = new Map(list.map((p) => [p.id, seededHash(p.id, shuffleSeed)]));
      return [...list].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    }
    const time = (p: Photo) => Date.parse(p.takenAt || p.createdAt) || 0;
    return [...list].sort((a, b) => time(b) - time(a));
  }, [results, specialMode, albumId, camera, lens, shownOrder, shuffleSeed]);

  const limitKey = activeCluster ? activeCluster.id : similarSourcePhoto ? `similar:${similarSourcePhoto.id}` : `q:${query.trim()}`;
  const [, bumpLimit] = useState(0);
  const resultLimit = resultLimits.get(limitKey) ?? RESULTS_STEP;
  const gridPhotos = useMemo(() => photosList.slice(0, resultLimit), [photosList, resultLimit]);

  const filterOptions = useMemo(() => {
    if (!specialMode) return { albums, cameras: facets.cameras, lenses: facets.lenses };
    const uniq = (values: Array<string | null>) =>
      Array.from(new Set(values.map((v) => v?.trim()).filter((v): v is string => Boolean(v)))).sort();
    const albumIds = new Set(results.map((r) => r.photo.albumId));
    return {
      albums: albums.filter((a) => albumIds.has(a.id)),
      cameras: uniq(results.map((r) => r.photo.camera)),
      lenses: uniq(results.map((r) => r.photo.lens)),
    };
  }, [specialMode, results, albums, facets]);

  const rankedSubjects = useMemo(
    () =>
      subjects
        .filter((s) => s.name.trim() && !s.isHidden && s.category !== 'other')
        .sort((a, b) => b.photoCount - a.photoCount),
    [subjects]
  );
  const otherSubjects = (id: string) => rankedSubjects.filter((s) => s.id !== id).slice(0, 3);
  const subjectSubtitle = (s: SubjectCluster, count: number) => {
    const place = rankedSubjects.findIndex((x) => x.id === s.id) + 1;
    return `${count} фото${place > 0 && place <= 10 ? `, ${RANK_WORDS[place - 1]} по числу кадров` : ''}`;
  };
  const matchedSubject = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (specialMode || !hasSearched || q.length < 2) return null;
    return (
      rankedSubjects.find((s) => s.name.trim().toLowerCase() === q) ||
      rankedSubjects.find((s) => s.name.trim().toLowerCase().startsWith(q)) ||
      null
    );
  }, [query, specialMode, hasSearched, rankedSubjects]);
  const specialLabel = activeCluster
    ? activeCluster.name
    : similarSourcePhoto
      ? 'Похожие кадры'
      : queryImagePreview
        ? 'Поиск по фото'
        : '';

  // Keep parent App informed of current visible photos (for SelectionBar & Lightbox prev/next)
  useEffect(() => {
    onActivePhotosChange(photosList);
  }, [photosList, onActivePhotosChange]);

  const clearSpecialModes = useCallback(
    (clearUrlSubject = true) => {
      setActiveCluster(null);
      setSimilarSourcePhoto(null);
      setRenaming(false);
      setMerging(false);
      setSelectedMergeIds(new Set());
      setDetachMode(false);
      setDeleteCropMode(false);
      setClusterViewMode('photos');
      setClusterDetections([]);
      if (queryImagePreview) {
        URL.revokeObjectURL(queryImagePreview);
        setQueryImagePreview(null);
        setQueryImageName('');
      }
      if (clearUrlSubject && activeSubjectId) {
        onSelectSubject(null);
      }
    },
    [queryImagePreview, activeSubjectId, onSelectSubject]
  );

  const runTextSearch = useCallback(
    async (
      qVal: string,
      opts?: { mode?: 'auto' | 'semantic' | 'text'; albumId?: string; camera?: string; lens?: string }
    ) => {
      const m = opts?.mode ?? mode;
      const a = opts?.albumId ?? albumId;
      const c = opts?.camera ?? camera;
      const l = opts?.lens ?? lens;

      if (!qVal.trim() && !a && !c && !l) {
        searchSeqRef.current += 1;
        setResults([]);
        setHasSearched(false);
        setSearching(false);
        return;
      }

      const seq = ++searchSeqRef.current;
      setSearching(true);
      setHasSearched(true);
      try {
        const items = await api.searchSmart({
          q: qVal.trim() || undefined,
          mode: m,
          albumId: a || undefined,
          camera: c || undefined,
          lens: l || undefined,
          hidePrivate,
        });
        if (seq !== searchSeqRef.current) return;
        setResults(items);
      } catch (err) {
        if (seq !== searchSeqRef.current) return;
        onToast(err instanceof Error ? err.message : 'Ошибка поиска', 'error');
      } finally {
        if (seq === searchSeqRef.current) setSearching(false);
      }
    },
    [mode, albumId, camera, lens, hidePrivate, onToast]
  );

  // Debounced live text/facet search when not in cluster/image/similar mode
  useEffect(() => {
    if (activeCluster || similarSourcePhoto || queryImagePreview) return;
    if (!query.trim() && !albumId && !camera && !lens) {
      setResults([]);
      setHasSearched(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void runTextSearch(query);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [query, mode, albumId, camera, lens, activeCluster, similarSourcePhoto, queryImagePreview, runTextSearch]);

  const openCluster = useCallback(
    async (cluster: SubjectCluster, syncUrl = true) => {
      clearSpecialModes(false);
      setQuery('');
      setAlbumId('');
      setCamera('');
      setLens('');
      const cached = clusterViewCache.get(cluster.id);
      const resolvedCluster =
        cluster.coverCropUrl || cluster.name || !cached ? cluster : cached.cluster;
      setActiveCluster(resolvedCluster);
      if (syncUrl && activeSubjectId !== cluster.id) {
        onSelectSubject(cluster.id);
      }
      setHasSearched(true);
      if (cached && cached.hidePrivate === hidePrivate) {
        setResults(cached.photos.map((photo) => ({ photo, score: 1, matchReason: 'subject' })));
        setSearching(false);
      } else {
        setSearching(true);
      }
      const seq = ++searchSeqRef.current;
      try {
        const photos = await api.getSubjectPhotos(cluster.id, hidePrivate);
        if (seq !== searchSeqRef.current) return;
        clusterViewCache.set(cluster.id, { cluster: resolvedCluster, photos, hidePrivate });
        setResults(photos.map((photo) => ({ photo, score: 1, matchReason: 'subject' })));
      } catch (err) {
        if (seq !== searchSeqRef.current) return;
        onToast(err instanceof Error ? err.message : 'Ошибка загрузки фото персонажа', 'error');
      } finally {
        if (seq === searchSeqRef.current) setSearching(false);
      }
    },
    [clearSpecialModes, activeSubjectId, onSelectSubject, hidePrivate, onToast]
  );

  // Sync component view whenever the URL-driven activeSubjectId changes (e.g., Back from Lightbox or direct link)
  const subjectsRef = useRef<SubjectCluster[]>(subjects);
  subjectsRef.current = subjects;

  useEffect(() => {
    if (activeSubjectId) {
      const found = subjectsRef.current.find((s) => s.id === activeSubjectId);
      const cached = clusterViewCache.get(activeSubjectId);
      const target: SubjectCluster =
        found ||
        cached?.cluster || {
          id: activeSubjectId,
          name: '',
          link: '',
          category: 'person',
          isHidden: false,
          coverCropUrl: '',
          photoCount: 0,
          createdAt: '',
        };
      void openCluster(target, false);
    } else if (activeCluster) {
      // Navigated back from /search/person/:id to /search
      searchSeqRef.current += 1;
      setActiveCluster(null);
      setRenaming(false);
      setMerging(false);
      setSelectedMergeIds(new Set());
      setDetachMode(false);
      setDeleteCropMode(false);
      setAlbumId('');
      setCamera('');
      setLens('');
      setResults([]);
      setSearching(false);
      setHasSearched(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSubjectId, hidePrivate]);

  // Keep cached cluster metadata fresh once subjects list loads
  useEffect(() => {
    if (!activeCluster) return;
    const fresh = subjects.find((s) => s.id === activeCluster.id);
    if (!fresh) return;
    const prevCached = clusterViewCache.get(fresh.id);
    if (prevCached) {
      clusterViewCache.set(fresh.id, { ...prevCached, cluster: fresh });
    }
  }, [subjects, activeCluster]);

  const openSimilarToPhoto = useCallback(
    async (photo: Photo) => {
      clearSpecialModes();
      setQuery('');
      setAlbumId('');
      setCamera('');
      setLens('');
      setSimilarSourcePhoto(photo);
      setSearching(true);
      setHasSearched(true);
      try {
        const items = await api.findSimilarPhotos(photo.id, hidePrivate);
        setResults(items);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Ошибка поиска похожих фото', 'error');
      } finally {
        setSearching(false);
      }
    },
    [clearSpecialModes, hidePrivate, onToast]
  );

  const runImageFileSearch = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        onToast('Выберите изображение (JPG, PNG, WebP)', 'error');
        return;
      }
      clearSpecialModes();
      setQuery('');
      setAlbumId('');
      setCamera('');
      setLens('');
      const previewUrl = URL.createObjectURL(file);
      setQueryImagePreview(previewUrl);
      setQueryImageName(file.name);
      setSearching(true);
      setHasSearched(true);
      try {
        const items = await api.searchByImage(file, hidePrivate);
        setResults(items);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Ошибка поиска по фото', 'error');
        setResults([]);
      } finally {
        setSearching(false);
      }
    },
    [clearSpecialModes, hidePrivate, onToast]
  );

  // Handle external triggers (e.g., "Похожие" or character chip clicked inside Lightbox)
  useEffect(() => {
    if (!externalTrigger) return;
    if (externalTrigger.kind === 'similar' && externalTrigger.photo) {
      void openSimilarToPhoto(externalTrigger.photo);
      onConsumeTrigger();
      return;
    }
    if (externalTrigger.kind === 'subject' && externalTrigger.clusterId) {
      const targetId = externalTrigger.clusterId;
      const found = subjects.find((s) => s.id === targetId);
      if (found) {
        void openCluster(found);
        onConsumeTrigger();
      } else if (!loadingSubjects) {
        // Cluster might not be in list yet; still open photos directly
        void openCluster({
          id: targetId,
          name: '',
          link: '',
          category: 'person',
          isHidden: false,
          coverCropUrl: '',
          photoCount: 0,
          createdAt: '',
        });
        onConsumeTrigger();
      }
    }
  }, [externalTrigger, subjects, loadingSubjects, openSimilarToPhoto, openCluster, onConsumeTrigger]);

  // Allow Ctrl+V pasting an image straight into Search page!
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void runImageFileSearch(file);
            return;
          }
        }
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [runImageFileSearch]);

  // Focus search input when global "/" or Ctrl+K triggers it
  useEffect(() => {
    function onFocusSearch() {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }
    window.addEventListener('fyr:focus-search', onFocusSearch);
    return () => window.removeEventListener('fyr:focus-search', onFocusSearch);
  }, []);

  const openMergeModalForActive = useCallback(() => {
    if (!activeCluster) return;
    setMerging(true);
    setSelectedMergeIds(new Set());
    setMergeTab('similar');
    setMergeSearch('');
    setMergeCategoryFilter('all');
    setDetachMode(false);
    setDeleteCropMode(false);
    const others = subjects.filter((s) => s.id !== activeCluster.id);
    setMergeCandidates(others);
    setCompareCandidateId(others[0]?.id || null);
    ensurePreviewDetections(activeCluster.id);
    if (others[0]) ensurePreviewDetections(others[0].id);
    setLoadingSimilar(true);
    api
      .getSimilarSubjects(activeCluster.id, {
        hidePrivate,
        includeHidden: isOwner && showHiddenSubjects,
      })
      .then((ranked) => {
        setMergeCandidates(ranked);
        if (ranked[0]) {
          setCompareCandidateId((cur) => cur || ranked[0].id);
          ensurePreviewDetections(ranked[0].id);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoadingSimilar(false));
  }, [activeCluster, subjects, hidePrivate, isOwner, showHiddenSubjects, ensurePreviewDetections]);

  // Keyboard shortcuts for Search home & Person cluster views
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (recapModalOpen) {
          e.preventDefault();
          e.stopPropagation();
          setRecapModalOpen(false);
          return;
        }
        if (reportModalOpen) {
          e.preventDefault();
          e.stopPropagation();
          setReportModalOpen(false);
          return;
        }
        if (suggestModalOpen) {
          e.preventDefault();
          e.stopPropagation();
          setSuggestModalOpen(false);
          return;
        }
        if (modelsModalOpen) {
          e.preventDefault();
          e.stopPropagation();
          setModelsModalOpen(false);
          return;
        }
        if (renaming) {
          e.preventDefault();
          e.stopPropagation();
          setRenaming(false);
          return;
        }
        if (merging) {
          e.preventDefault();
          e.stopPropagation();
          setMerging(false);
          return;
        }
        if (quickCategoryMode) {
          e.preventDefault();
          e.stopPropagation();
          setQuickCategoryMode(false);
          return;
        }
        if (batchMergeMode) {
          e.preventDefault();
          e.stopPropagation();
          setBatchMergeMode(false);
          setSelectedPeopleMergeIds(new Set());
          return;
        }
        if (quickDeletePeopleMode) {
          e.preventDefault();
          e.stopPropagation();
          setQuickDeletePeopleMode(false);
          return;
        }
        if (detachMode || deleteCropMode) {
          e.preventDefault();
          e.stopPropagation();
          setDetachMode(false);
          setDeleteCropMode(false);
          return;
        }
        if (activeCluster && clusterViewMode === 'frames') {
          e.preventDefault();
          e.stopPropagation();
          setClusterViewMode('photos');
          return;
        }
        return;
      }

      if (isEditableTarget(e.target) || hasOpenModalDialog()) return;

      // Prev / Next person cluster shortcuts: [ / ] or Alt+ArrowLeft / Alt+ArrowRight
      if (activeCluster && !e.ctrlKey && !e.metaKey) {
        if ((e.code === 'BracketLeft' && !e.altKey) || (e.altKey && e.key === 'ArrowLeft')) {
          if (prevNavCluster) {
            e.preventDefault();
            void openCluster(prevNavCluster, false);
          }
          return;
        }
        if ((e.code === 'BracketRight' && !e.altKey) || (e.altKey && e.key === 'ArrowRight')) {
          if (nextNavCluster) {
            e.preventDefault();
            void openCluster(nextNavCluster, false);
          }
          return;
        }
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Active person cluster shortcuts
      if (activeCluster) {
        if (e.code === 'KeyN') {
          if (isOwner) {
            e.preventDefault();
            setRenameDraft(activeCluster.name);
            setLinkDraft(activeCluster.link || '');
            setRenaming(true);
            setMerging(false);
          } else if (!activeCluster.name?.trim() || !activeCluster.link?.trim()) {
            e.preventDefault();
            setSuggestName(activeCluster.name || '');
            setSuggestLink(activeCluster.link || '');
            setSuggestNote('');
            setSuggestModalOpen(true);
          }
          return;
        }
        if (!isOwner) return;
        if (e.code === 'KeyR') {
          e.preventDefault();
          setClusterViewMode((m) => (m === 'photos' ? 'frames' : 'photos'));
          setDeleteCropMode(false);
          setDetachMode(false);
        } else if (e.code === 'KeyM') {
          e.preventDefault();
          if (merging) {
            setMerging(false);
          } else {
            openMergeModalForActive();
          }
        } else if (e.code === 'KeyD' && clusterViewMode === 'photos') {
          e.preventDefault();
          setDetachMode((v) => !v);
          setDeleteCropMode(false);
          setMerging(false);
        } else if (e.code === 'KeyX' && clusterViewMode === 'photos') {
          e.preventDefault();
          setDeleteCropMode((v) => !v);
          setDetachMode(false);
          setMerging(false);
        }
        return;
      }

      // People grid shortcuts (owner only)
      if (!isOwner || hasSearched || similarSourcePhoto || queryImagePreview) return;

      if (quickCategoryMode) {
        if (e.code === 'Digit1') {
          e.preventDefault();
          e.stopPropagation();
          setQuickCategoryTarget('animal');
          return;
        }
        if (e.code === 'Digit2') {
          e.preventDefault();
          e.stopPropagation();
          setQuickCategoryTarget('other');
          return;
        }
        if (e.code === 'Digit3') {
          e.preventDefault();
          e.stopPropagation();
          setQuickCategoryTarget('person');
          return;
        }
      }

      if (e.code === 'KeyC') {
        e.preventDefault();
        setQuickCategoryMode((v) => {
          const next = !v;
          if (next) {
            setBatchMergeMode(false);
            setSelectedPeopleMergeIds(new Set());
            setQuickDeletePeopleMode(false);
          }
          return next;
        });
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        setBatchMergeMode((v) => {
          const next = !v;
          if (next) {
            setQuickDeletePeopleMode(false);
            setQuickCategoryMode(false);
          } else {
            setSelectedPeopleMergeIds(new Set());
          }
          return next;
        });
      } else if (e.code === 'KeyX') {
        e.preventDefault();
        setQuickDeletePeopleMode((v) => {
          const next = !v;
          if (next) {
            setBatchMergeMode(false);
            setSelectedPeopleMergeIds(new Set());
            setQuickCategoryMode(false);
          }
          return next;
        });
      } else if (e.key === 'Enter' && batchMergeMode && selectedPeopleMergeIds.size >= 2) {
        e.preventDefault();
        void handleMergeSelectedFromGrid();
      }
    }

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    isOwner,
    activeCluster,
    subjects,
    hidePrivate,
    showHiddenSubjects,
    hasSearched,
    similarSourcePhoto,
    queryImagePreview,
    suggestModalOpen,
    reportModalOpen,
    modelsModalOpen,
    recapModalOpen,
    renaming,
    merging,
    prevNavCluster,
    nextNavCluster,
    openCluster,
    openMergeModalForActive,
    quickCategoryMode,
    batchMergeMode,
    selectedPeopleMergeIds,
    quickDeletePeopleMode,
    detachMode,
    deleteCropMode,
    clusterViewMode,
  ]);

  async function handleSaveClusterName(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCluster || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await api.updateSubject(activeCluster.id, {
        name: renameDraft.trim(),
        link: linkDraft.trim(),
      });
      setActiveCluster(updated);
      setRenaming(false);
      await loadSubjectsAndStatus();
      onToast(updated.name ? `Сохранено: «${updated.name}»` : 'Данные обновлены');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка сохранения', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  function openSuggestModal() {
    if (!activeCluster) return;
    if (activeCluster.name?.trim() && activeCluster.link?.trim()) return;
    setSuggestName(activeCluster.name || '');
    setSuggestLink(activeCluster.link || '');
    setSuggestNote('');
    setSuggestModalOpen(true);
  }

  async function handleSubmitSuggestion(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCluster || submittingSuggest) return;
    if (!suggestName.trim() && !suggestLink.trim()) {
      onToast('Укажите имя или ссылку на профиль', 'error');
      return;
    }
    setSubmittingSuggest(true);
    try {
      await api.suggestSubjectName(activeCluster.id, {
        name: suggestName.trim(),
        link: suggestLink.trim(),
        note: suggestNote.trim(),
      });
      setSuggestModalOpen(false);
      onToast('Отправлено на проверку владельцу');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось отправить заявку', 'error');
    } finally {
      setSubmittingSuggest(false);
    }
  }

  async function handleApproveSuggestion(sug: SubjectSuggestion) {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const res = await api.approveSubjectSuggestion(sug.id);
      clusterViewCache.delete(sug.clusterId);
      setPendingSuggestions((prev) => prev.filter((s) => s.id !== sug.id));
      if (activeCluster?.id === sug.clusterId) {
        setActiveCluster(res.cluster);
      }
      await loadSubjectsAndStatus();
      onToast(res.cluster.name ? `Принято: «${res.cluster.name}»` : 'Заявка принята');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка подтверждения', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRejectSuggestion(sug: SubjectSuggestion) {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await api.rejectSubjectSuggestion(sug.id);
      setPendingSuggestions((prev) => prev.filter((s) => s.id !== sug.id));
      onToast('Заявка отклонена');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка отклонения', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  function openReportModal() {
    if (!activeCluster) return;
    setReportKind('wrong_merge');
    setReportTargetClusterId('');
    setReportTargetSearch('');
    setReportPhotoIds(new Set());
    setReportNote('');
    setReportModalOpen(true);
  }

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCluster || submittingReport) return;
    setSubmittingReport(true);
    try {
      await api.reportSubject(activeCluster.id, {
        kind: reportKind,
        targetClusterId: reportKind === 'duplicate_group' && reportTargetClusterId ? reportTargetClusterId : null,
        photoIds: reportKind !== 'duplicate_group' ? Array.from(reportPhotoIds) : [],
        note: reportNote.trim(),
      });
      setReportModalOpen(false);
      onToast('Репорт отправлен владельцу');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось отправить репорт', 'error');
    } finally {
      setSubmittingReport(false);
    }
  }

  async function handleResolveReport(
    rep: SubjectReport,
    action: 'resolve' | 'dismiss' | 'merge' | 'detach' | 'hide' | 'delete'
  ) {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const res = await api.resolveSubjectReport(rep.id, action);
      clusterViewCache.delete(rep.clusterId);
      if (rep.targetClusterId) clusterViewCache.delete(rep.targetClusterId);
      if (res.targetId) clusterViewCache.delete(res.targetId);
      setPendingReports((prev) => prev.filter((r) => r.id !== rep.id));
      await loadSubjectsAndStatus();
      if (activeCluster && (activeCluster.id === rep.clusterId || activeCluster.id === rep.targetClusterId)) {
        if (action === 'delete' || action === 'hide') {
          handleResetAll();
        } else if (action === 'detach') {
          const detachedSet = new Set(rep.photoIds);
          setResults((prev) => prev.filter((item) => !detachedSet.has(item.photo.id)));
        } else if (action === 'merge') {
          const updated = await api.getSubjects({ hidePrivate, includeHidden: isOwner && showHiddenSubjects });
          setSubjects(updated);
          const surviving = res.targetId ? updated.find((s) => s.id === res.targetId) : null;
          if (surviving) await openCluster(surviving, true);
        }
      }
      const msgMap: Record<typeof action, string> = {
        resolve: 'Репорт отмечен как решённый',
        dismiss: 'Репорт отклонён',
        merge: 'Группы объединены, репорт закрыт',
        detach: 'Отмеченные фото откреплены, репорт закрыт',
        hide: 'Группа скрыта, репорт закрыт',
        delete: 'Рамки группы удалены, репорт закрыт',
      };
      onToast(msgMap[action]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка обработки репорта', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleHideCluster() {
    if (!activeCluster || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await api.updateSubject(activeCluster.id, { isHidden: !activeCluster.isHidden });
      setActiveCluster(updated);
      await loadSubjectsAndStatus();
      onToast(updated.isHidden ? 'Персонаж скрыт' : 'Персонаж снова виден');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка обновления', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  // Load individual detections ("рамки") when owner switches to Frames tab inside a person cluster
  const loadClusterDetections = useCallback(
    async (clusterId: string) => {
      setLoadingDetections(true);
      try {
        const list = await api.getSubjectDetections(clusterId, hidePrivate);
        setClusterDetections(list);
      } catch {
        setClusterDetections([]);
      } finally {
        setLoadingDetections(false);
      }
    },
    [hidePrivate]
  );

  useEffect(() => {
    if (!activeCluster || clusterViewMode !== 'frames') return;
    void loadClusterDetections(activeCluster.id);
  }, [activeCluster?.id, clusterViewMode, loadClusterDetections]);

  async function handleSetClusterCategory(cluster: SubjectCluster, category: SubjectCategory) {
    if ((cluster.category || 'person') === category) return;
    clusterViewCache.delete(cluster.id);
    setSubjects((prev) => prev.map((s) => (s.id === cluster.id ? { ...s, category } : s)));
    setActiveCluster((prev) => (prev && prev.id === cluster.id ? { ...prev, category } : prev));
    try {
      const updated = await api.updateSubject(cluster.id, { category });
      setSubjects((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setActiveCluster((prev) => (prev && prev.id === updated.id ? updated : prev));
      onToast(`Перенесено ${SUBJECT_CATEGORY_LABELS[category].to}`);
    } catch (err) {
      await loadSubjectsAndStatus();
      onToast(err instanceof Error ? err.message : 'Не удалось изменить категорию', 'error');
    }
  }

  async function handleSetClusterCover(detectionId: string) {
    if (!activeCluster || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await api.updateSubject(activeCluster.id, { coverDetectionId: detectionId });
      clusterViewCache.delete(activeCluster.id);
      setActiveCluster(updated);
      await loadSubjectsAndStatus();
      onToast('Обложка персонажа обновлена');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось обновить обложку', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteSingleDetection(detectionId: string) {
    if (!activeCluster || busyAction) return;
    setBusyAction(true);
    try {
      await api.deleteDetection(detectionId);
      clusterViewCache.delete(activeCluster.id);
      const nextDets = clusterDetections.filter((d) => d.id !== detectionId);
      setClusterDetections(nextDets);
      const remainingPhotoIds = new Set(nextDets.map((d) => d.photoId));
      setResults((prev) => prev.filter((r) => remainingPhotoIds.has(r.photo.id)));
      await loadSubjectsAndStatus();
      onToast('Рамка удалена');
      if (nextDets.length === 0) {
        setClusterViewMode('photos');
        handleResetAll();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка удаления рамки', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDetachPhoto(photoId: string) {
    if (!activeCluster || busyAction) return;
    setBusyAction(true);
    try {
      const res = await api.detachPhotoFromSubject(activeCluster.id, photoId);
      clusterViewCache.delete(activeCluster.id);
      for (const dest of res.reassignedTo || []) {
        clusterViewCache.delete(dest.clusterId);
      }
      const remaining = results.filter((r) => r.photo.id !== photoId);
      setResults(remaining);
      setClusterDetections((prev) => prev.filter((d) => d.photoId !== photoId));
      await loadSubjectsAndStatus();
      const firstDest = res.reassignedTo?.[0];
      if (firstDest && !firstDest.createdNew) {
        onToast(
          firstDest.clusterName
            ? `Перенесено в группу «${firstDest.clusterName}»`
            : 'Перенесено в похожую группу'
        );
      } else {
        onToast('Похожая группа не найдена — создана новая');
      }
      if (remaining.length === 0) {
        setDetachMode(false);
        handleResetAll();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка открепления', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeletePhotoCrop(photoId: string) {
    if (!activeCluster || busyAction) return;
    setBusyAction(true);
    try {
      await api.deletePhotoCropFromSubject(activeCluster.id, photoId);
      clusterViewCache.delete(activeCluster.id);
      const remaining = results.filter((r) => r.photo.id !== photoId);
      setResults(remaining);
      setClusterDetections((prev) => prev.filter((d) => d.photoId !== photoId));
      await loadSubjectsAndStatus();
      onToast('Рамка удалена');
      if (remaining.length === 0) {
        setDeleteCropMode(false);
        handleResetAll();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка удаления рамки', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteCluster(cluster: SubjectCluster, skipConfirm = false) {
    if (busyAction) return;
    if (!skipConfirm) {
      const ok = await confirm({
        title: `Удалить все рамки «${cluster.name || 'без имени'}»?`,
        description: `Будут удалены только распознанные рамки этой группы (${cluster.photoCount} фото). Сами фотографии в галерее останутся нетронутыми.`,
        confirmLabel: 'Удалить рамки',
        danger: true,
      });
      if (!ok) return;
    }
    setBusyAction(true);
    try {
      await api.deleteSubject(cluster.id);
      clusterViewCache.delete(cluster.id);
      if (activeCluster?.id === cluster.id) {
        setDeleteCropMode(false);
        setDetachMode(false);
        setClusterViewMode('photos');
        handleResetAll();
      }
      await loadSubjectsAndStatus();
      onToast('Рамки группы удалены');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка удаления рамок', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  function toggleDropdownMergeId(id: string) {
    setSelectedMergeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePeopleMergeId(id: string) {
    setSelectedPeopleMergeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleMergeSelectedFromDropdown() {
    if (!activeCluster || busyAction || selectedMergeIds.size === 0) return;
    const allIds = [activeCluster.id, ...Array.from(selectedMergeIds)];
    const allIdSet = new Set(allIds);
    const allById = new Map<string, SubjectCluster>();
    for (const s of subjects) allById.set(s.id, s);
    for (const s of mergeCandidates) if (!allById.has(s.id)) allById.set(s.id, s);

    const chosen = [
      { ...activeCluster, photoCount: activeCluster.photoCount || results.length },
      ...Array.from(selectedMergeIds)
        .map((id) => allById.get(id))
        .filter((s): s is SubjectCluster => Boolean(s)),
    ].sort((a, b) => {
      if (b.photoCount !== a.photoCount) return b.photoCount - a.photoCount;
      if (Boolean(b.name) !== Boolean(a.name)) return b.name ? 1 : -1;
      return 0;
    });
    const largest = chosen[0];
    const ok = await confirm({
      title: `Объединить ${allIds.length} группы в одну?`,
      description: `Все выбранные группы вольются в самую большую — «${largest.name || 'без имени'}» (${largest.photoCount} фото). После объединения откроется следующая группа.`,
      confirmLabel: `Объединить (${allIds.length})`,
      danger: false,
    });
    if (!ok) return;

    // Determine the NEXT group after the current one (excluding all merged groups) BEFORE merging
    const navBefore = getOrderedNavClusters(subjects, activeCluster, isOwner, showSingletons);
    const curIdx = navBefore.findIndex((s) => s.id === activeCluster.id);
    let nextClusterIdToOpen: string | null = null;
    if (curIdx >= 0) {
      for (let i = curIdx + 1; i < navBefore.length; i += 1) {
        if (!allIdSet.has(navBefore[i].id)) {
          nextClusterIdToOpen = navBefore[i].id;
          break;
        }
      }
      if (!nextClusterIdToOpen) {
        for (let i = curIdx - 1; i >= 0; i -= 1) {
          if (!allIdSet.has(navBefore[i].id)) {
            nextClusterIdToOpen = navBefore[i].id;
            break;
          }
        }
      }
    }

    setBusyAction(true);
    try {
      const res = await api.mergeManySubjects(allIds);
      for (const cid of allIds) clusterViewCache.delete(cid);
      if (res.targetId) clusterViewCache.delete(res.targetId);
      setPreviewDetectionsMap((prev) => {
        const next = { ...prev };
        for (const cid of allIds) delete next[cid];
        if (res.targetId) delete next[res.targetId];
        return next;
      });
      setMerging(false);
      setSelectedMergeIds(new Set());
      setCompareCandidateId(null);
      const updatedSubjects = await api.getSubjects({
        hidePrivate,
        includeHidden: isOwner && showHiddenSubjects,
      });
      setSubjects(updatedSubjects);

      const nextTarget = nextClusterIdToOpen
        ? updatedSubjects.find((s) => s.id === nextClusterIdToOpen) || null
        : null;
      if (nextTarget) {
        await openCluster(nextTarget, false);
        if (clusterViewMode === 'frames') {
          void loadClusterDetections(nextTarget.id);
        }
      } else {
        handleResetAll();
      }
      onToast(`Объединено групп: ${allIds.length}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка объединения', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleMergeSelectedFromGrid() {
    if (busyAction || selectedPeopleMergeIds.size < 2) return;
    const ids = Array.from(selectedPeopleMergeIds);
    const chosen = subjects
      .filter((s) => selectedPeopleMergeIds.has(s.id))
      .sort((a, b) => {
        if (b.photoCount !== a.photoCount) return b.photoCount - a.photoCount;
        if (Boolean(b.name) !== Boolean(a.name)) return b.name ? 1 : -1;
        return 0;
      });
    const largest = chosen[0];
    const ok = await confirm({
      title: `Объединить ${ids.length} группы в одну?`,
      description: largest
        ? `Все выбранные группы вольются в самую большую — «${largest.name || 'без имени'}» (${largest.photoCount} фото).`
        : 'Все выбранные группы вольются в самую большую.',
      confirmLabel: `Объединить (${ids.length})`,
      danger: false,
    });
    if (!ok) return;
    setBusyAction(true);
    try {
      await api.mergeManySubjects(ids);
      for (const cid of ids) clusterViewCache.delete(cid);
      setSelectedPeopleMergeIds(new Set());
      setBatchMergeMode(false);
      await loadSubjectsAndStatus();
      onToast(`Объединено групп: ${ids.length}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка объединения', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleTriggerReindex(modeOrFull: boolean | 'missing' | 'subjects' | 'reid' | 'full') {
    const mode: 'missing' | 'subjects' | 'reid' | 'full' =
      typeof modeOrFull === 'string' ? modeOrFull : modeOrFull ? 'full' : 'missing';

    if (mode === 'full') {
      const ok = await confirm({
        title: 'Переиндексировать все фото заново?',
        description:
          'Нейросеть пересчитает смысловой поиск и всех персонажей в фоне. Подписанные персонажи (имена, ссылки, категории и обложки) сохранятся автоматически.',
        confirmLabel: 'Переиндексировать всё',
        danger: false,
      });
      if (!ok) return;
    } else if (mode === 'subjects') {
      const ok = await confirm({
        title: 'Переиндексировать только персонажей?',
        description:
          'Перезапустится детектор (YOLO) и Re-ID без пересчёта смыслового поиска SigLIP (в 2–3 раза быстрее). Все подписанные персонажи сохранятся автоматически.',
        confirmLabel: 'Переиндексировать персонажей',
        danger: false,
      });
      if (!ok) return;
    } else if (mode === 'reid') {
      const ok = await confirm({
        title: 'Пересчитать только Re-ID?',
        description:
          'Пересчитаются векторы уже найденных кропов новым адаптером/MegaDescriptor, а неподписанные группы пересоберутся. Все подписанные персонажи останутся без изменений.',
        confirmLabel: 'Пересчитать Re-ID',
        danger: false,
      });
      if (!ok) return;
    }

    setBusyAction(true);
    try {
      const res = await api.triggerReindex(mode);
      setStatus(res.status);
      if (mode === 'reid') {
        onToast(res.queued > 0 ? `Пересчёт Re-ID запущен (${res.queued} кропов)` : 'Нет кропов для пересчёта');
      } else if (mode === 'subjects') {
        onToast(res.queued > 0 ? `Переиндексация персонажей запущена (${res.queued} фото)` : 'Нет фото для индексации');
      } else {
        onToast(res.queued > 0 ? `В очереди на индексацию: ${res.queued}` : 'Все фото уже проиндексированы');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка запуска индексации', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRecluster() {
    setBusyAction(true);
    try {
      const res = await api.reclusterSubjects();
      await loadSubjectsAndStatus();
      onToast(`Группы обновлены (${res.clusters})`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка перегруппировки', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function openModelsModal() {
    setModelsModalOpen(true);
    try {
      setModelsStatus(await api.getAiModels());
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Не удалось загрузить статус моделей', 'error');
    }
  }

  async function handleModelFilePicked(file: File) {
    const slot = pendingModelSlotRef.current;
    setUploadingSlot(slot);
    setModelUploadPct(0);
    try {
      const updated = await api.uploadAiModel(slot, file, (pct) => {
        setModelUploadPct(pct);
      });
      setModelsStatus(updated);
      onToast('Модель установлена и активна. При желании запустите переиндексацию.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка установки модели', 'error');
    } finally {
      setUploadingSlot(null);
      setModelUploadPct(null);
    }
  }

  async function handleRemoveModel(slot: CustomModelSlot) {
    setUploadingSlot(slot);
    try {
      const updated = await api.deleteAiModel(slot);
      setModelsStatus(updated);
      onToast('Сброшено на встроенную модель');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Ошибка сброса модели', 'error');
    } finally {
      setUploadingSlot(null);
    }
  }

  function handleResetAll() {
    searchSeqRef.current += 1;
    clearSpecialModes();
    setQuery('');
    setAlbumId('');
    setCamera('');
    setLens('');
    setResults([]);
    setSearching(false);
    setHasSearched(false);
  }

  const showSubjectsHome = !hasSearched && !activeCluster && !similarSourcePhoto && !queryImagePreview;
  const archive = useArchive(isOwner, hidePrivate, showSubjectsHome);
  const walkPlaces = usePlaces(facets.placeCards, albums, archive);
  const isIndexingNow = Boolean(status?.isIndexing || (status && status.pendingPhotos > 0 && status.totalPhotos > 0));

  const renderAiControls = () =>
    (isIndexingNow || isOwner) && status ? (
      <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--muted)' }}>
        {isIndexingNow ? (
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>
              {status.modelProgress || `Индексация: ${status.indexedPhotos} / ${status.totalPhotos}`}
            </span>
          </span>
        ) : (
          <span className=" tabular-nums">
            Индекс: {status.indexedPhotos}/{status.totalPhotos}
          </span>
        )}

        {isOwner && !isIndexingNow && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleRecluster()}
              title="Добавить одиночные кропы в подходящие группы (существующие группы сохраняются)"
              aria-label="Добавить одиночные кропы в группы"
              className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <RefreshCw className="w-5 h-5" />
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void openModelsModal()}
              title="Свои ONNX-модели (YOLO11 / Re-ID)"
              aria-label="Свои ONNX-модели"
              className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <Cpu className="w-5 h-5" />
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleTriggerReindex(status.pendingPhotos === 0)}
              title={status.pendingPhotos > 0 ? 'Доиндексировать новые фото' : 'Полная переиндексация'}
              aria-label="Индексация"
              className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <Sparkles className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    ) : null;

  return (
    <div className={`w-full ${showSubjectsHome ? 'space-y-8 md:space-y-10' : 'space-y-6 md:space-y-8'} animate-fade-in`}>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void runImageFileSearch(f);
        }}
      />

      <input
        ref={modelFileInputRef}
        type="file"
        accept=".onnx"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleModelFilePicked(f);
        }}
      />

      <ShapeStyles />
      <PeopleShapeStyles />
      <h1 className="sr-only">Поиск</h1>

      {/* Строка поиска, режим и фильтры */}
      <div
        className="space-y-3 md:space-y-4"
        onDragOver={(e) => {
          e.preventDefault();
          setDraggingOver(true);
        }}
        onDragLeave={() => setDraggingOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDraggingOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void runImageFileSearch(file);
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (activeCluster) return;
              clearSpecialModes();
              void runTextSearch(query);
            }}
            className="flex-1 min-w-0 lg:max-w-[720px] h-14 px-1 rounded-full flex items-center"
            style={{
              background: 'var(--surface-2)',
              boxShadow: draggingOver ? '0 0 0 3px var(--md-primary)' : '0 0 0 0 transparent',
              transition: 'box-shadow 200ms var(--ease-emphasized)',
            }}
          >
            {showSubjectsHome ? (
              <span className="w-12 h-12 shrink-0 flex items-center justify-center" style={{ color: 'var(--text-2)' }}>
                <Search className="w-6 h-6" />
              </span>
            ) : (
              <button
                type="button"
                onClick={handleResetAll}
                aria-label="Назад к поиску"
                className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
            )}
            <input
              ref={searchInputRef}
              type="text"
              enterKeyHint="search"
              value={activeCluster ? activeCluster.name : query}
              onChange={(e) => {
                if (activeCluster || similarSourcePhoto || queryImagePreview) {
                  clearSpecialModes();
                }
                setQuery(e.target.value);
              }}
              aria-label="Поиск"
              placeholder={isDesktopViewport ? 'Поиск по фото, местам, камерам, сьютам' : 'Поиск по фото'}
              className="flex-1 min-w-0 h-full px-2 bg-transparent text-base focus:outline-none text-ellipsis placeholder:text-[var(--text-2)]"
              style={{ color: 'var(--text)' }}
            />
            {(query || hasSearched) && (
              <button
                type="button"
                onClick={handleResetAll}
                aria-label="Сбросить поиск"
                className="fs-expand w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
              >
                <X className="w-6 h-6" />
              </button>
            )}
            {showSubjectsHome && (
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                title="Фильтры"
                aria-label="Фильтры"
                aria-expanded={filtersOpen}
                className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                style={filtersOpen ? tonal : undefined}
              >
                <SlidersHorizontal className="w-6 h-6" />
              </button>
            )}
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              title="Найти по фото (сьют или лицо)"
              aria-label="Найти по фото"
              className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
              style={queryImagePreview ? tonal : undefined}
            >
              <ImagePlus className="w-6 h-6" />
            </button>
          </form>
          <Segmented
            label="Режим поиска"
            value={mode}
            onChange={setMode}
            items={[
              { id: 'auto', label: 'Умный' },
              { id: 'semantic', label: 'По смыслу' },
              { id: 'text', label: 'По тексту' },
            ]}
          />
        </div>

        {(filtersOpen || !showSubjectsHome) && (
          <div className="fs-expand flex items-center gap-2 overflow-x-auto no-scrollbar -mx-3 px-3 md:mx-0 md:px-0 md:flex-wrap">
            {specialLabel && (
              <button
                type="button"
                onClick={handleResetAll}
                aria-label={`Убрать: ${specialLabel}`}
                className="fs-expand h-8 pl-1 pr-2 rounded-lg inline-flex items-center gap-2 text-sm font-medium cursor-pointer shrink-0"
                style={tonal}
              >
                <span className="w-6 h-6 rounded-full flex items-center justify-center" style={filled}>
                  <Check className="w-4 h-4" />
                </span>
                <span className="truncate max-w-[180px]">{specialLabel}</span>
                <X className="w-[18px] h-[18px]" />
              </button>
            )}
            {filterOptions.albums.length > 0 && (
              <CustomSelect
                value={albumId}
                onChange={setAlbumId}
                ariaLabel="Фильтр по альбому"
                active={Boolean(albumId)}
                maxWidthClass="max-w-[220px]"
                className="rounded-lg! shrink-0"
                options={[
                  { value: '', label: 'Альбом' },
                  ...filterOptions.albums.map((a) => ({ value: a.id, label: a.name })),
                ]}
              />
            )}
            {filterOptions.cameras.length > 0 && (
              <CustomSelect
                value={camera}
                onChange={setCamera}
                ariaLabel="Фильтр по камере"
                active={Boolean(camera)}
                maxWidthClass="max-w-[200px]"
                className="rounded-lg! shrink-0"
                options={[
                  { value: '', label: 'Камера' },
                  ...filterOptions.cameras.map((c) => ({ value: c, label: c })),
                ]}
              />
            )}
            {filterOptions.lenses.length > 0 && (
              <CustomSelect
                value={lens}
                onChange={setLens}
                ariaLabel="Фильтр по объективу"
                active={Boolean(lens)}
                maxWidthClass="max-w-[220px]"
                className="rounded-lg! shrink-0"
                options={[
                  { value: '', label: 'Объектив' },
                  ...filterOptions.lenses.map((l) => ({ value: l, label: l })),
                ]}
              />
            )}
            {!showSubjectsHome && <div className="ml-auto shrink-0">{renderAiControls()}</div>}
          </div>
        )}
      </div>

      {queryImagePreview && (
        <QueryBanner
          image={queryImagePreview}
          title="Поиск по фото"
          busy={searching}
          subtitle={
            searching ? 'Ищу совпадения по сьютам и кадрам…' : `${queryImageName || 'Загруженное фото'}, найдено ${results.length}`
          }
          onClose={handleResetAll}
        />
      )}

      {similarSourcePhoto && (
        <QueryBanner
          image={similarSourcePhoto.thumbUrl}
          title="Похожие кадры"
          busy={searching}
          subtitle={
            searching ? 'Подбираю похожие кадры…' : `К снимку «${similarSourcePhoto.title}», найдено ${results.length}`
          }
          onImage={() => onOpenPhoto(similarSourcePhoto)}
          onClose={handleResetAll}
        />
      )}

      {/* Запрос совпал с именем персонажа */}
      {matchedSubject && (
        <CharacterHero
          key={matchedSubject.id}
          titleKey={matchedSubject.id}
          cover={matchedSubject.coverCropUrl}
          title={<h2 className="font-brand text-[29px] md:text-[46px] break-words">{matchedSubject.name}</h2>}
          subtitle={subjectSubtitle(matchedSubject, matchedSubject.photoCount)}
          actions={
            <button
              type="button"
              onClick={() => void openCluster(matchedSubject)}
              className={`fs-press ${pill} !h-14 !px-6 !text-base`}
              style={filled}
            >
              Открыть персонажа
            </button>
          }
          others={otherSubjects(matchedSubject.id)}
          onOpenOther={(s) => void openCluster(s)}
        />
      )}

      {/* Active Subject Cluster Header + Owner Controls / Guest Suggest & Report Buttons */}
      {activeCluster && (() => {
        const profileHref = normalizeProfileLink(activeCluster.link || '');
        const activeSuggestions = isOwner
          ? pendingSuggestions.filter((s) => s.clusterId === activeCluster.id)
          : [];
        const activeReports = isOwner
          ? pendingReports.filter((r) => r.clusterId === activeCluster.id || r.targetClusterId === activeCluster.id)
          : [];
        return (
          <div className="space-y-4">
            {isOwner ? (
            <CharacterHero
              titleKey={activeCluster.id}
              cover={activeCluster.coverCropUrl}
              onCover={() => {
                setClusterViewMode('frames');
                setDeleteCropMode(false);
                setDetachMode(false);
              }}
              corner={
                navClusterList.length > 1 && activeClusterNavIndex >= 0 ? (
                  <div className="flex items-center gap-1" role="group" aria-label="Переход между группами">
                    <button
                      type="button"
                      disabled={!prevNavCluster || busyAction}
                      onClick={() => prevNavCluster && void openCluster(prevNavCluster, false)}
                      title={prevNavCluster ? `Предыдущая группа: ${prevNavCluster.name || 'без имени'} ([)` : 'Первая группа'}
                      aria-label="Предыдущая группа"
                      className={`${iconBtn} disabled:opacity-40 disabled:cursor-default`}
                      style={tonal}
                    >
                      <ChevronLeft className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      disabled={!nextNavCluster || busyAction}
                      onClick={() => nextNavCluster && void openCluster(nextNavCluster, false)}
                      title={nextNavCluster ? `Следующая группа: ${nextNavCluster.name || 'без имени'} (])` : 'Последняя группа'}
                      aria-label="Следующая группа"
                      className={`${iconBtn} disabled:opacity-40 disabled:cursor-default`}
                      style={tonal}
                    >
                      <ChevronRight className="w-6 h-6" />
                    </button>
                    <span className="px-2 text-sm font-medium tabular-nums select-none">
                      {activeClusterNavIndex + 1}/{navClusterList.length}
                    </span>
                  </div>
                ) : undefined
              }
              title={
                renaming ? (
                  <form onSubmit={(e) => void handleSaveClusterName(e)} className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      placeholder="Имя персонажа"
                      className="h-12 px-4 rounded-2xl text-base focus:outline-2 outline-[var(--md-primary)] w-full sm:w-56"
                      style={{ backgroundColor: 'var(--md-surface)', color: 'var(--text)' }}
                    />
                    <input
                      type="text"
                      value={linkDraft}
                      onChange={(e) => setLinkDraft(e.target.value)}
                      placeholder="Ссылка (@ник или https://...)"
                      className="h-12 px-4 rounded-2xl text-base focus:outline-2 outline-[var(--md-primary)] w-full sm:w-64"
                      style={{ backgroundColor: 'var(--md-surface)', color: 'var(--text)' }}
                    />
                    <button type="submit" disabled={busyAction} aria-label="Сохранить" className={iconBtn} style={filled}>
                      <Check className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenaming(false)}
                      aria-label="Отмена"
                      className={iconBtn}
                      style={tonal}
                    >
                      <X className="w-6 h-6" />
                    </button>
                  </form>
                ) : (
                  <h2 className="font-brand text-[29px] md:text-[46px] break-words">{activeCluster.name || 'Без имени'}</h2>
                )
              }
              subtitle={subjectSubtitle(activeCluster, results.length || activeCluster.photoCount)}
              actions={
                <>
                  {profileHref ? (
                    <a
                      href={profileHref}
                      target="_blank"
                      rel="noreferrer"
                      className={`${pill} !h-12 !px-5 max-w-full`}
                      style={filled}
                    >
                      <Link2 className="w-5 h-5" />
                      <span className="truncate">{formatLinkLabel(activeCluster.link)}</span>
                    </a>
                  ) : activeCluster.link ? (
                    <span className={`${pill} !h-12 !px-5 max-w-full !cursor-default`} style={tonal}>
                      <Link2 className="w-5 h-5" />
                      <span className="truncate">{activeCluster.link}</span>
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => openRecapModal(activeCluster.id)}
                    title="Карточка итогов года для этого персонажа"
                    className={`fs-press ${pill} !h-12 !px-5`}
                    style={profileHref ? tonal : filled}
                  >
                    <Sparkles className="w-5 h-5" />
                    <span>Итоги года</span>
                  </button>
                </>
              }
              others={otherSubjects(activeCluster.id)}
              onOpenOther={(s) => void openCluster(s)}
            />
            ) : (
              <CharacterOverview
                key={activeCluster.id}
                cluster={activeCluster}
                photoCount={results.length || activeCluster.photoCount}
                archiveTotal={status?.totalPhotos}
                subjects={subjects}
                profileHref={profileHref}
                profileLabel={formatLinkLabel(activeCluster.link || '')}
                zip={
                  results.length > 0
                    ? {
                        originalUrl: api.getSubjectZipUrl(activeCluster.id, { quality: 'original', hidePrivate }),
                        webUrl: api.getSubjectZipUrl(activeCluster.id, { quality: 'web', hidePrivate }),
                      }
                    : undefined
                }
                onSuggest={openSuggestModal}
                onReport={openReportModal}
                onOpenRecap={() => openRecapModal(activeCluster.id)}
                onOpenSubject={(s) => void openCluster(s)}
                onOpenAll={() => {
                  setShowAllPeople(true);
                  handleResetAll();
                }}
                onToast={(m) => onToast(m)}
              />
            )}

            {isOwner && !renaming && (
              <div className="fyr-rise rounded-[28px] p-3 flex items-center gap-1.5 flex-wrap relative" style={panel}>
                  {/* Category Switcher (Люди / Животные / Другое) */}
                  <div
                    className="inline-flex items-center h-10 p-1 rounded-full text-sm mr-1"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    role="group"
                    aria-label="Категория группы"
                  >
                    {(['person', 'animal', 'other'] as const).map((cat) => {
                      const active = (activeCluster.category || 'person') === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => void handleSetClusterCategory(activeCluster, cat)}
                          className="h-full px-3 rounded-full cursor-pointer transition-colors"
                          style={
                            active
                              ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                              : { color: 'var(--text-secondary)' }
                          }
                        >
                          {SUBJECT_CATEGORY_LABELS[cat].short}
                        </button>
                      );
                    })}
                  </div>

                  {/* Photos / Frames ("Рамки") Switcher */}
                  <div
                    className="inline-flex items-center h-10 p-1 rounded-full text-sm mr-1"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    role="group"
                    aria-label="Режим просмотра персонажа"
                  >
                    <button
                      type="button"
                      onClick={() => setClusterViewMode('photos')}
                      className="h-full inline-flex items-center px-2.5 rounded-full cursor-pointer transition-colors"
                      style={
                        clusterViewMode === 'photos'
                          ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      Фото
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setClusterViewMode('frames');
                        setDeleteCropMode(false);
                        setDetachMode(false);
                      }}
                      className="h-full inline-flex items-center px-2.5 rounded-full cursor-pointer transition-colors"
                      style={
                        clusterViewMode === 'frames'
                          ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      Рамки
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(activeCluster.name);
                      setLinkDraft(activeCluster.link || '');
                      setRenaming(true);
                      setMerging(false);
                    }}
                    title="Изменить имя и ссылку"
                    aria-label="Переименовать персонажа"
                    className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                  >
                    <Pencil className="w-5 h-5" />
                  </button>

              <button
                type="button"
                onClick={() => {
                  if (merging) {
                    setMerging(false);
                  } else {
                    openMergeModalForActive();
                  }
                }}
                title="Сравнить и объединить с другими группами (M)"
                aria-label="Сравнить и объединить"
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: merging ? 'var(--accent-soft)' : 'var(--surface-2)',
                  borderColor: merging ? 'var(--accent-border)' : 'var(--border)',
                  color: merging ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                <GitMerge className="w-5 h-5" />
              </button>

              {clusterViewMode === 'photos' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDetachMode((v) => !v);
                      setDeleteCropMode(false);
                      setMerging(false);
                    }}
                    title={detachMode ? 'Выйти из режима открепления' : 'Открепить фото в отдельную группу'}
                    aria-label="Открепить фото"
                    className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                    style={{
                      backgroundColor: detachMode ? 'var(--accent-soft)' : 'var(--surface-2)',
                      borderColor: detachMode ? 'var(--accent-border)' : 'var(--border)',
                      color: detachMode ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <Scissors className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeleteCropMode((v) => !v);
                      setDetachMode(false);
                      setMerging(false);
                    }}
                    title={deleteCropMode ? 'Выйти из режима удаления рамок' : 'Удалять отдельные рамки по клику'}
                    aria-label="Удалить рамки по клику"
                    className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                    style={{
                      backgroundColor: deleteCropMode ? 'var(--private-bg)' : 'var(--surface-2)',
                      borderColor: deleteCropMode ? 'var(--private-border)' : 'var(--border)',
                      color: deleteCropMode ? 'var(--private-text)' : 'var(--text-secondary)',
                    }}
                  >
                    <Scan className="w-5 h-5" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => void handleToggleHideCluster()}
                title={activeCluster.isHidden ? 'Показать в списке' : 'Скрыть из списка'}
                aria-label={activeCluster.isHidden ? 'Показать' : 'Скрыть'}
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: activeCluster.isHidden ? 'var(--private-bg)' : 'var(--surface-2)',
                  borderColor: activeCluster.isHidden ? 'var(--private-border)' : 'var(--border)',
                  color: activeCluster.isHidden ? 'var(--private-text)' : 'var(--text-secondary)',
                }}
              >
                {activeCluster.isHidden ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
              </button>

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleDeleteCluster(activeCluster)}
                    title="Удалить все рамки этой группы (фото останутся)"
                    aria-label="Удалить все рамки группы"
                    className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--border)',
                      color: 'var(--private-text)',
                    }}
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              )}

            {/* Pending guest suggestions for this specific person (owner) */}
            {activeSuggestions.length > 0 && (
              <div
                className="fyr-rise rounded-[28px] p-5 space-y-2.5"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
              >
                <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--text)' }}>
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                  <span>Предложения от гостей</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-xs"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {activeSuggestions.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {activeSuggestions.map((sug) => {
                    const href = normalizeProfileLink(sug.suggestedLink);
                    return (
                      <div
                        key={sug.id}
                        className="rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {sug.suggestedName && (
                              <span className="font-semibold" style={{ color: 'var(--text)' }}>
                                {sug.suggestedName}
                              </span>
                            )}
                            {href ? (
                              <a
                                href={href}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 hover:underline"
                                style={{ color: 'var(--accent)' }}
                              >
                                <span>{formatLinkLabel(sug.suggestedLink)}</span>
                                <ArrowUpRight className="w-4 h-4" />
                              </a>
                            ) : sug.suggestedLink ? (
                              <span style={{ color: 'var(--text-2)' }}>{sug.suggestedLink}</span>
                            ) : null}
                          </div>
                          {sug.note && (
                            <p className="text-xs" style={{ color: 'var(--muted)' }}>
                              {sug.note}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleApproveSuggestion(sug)}
                            className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                          >
                            <Check className="w-5 h-5" />
                            <span>Принять</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleRejectSuggestion(sug)}
                            className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                          >
                            <X className="w-5 h-5" />
                            <span>Отклонить</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {isOwner && activeReports.length > 0 && (
              <div
                className="fyr-rise rounded-[28px] p-5 space-y-2.5"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--private-border)' }}
              >
                <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--text)' }}>
                  <AlertTriangle className="w-5 h-5" style={{ color: 'var(--private-text)' }} />
                  <span>Репорты об ошибках по этой группе</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-xs"
                    style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                  >
                    {activeReports.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {activeReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    >
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="px-2 py-0.5 rounded-full text-xs font-medium"
                            style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                          >
                            {REPORT_KIND_META[rep.kind].short}
                          </span>
                          {rep.targetClusterId && (
                            <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-2)' }}>
                              <span>Дубликат с:</span>
                              {rep.targetClusterCoverUrl && (
                                <img src={rep.targetClusterCoverUrl} alt="" className="w-5 h-5 rounded-md object-cover" />
                              )}
                              <strong style={{ color: 'var(--text)' }}>{rep.targetClusterName || 'без имени'}</strong>
                            </span>
                          )}
                        </div>
                        {rep.photoThumbs.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {rep.photoThumbs.map((pt) => (
                              <img
                                key={pt.id}
                                src={pt.thumbUrl}
                                alt={pt.title}
                                className="w-9 h-9 rounded-lg object-cover border"
                                style={{ borderColor: 'var(--border)' }}
                              />
                            ))}
                          </div>
                        )}
                        {rep.note && (
                          <p className="text-xs" style={{ color: 'var(--muted)' }}>
                            {rep.note}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        {rep.kind === 'duplicate_group' && rep.targetClusterId && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleResolveReport(rep, 'merge')}
                            className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                          >
                            <GitMerge className="w-5 h-5" />
                            <span>Объединить</span>
                          </button>
                        )}
                        {rep.photoIds.length > 0 && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleResolveReport(rep, 'detach')}
                            className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                          >
                            <Scissors className="w-5 h-5" />
                            <span>Открепить ({rep.photoIds.length})</span>
                          </button>
                        )}
                        {rep.kind === 'bad_detection' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleResolveReport(rep, 'hide')}
                            className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium border cursor-pointer"
                            style={{ borderColor: 'var(--border-strong)', color: 'var(--text)' }}
                          >
                            <EyeOff className="w-5 h-5" />
                            <span>Скрыть</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleResolveReport(rep, 'resolve')}
                          className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          <Check className="w-5 h-5" />
                          <span>Решено</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleResolveReport(rep, 'dismiss')}
                          className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                          style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                        >
                          <X className="w-5 h-5" />
                          <span>Отклонить</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Default Search Home: "люди", "животные", "другое" & "места" */}
      {showSubjectsHome && (() => {
        const personSubjectsAll = subjects.filter((s) => (s.category || 'person') === 'person');
        const animalSubjects = subjects.filter((s) => s.category === 'animal');
        const otherSubjectsList = subjects.filter((s) => s.category === 'other');

        const primaryPersonSubjects = personSubjectsAll.filter(
          (s) => s.photoCount >= 2 || Boolean(s.name) || s.isHidden
        );
        const singletonCount = personSubjectsAll.length - primaryPersonSubjects.length;
        const effectiveShowSingletons = isOwner && showSingletons;
        const visiblePersonSubjects =
          effectiveShowSingletons || primaryPersonSubjects.length === 0
            ? personSubjectsAll
            : primaryPersonSubjects;
        const totalVisibleSubjects =
          visiblePersonSubjects.length + animalSubjects.length + otherSubjectsList.length;

        const renderPersonCard = (sub: SubjectCluster, shape: number) => {
          const isPickedForMerge = isOwner && batchMergeMode && selectedPeopleMergeIds.has(sub.id);
          const curCat: SubjectCategory = sub.category || 'person';
          const nextCatInQuickMode: SubjectCategory =
            curCat === quickCategoryTarget
              ? quickCategoryTarget === 'person'
                ? 'animal'
                : 'person'
              : quickCategoryTarget;
          const ring = isPickedForMerge
            ? 'var(--accent)'
            : isOwner && quickDeletePeopleMode
              ? 'var(--private-border)'
              : isOwner && quickCategoryMode && curCat !== quickCategoryTarget
                ? 'var(--accent-border)'
                : null;
          return (
            <div
              key={sub.id}
              className={`group relative fp-${shape} ${isPickedForMerge ? 'fp-picked' : ''} ${sub.isHidden ? 'opacity-50' : ''}`}
            >
              <button
                type="button"
                onClick={() => {
                  if (isOwner && batchMergeMode) {
                    togglePeopleMergeId(sub.id);
                  } else if (isOwner && quickDeletePeopleMode) {
                    void handleDeleteCluster(sub, true);
                  } else if (isOwner && quickCategoryMode) {
                    void handleSetClusterCategory(sub, nextCatInQuickMode);
                  } else {
                    void openCluster(sub);
                  }
                }}
                className="w-full block text-left cursor-pointer"
              >
                {/* Обводка и значки лежат вне фигуры, поэтому контур их не режет */}
                <span className="block relative aspect-square">
                  {ring && <span className="fx-shape absolute -inset-1" style={{ background: ring }} />}
                  <span className="fx-shape fp-face relative w-full h-full" style={{ background: 'var(--surface-2)' }}>
                    <span className="fx-still">
                      <img src={portraitUrl(sub.coverCropUrl)} alt={sub.name} loading="lazy" decoding="async" />
                    </span>
                  </span>
                  {isOwner && batchMergeMode && (
                    <span
                      className="fp-badge absolute top-0 right-0 w-8 h-8 rounded-full flex items-center justify-center"
                      style={isPickedForMerge ? filled : { background: 'var(--md-surface-container-highest)', border: '2px solid var(--md-outline)' }}
                    >
                      {isPickedForMerge && <Check className="w-5 h-5" />}
                    </span>
                  )}
                  {isOwner && quickDeletePeopleMode && !batchMergeMode && (
                    <span
                      className="fp-badge absolute top-0 right-0 w-8 h-8 rounded-full flex items-center justify-center"
                      style={{ background: 'var(--danger)', color: 'var(--md-surface)' }}
                    >
                      <X className="w-5 h-5" />
                    </span>
                  )}
                  {isOwner && quickCategoryMode && !batchMergeMode && !quickDeletePeopleMode && (
                    <span
                      className="fp-badge absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap"
                      style={curCat === quickCategoryTarget ? { background: 'var(--md-surface-container-highest)', color: 'var(--text)' } : filled}
                    >
                      {curCat === quickCategoryTarget
                        ? quickCategoryTarget === 'person'
                          ? '→ животные'
                          : '→ люди'
                        : `→ ${SUBJECT_CATEGORY_LABELS[quickCategoryTarget].section}`}
                    </span>
                  )}
                </span>
                <span className="block px-1 pt-2 text-center">
                  {(sub.name || isOwner) && (
                    <span className="block text-base font-medium truncate">{sub.name || 'без имени'}</span>
                  )}
                  <span className="block text-sm" style={{ color: 'var(--text-2)' }}>
                    {sub.photoCount} фото
                  </span>
                </span>
              </button>
              {isOwner && !quickDeletePeopleMode && !batchMergeMode && !quickCategoryMode && (
                <button
                  type="button"
                  title="Удалить рамки этой группы"
                  aria-label="Удалить рамки группы"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteCluster(sub);
                  }}
                  className="fp-badge absolute top-0 right-0 w-8 h-8 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                  style={{ background: 'var(--md-surface-container-highest)', color: 'var(--danger)' }}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          );
        };

        const peopleOpen =
          showAllPeople ?? (isOwner || showSingletons || showHiddenSubjects);
        const peopleSectionOpen = peopleOpen || quickCategoryMode || batchMergeMode || quickDeletePeopleMode;
        const panelPeople = [...visiblePersonSubjects, ...animalSubjects]
          .filter((s) => !s.isHidden)
          .sort((a, b) => Number(Boolean(b.name.trim())) - Number(Boolean(a.name.trim())) || b.photoCount - a.photoCount);
        const renderPeople = (list: SubjectCluster[]) => {
          const shapes = assignShapes(list.map((s) => s.id));
          return <Reveal className={cardGrid}>{list.map((s, i) => renderPersonCard(s, shapes[i]))}</Reveal>;
        };
        const cardGrid = 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-x-3 gap-y-5';
        const toolBtn = 'inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-sm font-medium cursor-pointer';
        const emptyPeople = isIndexingNow ? (
          <>
            <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--accent)' }} />
            <div className="text-base font-medium">
              {status?.modelProgress || `Индексация фото: ${status?.indexedPhotos || 0} / ${status?.totalPhotos || 0}`}
            </div>
          </>
        ) : (
          <>
            <PawPrint className="w-8 h-8" style={{ color: 'var(--text-2)' }} />
            <div className="text-base font-medium">
              {subjects.length > 0 ? 'Здесь пока пусто' : 'Сьюты и лица появятся после индексации'}
            </div>
          </>
        );

        return (
          <div className="space-y-8 md:space-y-10">
            {/* Owner Moderation Queue: Pending Guest Name & Link Suggestions */}
            {isOwner && pendingSuggestions.length > 0 && (
              <section
                className="fyr-rise rounded-[28px] p-5 space-y-3"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
              >
                <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--text)' }}>
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                  <span>Заявки на имена и ссылки</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-xs"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {pendingSuggestions.length}
                  </span>
                </div>

                <div className="space-y-2">
                  {pendingSuggestions.map((sug) => {
                    const href = normalizeProfileLink(sug.suggestedLink);
                    return (
                      <div
                        key={sug.id}
                        className="rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3"
                        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {sug.coverCropUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                const found = subjects.find((s) => s.id === sug.clusterId);
                                void openCluster(
                                  found || {
                                    id: sug.clusterId,
                                    name: sug.currentName,
                                    link: sug.currentLink,
                                    category: 'person',
                                    isHidden: false,
                                    coverCropUrl: sug.coverCropUrl,
                                    photoCount: sug.photoCount,
                                    createdAt: '',
                                  }
                                );
                              }}
                              title="Открыть персонажа"
                              className="w-11 h-11 rounded-xl overflow-hidden shrink-0 cursor-pointer"
                              style={{ borderColor: 'var(--border)' }}
                            >
                              <img src={sug.coverCropUrl} alt="" className="w-full h-full object-cover block" />
                            </button>
                          )}
                          <div className="min-w-0 space-y-0.5 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span style={{ color: 'var(--muted)' }}>
                                {sug.currentName || 'без имени'}
                              </span>
                              <span style={{ color: 'var(--muted)' }}>→</span>
                              {sug.suggestedName && (
                                <span className="font-semibold" style={{ color: 'var(--text)' }}>
                                  {sug.suggestedName}
                                </span>
                              )}
                              {href ? (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs hover:underline"
                                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                                >
                                  <Link2 className="w-4 h-4" />
                                  <span>{formatLinkLabel(sug.suggestedLink)}</span>
                                  <ArrowUpRight className="w-4 h-4" />
                                </a>
                              ) : sug.suggestedLink ? (
                                <span className="text-xs" style={{ color: 'var(--text-2)' }}>
                                  {sug.suggestedLink}
                                </span>
                              ) : null}
                            </div>
                            {sug.note && (
                              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                                {sug.note}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleApproveSuggestion(sug)}
                            className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                          >
                            <Check className="w-5 h-5" />
                            <span>Принять</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleRejectSuggestion(sug)}
                            className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                          >
                            <X className="w-5 h-5" />
                            <span>Отклонить</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Owner Moderation Queue: Guest Recognition / Merge Reports */}
            {isOwner && pendingReports.length > 0 && (
              <section
                className="fyr-rise rounded-[28px] p-5 space-y-3"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--private-border)' }}
              >
                <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--text)' }}>
                  <AlertTriangle className="w-5 h-5" style={{ color: 'var(--private-text)' }} />
                  <span>Репорты об ошибках распознавания и объединения</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-xs"
                    style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                  >
                    {pendingReports.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {pendingReports.map((rep) => {
                    const targetCluster = subjects.find((s) => s.id === rep.clusterId);
                    return (
                      <div
                        key={rep.id}
                        className="rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3"
                        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {rep.clusterCoverUrl && (
                            <button
                              type="button"
                              onClick={() => targetCluster && void openCluster(targetCluster)}
                              className="w-11 h-11 rounded-xl overflow-hidden shrink-0 cursor-pointer"
                              style={{ borderColor: 'var(--border)' }}
                              title="Открыть группу"
                            >
                              <img src={rep.clusterCoverUrl} alt="" className="w-full h-full object-cover block" />
                            </button>
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => targetCluster && void openCluster(targetCluster)}
                                className="font-semibold hover:underline cursor-pointer"
                                style={{ color: 'var(--text)' }}
                              >
                                {rep.clusterName || 'без имени'}
                              </button>
                              <span
                                className="px-2 py-0.5 rounded-full text-xs font-medium"
                                style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                              >
                                {REPORT_KIND_META[rep.kind].short}
                              </span>
                              <span className="text-xs" style={{ color: 'var(--muted)' }}>
                                {rep.clusterPhotoCount} фото
                              </span>
                            </div>

                            {rep.targetClusterId && (
                              <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-2)' }}>
                                <span>Похожая группа:</span>
                                {rep.targetClusterCoverUrl && (
                                  <img
                                    src={rep.targetClusterCoverUrl}
                                    alt=""
                                    className="w-5 h-5 rounded-md object-cover border"
                                    style={{ borderColor: 'var(--border)' }}
                                  />
                                )}
                                <strong style={{ color: 'var(--text)' }}>{rep.targetClusterName || 'без имени'}</strong>
                              </div>
                            )}

                            {rep.photoThumbs.length > 0 && (
                              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                {rep.photoThumbs.map((pt) => (
                                  <img
                                    key={pt.id}
                                    src={pt.thumbUrl}
                                    alt={pt.title}
                                    className="w-9 h-9 rounded-lg object-cover border"
                                    style={{ borderColor: 'var(--border)' }}
                                  />
                                ))}
                              </div>
                            )}

                            {rep.note && (
                              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                                {rep.note}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          {targetCluster && (
                            <button
                              type="button"
                              onClick={() => void openCluster(targetCluster)}
                              className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium border cursor-pointer hover:bg-[var(--surface-hover)]"
                              style={{ borderColor: 'var(--border-strong)', color: 'var(--text)' }}
                            >
                              <span>Открыть</span>
                            </button>
                          )}
                          {rep.kind === 'duplicate_group' && rep.targetClusterId && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleResolveReport(rep, 'merge')}
                              className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                            >
                              <GitMerge className="w-5 h-5" />
                              <span>Объединить</span>
                            </button>
                          )}
                          {rep.photoIds.length > 0 && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleResolveReport(rep, 'detach')}
                              className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                            >
                              <Scissors className="w-5 h-5" />
                              <span>Открепить ({rep.photoIds.length})</span>
                            </button>
                          )}
                          {rep.kind === 'bad_detection' && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleResolveReport(rep, 'hide')}
                              className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium border cursor-pointer"
                              style={{ borderColor: 'var(--border-strong)', color: 'var(--text)' }}
                            >
                              <EyeOff className="w-5 h-5" />
                              <span>Скрыть</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleResolveReport(rep, 'resolve')}
                            className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            <Check className="w-5 h-5" />
                            <span>Решено</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleResolveReport(rep, 'dismiss')}
                            className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                          >
                            <X className="w-5 h-5" />
                            <span>Отклонить</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <div
              className="grid lg:grid-cols-[1fr_2.16fr] gap-8 lg:gap-4"
              onDragOver={(e) => {
                e.preventDefault();
                setDraggingOver(true);
              }}
              onDragLeave={() => setDraggingOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDraggingOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void runImageFileSearch(file);
              }}
            >
              <FindByPhoto
                faces={panelPeople}
                dragging={draggingOver}
                onPick={() => imageInputRef.current?.click()}
              />
              <PeoplePanel
                people={panelPeople}
                loading={loadingSubjects}
                open={peopleSectionOpen}
                empty={emptyPeople}
                onToggleAll={() => {
                  setShowAllPeople(!peopleSectionOpen);
                  if (peopleSectionOpen) {
                    setQuickCategoryMode(false);
                    setBatchMergeMode(false);
                    setSelectedPeopleMergeIds(new Set());
                    setQuickDeletePeopleMode(false);
                  } else {
                    window.setTimeout(
                      () => peopleListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
                      60
                    );
                  }
                }}
                onOpen={(s) => void openCluster(s)}
                onOpenRecap={() => openRecapModal(null)}
              />
            </div>

            {peopleSectionOpen && (totalVisibleSubjects > 0 || isOwner) && (
            <section className="fs-expand space-y-4">
              <div ref={peopleListRef} className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-brand text-[20px] md:text-[23px]">Все персонажи</h2>

                <div className="flex items-center gap-2 flex-wrap">
                  {isOwner && primaryPersonSubjects.length > 0 && singletonCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowSingletons((v) => !v)}
                      className={toolBtn}
                      style={{ color: showSingletons ? 'var(--accent)' : 'var(--muted)' }}
                    >
                      {showSingletons ? 'Скрыть одиночные' : `Одиночные (${singletonCount})`}
                    </button>
                  )}

                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => setShowHiddenSubjects((v) => !v)}
                      className={toolBtn}
                      style={{ color: showHiddenSubjects ? 'var(--accent)' : 'var(--muted)' }}
                    >
                      {showHiddenSubjects ? 'Без скрытых' : 'Скрытые'}
                    </button>
                  )}

                  {isOwner && totalVisibleSubjects > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCategoryMode((v) => {
                          const next = !v;
                          if (next) {
                            setBatchMergeMode(false);
                            setSelectedPeopleMergeIds(new Set());
                            setQuickDeletePeopleMode(false);
                          }
                          return next;
                        });
                      }}
                      className={toolBtn}
                      style={
                        quickCategoryMode
                          ? {
                              backgroundColor: 'var(--accent-soft)',
                              borderColor: 'var(--accent-border)',
                              color: 'var(--accent)',
                            }
                          : {
                              backgroundColor: 'transparent',
                              borderColor: 'transparent',
                              color: 'var(--muted)',
                            }
                      }
                    >
                      <Tag className="w-5 h-5" />
                      <span>{quickCategoryMode ? 'Готово' : 'Категории'}</span>
                    </button>
                  )}

                  {isOwner && totalVisibleSubjects >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setBatchMergeMode((v) => {
                          const next = !v;
                          if (next) {
                            setQuickDeletePeopleMode(false);
                            setQuickCategoryMode(false);
                          } else {
                            setSelectedPeopleMergeIds(new Set());
                          }
                          return next;
                        });
                      }}
                      className={toolBtn}
                      style={
                        batchMergeMode
                          ? {
                              backgroundColor: 'var(--accent-soft)',
                              borderColor: 'var(--accent-border)',
                              color: 'var(--accent)',
                            }
                          : {
                              backgroundColor: 'transparent',
                              borderColor: 'transparent',
                              color: 'var(--muted)',
                            }
                      }
                    >
                      <GitMerge className="w-5 h-5" />
                      <span>{batchMergeMode ? 'Готово' : 'Объединить'}</span>
                    </button>
                  )}

                  {isOwner && totalVisibleSubjects > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickDeletePeopleMode((v) => {
                          const next = !v;
                          if (next) {
                            setBatchMergeMode(false);
                            setSelectedPeopleMergeIds(new Set());
                            setQuickCategoryMode(false);
                          }
                          return next;
                        });
                      }}
                      className={toolBtn}
                      style={
                        quickDeletePeopleMode
                          ? {
                              backgroundColor: 'var(--private-bg)',
                              borderColor: 'var(--private-border)',
                              color: 'var(--private-text)',
                            }
                          : {
                              backgroundColor: 'transparent',
                              borderColor: 'transparent',
                              color: 'var(--muted)',
                            }
                      }
                    >
                      <Scan className="w-5 h-5" />
                      <span>{quickDeletePeopleMode ? 'Готово' : 'Удалять рамки'}</span>
                    </button>
                  )}

                  {isOwner && status && (
                    <span
                      className="hidden sm:inline-block h-4 w-px mx-0.5"
                      style={{ backgroundColor: 'var(--border-strong)' }}
                    />
                  )}

                  {renderAiControls()}
                </div>
              </div>

              {isOwner && quickCategoryMode && (
                <div
                  className="fs-expand rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent)',
                  }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span>Быстрая сортировка — клик по карточке переносит её:</span>
                    <div
                      className="inline-flex items-center h-8 p-[3px] rounded-full border"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                      role="group"
                      aria-label="Целевая категория"
                    >
                      {(
                        [
                          { id: 'animal', label: 'в животные', Icon: PawPrint },
                          { id: 'other', label: 'в другое', Icon: Layers },
                          { id: 'person', label: 'в люди', Icon: Users },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const active = quickCategoryTarget === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setQuickCategoryTarget(id)}
                            className="h-full inline-flex items-center gap-1 px-2.5 rounded-full text-xs cursor-pointer transition-colors"
                            style={
                              active
                                ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)', fontWeight: 600 }
                                : { color: 'var(--text-secondary)' }
                            }
                          >
                            <Icon className="w-4 h-4" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickCategoryMode(false)}
                    className="h-9 px-4 rounded-full font-medium cursor-pointer hover:bg-[var(--accent-soft)] shrink-0"
                  >
                    Готово
                  </button>
                </div>
              )}

              {isOwner && batchMergeMode && (
                <div
                  className="fs-expand rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent)',
                  }}
                >
                  <span>
                    Выберите 2 или более групп — все выбранные вольются в самую большую (выбрано: {selectedPeopleMergeIds.size})
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedPeopleMergeIds.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedPeopleMergeIds(new Set())}
                        className="underline cursor-pointer"
                      >
                        Сбросить
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyAction || selectedPeopleMergeIds.size < 2}
                      onClick={() => void handleMergeSelectedFromGrid()}
                      className="h-9 px-4 rounded-full text-sm font-medium cursor-pointer disabled:opacity-45"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      Объединить ({selectedPeopleMergeIds.size})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBatchMergeMode(false);
                        setSelectedPeopleMergeIds(new Set());
                      }}
                      className="h-9 px-4 rounded-full font-medium cursor-pointer hover:bg-[var(--accent-soft)]"
                    >
                      Готово
                    </button>
                  </div>
                </div>
              )}

              {isOwner && quickDeletePeopleMode && (
                <div
                  className="fs-expand rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-xs"
                  style={{
                    backgroundColor: 'var(--private-bg)',
                    borderColor: 'var(--private-border)',
                    color: 'var(--private-text)',
                  }}
                >
                  <span>
                    Режим удаления рамок: нажмите на любую карточку, чтобы сразу удалить её рамки (сами фото останутся в галерее)
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuickDeletePeopleMode(false)}
                    className="h-9 px-4 rounded-full font-medium cursor-pointer hover:bg-[var(--accent-soft)] shrink-0"
                  >
                    Готово
                  </button>
                </div>
              )}

              {visiblePersonSubjects.length > 0 && renderPeople(visiblePersonSubjects)}
              {animalSubjects.length > 0 && (
                <>
                  <h3 className="font-brand text-[17px] pt-3">Животные</h3>
                  {renderPeople(animalSubjects)}
                </>
              )}
              {otherSubjectsList.length > 0 && (
                <>
                  <h3 className="font-brand text-[17px] pt-3">Другое</h3>
                  {renderPeople(otherSubjectsList)}
                </>
              )}
            </section>
            )}

            <Places
              places={walkPlaces.places}
              photos={walkPlaces.photos}
              showAll={showAllPlaces}
              onToggleAll={() => setShowAllPlaces((v) => !v)}
              onOpen={(pl) => {
                clearSpecialModes();
                setQuery(pl.name);
                void runTextSearch(pl.name, { mode: 'text' });
              }}
            />
            <Gear
              photos={archive}
              cameras={facets.cameras}
              lenses={facets.lenses}
              onCamera={setCamera}
              onLens={setLens}
            />
          </div>
        );
      })()}

      {/* Detach / Delete-crop hint banner when owner is cleaning a cluster */}
      {activeCluster && clusterViewMode === 'photos' && (detachMode || deleteCropMode) && isOwner && (
        <div
          className="fs-expand rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-xs"
          style={{
            backgroundColor: deleteCropMode ? 'var(--private-bg)' : 'var(--accent-soft)',
            borderColor: deleteCropMode ? 'var(--private-border)' : 'var(--accent-border)',
            color: deleteCropMode ? 'var(--private-text)' : 'var(--accent)',
          }}
        >
          <span>
            {deleteCropMode
              ? 'Нажмите на фото, чтобы удалить его рамку из этой группы (само фото в галерее останется)'
              : 'Нажмите на лишнее фото — оно открепится и автоматически перенесётся в подходящую группу'}
          </span>
          <button
            type="button"
            onClick={() => {
              setDetachMode(false);
              setDeleteCropMode(false);
            }}
            className="h-9 px-4 rounded-full font-medium cursor-pointer hover:bg-[var(--accent-soft)] shrink-0"
          >
            Готово
          </button>
        </div>
      )}

      {/* Owner Frames ("Рамки") Grid inside a person cluster */}
      {activeCluster && isOwner && clusterViewMode === 'frames' ? (
        loadingDetections ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square rounded-[20px] animate-pulse"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              />
            ))}
          </div>
        ) : clusterDetections.length === 0 ? (
          <div
            className="rounded-2xl border py-12 text-center text-xs"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--muted)' }}
          >
            Рамок в этой группе не осталось
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
            {clusterDetections.map((det) => {
              const linkedPhoto = results.find((r) => r.photo.id === det.photoId)?.photo;
              const isCover = activeCluster.coverCropUrl === det.cropUrl;
              return (
                <div
                  key={det.id}
                  className="group relative aspect-square rounded-[20px] overflow-hidden border-2 transition-colors"
                  style={{
                    backgroundColor: 'var(--surface-2)',
                    borderColor: isCover ? 'var(--accent)' : 'var(--border)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (linkedPhoto) onOpenPhoto(linkedPhoto);
                    }}
                    title={det.photoTitle || 'Открыть фото'}
                    className="w-full h-full block cursor-pointer"
                  >
                    <img
                      src={portraitUrl(det.cropUrl)}
                      alt={det.photoTitle}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover block transition-transform duration-200 group-hover:scale-105"
                    />
                  </button>

                  {/* Top-left: Choose as display cover */}
                  <button
                    type="button"
                    disabled={busyAction || isCover}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleSetClusterCover(det.id);
                    }}
                    title={isCover ? 'Текущая обложка персонажа' : 'Сделать обложкой персонажа'}
                    aria-label={isCover ? 'Текущая обложка' : 'Сделать обложкой'}
                    className={`absolute top-1.5 left-1.5 w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                      isCover
                        ? 'opacity-100 cursor-default shadow-md'
                        : 'bg-black/70 text-white hover:bg-[var(--accent)] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer'
                    }`}
                    style={
                      isCover
                        ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                        : undefined
                    }
                  >
                    <Star className="w-4 h-4" fill={isCover ? 'currentColor' : 'none'} />
                  </button>

                  {isCover && (
                    <span
                      className="pointer-events-none absolute left-1.5 bottom-1.5 px-1.5 py-0.5 rounded-md text-xs font-medium bg-black/75 text-white backdrop-blur-sm"
                    >
                      обложка
                    </span>
                  )}

                  <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDetachPhoto(det.photoId);
                      }}
                      title="Открепить и подобрать другую группу"
                      aria-label="Открепить"
                      className="w-8 h-8 rounded-full bg-black/70 text-white hover:bg-[var(--accent)] flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Scissors className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteSingleDetection(det.id);
                      }}
                      title="Удалить эту рамку (фото останется)"
                      aria-label="Удалить рамку"
                      className="w-8 h-8 rounded-full bg-black/75 text-white hover:bg-red-600 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <>
          {(hasSearched || searching) && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {(!activeCluster || isOwner) && (
              <div className="flex items-center justify-between sm:justify-start gap-3">
                <h2 className={`font-brand text-[23px] md:text-[26px] ${searching ? 'animate-pulse' : ''}`}>
                  {searching && photosList.length === 0 ? 'Ищу…' : <><CountUp value={photosList.length} /> фото</>}
                </h2>
                {activeCluster && results.length > 0 && (
                  <ZipDownloadButton
                    originalUrl={api.getSubjectZipUrl(activeCluster.id, { quality: 'original', hidePrivate })}
                    webUrl={api.getSubjectZipUrl(activeCluster.id, { quality: 'web', hidePrivate })}
                    count={results.length}
                    onStartDownload={() => onToast('Архив собирается и начинает скачиваться…')}
                  />
                )}
              </div>
              )}
              {photosList.length > 1 && (
                <Segmented
                  label="Порядок снимков"
                  value={shownOrder}
                  onChange={(next) => {
                    if (next === 'random') setShuffleSeed((s) => s + 1);
                    setOrder(next);
                  }}
                  items={activeCluster ? ORDER_ITEMS.slice(1) : ORDER_ITEMS}
                />
              )}
            </div>
          )}

          {/* Search Results Grid */}
          {(hasSearched || searching) && (
            <div className="fs-results">
            <PhotoGrid
              key={shownOrder}
              photos={gridPhotos}
              loading={searching}
              isOwner={isOwner}
              canSelect={!detachMode && !deleteCropMode}
              showExifOverlay={showExifOverlay}
              groupMode={shownOrder === 'date' ? 'day' : 'flat'}
              selectedIds={selectedIds}
              selectionMode={detachMode || deleteCropMode ? false : selectionMode}
              onOpenPhoto={(photo) => {
                if (deleteCropMode && activeCluster && isOwner) {
                  void handleDeletePhotoCrop(photo.id);
                } else if (detachMode && activeCluster && isOwner) {
                  void handleDetachPhoto(photo.id);
                } else {
                  onOpenPhoto(photo);
                }
              }}
              onToggleSelect={onToggleSelect}
              onToggleSelectGroup={onToggleSelectGroup}
              onToggleFavorite={onToggleFavorite}
              onToggleLike={
                onToggleLike
                  ? (photo) => {
                      const nextLiked = !photo.likedByMe;
                      const nextCount = Math.max(0, photo.likesCount + (nextLiked ? 1 : -1));
                      setResults((prev) =>
                        prev.map((item) =>
                          item.photo.id === photo.id
                            ? { ...item, photo: { ...item.photo, likedByMe: nextLiked, likesCount: nextCount } }
                            : item
                        )
                      );
                      if (activeCluster) clusterViewCache.delete(activeCluster.id);
                      onToggleLike(photo);
                    }
                  : undefined
              }
              emptyTitle="Ничего не найдено"
              emptySubtitle=""
            />
            {photosList.length > gridPhotos.length && (
              <div className="flex justify-center pt-6">
                <button
                  type="button"
                  onClick={() => {
                    resultLimits.set(limitKey, resultLimit + RESULTS_STEP);
                    bumpLimit((n) => n + 1);
                  }}
                  className={`fs-press ${pill} !h-14 !px-6 !text-base`}
                  style={tonal}
                >
                  Показать ещё
                </button>
              </div>
            )}
            </div>
          )}
        </>
      )}

      {/* Guest Modal: Suggest Name & Profile Link for a Person */}
      {suggestModalOpen && activeCluster && !isOwner && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-label="Предложить имя персонажа"
          onClick={() => !submittingSuggest && setSuggestModalOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSubmitSuggestion(e)}
            onClick={(e) => e.stopPropagation()}
            className="fyr-rise w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] p-6 space-y-4 shadow-2xl pb-safe-5"
            style={{ backgroundColor: 'var(--md-surface-container-high)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {activeCluster.coverCropUrl && (
                  <img
                    src={activeCluster.coverCropUrl}
                    alt=""
                    className="w-9 h-9 rounded-xl object-cover border shrink-0"
                    style={{ borderColor: 'var(--border)' }}
                  />
                )}
                <div className="min-w-0">
                  <h2 className="font-brand text-[17px] truncate" style={{ color: 'var(--text)' }}>
                    Предложить имя и ссылку
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--muted)' }}>
                    Появится на сайте после проверки владельцем
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingSuggest}
                onClick={() => setSuggestModalOpen(false)}
                aria-label="Закрыть"
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Имя персонажа / ник
                </span>
                <input
                  type="text"
                  autoFocus
                  disabled={submittingSuggest}
                  value={suggestName}
                  onChange={(e) => setSuggestName(e.target.value)}
                  placeholder="Например: Фыр Фыр"
                  className="w-full h-12 px-4 rounded-2xl border text-sm focus:outline-none focus:border-[var(--md-primary)]!"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Ссылка на профиль
                </span>
                <input
                  type="text"
                  disabled={submittingSuggest}
                  value={suggestLink}
                  onChange={(e) => setSuggestLink(e.target.value)}
                  placeholder="@username, t.me/... или https://..."
                  className="w-full h-12 px-4 rounded-2xl border text-sm focus:outline-none focus:border-[var(--md-primary)]!"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Комментарий (необязательно)
                </span>
                <input
                  type="text"
                  disabled={submittingSuggest}
                  value={suggestNote}
                  onChange={(e) => setSuggestNote(e.target.value)}
                  placeholder="Если нужно что-то уточнить"
                  className="w-full h-12 px-4 rounded-2xl border text-sm focus:outline-none focus:border-[var(--md-primary)]!"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submittingSuggest}
                onClick={() => setSuggestModalOpen(false)}
                className="h-10 px-5 rounded-full text-sm font-medium cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={submittingSuggest || (!suggestName.trim() && !suggestLink.trim())}
                className="h-10 px-5 rounded-full text-sm font-medium cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {submittingSuggest ? 'Отправляю...' : 'Отправить на проверку'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Guest Modal: Report Face Detection / Merge Error */}
      {reportModalOpen && activeCluster && !isOwner && (() => {
        const searchLower = reportTargetSearch.trim().toLowerCase();
        const otherGroups = subjects.filter((s) => {
          if (s.id === activeCluster.id) return false;
          if (!searchLower) return true;
          return (
            (s.name || 'без имени').toLowerCase().includes(searchLower) ||
            (s.link || '').toLowerCase().includes(searchLower)
          );
        });
        const selectedTarget = reportTargetClusterId
          ? subjects.find((s) => s.id === reportTargetClusterId) || null
          : null;

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50"
            role="dialog"
            aria-modal="true"
            aria-label="Сообщить об ошибке распознавания"
            onClick={() => !submittingReport && setReportModalOpen(false)}
          >
            <form
              onSubmit={(e) => void handleSubmitReport(e)}
              onClick={(e) => e.stopPropagation()}
              className="fyr-rise w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] shadow-2xl overflow-hidden pb-safe"
              style={{ backgroundColor: 'var(--md-surface-container-high)' }}
            >
              <div
                className="px-5 py-4 border-b flex items-center justify-between gap-2 shrink-0"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {activeCluster.coverCropUrl && (
                    <img
                      src={activeCluster.coverCropUrl}
                      alt=""
                      className="w-9 h-9 rounded-xl object-cover border shrink-0"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  )}
                  <div className="min-w-0">
                    <h2 className="font-brand text-[17px] truncate" style={{ color: 'var(--text)' }}>
                      Сообщить об ошибке
                    </h2>
                    <p className="text-xs truncate" style={{ color: 'var(--muted)' }}>
                      Группа: {activeCluster.name || 'без имени'} · {results.length} фото
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submittingReport}
                  onClick={() => setReportModalOpen(false)}
                  aria-label="Закрыть"
                  className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                  style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="space-y-2">
                  <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Что именно не так?
                  </div>
                  {(['wrong_merge', 'duplicate_group', 'bad_detection'] as SubjectReportKind[]).map((k) => {
                    const active = reportKind === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setReportKind(k)}
                        className="w-full text-left rounded-2xl p-3 transition-colors cursor-pointer flex items-start gap-2.5"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface-2)',
                          borderColor: active ? 'var(--accent-border)' : 'var(--border)',
                        }}
                      >
                        <span
                          className="mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0"
                          style={{
                            borderColor: active ? 'var(--accent)' : 'var(--border-strong)',
                          }}
                        >
                          {active && (
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium" style={{ color: 'var(--text)' }}>
                            {REPORT_KIND_META[k].label}
                          </span>
                          <span className="block text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                            {REPORT_KIND_META[k].desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {reportKind !== 'duplicate_group' && results.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Отметьте проблемные фото (необязательно)
                      </span>
                      {reportPhotoIds.size > 0 && (
                        <span className=" text-xs" style={{ color: 'var(--accent)' }}>
                          Выбрано: {reportPhotoIds.size}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 max-h-40 overflow-y-auto p-1 rounded-xl border" style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                      {results.slice(0, 60).map(({ photo }) => {
                        const picked = reportPhotoIds.has(photo.id);
                        return (
                          <button
                            key={photo.id}
                            type="button"
                            onClick={() => {
                              setReportPhotoIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(photo.id)) next.delete(photo.id);
                                else next.add(photo.id);
                                return next;
                              });
                            }}
                            className="relative aspect-square rounded-lg overflow-hidden border-2 cursor-pointer"
                            style={{
                              borderColor: picked ? 'var(--accent)' : 'transparent',
                            }}
                          >
                            <img src={photo.thumbUrl} alt="" loading="lazy" className="w-full h-full object-cover block" />
                            {picked && (
                              <span
                                className="absolute top-1 right-1 w-4 h-4 rounded-full flex items-center justify-center"
                                style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                              >
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {reportKind === 'duplicate_group' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Выберите дублирующую группу (необязательно)
                      </span>
                      {selectedTarget && (
                        <button
                          type="button"
                          onClick={() => setReportTargetClusterId('')}
                          className="text-xs underline cursor-pointer"
                          style={{ color: 'var(--muted)' }}
                        >
                          Сбросить
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={reportTargetSearch}
                      onChange={(e) => setReportTargetSearch(e.target.value)}
                      placeholder="Поиск группы по имени…"
                      className="w-full h-12 px-4 rounded-2xl border text-sm focus:outline-none focus:border-[var(--md-primary)]!"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <div
                      className="max-h-40 overflow-y-auto rounded-xl border p-1.5 space-y-1"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    >
                      {otherGroups.slice(0, 60).map((s) => {
                        const picked = reportTargetClusterId === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setReportTargetClusterId(picked ? '' : s.id)}
                            className="w-full flex items-center gap-2 p-1.5 rounded-lg text-left text-xs cursor-pointer border"
                            style={{
                              backgroundColor: picked ? 'var(--accent-soft)' : 'transparent',
                              borderColor: picked ? 'var(--accent-border)' : 'transparent',
                              color: 'var(--text)',
                            }}
                          >
                            <img src={s.coverCropUrl} alt="" className="w-7 h-7 rounded-lg object-cover shrink-0" />
                            <span className="truncate flex-1">{s.name || 'без имени'}</span>
                            <span className="text-xs shrink-0" style={{ color: 'var(--muted)' }}>
                              {s.photoCount}
                            </span>
                          </button>
                        );
                      })}
                      {otherGroups.length === 0 && (
                        <div className="text-center py-4 text-xs" style={{ color: 'var(--muted)' }}>
                          Групп не найдено
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Комментарий (необязательно)
                  </span>
                  <textarea
                    rows={2}
                    disabled={submittingReport}
                    value={reportNote}
                    onChange={(e) => setReportNote(e.target.value)}
                    placeholder="Опишите проблему, если нужно уточнить детали"
                    className="w-full h-12 px-4 rounded-2xl border text-sm focus:outline-none focus:border-[var(--md-primary)]! resize-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                </label>
              </div>

              <div
                className="px-5 py-3.5 border-t flex items-center justify-end gap-2 shrink-0"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
              >
                <button
                  type="button"
                  disabled={submittingReport}
                  onClick={() => setReportModalOpen(false)}
                  className="h-10 px-5 rounded-full text-sm font-medium cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={submittingReport}
                  className="h-10 px-5 rounded-full text-sm font-medium cursor-pointer disabled:opacity-45"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  {submittingReport ? 'Отправляю...' : 'Отправить репорт'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Owner Modal: Compare & Merge Groups (Similar + All Groups + Side-by-side Crop Comparison) */}
      {merging && isOwner && activeCluster && (() => {
        const simMap = new Map<string, number>();
        for (const c of mergeCandidates) {
          if (typeof c.similarity === 'number') simMap.set(c.id, c.similarity);
        }
        const searchLower = mergeSearch.trim().toLowerCase();
        // When user types a search query, search across ALL groups so any group can be found immediately
        const baseList: Array<SubjectCluster & { similarity?: number }> =
          mergeTab === 'similar' && !searchLower
            ? mergeCandidates
            : subjects
                .filter((s) => s.id !== activeCluster.id)
                .map((s) => ({ ...s, similarity: simMap.get(s.id) }));

        const filteredList = baseList.filter((s) => {
          if (mergeCategoryFilter !== 'all' && (s.category || 'person') !== mergeCategoryFilter) return false;
          if (!searchLower) return true;
          return (
            (s.name || 'без имени').toLowerCase().includes(searchLower) ||
            (s.link || '').toLowerCase().includes(searchLower)
          );
        });

        const allKnownById = new Map<string, SubjectCluster & { similarity?: number }>();
        for (const s of subjects) allKnownById.set(s.id, { ...s, similarity: simMap.get(s.id) });
        for (const s of mergeCandidates) allKnownById.set(s.id, s);

        const compareCandidate =
          (compareCandidateId ? allKnownById.get(compareCandidateId) : null) || filteredList[0] || null;
        const activeCrops = previewDetectionsMap[activeCluster.id] || [];
        const compareCrops = compareCandidate ? previewDetectionsMap[compareCandidate.id] || [] : [];
        const loadingActiveCrops = loadingPreviewIds.has(activeCluster.id);
        const loadingCompareCrops = compareCandidate ? loadingPreviewIds.has(compareCandidate.id) : false;

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50"
            role="dialog"
            aria-modal="true"
            aria-label="Сравнение и объединение групп"
            onClick={() => !busyAction && setMerging(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="fyr-rise w-full sm:max-w-4xl max-h-[92vh] rounded-t-[28px] sm:rounded-[28px] shadow-2xl flex flex-col overflow-hidden pb-safe"
              style={{ backgroundColor: 'var(--md-surface-container-high)' }}
            >
              {/* Modal Header */}
              <div
                className="px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Columns2 className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} />
                  <h2 className="font-brand text-[17px] truncate" style={{ color: 'var(--text)' }}>
                    Сравнение и объединение групп
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setMerging(false)}
                  aria-label="Закрыть"
                  className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                  style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Side-by-Side Comparison Deck */}
              <div
                className="p-3 sm:p-4 border-b grid grid-cols-1 md:grid-cols-2 gap-3 shrink-0"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
              >
                {/* Left: Active Group */}
                <div
                  className="rounded-2xl p-3 space-y-2.5"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                        Текущая группа
                      </div>
                      <div className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                        {activeCluster.name || 'Без имени'}
                      </div>
                    </div>
                    <span className="text-xs shrink-0" style={{ color: 'var(--muted)' }}>
                      {activeCluster.photoCount || results.length} фото
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {activeCrops.length > 0 ? (
                      activeCrops.slice(0, 6).map((det) => (
                        <div
                          key={det.id}
                          className="aspect-square rounded-lg overflow-hidden border"
                          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
                        >
                          <img src={det.cropUrl} alt="" className="w-full h-full object-cover block" />
                        </div>
                      ))
                    ) : loadingActiveCrops ? (
                      <div className="col-span-6 h-14 flex items-center justify-center">
                        <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--muted)' }} />
                      </div>
                    ) : (
                      <div
                        className="aspect-square rounded-lg overflow-hidden border"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <img src={activeCluster.coverCropUrl} alt="" className="w-full h-full object-cover block" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Inspected Candidate Group */}
                <div
                  className="rounded-2xl p-3 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor:
                      compareCandidate && selectedMergeIds.has(compareCandidate.id)
                        ? 'var(--accent)'
                        : 'var(--border)',
                  }}
                >
                  {compareCandidate ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                              Сравнение
                            </span>
                            {typeof compareCandidate.similarity === 'number' && compareCandidate.similarity > 0.15 && (
                              <span
                                className="text-xs px-1.5 py-0.5 rounded"
                                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                              >
                                {Math.round(compareCandidate.similarity * 100)}%
                              </span>
                            )}
                            <span className="text-xs" style={{ color: 'var(--muted)' }}>
                              {compareCandidate.photoCount} фото
                            </span>
                          </div>
                          <div className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                            {compareCandidate.name || 'Без имени'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleDropdownMergeId(compareCandidate.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer shrink-0 transition-colors"
                          style={
                            selectedMergeIds.has(compareCandidate.id)
                              ? {
                                  backgroundColor: 'var(--accent)',
                                  borderColor: 'var(--accent)',
                                  color: 'var(--accent-fg)',
                                }
                              : {
                                  backgroundColor: 'var(--surface-2)',
                                  borderColor: 'var(--border-strong)',
                                  color: 'var(--text)',
                                }
                          }
                        >
                          {selectedMergeIds.has(compareCandidate.id) && <Check className="w-4 h-4 stroke-[3]" />}
                          <span>{selectedMergeIds.has(compareCandidate.id) ? 'Выбрано' : 'Выбрать'}</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-6 gap-1.5">
                        {compareCrops.length > 0 ? (
                          compareCrops.slice(0, 6).map((det) => (
                            <div
                              key={det.id}
                              className="aspect-square rounded-lg overflow-hidden border"
                              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface-2)' }}
                            >
                              <img src={det.cropUrl} alt="" className="w-full h-full object-cover block" />
                            </div>
                          ))
                        ) : loadingCompareCrops ? (
                          <div className="col-span-6 h-14 flex items-center justify-center">
                            <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--muted)' }} />
                          </div>
                        ) : (
                          <div
                            className="aspect-square rounded-lg overflow-hidden border"
                            style={{ borderColor: 'var(--border)' }}
                          >
                            <img src={compareCandidate.coverCropUrl} alt="" className="w-full h-full object-cover block" />
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="h-full min-h-[84px] flex items-center justify-center text-xs" style={{ color: 'var(--muted)' }}>
                      Выберите группу из списка ниже для сравнения
                    </div>
                  )}
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div
                className="px-4 py-2.5 border-b flex flex-wrap items-center gap-2 shrink-0"
                style={{ borderColor: 'var(--border)' }}
              >
                <div
                  className="inline-flex items-center h-10 p-1 rounded-full text-sm shrink-0"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <button
                    type="button"
                    onClick={() => setMergeTab('similar')}
                    className="h-full inline-flex items-center px-3 rounded-full cursor-pointer transition-colors"
                    style={
                      mergeTab === 'similar'
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    Похожие{loadingSimilar ? '…' : ` (${mergeCandidates.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMergeTab('all')}
                    className="h-full inline-flex items-center px-3 rounded-full cursor-pointer transition-colors"
                    style={
                      mergeTab === 'all'
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    Все группы ({Math.max(0, subjects.length - 1)})
                  </button>
                </div>

                <div
                  className="inline-flex items-center h-10 p-1 rounded-full text-sm shrink-0"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  {(
                    [
                      { id: 'all', label: 'Все' },
                      { id: 'person', label: 'Люди' },
                      { id: 'animal', label: 'Животные' },
                      { id: 'other', label: 'Другое' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setMergeCategoryFilter(c.id)}
                      className="h-full inline-flex items-center px-2.5 rounded-full cursor-pointer transition-colors"
                      style={
                        mergeCategoryFilter === c.id
                          ? { backgroundColor: 'var(--surface)', color: 'var(--text)', fontWeight: 500 }
                          : { color: 'var(--muted)' }
                      }
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1 min-w-[160px]">
                  <Search
                    className="w-5 h-5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--muted)' }}
                  />
                  <input
                    type="text"
                    value={mergeSearch}
                    onChange={(e) => setMergeSearch(e.target.value)}
                    placeholder="Поиск среди всех групп…"
                    className="w-full pl-8 pr-7 py-1.5 rounded-2xl border text-sm focus:outline-none"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  />
                  {mergeSearch && (
                    <button
                      type="button"
                      onClick={() => setMergeSearch('')}
                      aria-label="Очистить поиск"
                      className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Candidate Grid / List */}
              <div className="flex-1 overflow-y-auto p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 content-start">
                {filteredList.map((s) => {
                  const checked = selectedMergeIds.has(s.id);
                  const inspecting = compareCandidate?.id === s.id;
                  const cat = s.category || 'person';
                  return (
                    <div
                      key={s.id}
                      onClick={() => {
                        setCompareCandidateId(s.id);
                        ensurePreviewDetections(s.id);
                      }}
                      className="flex items-center gap-2 p-2 rounded-xl border cursor-pointer transition-colors"
                      style={{
                        backgroundColor: checked
                          ? 'var(--accent-soft)'
                          : inspecting
                            ? 'var(--surface-hover)'
                            : 'var(--surface-2)',
                        borderColor: checked
                          ? 'var(--accent)'
                          : inspecting
                            ? 'var(--accent-border)'
                            : 'var(--border)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleDropdownMergeId(s.id);
                          setCompareCandidateId(s.id);
                          ensurePreviewDetections(s.id);
                        }}
                        aria-label={checked ? 'Снять выбор' : 'Выбрать для объединения'}
                        className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer"
                        style={
                          checked
                            ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' }
                            : { borderColor: 'var(--border-strong)', backgroundColor: 'var(--surface)' }
                        }
                      >
                        {checked && <Check className="w-5 h-5 stroke-[3]" />}
                      </button>

                      <img
                        src={s.coverCropUrl}
                        alt=""
                        loading="lazy"
                        className="w-10 h-10 rounded-lg object-cover shrink-0 border"
                        style={{ borderColor: 'var(--border)' }}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate" style={{ color: 'var(--text)' }}>
                          {s.name || 'Без имени'}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--muted)' }}>
                          <span className="">{s.photoCount} фото</span>
                          {cat !== 'person' && (
                            <span
                              className="px-1.5 py-0.5 rounded"
                              style={{ backgroundColor: 'var(--surface)', color: 'var(--text-2)' }}
                            >
                              {SUBJECT_CATEGORY_LABELS[cat].short}
                            </span>
                          )}
                          {typeof s.similarity === 'number' && s.similarity > 0.15 && (
                            <span
                              className=" px-1 rounded"
                              style={{ backgroundColor: 'var(--surface)', color: 'var(--accent)' }}
                            >
                              {Math.round(s.similarity * 100)}%
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {filteredList.length === 0 && (
                  <div className="col-span-full py-10 text-center text-xs" style={{ color: 'var(--muted)' }}>
                    Подходящих групп не найдено
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div
                className="px-4 py-3 border-t flex flex-wrap items-center justify-between gap-2 shrink-0"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
              >
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-2)' }}>
                    Выбрано: {selectedMergeIds.size}
                  </span>
                  {selectedMergeIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedMergeIds(new Set())}
                      className="text-xs underline cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      Сбросить
                    </button>
                  )}
                  <span className="hidden sm:inline text-xs" style={{ color: 'var(--muted)' }}>
                    · после объединения откроется следующая группа
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => setMerging(false)}
                    className="h-9 px-4 rounded-full text-sm font-medium cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    disabled={busyAction || selectedMergeIds.size === 0}
                    onClick={() => void handleMergeSelectedFromDropdown()}
                    className="h-9 px-4 rounded-full text-sm font-medium cursor-pointer disabled:opacity-40"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    Объединить{selectedMergeIds.size > 0 ? ` (${selectedMergeIds.size + 1})` : ''}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Owner Modal: Custom ONNX Models (YOLO11 / Re-ID) */}
      {modelsModalOpen && isOwner && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-label="Локальные ONNX-модели"
          onClick={() => setModelsModalOpen(false)}
        >
          <div
            className="fyr-rise w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] p-6 space-y-4 shadow-2xl pb-safe-5"
            style={{ backgroundColor: 'var(--md-surface-container-high)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Cpu className="w-5 h-5 shrink-0" style={{ color: 'var(--md-primary)' }} />
                <h2 className="font-brand text-[19px] truncate" style={{ color: 'var(--text)' }}>
                  Локальные ONNX-модели
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModelsModalOpen(false)}
                aria-label="Закрыть"
                className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {(modelsStatus?.slots || []).map((s) => {
                const title =
                  s.slot === 'yolo'
                    ? 'Детектор голов (YOLO11)'
                    : s.slot === 'reid_adapter'
                      ? 'Re-ID адаптер (1280d)'
                      : 'MegaDescriptor Re-ID';
                const isBusy = uploadingSlot === s.slot;
                return (
                  <div
                    key={s.slot}
                    className="rounded-2xl p-3 flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: s.active ? 'var(--accent-border)' : 'var(--border)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                        {title}
                      </div>
                      <div className="text-xs truncate" style={{ color: s.active ? 'var(--accent)' : 'var(--muted)' }}>
                        {s.engineLabel}
                        {s.sizeMB ? ` · ${s.sizeMB} МБ` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={Boolean(uploadingSlot)}
                        onClick={() => {
                          pendingModelSlotRef.current = s.slot;
                          modelFileInputRef.current?.click();
                        }}
                        className="inline-flex items-center gap-1 h-9 px-4 rounded-full text-sm font-medium border cursor-pointer"
                        style={{
                          backgroundColor: 'var(--surface)',
                          borderColor: 'var(--border)',
                          color: 'var(--text)',
                        }}
                      >
                        {isBusy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
                        <span>
                          {isBusy && modelUploadPct !== null
                            ? modelUploadPct < 100
                              ? `${modelUploadPct}%`
                              : 'Проверка...'
                            : '.onnx'}
                        </span>
                      </button>
                      {s.active && (
                        <button
                          type="button"
                          disabled={Boolean(uploadingSlot)}
                          onClick={() => void handleRemoveModel(s.slot)}
                          title="Сбросить на встроенную модель"
                          aria-label="Сбросить"
                          className="w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
                          style={{
                            backgroundColor: 'var(--surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--muted)',
                          }}
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
              <div className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--muted)' }}>
                <span>Подписанные персонажи сохраняются автоматически</span>
                <span className="font-mono">data/models/custom/</span>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModelsModalOpen(false);
                    void handleTriggerReindex('reid');
                  }}
                  className="h-9 px-3.5 rounded-full text-xs font-medium cursor-pointer border transition-colors hover:bg-[var(--surface-hover)]"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                  title="Пересчитать только векторы кропов (если обновили только Re-ID)"
                >
                  Только Re-ID
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModelsModalOpen(false);
                    void handleTriggerReindex('subjects');
                  }}
                  className="h-9 px-4 rounded-full text-xs font-medium cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  title="Переиндексировать YOLO + Re-ID без пересчёта SigLIP (в 2-3 раза быстрее)"
                >
                  Персонажи (YOLO + Re-ID)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModelsModalOpen(false);
                    void handleTriggerReindex('full');
                  }}
                  className="h-9 px-3.5 rounded-full text-xs font-medium cursor-pointer border transition-colors hover:bg-[var(--surface-hover)]"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-secondary)',
                  }}
                  title="Переиндексировать всё заново, включая смысловой поиск SigLIP"
                >
                  Всё заново
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {recapModalOpen && (
        <Suspense
          fallback={
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/55"
              role="dialog"
              aria-modal="true"
              aria-label="Загрузка итогов года"
            >
              <div
                className="rounded-[28px] px-7 py-6 flex items-center gap-3 shadow-2xl"
                style={{ backgroundColor: 'var(--md-surface-container-high)', color: 'var(--text)' }}
              >
                <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--md-primary)' }} />
                <span className="text-sm font-medium">Загружаю итоги года…</span>
              </div>
            </div>
          }
        >
          <CharacterRecapModal
            initialClusterId={recapInitialClusterId}
            subjects={subjects}
            hidePrivate={hidePrivate}
            onClose={() => setRecapModalOpen(false)}
            onToast={onToast}
          />
        </Suspense>
      )}
    </div>
  );
}
