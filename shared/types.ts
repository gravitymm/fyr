export type PhotoSort = 'newest' | 'oldest' | 'popular';

export interface Photo {
  id: string;
  title: string;
  description: string;
  albumId: string | null;
  albumName: string | null;
  place: string;
  isFavorite: boolean;
  isPrivate: boolean;
  likesCount: number;
  likedByMe: boolean;
  shareToken: string | null;
  width: number;
  height: number;
  camera: string | null;
  lens: string | null;
  focalLength: string | null;
  aperture: string | null;
  shutterSpeed: string | null;
  iso: number | null;
  takenAt: string | null;
  lat: number | null;
  lng: number | null;
  createdAt: string;
  deletedAt?: string | null;
  thumbUrl: string;
  mediumUrl: string;
  originalUrl: string;
}

/** Что поменять сразу у нескольких фото. Чего здесь нет, остаётся как было. */
export interface BatchPhotoPatch {
  title?: string;
  description?: string;
  place?: string;
  lat?: number | null;
  lng?: number | null;
  albumId?: string | null;
  isPrivate?: boolean;
  /** Новая дата у каждого фото своя: id фото и время в ISO. */
  takenAt?: Record<string, string>;
}

export interface Album {
  id: string;
  name: string;
  description: string;
  isPrivate: boolean;
  shareToken: string | null;
  coverPhotoId: string | null;
  coverUrl: string | null;
  photoCount: number;
  createdAt: string;
}

export interface SharedCollection {
  token: string;
  kind: 'photo' | 'album' | 'collection';
  title: string;
  description: string;
  requiresPassword?: boolean;
  showMetadata: boolean;
  allowDownload: boolean;
  expiresAt: string | null;
  /** Обложка, которую автор выбрал альбому */
  coverPhotoId?: string | null;
  photos: Photo[];
  createdAt: string;
}

export interface ShareSummary {
  token: string;
  kind: 'photo' | 'album' | 'collection';
  title: string;
  description: string;
  photoCount: number;
  coverUrl: string | null;
  hasPassword: boolean;
  expiresAt: string | null;
  isExpired: boolean;
  showMetadata: boolean;
  allowDownload: boolean;
  createdAt: string;
}

export interface GalleryCounts {
  all: number;
  favorites: number;
  albums: number;
  map: number;
  people?: number;
  private?: number;
  shares?: number;
  trash?: number;
  pendingWithMe?: number;
}

export interface AuthStatus {
  isOwner: boolean;
  telegramConfigured: boolean;
  devAuthEnabled: boolean;
  ownerName: string;
}

export interface GearItem {
  id: string;
  category: string;
  name: string;
  detail: string;
}

export type InteractionRule = 'yes' | 'ask' | 'no';
export type TalksInSuitRule = 'yes' | 'quiet' | 'no' | 'hidden';

export interface FursuiterInfo {
  characterName: string;
  species: string;
  suitType: string;
  maker: string;
  makerUrl: string;
  refSheetUrl: string | null;
  suitPhotos: string[];
  palette?: string[];
  allowedRules: string[];
  forbiddenRules: string[];
  talksInSuit: TalksInSuitRule;
  note: string;
}

export interface PlaceCard {
  name: string;
  count: number;
  coverUrl: string;
}

export type BentoTileType =
  | 'custom'
  | 'profile'
  | 'text'
  | 'gear'
  | 'links'
  | 'stats'
  | 'showcase'
  | 'character'
  | 'events'
  | 'albums'
  | 'random'
  | 'with-me'
  | 'people'
  | 'status'
  | 'map';

export type BentoCustomBlockType = 'heading' | 'text' | 'image' | 'button' | 'badges' | 'kv' | 'divider';

export interface BentoCustomBlock {
  id: string;
  type: BentoCustomBlockType;
  text?: string;
  size?: 'sm' | 'md' | 'lg';
  align?: 'left' | 'center';
  imageUrl?: string | null;
  photoId?: string | null;
  caption?: string;
  height?: 'sm' | 'md' | 'lg';
  label?: string;
  url?: string;
  variant?: 'accent' | 'subtle';
  tags?: string[];
  keyLabel?: string;
  valText?: string;
}

export type BentoTone = 'default' | 'accent' | 'photo';

export type BentoTileSize = '1x1' | '2x1' | '2x2' | '4x1' | '4x2';

export interface BentoLinkItem {
  id: string;
  label: string;
  value: string;
  url: string;
}

export interface BentoListItem {
  id: string;
  label: string;
  value: string;
  sub?: string;
}

export interface BentoStatItem {
  id: string;
  label: string;
  value: string;
  autoKey?: 'photos' | 'albums' | 'people' | 'events';
}

export interface BentoEventItem {
  id: string;
  title: string;
  location: string;
  dateLabel: string;
}

export type BentoImagePosition = 'top' | 'center' | 'bottom';
export type BentoStatusColor = 'green' | 'amber' | 'blue' | 'rose' | 'gray';

export interface BentoPhotoFocus {
  x: number; // 0..100
  y: number; // 0..100
}

export interface BentoTile {
  id: string;
  type: BentoTileType;
  title: string;
  size?: BentoTileSize;
  col: number;
  row: number;
  w: number;
  h: number;
  tone: BentoTone;
  imagePosition?: BentoImagePosition;
  photoPositions?: Record<string, BentoPhotoFocus>;
  gearLayout?: 'grid' | 'list';
  statusText?: string;
  statusLocation?: string;
  statusColor?: BentoStatusColor;
  subjectIds?: string[];
  displayName?: string;
  tagline?: string;
  bio?: string;
  avatarDataUrl?: string | null;
  contactsTitle?: string;
  showContacts?: boolean;
  showStats?: boolean;
  text?: string;
  buttonLabel?: string;
  buttonUrl?: string;
  customImageUrl?: string | null;
  links?: BentoLinkItem[];
  items?: BentoListItem[];
  statsItems?: BentoStatItem[];
  eventItems?: BentoEventItem[];
  photoIds?: string[];
  coverPhotoId?: string;
  customBlocks?: BentoCustomBlock[];
  customBgUrl?: string | null;
}

export interface AboutProfile {
  siteName: string;
  displayName: string;
  tagline: string;
  bio: string;
  avatarUrl: string | null;
  telegramHandle: string;
  discordTag: string;
  gear: GearItem[];
  fursuiter: FursuiterInfo;
  bentoTiles?: BentoTile[];
}

export type EventRole = '' | 'suit' | 'camera' | 'both' | 'guest';

export interface EventItem {
  id: string;
  title: string;
  location: string;
  startDate: string; // YYYY-MM-DD
  endDate: string | null;
  statusNote: string;
  url: string;
  role: EventRole;
  albumId: string | null;
  albumName: string | null;
  albumPhotoCount: number;
  coverUrl: string | null;
  previewUrls: string[];
  lat: number | null;
  lng: number | null;
  isPast: boolean;
  photoCount: number;
  createdAt: string;
}

export interface PhotoWithMe {
  id: string;
  batchId: string | null;
  photographer: string;
  photographerLink: string;
  eventId: string | null;
  eventTitle: string | null;
  caption: string;
  stripGeo: boolean;
  status: 'pending' | 'approved';
  width: number;
  height: number;
  takenAt: string | null;
  createdAt: string;
  thumbUrl: string;
  mediumUrl: string;
  originalUrl: string;
}

export type SubjectCategory = 'person' | 'animal' | 'other';

export interface SubjectCluster {
  id: string;
  name: string;
  link: string;
  category: SubjectCategory;
  isHidden: boolean;
  coverCropUrl: string;
  photoCount: number;
  createdAt: string;
}

export interface SubjectSuggestion {
  id: string;
  clusterId: string;
  currentName: string;
  currentLink: string;
  coverCropUrl: string;
  photoCount: number;
  suggestedName: string;
  suggestedLink: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export type SubjectReportKind = 'wrong_merge' | 'duplicate_group' | 'bad_detection';

export interface SubjectReport {
  id: string;
  clusterId: string;
  clusterName: string;
  clusterCoverUrl: string;
  clusterPhotoCount: number;
  kind: SubjectReportKind;
  targetClusterId: string | null;
  targetClusterName: string;
  targetClusterCoverUrl: string;
  photoIds: string[];
  photoThumbs: Array<{ id: string; thumbUrl: string; title: string }>;
  note: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface PhotoSubjectDetection {
  id: string;
  photoId: string;
  clusterId: string | null;
  clusterName: string;
  cropUrl: string;
  box: { x: number; y: number; w: number; h: number };
  score: number;
}

export interface SearchResultItem {
  photo: Photo;
  score: number;
  matchReason: 'text' | 'semantic' | 'visual' | 'subject';
}

export interface SearchIndexStatus {
  totalPhotos: number;
  indexedPhotos: number;
  pendingPhotos: number;
  clustersCount: number;
  detectionsCount: number;
  isIndexing: boolean;
  currentPhotoId: string | null;
  modelsReady: boolean;
  modelProgress: string | null;
  lastError: string | null;
}

export type CustomModelSlot = 'yolo' | 'reid_adapter' | 'mega';

export interface CustomModelSlotInfo {
  slot: CustomModelSlot;
  filename: string;
  active: boolean;
  engineLabel: string;
  sizeMB: number | null;
  updatedAt: string | null;
}

export interface CustomModelsStatus {
  slots: CustomModelSlotInfo[];
}

export type EventLlmProvider = 'deepseek' | 'openrouter' | 'gemini' | 'openai' | 'custom';

export interface EventLlmStatus {
  configured: boolean;
  source: 'db' | 'env' | 'none';
  provider: EventLlmProvider;
  baseUrl: string;
  model: string;
  maskedKey: string | null;
}

export type StatsPeriodKey = 'day' | 'week' | 'month' | 'all';

export interface StatsTimelinePoint {
  key: string;
  label: string;
  sublabel?: string;
  views: number;
  downloads: number;
  likes: number;
  photos: number;
  isCurrent?: boolean;
}

export interface StatsAlbumLeaderItem {
  id: string;
  name: string;
  photoCount: number;
  views: number;
  downloads: number;
  coverUrl: string | null;
}

export interface StatsCharacterLeaderItem {
  id: string;
  name: string;
  photoCount: number;
  views: number;
  downloads: number;
  coverCropUrl: string;
}

export interface StatsPhotoLeaderItem {
  id: string;
  title: string;
  thumbUrl: string;
  views: number;
  downloads: number;
  likes: number;
}

export interface StatsShareLeaderItem {
  token: string;
  title: string;
  kind: string;
  views: number;
  downloads: number;
}

export interface StatsPeriodSlice {
  period: StatsPeriodKey;
  views: number;
  prevViews: number | null;
  viewsByKind: {
    photos: number;
    albums: number;
    characters: number;
    shares: number;
  };
  downloads: number;
  prevDownloads: number | null;
  downloadsByKind: {
    originals: number;
    albumZips: number;
    characterZips: number;
    shareZips: number;
    allZips: number;
  };
  likes: number;
  prevLikes: number | null;
  uploadedPhotos: number;
  takenPhotos: number;
  activeDays: number;
  peakDay: {
    day: string;
    views: number;
    downloads: number;
  } | null;
  timeline: StatsTimelinePoint[];
  topAlbums: StatsAlbumLeaderItem[];
  topCharacters: StatsCharacterLeaderItem[];
  topPhotos: StatsPhotoLeaderItem[];
  topShares: StatsShareLeaderItem[];
}

export interface SiteStatsResponse {
  generatedAt: string;
  summary: {
    totalPhotos: number;
    publicPhotos: number;
    privatePhotos: number;
    favoritePhotos: number;
    totalLikes: number;
    totalAlbums: number;
    totalCharacters: number;
    namedCharacters: number;
    totalEvents: number;
    totalViews30d: number;
    totalViewsAll: number;
    totalDownloads30d: number;
    totalDownloadsAll: number;
  };
  availableYears: number[];
  dailyActivity: Array<{ day: string; views: number; downloads: number }>;
  topAlbums: StatsAlbumLeaderItem[];
  topCharacters: StatsCharacterLeaderItem[];
  topShares: StatsShareLeaderItem[];
  exif: {
    cameras: Array<{ name: string; count: number }>;
    lenses: Array<{ name: string; count: number }>;
    focalLengths: Array<{ label: string; count: number }>;
    isoBuckets: Array<{ label: string; count: number }>;
  };
  monthlyPhotos: Array<{ month: string; count: number }>;
  topLikedPhotos: Array<{
    id: string;
    title: string;
    likesCount: number;
    thumbUrl: string;
  }>;
  periods: Record<StatsPeriodKey, StatsPeriodSlice>;
}

export interface HomePayload {
  photos: Photo[];
  randomPhotos: Photo[];
  albums: Album[];
  counts: GalleryCounts;
  cameras: Array<{ name: string; count: number }>;
  lenses: Array<{ name: string; count: number }>;
}

export interface RecapPhotoCandidate {
  id: string;
  title: string;
  mediumUrl: string;
  thumbUrl: string;
  width: number;
  height: number;
  camera: string | null;
  lens: string | null;
  focalLength: string | null;
  aperture: string | null;
  shutterSpeed: string | null;
  iso: number | null;
  takenAt: string | null;
  subjectCount: number;
}

export interface YearRecapPayload {
  year: number;
  siteName: string;
  displayName: string;
  totalPhotos: number;
  albumsCount: number;
  walksCount: number;
  shootingDays: number;
  eventsCount: number;
  charactersCount: number;
  totalLikes: number;
  totalViews: number;
  totalDownloads: number;
  gigapixels: number;
  totalShutterSec: number;
  maxPhotosInDay: number;
  maxIso: number | null;
  fastestShutter: string | null;
  topCamera: string | null;
  topLens: string | null;
  topAperture: string | null;
  topCharacters: Array<{
    id: string;
    name: string;
    photoCount: number;
    coverCropUrl: string | null;
  }>;
  topDuo: {
    nameA: string;
    nameB: string;
    sharedCount: number;
    photoUrl: string | null;
    cropA: string | null;
    cropB: string | null;
  } | null;
  crowdPhoto: {
    photoId: string;
    photoUrl: string;
    count: number;
  } | null;
  heroPhotoUrl: string | null;
  heroPhotoTitle: string;
  heroPhotoLikes: number;
  monthlyCounts: number[];
  candidatePhotos: RecapPhotoCandidate[];
}

export interface CharacterYearSummary {
  id: string;
  name: string;
  photoCount: number;
  coverCropUrl: string | null;
}

export interface CharacterYearRecapPayload {
  year: number;
  availableYears: number[];
  siteName: string;
  clusterId: string;
  name: string;
  rank: number;
  totalCharacters: number;
  photoCount: number;
  totalYearPhotos: number;
  walksCount: number;
  maxPhotosInDay: number;
  peakMonth: number | null;
  likesCount: number;
  sharePercent: number;
  firstDate: string | null;
  lastDate: string | null;
  topLens: string | null;
  topFocal: string | null;
  topAperture: string | null;
  uniqueNeighbors: number;
  coverCropUrl: string | null;
  topPartner: {
    id: string;
    name: string;
    sharedCount: number;
    coverCropUrl: string | null;
  } | null;
  candidatePhotos: RecapPhotoCandidate[];
}
