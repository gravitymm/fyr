import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Cpu,
  Eye,
  EyeOff,
  Flag,
  GitMerge,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  PawPrint,
  Pencil,
  PencilLine,
  RefreshCw,
  Scan,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api';
import { PhotoGrid } from './PhotoGrid';
import { useConfirm } from './ConfirmDialog';
import { ZipDownloadButton } from './ZipDownloadButton';
import { hasOpenModalDialog, isEditableTarget } from '../utils/keyboard';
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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const placesStripRef = useRef<HTMLDivElement>(null);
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

  // Keep parent App informed of current visible photos (for SelectionBar & Lightbox prev/next)
  useEffect(() => {
    onActivePhotosChange(results.map((r) => r.photo));
  }, [results, onActivePhotosChange]);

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
      await api.detachPhotoFromSubject(activeCluster.id, photoId);
      clusterViewCache.delete(activeCluster.id);
      setResults((prev) => prev.filter((r) => r.photo.id !== photoId));
      setClusterDetections((prev) => prev.filter((d) => d.photoId !== photoId));
      await loadSubjectsAndStatus();
      onToast('Фото откреплено от этого персонажа');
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

  async function handleTriggerReindex(full: boolean) {
    if (full) {
      const ok = await confirm({
        title: 'Переиндексировать все фото заново?',
        description: 'Нейросеть пересчитает поиск и сьюты в фоне. Сайт останется рабочим.',
        confirmLabel: 'Переиндексировать',
        danger: false,
      });
      if (!ok) return;
    }
    setBusyAction(true);
    try {
      const res = await api.triggerReindex(full);
      setStatus(res.status);
      onToast(res.queued > 0 ? `В очереди на индексацию: ${res.queued}` : 'Все фото уже проиндексированы');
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

  const photosList = results.map((r) => r.photo);
  const showSubjectsHome = !hasSearched && !activeCluster && !similarSourcePhoto && !queryImagePreview;
  const isIndexingNow = Boolean(status?.isIndexing || (status && status.pendingPhotos > 0 && status.totalPhotos > 0));

  const renderAiControls = () =>
    (isIndexingNow || isOwner) && status ? (
      <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--muted)' }}>
        {isIndexingNow ? (
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>
              {status.modelProgress || `Индексация: ${status.indexedPhotos} / ${status.totalPhotos}`}
            </span>
          </span>
        ) : (
          <span className="font-mono tabular-nums">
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
              className="w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void openModelsModal()}
              title="Свои ONNX-модели (YOLO11 / Re-ID)"
              aria-label="Свои ONNX-модели"
              className="w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <Cpu className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void handleTriggerReindex(status.pendingPhotos === 0)}
              title={status.pendingPhotos > 0 ? 'Доиндексировать новые фото' : 'Полная переиндексация'}
              aria-label="Индексация"
              className="w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    ) : null;

  return (
    <div className="w-full space-y-5 animate-fade-in">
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

      {/* Top Search Row: Clean Rounded Pill + Filters Toggle + Search-by-Photo */}
      <div
        className="space-y-3"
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
        <form
          onSubmit={(e) => {
            e.preventDefault();
            clearSpecialModes();
            void runTextSearch(query);
          }}
          className="flex items-center gap-2"
        >
          <div
            className="flex-1 flex items-center gap-2.5 h-11 px-4 rounded-full border transition-colors focus-within:border-[var(--accent-border)] min-w-0"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: draggingOver ? 'var(--accent)' : query ? 'var(--accent-border)' : 'var(--border-strong)',
              boxShadow: draggingOver ? '0 0 0 2px var(--accent-soft)' : undefined,
            }}
          >
            <Search
              className="w-4 h-4 shrink-0"
              style={{ color: query ? 'var(--accent)' : 'var(--muted)' }}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                if (activeCluster || similarSourcePhoto || queryImagePreview) {
                  clearSpecialModes();
                }
                setQuery(e.target.value);
              }}
              placeholder="поиск по фото, местам, камерам, сьютам..."
              className="w-full bg-transparent text-[13.5px] focus:outline-none min-w-0"
              style={{ color: 'var(--text)' }}
            />
            {(query || hasSearched) && (
              <button
                type="button"
                onClick={handleResetAll}
                aria-label="Сбросить поиск"
                className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
                style={{ color: 'var(--muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Toggleable Filters & AI Controls button */}
          {(() => {
            const activeFiltersCount = (albumId ? 1 : 0) + (camera ? 1 : 0) + (lens ? 1 : 0) + (mode !== 'auto' ? 1 : 0);
            return (
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                title="Фильтры и параметры ИИ-поиска"
                aria-label="Фильтры"
                aria-expanded={filtersOpen}
                className="relative h-11 w-11 sm:w-auto sm:px-3.5 rounded-full border inline-flex items-center justify-center gap-1.5 text-[13px] font-medium shrink-0 transition-colors cursor-pointer hover:border-[var(--accent-border)]"
                style={{
                  backgroundColor: filtersOpen || activeFiltersCount > 0 ? 'var(--accent-soft)' : 'var(--surface)',
                  borderColor: filtersOpen || activeFiltersCount > 0 ? 'var(--accent-border)' : 'var(--border-strong)',
                  color: filtersOpen || activeFiltersCount > 0 ? 'var(--accent)' : 'var(--text-2)',
                }}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span className="hidden md:inline">фильтры</span>
                {activeFiltersCount > 0 && (
                  <span
                    className="w-4 h-4 rounded-full text-[10px] font-mono flex items-center justify-center"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {activeFiltersCount}
                  </span>
                )}
              </button>
            );
          })()}

          {/* Search by Photo Outline Pill */}
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            title="Найти по фото (сьют или лицо)"
            aria-label="Найти по фото"
            className="h-11 px-3.5 sm:px-4 rounded-full border inline-flex items-center gap-2 text-[13px] font-medium shrink-0 transition-colors cursor-pointer hover:border-[var(--accent-border)]"
            style={{
              backgroundColor: queryImagePreview ? 'var(--accent-soft)' : 'var(--surface)',
              borderColor: queryImagePreview ? 'var(--accent-border)' : 'var(--border-strong)',
              color: queryImagePreview ? 'var(--accent)' : 'var(--text)',
            }}
          >
            <ImagePlus className="w-4 h-4" />
            <span className="hidden sm:inline">по фото</span>
          </button>
        </form>

        {/* Collapsible Filters Drawer (AI controls live on the "люди" row on home view) */}
        {(filtersOpen || (!showSubjectsHome && isIndexingNow)) && (
          <div
            className="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-2.5 animate-fade"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            {filtersOpen ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Search Mode Pills */}
                <div
                  className="inline-flex p-0.5 rounded-full border text-[11px]"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  role="group"
                  aria-label="Режим поиска"
                >
                  {(
                    [
                      { id: 'auto', label: 'Умный' },
                      { id: 'semantic', label: 'По смыслу' },
                      { id: 'text', label: 'По тексту' },
                    ] as const
                  ).map((m) => {
                    const active = mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMode(m.id)}
                        className="px-2.5 py-1 rounded-full transition-colors cursor-pointer"
                        style={
                          active
                            ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 500 }
                            : { color: 'var(--text-secondary)' }
                        }
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {albums.length > 0 && (
                  <select
                    value={albumId}
                    onChange={(e) => {
                      clearSpecialModes();
                      setAlbumId(e.target.value);
                    }}
                    aria-label="Фильтр по альбому"
                    className="px-3 py-1.5 rounded-full border text-xs cursor-pointer focus:outline-none"
                    style={{
                      backgroundColor: albumId ? 'var(--accent-soft)' : 'var(--surface-2)',
                      borderColor: albumId ? 'var(--accent-border)' : 'var(--border)',
                      color: albumId ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <option value="">Все альбомы</option>
                    {albums.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}

                {facets.cameras.length > 0 && (
                  <select
                    value={camera}
                    onChange={(e) => {
                      clearSpecialModes();
                      setCamera(e.target.value);
                    }}
                    aria-label="Фильтр по камере"
                    className="px-3 py-1.5 rounded-full border text-xs cursor-pointer focus:outline-none"
                    style={{
                      backgroundColor: camera ? 'var(--accent-soft)' : 'var(--surface-2)',
                      borderColor: camera ? 'var(--accent-border)' : 'var(--border)',
                      color: camera ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <option value="">Камера</option>
                    {facets.cameras.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}

                {facets.lenses.length > 0 && (
                  <select
                    value={lens}
                    onChange={(e) => {
                      clearSpecialModes();
                      setLens(e.target.value);
                    }}
                    aria-label="Фильтр по объективу"
                    className="px-3 py-1.5 rounded-full border text-xs cursor-pointer focus:outline-none max-w-[180px]"
                    style={{
                      backgroundColor: lens ? 'var(--accent-soft)' : 'var(--surface-2)',
                      borderColor: lens ? 'var(--accent-border)' : 'var(--border)',
                      color: lens ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <option value="">Объектив</option>
                    {facets.lenses.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div />
            )}

            {!showSubjectsHome && <div className="ml-auto">{renderAiControls()}</div>}
          </div>
        )}
      </div>

      {/* Active Visual Query Banner ("Поиск по фото") */}
      {queryImagePreview && (
        <div
          className="rounded-2xl border p-3 flex items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={queryImagePreview}
              alt=""
              className="w-12 h-12 rounded-xl object-cover border shrink-0"
              style={{ borderColor: 'var(--border)' }}
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--text)' }}>
                <Camera className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Поиск по фото</span>
              </div>
              <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                {searching ? 'Ищу совпадения по сьютам и кадрам...' : `${queryImageName || 'Загруженное фото'} · найдено: ${results.length}`}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetAll}
            aria-label="Закрыть поиск по фото"
            className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Similar Photo Banner */}
      {similarSourcePhoto && (
        <div
          className="rounded-2xl border p-3 flex items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={similarSourcePhoto.thumbUrl}
              alt={similarSourcePhoto.title}
              className="w-12 h-12 rounded-xl object-cover border shrink-0 cursor-pointer"
              style={{ borderColor: 'var(--border)' }}
              onClick={() => onOpenPhoto(similarSourcePhoto)}
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--text)' }}>
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Похожие на «{similarSourcePhoto.title}»</span>
              </div>
              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                {searching ? 'Подбираю похожие кадры...' : `Найдено: ${results.length}`}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetAll}
            aria-label="Сбросить"
            className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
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
          <div className="space-y-3">
            <div
              className="rounded-2xl border p-2.5 sm:p-3.5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
            >
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={handleResetAll}
                  title="Назад ко всем группам"
                  aria-label="Назад ко всем персонажам"
                  className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                {navClusterList.length > 1 && activeClusterNavIndex >= 0 && (
                  <div
                    className="inline-flex items-center rounded-xl border shrink-0 overflow-hidden"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    role="group"
                    aria-label="Переход между группами"
                  >
                    <button
                      type="button"
                      disabled={!prevNavCluster || busyAction}
                      onClick={() => prevNavCluster && void openCluster(prevNavCluster, false)}
                      title={
                        prevNavCluster
                          ? `Предыдущая группа: ${prevNavCluster.name || 'без имени'} ([)`
                          : 'Первая группа'
                      }
                      aria-label="Предыдущая группа"
                      className="w-7 h-8 flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-default hover:bg-[var(--surface-hover)] transition-colors"
                      style={{ color: 'var(--text)' }}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span
                      className="hidden sm:inline-block px-1.5 text-[11px] font-mono tabular-nums select-none"
                      style={{ color: 'var(--muted)' }}
                    >
                      {activeClusterNavIndex + 1}/{navClusterList.length}
                    </span>
                    <button
                      type="button"
                      disabled={!nextNavCluster || busyAction}
                      onClick={() => nextNavCluster && void openCluster(nextNavCluster, false)}
                      title={
                        nextNavCluster
                          ? `Следующая группа: ${nextNavCluster.name || 'без имени'} (])`
                          : 'Последняя группа'
                      }
                      aria-label="Следующая группа"
                      className="w-7 h-8 flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-default hover:bg-[var(--surface-hover)] transition-colors"
                      style={{ color: 'var(--text)' }}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {activeCluster.coverCropUrl &&
                  (isOwner ? (
                    <button
                      type="button"
                      onClick={() => {
                        setClusterViewMode('frames');
                        setDeleteCropMode(false);
                        setDetachMode(false);
                      }}
                      title="Выбрать другую рамку для обложки"
                      className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl overflow-hidden border shrink-0 cursor-pointer transition-opacity hover:opacity-85"
                      style={{ borderColor: 'var(--accent-border)' }}
                    >
                      <img
                        src={activeCluster.coverCropUrl}
                        alt={activeCluster.name || 'Персонаж'}
                        className="w-full h-full object-cover block"
                      />
                    </button>
                  ) : (
                    <img
                      src={activeCluster.coverCropUrl}
                      alt={activeCluster.name || 'Персонаж'}
                      className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl object-cover border shrink-0"
                      style={{ borderColor: 'var(--accent-border)' }}
                    />
                  ))}

                {renaming ? (
                  <form onSubmit={(e) => void handleSaveClusterName(e)} className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      placeholder="Имя персонажа"
                      className="px-2.5 py-1.5 rounded-xl border text-xs focus:outline-none w-44 sm:w-48"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--accent-border)', color: 'var(--text)' }}
                    />
                    <input
                      type="text"
                      value={linkDraft}
                      onChange={(e) => setLinkDraft(e.target.value)}
                      placeholder="Ссылка (@ник или https://...)"
                      className="px-2.5 py-1.5 rounded-xl border text-xs focus:outline-none w-48 sm:w-56"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <button
                      type="submit"
                      disabled={busyAction}
                      aria-label="Сохранить"
                      className="w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenaming(false)}
                      aria-label="Отмена"
                      className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer shrink-0"
                      style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </form>
                ) : (
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                      <div className="text-sm font-semibold truncate max-w-full" style={{ color: 'var(--text)' }}>
                        {activeCluster.name || 'Без имени'}
                      </div>
                      {profileHref ? (
                        <a
                          href={profileHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium transition-colors hover:border-[var(--accent-border)] max-w-full sm:max-w-[200px]"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent-border)',
                            color: 'var(--accent)',
                          }}
                        >
                          <Link2 className="w-3 h-3 shrink-0" />
                          <span className="truncate">{formatLinkLabel(activeCluster.link)}</span>
                          <ArrowUpRight className="w-3 h-3 shrink-0" />
                        </a>
                      ) : activeCluster.link ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] max-w-full sm:max-w-[200px] truncate"
                          style={{
                            backgroundColor: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-2)',
                          }}
                        >
                          <Link2 className="w-3 h-3 shrink-0" />
                          <span className="truncate">{activeCluster.link}</span>
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs font-mono" style={{ color: 'var(--muted)' }}>
                      {results.length} фото
                    </div>
                  </div>
                )}
              </div>

              {!isOwner && (() => {
                const canSuggest = !activeCluster.name?.trim() || !activeCluster.link?.trim();
                const suggestLabel = !activeCluster.name?.trim() ? 'Предложить имя' : 'Добавить ссылку';
                return (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {results.length > 0 && (
                      <ZipDownloadButton
                        originalUrl={api.getSubjectZipUrl(activeCluster.id, { quality: 'original', hidePrivate })}
                        webUrl={api.getSubjectZipUrl(activeCluster.id, { quality: 'web', hidePrivate })}
                        count={results.length}
                        variant="icon"
                        onStartDownload={() => onToast('Архив собирается и начинает скачиваться…')}
                      />
                    )}
                    {canSuggest && (
                      <button
                        type="button"
                        onClick={openSuggestModal}
                        title={suggestLabel}
                        aria-label={suggestLabel}
                        className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer transition-colors hover:border-[var(--accent-border)] shrink-0"
                        style={{
                          backgroundColor: !activeCluster.name?.trim() ? 'var(--accent-soft)' : 'var(--surface-2)',
                          borderColor: !activeCluster.name?.trim() ? 'var(--accent-border)' : 'var(--border)',
                          color: !activeCluster.name?.trim() ? 'var(--accent)' : 'var(--text)',
                        }}
                      >
                        <PencilLine className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openReportModal}
                      title="Сообщить об ошибке распознавания или объединения"
                      aria-label="Сообщить об ошибке"
                      className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer transition-colors hover:border-[var(--private-border)] hover:text-[var(--private-text)] shrink-0"
                      style={{
                        backgroundColor: 'var(--surface-2)',
                        borderColor: 'var(--border)',
                        color: 'var(--muted)',
                      }}
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })()}

              {isOwner && !renaming && (
                <div className="flex items-center gap-1.5 flex-wrap relative">
                  {results.length > 0 && (
                    <ZipDownloadButton
                      originalUrl={api.getSubjectZipUrl(activeCluster.id, { quality: 'original', hidePrivate })}
                      webUrl={api.getSubjectZipUrl(activeCluster.id, { quality: 'web', hidePrivate })}
                      count={results.length}
                      label="Скачать ZIP"
                      variant="icon"
                      onStartDownload={() => onToast('Архив собирается и начинает скачиваться…')}
                    />
                  )}
                  {/* Category Switcher (Люди / Животные / Другое) */}
                  <div
                    className="inline-flex p-0.5 rounded-full border text-xs mr-1"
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
                          className="px-2.5 py-1 rounded-full cursor-pointer transition-colors"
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
                    className="inline-flex p-0.5 rounded-full border text-xs mr-1"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    role="group"
                    aria-label="Режим просмотра персонажа"
                  >
                    <button
                      type="button"
                      onClick={() => setClusterViewMode('photos')}
                      className="px-2.5 py-1 rounded-full cursor-pointer transition-colors"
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
                      className="px-2.5 py-1 rounded-full cursor-pointer transition-colors"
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
                    className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                    style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                  >
                    <Pencil className="w-3.5 h-3.5" />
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
                className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: merging ? 'var(--accent-soft)' : 'var(--surface-2)',
                  borderColor: merging ? 'var(--accent-border)' : 'var(--border)',
                  color: merging ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                <GitMerge className="w-3.5 h-3.5" />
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
                    className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                    style={{
                      backgroundColor: detachMode ? 'var(--accent-soft)' : 'var(--surface-2)',
                      borderColor: detachMode ? 'var(--accent-border)' : 'var(--border)',
                      color: detachMode ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    <Scissors className="w-3.5 h-3.5" />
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
                    className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                    style={{
                      backgroundColor: deleteCropMode ? 'var(--private-bg)' : 'var(--surface-2)',
                      borderColor: deleteCropMode ? 'var(--private-border)' : 'var(--border)',
                      color: deleteCropMode ? 'var(--private-text)' : 'var(--text-secondary)',
                    }}
                  >
                    <Scan className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => void handleToggleHideCluster()}
                title={activeCluster.isHidden ? 'Показать в списке' : 'Скрыть из списка'}
                aria-label={activeCluster.isHidden ? 'Показать' : 'Скрыть'}
                className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: activeCluster.isHidden ? 'var(--private-bg)' : 'var(--surface-2)',
                  borderColor: activeCluster.isHidden ? 'var(--private-border)' : 'var(--border)',
                  color: activeCluster.isHidden ? 'var(--private-text)' : 'var(--text-secondary)',
                }}
              >
                {activeCluster.isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleDeleteCluster(activeCluster)}
                    title="Удалить все рамки этой группы (фото останутся)"
                    aria-label="Удалить все рамки группы"
                    className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: 'var(--border)',
                      color: 'var(--private-text)',
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Pending guest suggestions for this specific person (owner) */}
            {activeSuggestions.length > 0 && (
              <div
                className="rounded-2xl border p-3.5 space-y-2.5"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text)' }}>
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                  <span>Предложения от гостей</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-mono"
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
                        className="rounded-xl border p-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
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
                                <ArrowUpRight className="w-3 h-3" />
                              </a>
                            ) : sug.suggestedLink ? (
                              <span style={{ color: 'var(--text-2)' }}>{sug.suggestedLink}</span>
                            ) : null}
                          </div>
                          {sug.note && (
                            <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                              {sug.note}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleApproveSuggestion(sug)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Принять</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleRejectSuggestion(sug)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs cursor-pointer"
                            style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                          >
                            <X className="w-3.5 h-3.5" />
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
                className="rounded-2xl border p-3.5 space-y-2.5"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--private-border)' }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text)' }}>
                  <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--private-text)' }} />
                  <span>Репорты об ошибках по этой группе</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-mono"
                    style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                  >
                    {activeReports.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {activeReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-xl border p-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                      style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    >
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                            style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                          >
                            {REPORT_KIND_META[rep.kind].short}
                          </span>
                          {rep.targetClusterId && (
                            <span className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-2)' }}>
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
                          <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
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
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                          >
                            <GitMerge className="w-3.5 h-3.5" />
                            <span>Объединить</span>
                          </button>
                        )}
                        {rep.photoIds.length > 0 && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleResolveReport(rep, 'detach')}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                          >
                            <Scissors className="w-3.5 h-3.5" />
                            <span>Открепить ({rep.photoIds.length})</span>
                          </button>
                        )}
                        {rep.kind === 'bad_detection' && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleResolveReport(rep, 'hide')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border cursor-pointer"
                            style={{ borderColor: 'var(--border-strong)', color: 'var(--text)' }}
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Скрыть</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleResolveReport(rep, 'resolve')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs cursor-pointer"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Решено</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleResolveReport(rep, 'dismiss')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs cursor-pointer"
                          style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                        >
                          <X className="w-3.5 h-3.5" />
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
        const otherSubjects = subjects.filter((s) => s.category === 'other');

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
          visiblePersonSubjects.length + animalSubjects.length + otherSubjects.length;
        const placeCards = facets.placeCards || [];
        const scrollStrip = (ref: React.RefObject<HTMLDivElement | null>, dir: -1 | 1) => {
          ref.current?.scrollBy({ left: dir * 420, behavior: 'smooth' });
        };

        const renderPersonCard = (sub: SubjectCluster) => {
          const isPickedForMerge = isOwner && batchMergeMode && selectedPeopleMergeIds.has(sub.id);
          const curCat: SubjectCategory = sub.category || 'person';
          const nextCatInQuickMode: SubjectCategory =
            curCat === quickCategoryTarget
              ? quickCategoryTarget === 'person'
                ? 'animal'
                : 'person'
              : quickCategoryTarget;
          return (
            <div
              key={sub.id}
              className={`group relative ${sub.isHidden ? 'opacity-50' : ''}`}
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
                className="w-full block relative aspect-[4/5] rounded-2xl overflow-hidden border-2 text-left cursor-pointer transition-all duration-200 group-hover:border-[var(--accent-border)]"
                style={{
                  backgroundColor: 'var(--surface-2)',
                  borderColor: isPickedForMerge
                    ? 'var(--accent)'
                    : isOwner && quickDeletePeopleMode
                      ? 'var(--private-border)'
                      : isOwner && quickCategoryMode && curCat !== quickCategoryTarget
                        ? 'var(--accent-border)'
                        : 'var(--border)',
                }}
              >
                <img
                  src={sub.coverCropUrl}
                  alt={sub.name || 'Персонаж'}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover block transition-transform duration-300 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                <div className="absolute inset-x-2.5 bottom-2.5 flex items-end justify-between gap-1.5">
                  <span className="text-xs font-medium text-white truncate drop-shadow">
                    {sub.name || 'без имени'}
                  </span>
                  <span className="text-[10px] font-mono text-white/80 shrink-0 tabular-nums">
                    {sub.photoCount}
                  </span>
                </div>
                {isOwner && batchMergeMode && (
                  <span
                    className="absolute top-2 right-2 w-6 h-6 rounded-full border-2 flex items-center justify-center shadow-md transition-colors"
                    style={
                      isPickedForMerge
                        ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'rgba(0,0,0,0.4)', borderColor: 'rgba(255,255,255,0.85)', color: '#fff' }
                    }
                  >
                    {isPickedForMerge && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                )}
                {isOwner && quickDeletePeopleMode && !batchMergeMode && (
                  <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow-md">
                    <X className="w-3.5 h-3.5 stroke-[2.5]" />
                  </span>
                )}
                {isOwner && quickCategoryMode && !batchMergeMode && !quickDeletePeopleMode && (
                  <span
                    className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-medium shadow-md backdrop-blur-sm"
                    style={
                      curCat === quickCategoryTarget
                        ? { backgroundColor: 'rgba(0,0,0,0.68)', color: 'rgba(255,255,255,0.9)' }
                        : { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                    }
                  >
                    {curCat === quickCategoryTarget
                      ? quickCategoryTarget === 'person'
                        ? '→ животные'
                        : '→ люди'
                      : `→ ${SUBJECT_CATEGORY_LABELS[quickCategoryTarget].section}`}
                  </span>
                )}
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
                  className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/65 text-white/85 hover:bg-red-500 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        };

        const renderPlaceCard = (pl: PlaceCard) => (
          <button
            key={pl.name}
            type="button"
            onClick={() => {
              clearSpecialModes();
              setQuery(pl.name);
              void runTextSearch(pl.name, { mode: 'text' });
            }}
            className="group relative w-full block aspect-[5/4] rounded-2xl overflow-hidden border text-left cursor-pointer transition-all duration-200 hover:border-[var(--accent-border)]"
            style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
          >
            <img
              src={pl.coverUrl}
              alt={pl.name}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover block transition-transform duration-300 group-hover:scale-105"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
            <div className="absolute inset-x-3 bottom-2.5 flex items-end justify-between gap-2">
              <span className="text-[13px] font-semibold text-white truncate drop-shadow">{pl.name}</span>
              <span className="text-[11px] font-mono text-white/80 shrink-0 tabular-nums">{pl.count}</span>
            </div>
          </button>
        );

        return (
          <div className="space-y-8">
            {/* Owner Moderation Queue: Pending Guest Name & Link Suggestions */}
            {isOwner && pendingSuggestions.length > 0 && (
              <section
                className="rounded-2xl border p-4 space-y-3"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text)' }}>
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
                  <span>Заявки на имена и ссылки</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-mono"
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
                        className="rounded-xl border p-2.5 flex flex-wrap items-center justify-between gap-3"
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
                              className="w-11 h-11 rounded-xl overflow-hidden border shrink-0 cursor-pointer"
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
                                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] hover:underline"
                                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                                >
                                  <Link2 className="w-3 h-3" />
                                  <span>{formatLinkLabel(sug.suggestedLink)}</span>
                                  <ArrowUpRight className="w-3 h-3" />
                                </a>
                              ) : sug.suggestedLink ? (
                                <span className="text-[11px]" style={{ color: 'var(--text-2)' }}>
                                  {sug.suggestedLink}
                                </span>
                              ) : null}
                            </div>
                            {sug.note && (
                              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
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
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Принять</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleRejectSuggestion(sug)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs cursor-pointer"
                            style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                          >
                            <X className="w-3.5 h-3.5" />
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
                className="rounded-2xl border p-4 space-y-3"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--private-border)' }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text)' }}>
                  <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--private-text)' }} />
                  <span>Репорты об ошибках распознавания и объединения</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-mono"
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
                        className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3"
                        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {rep.clusterCoverUrl && (
                            <button
                              type="button"
                              onClick={() => targetCluster && void openCluster(targetCluster)}
                              className="w-11 h-11 rounded-xl overflow-hidden border shrink-0 cursor-pointer"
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
                                className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                                style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                              >
                                {REPORT_KIND_META[rep.kind].short}
                              </span>
                              <span className="text-[11px] font-mono" style={{ color: 'var(--muted)' }}>
                                {rep.clusterPhotoCount} фото
                              </span>
                            </div>

                            {rep.targetClusterId && (
                              <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-2)' }}>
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
                              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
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
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs border cursor-pointer hover:bg-[var(--surface-hover)]"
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
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                            >
                              <GitMerge className="w-3.5 h-3.5" />
                              <span>Объединить</span>
                            </button>
                          )}
                          {rep.photoIds.length > 0 && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleResolveReport(rep, 'detach')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                            >
                              <Scissors className="w-3.5 h-3.5" />
                              <span>Открепить ({rep.photoIds.length})</span>
                            </button>
                          )}
                          {rep.kind === 'bad_detection' && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleResolveReport(rep, 'hide')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs border cursor-pointer"
                              style={{ borderColor: 'var(--border-strong)', color: 'var(--text)' }}
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Скрыть</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleResolveReport(rep, 'resolve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs cursor-pointer"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Решено</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleResolveReport(rep, 'dismiss')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs cursor-pointer"
                            style={{ backgroundColor: 'var(--private-bg)', color: 'var(--private-text)' }}
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Отклонить</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Section 1: люди */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                    люди
                  </h2>
                  {visiblePersonSubjects.length > 0 && (
                    <span
                      className="text-xs font-mono px-2 py-0.5 rounded-full tabular-nums"
                      style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
                    >
                      {visiblePersonSubjects.length}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {isOwner && primaryPersonSubjects.length > 0 && singletonCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowSingletons((v) => !v)}
                      className="text-xs px-2.5 py-1 rounded-full cursor-pointer transition-colors"
                      style={{ color: showSingletons ? 'var(--accent)' : 'var(--muted)' }}
                    >
                      {showSingletons ? 'скрыть одиночные' : `одиночные (${singletonCount})`}
                    </button>
                  )}

                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => setShowHiddenSubjects((v) => !v)}
                      className="text-xs px-2.5 py-1 rounded-full cursor-pointer transition-colors"
                      style={{ color: showHiddenSubjects ? 'var(--accent)' : 'var(--muted)' }}
                    >
                      {showHiddenSubjects ? 'без скрытых' : 'скрытые'}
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
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border cursor-pointer transition-colors"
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
                      <Tag className="w-3.5 h-3.5" />
                      <span>{quickCategoryMode ? 'готово' : 'категории'}</span>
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
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border cursor-pointer transition-colors"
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
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>{batchMergeMode ? 'готово' : 'объединить'}</span>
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
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border cursor-pointer transition-colors"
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
                      <Scan className="w-3.5 h-3.5" />
                      <span>{quickDeletePeopleMode ? 'готово' : 'удалять рамки'}</span>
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
                  className="rounded-xl border px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent)',
                  }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span>Быстрая сортировка — клик по карточке переносит её:</span>
                    <div
                      className="inline-flex p-0.5 rounded-full border"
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs cursor-pointer transition-colors"
                            style={
                              active
                                ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)', fontWeight: 600 }
                                : { color: 'var(--text-secondary)' }
                            }
                          >
                            <Icon className="w-3 h-3" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickCategoryMode(false)}
                    className="font-medium underline cursor-pointer shrink-0"
                  >
                    Готово
                  </button>
                </div>
              )}

              {isOwner && batchMergeMode && (
                <div
                  className="rounded-xl border px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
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
                      className="px-3 py-1 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-45"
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
                      className="font-medium underline cursor-pointer"
                    >
                      Готово
                    </button>
                  </div>
                </div>
              )}

              {isOwner && quickDeletePeopleMode && (
                <div
                  className="rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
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
                    className="font-medium underline cursor-pointer shrink-0"
                  >
                    Готово
                  </button>
                </div>
              )}

              {loadingSubjects ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3">
                  {Array.from({ length: 7 }).map((_, i) => (
                    <div
                      key={i}
                      className="aspect-[4/5] rounded-2xl border animate-pulse"
                      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                    />
                  ))}
                </div>
              ) : visiblePersonSubjects.length === 0 ? (
                <div
                  className="rounded-2xl border border-dashed py-10 px-6 flex flex-col items-center text-center gap-2.5"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
                >
                  {isIndexingNow ? (
                    <>
                      <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--accent)' }} />
                      <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                        {status?.modelProgress || `Индексация фото: ${status?.indexedPhotos || 0} / ${status?.totalPhotos || 0}`}
                      </div>
                    </>
                  ) : subjects.length > 0 ? (
                    <>
                      <Users className="w-6 h-6" style={{ color: 'var(--muted)' }} />
                      <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                        В разделе «люди» пока пусто
                      </div>
                    </>
                  ) : (
                    <>
                      <PawPrint className="w-6 h-6" style={{ color: 'var(--muted)' }} />
                      <div className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                        Сьюты и лица появятся после индексации
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3">
                  {visiblePersonSubjects.map((sub) => renderPersonCard(sub))}
                </div>
              )}
            </section>

            {/* Section 2: животные */}
            {animalSubjects.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                      животные
                    </h2>
                    <span
                      className="text-xs font-mono px-2 py-0.5 rounded-full tabular-nums"
                      style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
                    >
                      {animalSubjects.length}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3">
                  {animalSubjects.map((sub) => renderPersonCard(sub))}
                </div>
              </section>
            )}

            {/* Section 3: другое */}
            {otherSubjects.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                      другое
                    </h2>
                    <span
                      className="text-xs font-mono px-2 py-0.5 rounded-full tabular-nums"
                      style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
                    >
                      {otherSubjects.length}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-3">
                  {otherSubjects.map((sub) => renderPersonCard(sub))}
                </div>
              </section>
            )}

            {/* Section 2: места (with real photo cover cards!) */}
            {placeCards.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                      места
                    </h2>
                    <span
                      className="text-xs font-mono px-2 py-0.5 rounded-full tabular-nums"
                      style={{ backgroundColor: 'var(--surface-2)', color: 'var(--muted)' }}
                    >
                      {placeCards.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!showAllPlaces && placeCards.length > 4 && (
                      <div className="hidden sm:flex items-center gap-1 mr-0.5">
                        <button
                          type="button"
                          onClick={() => scrollStrip(placesStripRef, -1)}
                          aria-label="Влево"
                          className="w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                          style={{ borderColor: 'var(--border)', color: 'var(--text-2)' }}
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollStrip(placesStripRef, 1)}
                          aria-label="Вправо"
                          className="w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer hover:bg-[var(--surface-hover)]"
                          style={{ borderColor: 'var(--border)', color: 'var(--text-2)' }}
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowAllPlaces((v) => !v)}
                      className="text-xs font-medium px-3 py-1.5 rounded-full border transition-colors cursor-pointer hover:border-[var(--accent-border)]"
                      style={{
                        backgroundColor: showAllPlaces ? 'var(--accent-soft)' : 'var(--surface)',
                        borderColor: showAllPlaces ? 'var(--accent-border)' : 'var(--border)',
                        color: showAllPlaces ? 'var(--accent)' : 'var(--text-2)',
                      }}
                    >
                      {showAllPlaces ? 'свернуть' : 'все посмотреть'}
                    </button>
                  </div>
                </div>

                {showAllPlaces ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                    {placeCards.map((pl) => renderPlaceCard(pl))}
                  </div>
                ) : (
                  <div
                    ref={placesStripRef}
                    className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1"
                  >
                    {placeCards.map((pl) => (
                      <div key={pl.name} className="w-[180px] sm:w-[210px] shrink-0">
                        {renderPlaceCard(pl)}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        );
      })()}

      {/* Detach / Delete-crop hint banner when owner is cleaning a cluster */}
      {activeCluster && clusterViewMode === 'photos' && (detachMode || deleteCropMode) && isOwner && (
        <div
          className="rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
          style={{
            backgroundColor: deleteCropMode ? 'var(--private-bg)' : 'var(--accent-soft)',
            borderColor: deleteCropMode ? 'var(--private-border)' : 'var(--accent-border)',
            color: deleteCropMode ? 'var(--private-text)' : 'var(--accent)',
          }}
        >
          <span>
            {deleteCropMode
              ? 'Нажмите на фото, чтобы удалить его рамку из этой группы (само фото в галерее останется)'
              : 'Нажмите на любое лишнее фото, чтобы открепить его от этого персонажа'}
          </span>
          <button
            type="button"
            onClick={() => {
              setDetachMode(false);
              setDeleteCropMode(false);
            }}
            className="font-medium underline cursor-pointer shrink-0"
          >
            Готово
          </button>
        </div>
      )}

      {/* Owner Frames ("Рамки") Grid inside a person cluster */}
      {activeCluster && isOwner && clusterViewMode === 'frames' ? (
        loadingDetections ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square rounded-2xl border animate-pulse"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              />
            ))}
          </div>
        ) : clusterDetections.length === 0 ? (
          <div
            className="rounded-2xl border border-dashed py-12 text-center text-xs"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--muted)' }}
          >
            Рамок в этой группе не осталось
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
            {clusterDetections.map((det) => {
              const linkedPhoto = photosList.find((p) => p.id === det.photoId);
              const isCover = activeCluster.coverCropUrl === det.cropUrl;
              return (
                <div
                  key={det.id}
                  className="group relative aspect-square rounded-2xl overflow-hidden border-2 transition-colors"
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
                      src={det.cropUrl}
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
                    className={`absolute top-1.5 left-1.5 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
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
                    <Star className="w-3 h-3" fill={isCover ? 'currentColor' : 'none'} />
                  </button>

                  {isCover && (
                    <span
                      className="pointer-events-none absolute left-1.5 bottom-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-black/75 text-white backdrop-blur-sm"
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
                      title="Открепить в отдельную группу"
                      aria-label="Открепить"
                      className="w-6 h-6 rounded-full bg-black/70 text-white hover:bg-[var(--accent)] flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Scissors className="w-3 h-3" />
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
                      className="w-6 h-6 rounded-full bg-black/75 text-white hover:bg-red-600 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <>
          {/* Minimal Result Count Header for Text / Semantic / Facet Search */}
          {hasSearched && !activeCluster && !similarSourcePhoto && !queryImagePreview && (
            <div className="flex items-center justify-between gap-2 px-1 text-xs" style={{ color: 'var(--muted)' }}>
              <span>
                {searching ? 'Ищу...' : `Найдено: ${results.length}`}
              </span>
              {!searching && results.length > 0 && query.trim() && (
                <span className="font-mono text-[11px]">
                  {mode === 'text' ? 'текст' : mode === 'semantic' ? 'по смыслу' : 'умный поиск'}
                </span>
              )}
            </div>
          )}

          {/* Search Results Grid */}
          {(hasSearched || searching) && (
            <PhotoGrid
              photos={photosList}
              loading={searching}
              isOwner={isOwner}
              canSelect={!detachMode && !deleteCropMode}
              showExifOverlay={showExifOverlay}
              groupMode="flat"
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
          )}
        </>
      )}

      {/* Guest Modal: Suggest Name & Profile Link for a Person */}
      {suggestModalOpen && activeCluster && !isOwner && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Предложить имя персонажа"
          onClick={() => !submittingSuggest && setSuggestModalOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSubmitSuggestion(e)}
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border p-5 space-y-4 shadow-2xl pb-safe"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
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
                  <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                    Предложить имя и ссылку
                  </h2>
                  <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    Появится на сайте после проверки владельцем
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingSuggest}
                onClick={() => setSuggestModalOpen(false)}
                aria-label="Закрыть"
                className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer shrink-0"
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
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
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
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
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
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submittingSuggest}
                onClick={() => setSuggestModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={submittingSuggest || (!suggestName.trim() && !suggestLink.trim())}
                className="px-4 py-2 rounded-full text-xs font-medium cursor-pointer disabled:opacity-45"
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
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Сообщить об ошибке распознавания"
            onClick={() => !submittingReport && setReportModalOpen(false)}
          >
            <form
              onSubmit={(e) => void handleSubmitReport(e)}
              onClick={(e) => e.stopPropagation()}
              className="animate-fade-in w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden pb-safe"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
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
                    <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                      Сообщить об ошибке
                    </h2>
                    <p className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                      Группа: {activeCluster.name || 'без имени'} · {results.length} фото
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submittingReport}
                  onClick={() => setReportModalOpen(false)}
                  aria-label="Закрыть"
                  className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer shrink-0"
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
                        className="w-full text-left rounded-xl border p-3 transition-colors cursor-pointer flex items-start gap-2.5"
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
                          <span className="block text-xs font-semibold" style={{ color: 'var(--text)' }}>
                            {REPORT_KIND_META[k].label}
                          </span>
                          <span className="block text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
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
                        <span className="font-mono text-[11px]" style={{ color: 'var(--accent)' }}>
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
                          className="text-[11px] underline cursor-pointer"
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
                      className="w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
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
                            <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--muted)' }}>
                              {s.photoCount}
                            </span>
                          </button>
                        );
                      })}
                      {otherGroups.length === 0 && (
                        <div className="text-center py-4 text-[11px]" style={{ color: 'var(--muted)' }}>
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
                    className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none resize-none"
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
                  className="px-4 py-2 rounded-xl text-xs cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={submittingReport}
                  className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-45"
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
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Сравнение и объединение групп"
            onClick={() => !busyAction && setMerging(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-fade-in w-full sm:max-w-4xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden pb-safe"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
            >
              {/* Modal Header */}
              <div
                className="px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Columns2 className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                  <h2 className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                    Сравнение и объединение групп
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => setMerging(false)}
                  aria-label="Закрыть"
                  className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer shrink-0"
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
                  className="rounded-xl border p-3 space-y-2.5"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--accent-border)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: 'var(--accent)' }}>
                        Текущая группа
                      </div>
                      <div className="text-xs font-semibold truncate" style={{ color: 'var(--text)' }}>
                        {activeCluster.name || 'Без имени'}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--muted)' }}>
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
                  className="rounded-xl border p-3 space-y-2.5"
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
                            <span className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: 'var(--muted)' }}>
                              Сравнение
                            </span>
                            {typeof compareCandidate.similarity === 'number' && compareCandidate.similarity > 0.15 && (
                              <span
                                className="text-[10px] font-mono px-1.5 py-0.2 rounded"
                                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                              >
                                {Math.round(compareCandidate.similarity * 100)}%
                              </span>
                            )}
                            <span className="text-[10px] font-mono" style={{ color: 'var(--muted)' }}>
                              {compareCandidate.photoCount} фото
                            </span>
                          </div>
                          <div className="text-xs font-semibold truncate" style={{ color: 'var(--text)' }}>
                            {compareCandidate.name || 'Без имени'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleDropdownMergeId(compareCandidate.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer shrink-0 transition-colors"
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
                          {selectedMergeIds.has(compareCandidate.id) && <Check className="w-3 h-3 stroke-[3]" />}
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
                  className="inline-flex p-0.5 rounded-full border text-xs shrink-0"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  <button
                    type="button"
                    onClick={() => setMergeTab('similar')}
                    className="px-3 py-1 rounded-full cursor-pointer transition-colors"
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
                    className="px-3 py-1 rounded-full cursor-pointer transition-colors"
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
                  className="inline-flex p-0.5 rounded-full border text-[11px] shrink-0"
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
                      className="px-2.5 py-1 rounded-full cursor-pointer transition-colors"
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
                    className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--muted)' }}
                  />
                  <input
                    type="text"
                    value={mergeSearch}
                    onChange={(e) => setMergeSearch(e.target.value)}
                    placeholder="Поиск среди всех групп…"
                    className="w-full pl-8 pr-7 py-1.5 rounded-xl border text-xs focus:outline-none"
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
                      <X className="w-3.5 h-3.5" />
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
                        {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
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
                        <div className="flex items-center gap-1.5 text-[10px]" style={{ color: 'var(--muted)' }}>
                          <span className="font-mono">{s.photoCount} фото</span>
                          {cat !== 'person' && (
                            <span
                              className="px-1.5 py-0.2 rounded"
                              style={{ backgroundColor: 'var(--surface)', color: 'var(--text-2)' }}
                            >
                              {SUBJECT_CATEGORY_LABELS[cat].short}
                            </span>
                          )}
                          {typeof s.similarity === 'number' && s.similarity > 0.15 && (
                            <span
                              className="font-mono px-1 rounded"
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
                  <span className="hidden sm:inline text-[11px]" style={{ color: 'var(--muted)' }}>
                    · после объединения откроется следующая группа
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => setMerging(false)}
                    className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    disabled={busyAction || selectedMergeIds.size === 0}
                    onClick={() => void handleMergeSelectedFromDropdown()}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-40"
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setModelsModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text)' }}>
                <Cpu className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>Локальные ONNX-модели</span>
              </div>
              <button
                type="button"
                onClick={() => setModelsModalOpen(false)}
                aria-label="Закрыть"
                className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer"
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
                    className="rounded-xl border p-3 flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--surface-2)',
                      borderColor: s.active ? 'var(--accent-border)' : 'var(--border)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                        {title}
                      </div>
                      <div className="text-[11px] truncate" style={{ color: s.active ? 'var(--accent)' : 'var(--muted)' }}>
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer"
                        style={{
                          backgroundColor: 'var(--surface)',
                          borderColor: 'var(--border)',
                          color: 'var(--text)',
                        }}
                      >
                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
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
                          className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer"
                          style={{
                            backgroundColor: 'var(--surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--muted)',
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] font-mono" style={{ color: 'var(--muted)' }}>
                data/models/custom/
              </span>
              <button
                type="button"
                onClick={() => {
                  setModelsModalOpen(false);
                  void handleTriggerReindex(true);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Переиндексировать с новыми моделями
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
