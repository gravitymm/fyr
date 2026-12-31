import type {
  AboutProfile,
  Album,
  AuthStatus,
  CustomModelSlot,
  CustomModelsStatus,
  EventItem,
  EventRole,
  GalleryCounts,
  Photo,
  PhotoSubjectDetection,
  PhotoWithMe,
  PlaceCard,
  SearchIndexStatus,
  SearchResultItem,
  SharedCollection,
  ShareSummary,
  SubjectCluster,
  SubjectReport,
  SubjectReportKind,
  SubjectSuggestion,
  BatchPhotoPatch,
  SiteStatsResponse,
  HomePayload,
  YearRecapPayload,
  CharacterYearSummary,
  CharacterYearRecapPayload,
} from '../shared/types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
  });
  if (!res.ok) {
    let msg = `Ошибка ${res.status}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export interface UploadProgressInfo {
  loaded: number;
  total: number;
  pct: number;
  bytesPerSec: number;
}

export interface ArchiveJobItem {
  name: string;
  relativePath: string;
  sizeBytes: number;
  status: 'pending' | 'processing' | 'done' | 'skipped' | 'error';
  error?: string;
}

export interface ArchiveJobResponse {
  id: string;
  archiveName: string;
  status: 'extracting' | 'processing' | 'done' | 'error';
  total: number;
  done: number;
  skipped: number;
  failed: number;
  currentFile: string;
  error: string | null;
  items: ArchiveJobItem[];
}

export class DuplicateUploadError extends Error {
  public readonly duplicate = true;
  constructor(message = 'Уже есть в галерее (дубликат)') {
    super(message);
    this.name = 'DuplicateUploadError';
  }
}

function sendSingleChunkXhr(
  uploadId: string,
  offset: number,
  slice: Blob,
  onChunkLoaded: (loaded: number) => void
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/uploads/${encodeURIComponent(uploadId)}/chunk?offset=${offset}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onChunkLoaded(Math.min(slice.size, ev.loaded));
      }
    };
    xhr.onerror = () => reject(new Error('Сетевая ошибка при передаче фрагмента'));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onChunkLoaded(slice.size);
        resolve();
        return;
      }
      let msg = `Ошибка передачи фрагмента (${xhr.status})`;
      try {
        const data = JSON.parse(xhr.responseText) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // ignore
      }
      reject(new Error(msg));
    };
    xhr.send(slice);
  });
}

async function uploadFileInChunks(
  file: File,
  kind: 'model' | 'archive',
  onProgress?: (info: UploadProgressInfo) => void,
  concurrency = 4
): Promise<string> {
  const init = await request<{ uploadId: string; chunkSize: number }>('/api/uploads/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind,
      filename: file.name,
      totalSize: file.size,
    }),
  });

  const { uploadId, chunkSize } = init;
  const startedAt = performance.now();

  const offsets: number[] = [];
  for (let off = 0; off < file.size; off += chunkSize) {
    offsets.push(off);
  }

  const chunkProgress = new Map<number, number>();
  let completedBytes = 0;
  let nextIdx = 0;
  let aborted = false;

  function emitProgress() {
    if (!onProgress) return;
    let inFlight = 0;
    for (const v of chunkProgress.values()) inFlight += v;
    const loaded = Math.min(file.size, completedBytes + inFlight);
    const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
    onProgress({
      loaded,
      total: file.size,
      pct: Math.min(100, Math.round((loaded / file.size) * 100)),
      bytesPerSec: Math.round(loaded / elapsedSec),
    });
  }

  try {
    emitProgress();
    const workersCount = Math.max(1, Math.min(8, Math.round(concurrency) || 4, offsets.length));

    async function worker() {
      while (!aborted && nextIdx < offsets.length) {
        const offset = offsets[nextIdx++];
        const end = Math.min(file.size, offset + chunkSize);
        const slice = file.slice(offset, end);

        let lastErr: unknown = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            chunkProgress.set(offset, 0);
            await sendSingleChunkXhr(uploadId, offset, slice, (loaded) => {
              chunkProgress.set(offset, loaded);
              emitProgress();
            });
            chunkProgress.delete(offset);
            completedBytes += slice.size;
            emitProgress();
            lastErr = null;
            break;
          } catch (err) {
            chunkProgress.delete(offset);
            lastErr = err;
            if (attempt === 0 && !aborted) {
              await new Promise((r) => setTimeout(r, 600));
            }
          }
        }
        if (lastErr) {
          aborted = true;
          throw lastErr;
        }
      }
    }

    await Promise.all(Array.from({ length: workersCount }, () => worker()));
    return uploadId;
  } catch (err) {
    aborted = true;
    await fetch(`/api/uploads/${encodeURIComponent(uploadId)}`, {
      method: 'DELETE',
      credentials: 'include',
    }).catch(() => undefined);
    throw err;
  }
}

export const api = {
  getAuthStatus: () => request<AuthStatus>('/api/auth/status'),

  createPushAuth: (meta?: { screen?: string; timezone?: string; pageUrl?: string }) =>
    request<{ id: string; status: string; expiresAt: string; cooldownSec?: number }>('/api/auth/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(meta || {}),
    }),

  pollPushAuth: (id: string) =>
    request<{ id: string; status: 'pending' | 'approved' | 'denied' | 'consumed' }>(`/api/auth/request/${id}`),

  claimPushAuth: (id: string) =>
    request<{ ok: boolean }>(`/api/auth/request/${id}/claim`, {
      method: 'POST',
    }),

  devLogin: () => request<{ ok: boolean }>('/api/auth/dev-login', { method: 'POST' }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getCounts: (hidePrivate: boolean) =>
    request<GalleryCounts>(`/api/counts${hidePrivate ? '?hidePrivate=1' : ''}`),

  getPhotos: (params: {
    section?: string;
    albumId?: string;
    q?: string;
    hidePrivate?: boolean;
    sort?: 'newest' | 'oldest' | 'popular';
  }) => {
    const sp = new URLSearchParams();
    if (params.section) sp.set('section', params.section);
    if (params.albumId) sp.set('albumId', params.albumId);
    if (params.q && params.q.trim()) sp.set('q', params.q.trim());
    if (params.hidePrivate) sp.set('hidePrivate', '1');
    if (params.sort) sp.set('sort', params.sort);
    const qs = sp.toString();
    return request<Photo[]>(`/api/photos${qs ? `?${qs}` : ''}`);
  },

  getPhoto: (id: string) => request<Photo>(`/api/photos/${id}`),

  togglePhotoLike: (id: string, opts?: { shareToken?: string; shareColToken?: string }) =>
    request<{ liked: boolean; likesCount: number }>(`/api/photos/${encodeURIComponent(id)}/like`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts || {}),
    }),

  getAlbumZipUrl: (albumId: string, opts?: { quality?: 'original' | 'web'; hidePrivate?: boolean }) => {
    const sp = new URLSearchParams();
    if (opts?.quality === 'web') sp.set('quality', 'web');
    if (opts?.hidePrivate) sp.set('hidePrivate', '1');
    const qs = sp.toString();
    return `/api/albums/${encodeURIComponent(albumId)}/zip${qs ? `?${qs}` : ''}`;
  },

  getSubjectZipUrl: (clusterId: string, opts?: { quality?: 'original' | 'web'; hidePrivate?: boolean }) => {
    const sp = new URLSearchParams();
    if (opts?.quality === 'web') sp.set('quality', 'web');
    if (opts?.hidePrivate) sp.set('hidePrivate', '1');
    const qs = sp.toString();
    return `/api/subjects/${encodeURIComponent(clusterId)}/zip${qs ? `?${qs}` : ''}`;
  },

  getShareZipUrl: (token: string, opts?: { quality?: 'original' | 'web' }) => {
    const qs = opts?.quality === 'web' ? '?quality=web' : '';
    return `/api/shares/${encodeURIComponent(token)}/zip${qs}`;
  },

  getSharedPhoto: (token: string) => request<Photo>(`/api/share/${encodeURIComponent(token)}`),

  createShareLink: (id: string) =>
    request<{ path: string; token: string | null }>(`/api/photos/${id}/share`, {
      method: 'POST',
    }),

  revokeShareLink: (id: string) =>
    request<{ ok: boolean }>(`/api/photos/${id}/share`, {
      method: 'DELETE',
    }),

  batchPhotos: (payload: {
    ids: string[];
    action: 'delete' | 'restore' | 'purge' | 'favorite' | 'private' | 'album' | 'place' | 'edit';
    patch?: BatchPhotoPatch;
    value?: boolean;
    albumId?: string | null;
    place?: string;
    lat?: number | null;
    lng?: number | null;
  }) =>
    request<{ ok: boolean; affected: number }>('/api/photos/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  listShares: () => request<ShareSummary[]>('/api/shares'),

  createShare: (payload: {
    kind: 'photo' | 'album' | 'collection';
    albumId?: string | null;
    photoIds?: string[];
    customSlug?: string;
    password?: string;
    description?: string;
    expiresAt?: string | null;
    showMetadata: boolean;
    allowDownload: boolean;
  }) =>
    request<{ token: string; path: string }>('/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteShare: (token: string) =>
    request<{ ok: boolean }>(`/api/shares/${encodeURIComponent(token)}`, {
      method: 'DELETE',
    }),

  getSharedCollection: (token: string) =>
    request<SharedCollection>(`/api/shares/${encodeURIComponent(token)}`),

  unlockSharedCollection: (token: string, password: string) =>
    request<SharedCollection>(`/api/shares/${encodeURIComponent(token)}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }),

  createCollectionShare: (ids: string[], title?: string) =>
    request<{ path: string; token: string }>('/api/shares/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, title }),
    }),

  shareAlbum: (albumId: string) =>
    request<{ path: string; token: string | null }>(`/api/albums/${albumId}/share`, {
      method: 'POST',
    }),

  revokeAlbumShare: (albumId: string) =>
    request<{ ok: boolean }>(`/api/albums/${albumId}/share`, {
      method: 'DELETE',
    }),

  checkDuplicateHashes: (hashes: string[]) =>
    request<{ existing: string[] }>('/api/photos/check-duplicates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hashes }),
    }),

  uploadPhotos: async (
    formData: FormData,
    onProgress?: (info: UploadProgressInfo) => void
  ): Promise<Photo[]> => {
    if (!onProgress) {
      const res = await fetch('/api/photos/upload', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      if (!res.ok) {
        let msg = `Ошибка загрузки (${res.status})`;
        let isDup = res.status === 409;
        try {
          const data = (await res.json()) as { error?: string; duplicate?: boolean };
          if (data?.error) msg = data.error;
          if (data?.duplicate) isDup = true;
        } catch {
          // ignore
        }
        if (isDup) throw new DuplicateUploadError(msg);
        throw new Error(msg);
      }
      return (await res.json()) as Photo[];
    }

    return new Promise<Photo[]>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const startedAt = performance.now();
      xhr.open('POST', '/api/photos/upload');
      xhr.withCredentials = true;
      xhr.upload.onprogress = (ev) => {
        if (!ev.lengthComputable || ev.total <= 0) return;
        const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
        onProgress({
          loaded: ev.loaded,
          total: ev.total,
          pct: Math.min(100, Math.round((ev.loaded / ev.total) * 100)),
          bytesPerSec: Math.round(ev.loaded / elapsedSec),
        });
      };
      xhr.onerror = () => reject(new Error('Сетевая ошибка при загрузке файла'));
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as Photo[]);
          } catch {
            reject(new Error('Некорректный ответ сервера'));
          }
          return;
        }
        let msg = `Ошибка загрузки (${xhr.status})`;
        let isDup = xhr.status === 409;
        try {
          const data = JSON.parse(xhr.responseText) as { error?: string; duplicate?: boolean };
          if (data?.error) msg = data.error;
          if (data?.duplicate) isDup = true;
        } catch {
          // ignore
        }
        if (isDup) {
          reject(new DuplicateUploadError(msg));
          return;
        }
        reject(new Error(msg));
      };
      xhr.send(formData);
    });
  },

  uploadArchive: async (
    file: File,
    meta: {
      albumId?: string | null;
      place?: string;
      lat?: number | null;
      lng?: number | null;
      isPrivate?: boolean;
      isFavorite?: boolean;
      deferIndex?: boolean;
    },
    onProgress?: (info: UploadProgressInfo) => void,
    concurrency = 4
  ): Promise<ArchiveJobResponse> => {
    const uploadId = await uploadFileInChunks(file, 'archive', onProgress, concurrency);
    return request<ArchiveJobResponse>('/api/photos/upload-archive/from-upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uploadId,
        albumId: meta.albumId || null,
        place: meta.place || '',
        lat: meta.lat ?? null,
        lng: meta.lng ?? null,
        isPrivate: Boolean(meta.isPrivate),
        isFavorite: Boolean(meta.isFavorite),
        deferIndex: Boolean(meta.deferIndex),
      }),
    });
  },

  getArchiveJob: (jobId: string) =>
    request<ArchiveJobResponse>(`/api/photos/archive-jobs/${encodeURIComponent(jobId)}`),

  updatePhoto: (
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
  ) =>
    request<Photo>(`/api/photos/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  deletePhoto: (id: string, permanent = false) =>
    request<{ ok: boolean; permanent?: boolean }>(`/api/photos/${id}${permanent ? '?permanent=1' : ''}`, {
      method: 'DELETE',
    }),

  restorePhoto: (id: string) =>
    request<{ ok: boolean }>(`/api/photos/${id}/restore`, {
      method: 'POST',
    }),

  restoreAllTrash: () =>
    request<{ ok: boolean; restored: number }>('/api/trash/restore-all', {
      method: 'POST',
    }),

  emptyTrash: () =>
    request<{ ok: boolean; deleted: number }>('/api/trash', {
      method: 'DELETE',
    }),

  getAlbums: (hidePrivate: boolean) =>
    request<Album[]>(`/api/albums${hidePrivate ? '?hidePrivate=1' : ''}`),

  createAlbum: (payload: { name: string; description?: string; isPrivate?: boolean }) =>
    request<Album>('/api/albums', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateAlbum: (
    id: string,
    patch: Partial<{ name: string; description: string; isPrivate: boolean; coverPhotoId: string | null }>
  ) =>
    request<Album>(`/api/albums/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  deleteAlbum: (id: string) =>
    request<{ ok: boolean }>(`/api/albums/${id}`, {
      method: 'DELETE',
    }),

  getAbout: () => request<AboutProfile>('/api/about'),

  saveAbout: (profile: AboutProfile) =>
    request<AboutProfile>('/api/about', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    }),

  uploadAvatar: async (file: File): Promise<AboutProfile> => {
    const fd = new FormData();
    fd.append('avatar', file);
    const res = await fetch('/api/about/avatar', {
      method: 'POST',
      credentials: 'include',
      body: fd,
    });
    if (!res.ok) {
      let msg = `Ошибка ${res.status}`;
      try {
        const d = (await res.json()) as { error?: string };
        if (d.error) msg = d.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as AboutProfile;
  },

  deleteAvatar: () => request<AboutProfile>('/api/about/avatar', { method: 'DELETE' }),

  uploadRefSheet: async (file: File): Promise<AboutProfile> => {
    const fd = new FormData();
    fd.append('refsheet', file);
    const res = await fetch('/api/about/refsheet', {
      method: 'POST',
      credentials: 'include',
      body: fd,
    });
    if (!res.ok) {
      let msg = `Ошибка ${res.status}`;
      try {
        const d = (await res.json()) as { error?: string };
        if (d.error) msg = d.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as AboutProfile;
  },

  deleteRefSheet: () => request<AboutProfile>('/api/about/refsheet', { method: 'DELETE' }),

  uploadSuitPhotos: async (files: File[]): Promise<AboutProfile> => {
    const fd = new FormData();
    for (const f of files) fd.append('photos', f);
    const res = await fetch('/api/about/suit-photos', {
      method: 'POST',
      credentials: 'include',
      body: fd,
    });
    if (!res.ok) {
      let msg = `Ошибка ${res.status}`;
      try {
        const d = (await res.json()) as { error?: string };
        if (d.error) msg = d.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as AboutProfile;
  },

  deleteSuitPhoto: (id: string) =>
    request<AboutProfile>(`/api/about/suit-photos/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getEvents: () => request<EventItem[]>('/api/events'),

  createEvent: (payload: {
    title: string;
    location?: string;
    startDate: string;
    endDate?: string | null;
    statusNote?: string;
    url?: string;
    role?: EventRole;
    albumId?: string | null;
    lat?: number | null;
    lng?: number | null;
  }) =>
    request<EventItem>('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateEvent: (
    id: string,
    patch: Partial<{
      title: string;
      location: string;
      startDate: string;
      endDate: string | null;
      statusNote: string;
      url: string;
      role: EventRole;
      albumId: string | null;
      lat: number | null;
      lng: number | null;
    }>
  ) =>
    request<EventItem>(`/api/events/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  uploadEventCover: async (id: string, file: File): Promise<EventItem> => {
    const fd = new FormData();
    fd.append('cover', file);
    const res = await fetch(`/api/events/${encodeURIComponent(id)}/cover`, {
      method: 'POST',
      credentials: 'include',
      body: fd,
    });
    if (!res.ok) {
      let msg = `Ошибка загрузки (${res.status})`;
      try {
        const d = (await res.json()) as { error?: string };
        if (d.error) msg = d.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as EventItem;
  },

  deleteEventCover: (id: string) =>
    request<EventItem>(`/api/events/${encodeURIComponent(id)}/cover`, { method: 'DELETE' }),

  deleteEvent: (id: string) => request<{ ok: boolean }>(`/api/events/${id}`, { method: 'DELETE' }),

  getWithMePhotos: (params?: { status?: 'approved' | 'pending'; eventId?: string }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.eventId) sp.set('eventId', params.eventId);
    const qs = sp.toString();
    return request<PhotoWithMe[]>(`/api/with-me${qs ? `?${qs}` : ''}`);
  },

  uploadWithMePhoto: async (formData: FormData): Promise<PhotoWithMe> => {
    const res = await fetch('/api/with-me/upload', {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });
    if (!res.ok) {
      let msg = `Ошибка загрузки (${res.status})`;
      try {
        const d = (await res.json()) as { error?: string };
        if (d.error) msg = d.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as PhotoWithMe;
  },

  notifyWithMeBatch: (batchId: string) =>
    request<{ ok: boolean; notified: boolean }>(`/api/with-me/batches/${encodeURIComponent(batchId)}/notify`, {
      method: 'POST',
    }),

  approveWithMePhoto: (id: string) =>
    request<PhotoWithMe>(`/api/with-me/${id}/approve`, { method: 'POST' }),

  updateWithMePhoto: (
    id: string,
    patch: Partial<{
      photographer: string;
      photographerLink: string;
      eventId: string | null;
      caption: string;
      takenAt: string | null;
    }>
  ) =>
    request<PhotoWithMe>(`/api/with-me/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  approveWithMeBatch: (batchId: string) =>
    request<{ ok: boolean; count: number }>(`/api/with-me/batches/${encodeURIComponent(batchId)}/approve`, {
      method: 'POST',
    }),

  rejectWithMeBatch: (batchId: string) =>
    request<{ ok: boolean; count: number }>(`/api/with-me/batches/${encodeURIComponent(batchId)}/reject`, {
      method: 'POST',
    }),

  deleteWithMePhoto: (id: string) => request<{ ok: boolean }>(`/api/with-me/${id}`, { method: 'DELETE' }),

  getStats: () => request<SiteStatsResponse>('/api/stats'),

  getYearRecap: (year: number, includePrivate = false) =>
    request<YearRecapPayload>(`/api/stats/recap/${year}.json${includePrivate ? '?includePrivate=1' : ''}`),

  getYearRecapCharacters: (year: number, includePrivate = false) =>
    request<CharacterYearSummary[]>(
      `/api/stats/recap/${year}/characters.json${includePrivate ? '?includePrivate=1' : ''}`
    ),

  getCharacterYearRecap: (year: number, clusterId: string, includePrivate = false) =>
    request<CharacterYearRecapPayload>(
      `/api/stats/recap/${year}/character/${encodeURIComponent(clusterId)}.json${includePrivate ? '?includePrivate=1' : ''}`
    ),

  getPublicRecapYears: (hidePrivate?: boolean) => {
    const sp = new URLSearchParams();
    if (hidePrivate === false) sp.set('includePrivate', '1');
    else if (hidePrivate === true) sp.set('hidePrivate', 'true');
    const qs = sp.toString();
    return request<{ years: number[] }>(`/api/recap/years${qs ? `?${qs}` : ''}`);
  },

  getPublicCharacterRecap: (
    clusterId: string,
    opts?: { year?: number; hidePrivate?: boolean }
  ) => {
    const sp = new URLSearchParams();
    if (opts?.year !== undefined) sp.set('year', String(opts.year));
    if (opts?.hidePrivate !== undefined) sp.set('hidePrivate', opts.hidePrivate ? 'true' : 'false');
    const qs = sp.toString();
    return request<CharacterYearRecapPayload>(
      `/api/subjects/${encodeURIComponent(clusterId)}/recap${qs ? `?${qs}` : ''}`
    );
  },

  getHome: (hidePrivate: boolean) =>
    request<HomePayload>(`/api/home${hidePrivate ? '?hidePrivate=1' : ''}`),

  getSearchStatus: () => request<SearchIndexStatus>('/api/search/status'),

  getSearchFacets: (hidePrivate: boolean) =>
    request<{ cameras: string[]; lenses: string[]; places: string[]; placeCards: PlaceCard[] }>(
      `/api/search/facets${hidePrivate ? '?hidePrivate=1' : ''}`
    ),

  searchSmart: (params: {
    q?: string;
    mode?: 'auto' | 'text' | 'semantic';
    albumId?: string;
    camera?: string;
    lens?: string;
    hidePrivate?: boolean;
  }) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.mode && params.mode !== 'auto') sp.set('mode', params.mode);
    if (params.albumId) sp.set('albumId', params.albumId);
    if (params.camera) sp.set('camera', params.camera);
    if (params.lens) sp.set('lens', params.lens);
    if (params.hidePrivate) sp.set('hidePrivate', '1');
    return request<SearchResultItem[]>(`/api/search/query?${sp.toString()}`);
  },

  searchByImage: async (file: File, hidePrivate: boolean): Promise<SearchResultItem[]> => {
    const fd = new FormData();
    fd.append('image', file);
    if (hidePrivate) fd.append('hidePrivate', '1');
    const res = await fetch('/api/search/by-image', {
      method: 'POST',
      credentials: 'include',
      body: fd,
    });
    if (!res.ok) {
      let msg = `Ошибка поиска (${res.status})`;
      try {
        const d = (await res.json()) as { error?: string };
        if (d.error) msg = d.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as SearchResultItem[];
  },

  findSimilarPhotos: (photoId: string, hidePrivate: boolean) =>
    request<SearchResultItem[]>(
      `/api/search/similar/${encodeURIComponent(photoId)}${hidePrivate ? '?hidePrivate=1' : ''}`
    ),

  getSubjects: (params?: { hidePrivate?: boolean; includeHidden?: boolean }) => {
    const sp = new URLSearchParams();
    if (params?.hidePrivate) sp.set('hidePrivate', '1');
    if (params?.includeHidden) sp.set('includeHidden', '1');
    const qs = sp.toString();
    return request<SubjectCluster[]>(`/api/subjects${qs ? `?${qs}` : ''}`);
  },

  getSubjectPhotos: (clusterId: string, hidePrivate: boolean) =>
    request<Photo[]>(
      `/api/subjects/${encodeURIComponent(clusterId)}/photos${hidePrivate ? '?hidePrivate=1' : ''}`
    ),

  getSubjectDetections: (clusterId: string, hidePrivate: boolean) =>
    request<Array<PhotoSubjectDetection & { photoTitle: string; photoThumbUrl: string }>>(
      `/api/subjects/${encodeURIComponent(clusterId)}/detections${hidePrivate ? '?hidePrivate=1' : ''}`
    ),

  getPhotoSubjects: (photoId: string) =>
    request<PhotoSubjectDetection[]>(`/api/photos/${encodeURIComponent(photoId)}/subjects`),

  updateSubject: (
    id: string,
    patch: {
      name?: string;
      link?: string;
      category?: 'person' | 'animal' | 'other';
      isHidden?: boolean;
      coverDetectionId?: string;
    }
  ) =>
    request<SubjectCluster>(`/api/subjects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  suggestSubjectName: (id: string, payload: { name?: string; link?: string; note?: string }) =>
    request<SubjectSuggestion>(`/api/subjects/${encodeURIComponent(id)}/suggest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getSubjectSuggestions: () => request<SubjectSuggestion[]>('/api/subjects/suggestions'),

  approveSubjectSuggestion: (id: string) =>
    request<{ ok: boolean; cluster: SubjectCluster }>(
      `/api/subjects/suggestions/${encodeURIComponent(id)}/approve`,
      { method: 'POST' }
    ),

  rejectSubjectSuggestion: (id: string) =>
    request<{ ok: boolean }>(`/api/subjects/suggestions/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
    }),

  reportSubject: (
    id: string,
    payload: {
      kind: SubjectReportKind;
      targetClusterId?: string | null;
      photoIds?: string[];
      note?: string;
    }
  ) =>
    request<SubjectReport>(`/api/subjects/${encodeURIComponent(id)}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getSubjectReports: () => request<SubjectReport[]>('/api/subjects/reports'),

  resolveSubjectReport: (
    id: string,
    action: 'resolve' | 'dismiss' | 'merge' | 'detach' | 'hide' | 'delete' = 'resolve'
  ) =>
    request<{ ok: boolean; targetId?: string | null }>(
      `/api/subjects/reports/${encodeURIComponent(id)}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      }
    ),

  mergeSubjects: (sourceId: string, targetId: string) =>
    request<{ ok: boolean; targetId: string }>('/api/subjects/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceId, targetId }),
    }),

  mergeManySubjects: (clusterIds: string[]) =>
    request<{ ok: boolean; targetId: string }>('/api/subjects/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clusterIds }),
    }),

  getSimilarSubjects: (clusterId: string, opts?: { hidePrivate?: boolean; includeHidden?: boolean }) => {
    const qs = new URLSearchParams();
    if (opts?.hidePrivate) qs.set('hidePrivate', '1');
    if (opts?.includeHidden) qs.set('includeHidden', '1');
    const q = qs.toString();
    return request<Array<SubjectCluster & { similarity: number }>>(
      `/api/subjects/${encodeURIComponent(clusterId)}/similar${q ? `?${q}` : ''}`
    );
  },

  triggerReindex: (modeOrFull: boolean | 'missing' | 'subjects' | 'reid' | 'full' = false) => {
    const body =
      typeof modeOrFull === 'string'
        ? { mode: modeOrFull, full: modeOrFull === 'full' }
        : { full: modeOrFull, mode: modeOrFull ? 'full' : 'missing' };
    return request<{ ok: boolean; mode?: string; queued: number; status: SearchIndexStatus }>('/api/search/reindex', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

  reclusterSubjects: (threshold?: number) =>
    request<{ ok: boolean; clusters: number }>('/api/search/recluster', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ threshold }),
    }),

  detachPhotoFromSubject: (clusterId: string, photoId: string) =>
    request<{
      ok: boolean;
      detachedCount?: number;
      reassignedTo?: Array<{ clusterId: string; clusterName: string; createdNew: boolean }>;
    }>(
      `/api/subjects/${encodeURIComponent(clusterId)}/photos/${encodeURIComponent(photoId)}`,
      { method: 'DELETE' }
    ),

  deletePhotoCropFromSubject: (clusterId: string, photoId: string) =>
    request<{ ok: boolean; deletedCount: number }>(
      `/api/subjects/${encodeURIComponent(clusterId)}/photos/${encodeURIComponent(photoId)}/crop`,
      { method: 'DELETE' }
    ),

  deleteSubject: (clusterId: string) =>
    request<{ ok: boolean; deletedCount: number }>(
      `/api/subjects/${encodeURIComponent(clusterId)}`,
      { method: 'DELETE' }
    ),

  deleteDetection: (detectionId: string) =>
    request<{ ok: boolean }>(
      `/api/detections/${encodeURIComponent(detectionId)}`,
      { method: 'DELETE' }
    ),

  getAiModels: () => request<CustomModelsStatus>('/api/search/models'),

  uploadAiModel: async (
    slot: CustomModelSlot,
    file: File,
    onProgress?: (pct: number) => void
  ): Promise<CustomModelsStatus> => {
    const uploadId = await uploadFileInChunks(file, 'model', (info) => onProgress?.(info.pct));
    return request<CustomModelsStatus>(`/api/search/models/${encodeURIComponent(slot)}/from-upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId }),
    });
  },

  deleteAiModel: (slot: CustomModelSlot) =>
    request<CustomModelsStatus>(`/api/search/models/${encodeURIComponent(slot)}`, {
      method: 'DELETE',
    }),
};
