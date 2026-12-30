import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import * as ort from 'onnxruntime-node';
import { config } from './config.js';
import { removeCropFiles } from './portraits.js';
import { buildSemanticPrompts } from './query-enhance.js';
import {
  assignUnmatchedCuratedClusterFallback,
  clearAllAiIndex,
  clearPhotoDetections,
  clearSubjectsIndexOnly,
  dotProduct,
  finalizeReindexAnchors,
  getAccessibleDetectionEmbeddings,
  getAccessibleEmbeddings,
  getAiIndexCounts,
  getPhotoEmbedding,
  getPhotosMapByIds,
  getUnindexedPhotos,
  getUnmatchedCuratedAnchorCrops,
  insertSubjectDetectionAndAssign,
  listAllActivePhotoIds,
  listAllDetectionsForReidRefresh,
  listPhotoDetections,
  listPhotos,
  listSubjectClusters,
  normalizeVector,
  projectHeadEmbedding,
  reclusterUnnamedSubjects,
  recomputeAllClusterCentroids,
  savePhotoEmbedding,
  updateDetectionEmbeddingsBatch,
} from './db.js';
import type { CustomModelSlot, CustomModelsStatus, SearchIndexStatus, SearchResultItem } from '../shared/types.js';

const CUSTOM_MODEL_FILES: Record<CustomModelSlot, { filename: string; defaultEngine: string; customEngine: string }> = {
  yolo: {
    filename: 'fursuit_head_yolo.onnx',
    defaultEngine: 'Grounding DINO (встроенный)',
    customEngine: 'Ваш YOLO11 (ONNX)',
  },
  reid_adapter: {
    filename: 'fursuit_reid_adapter.onnx',
    defaultEngine: 'Без адаптера (базовый Re-ID)',
    customEngine: 'Ваш Re-ID адаптер (1280d)',
  },
  mega: {
    filename: 'fursuit_mega.onnx',
    defaultEngine: 'MegaDescriptor-T-224 (встроенный)',
    customEngine: 'Ваш MegaDescriptor (ONNX)',
  },
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_FILE = path.join(__dirname, 'ai-worker.js');
const WORKER_IDLE_UNLOAD_MS = 15 * 60 * 1000; // Unload heavy ONNX sessions after 15 min idle
const VECTOR_CACHE_TTL_MS = 90 * 1000;

interface CachedEmbeddingsBucket {
  ts: number;
  rows: ReturnType<typeof getAccessibleEmbeddings>;
  meanByDim: Map<number, Float32Array>;
}

interface CachedDetectionsBucket {
  ts: number;
  rows: ReturnType<typeof getAccessibleDetectionEmbeddings>;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

class AiSearchService {
  private worker: Worker | null = null;
  private nextReqId = 1;
  private pending = new Map<number, PendingRpc>();
  private queue: string[] = [];
  private queuedSet = new Set<string>();
  private queueModeMap = new Map<string, 'full' | 'subjects'>();
  private isProcessingQueue = false;
  private isRefreshingReid = false;
  private reidRefreshProgress: { done: number; total: number } | null = null;
  private subjectsBatchProgress: { done: number; total: number } | null = null;
  private currentPhotoId: string | null = null;
  private modelsReady = false;
  private modelProgress: string | null = null;
  private lastError: string | null = null;
  private textVecCache = new Map<string, Float32Array>();
  private uploadHoldCount = 0;
  private needsPostBatchRecluster = false;
  private lastWorkerActivityAt = 0;
  private idleCheckTimer: ReturnType<typeof setInterval> | null = null;
  private embeddingsCache = new Map<'all' | 'public', CachedEmbeddingsBucket>();
  private detectionsCache = new Map<'all' | 'public', CachedDetectionsBucket>();

  public invalidateVectorCache(): void {
    this.embeddingsCache.clear();
    this.detectionsCache.clear();
  }

  private getCachedEmbeddings(options: { isOwner: boolean; hidePrivate: boolean }): CachedEmbeddingsBucket {
    const key: 'all' | 'public' = options.isOwner && !options.hidePrivate ? 'all' : 'public';
    const now = Date.now();
    const hit = this.embeddingsCache.get(key);
    if (hit && now - hit.ts < VECTOR_CACHE_TTL_MS) {
      return hit;
    }
    const rows = getAccessibleEmbeddings(options);
    const bucket: CachedEmbeddingsBucket = { ts: now, rows, meanByDim: new Map() };
    this.embeddingsCache.set(key, bucket);
    return bucket;
  }

  private getCachedDetections(options: { isOwner: boolean; hidePrivate: boolean }): ReturnType<typeof getAccessibleDetectionEmbeddings> {
    const key: 'all' | 'public' = options.isOwner && !options.hidePrivate ? 'all' : 'public';
    const now = Date.now();
    const hit = this.detectionsCache.get(key);
    if (hit && now - hit.ts < VECTOR_CACHE_TTL_MS) {
      return hit.rows;
    }
    const rows = getAccessibleDetectionEmbeddings(options);
    this.detectionsCache.set(key, { ts: now, rows });
    return rows;
  }

  private getMeanVectorForDim(bucket: CachedEmbeddingsBucket, dim: number): Float32Array | null {
    const existing = bucket.meanByDim.get(dim);
    if (existing) return existing;
    const valid = bucket.rows.filter((r) => r.semanticVec && r.semanticVec.length === dim);
    if (valid.length < 6) return null;
    const meanImg = new Float32Array(dim);
    const invN = 1 / valid.length;
    for (const row of valid) {
      const v = row.semanticVec!;
      for (let i = 0; i < dim; i += 1) meanImg[i] += v[i] * invN;
    }
    bucket.meanByDim.set(dim, meanImg);
    return meanImg;
  }

  private touchWorkerActivity(): void {
    this.lastWorkerActivityAt = Date.now();
    if (!this.idleCheckTimer) {
      this.idleCheckTimer = setInterval(() => {
        if (
          this.worker &&
          !this.isProcessingQueue &&
          !this.isRefreshingReid &&
          this.queue.length === 0 &&
          this.pending.size === 0 &&
          Date.now() - this.lastWorkerActivityAt >= WORKER_IDLE_UNLOAD_MS
        ) {
          console.log('[ai] Unloading idle AI worker to free RAM');
          void this.reloadWorker();
        }
      }, 2 * 60 * 1000);
      this.idleCheckTimer.unref();
    }
  }

  public beginUploadHold(): void {
    this.uploadHoldCount += 1;
  }

  public endUploadHold(): void {
    this.uploadHoldCount = Math.max(0, this.uploadHoldCount - 1);
    if (this.uploadHoldCount === 0 && this.queue.length > 0) {
      void this.drainQueue();
    }
  }

  private async getQuerySemanticVector(query: string): Promise<Float32Array> {
    const key = query.trim().toLocaleLowerCase('ru-RU');
    const cached = this.textVecCache.get(key);
    if (cached) {
      // Refresh LRU position
      this.textVecCache.delete(key);
      this.textVecCache.set(key, cached);
      return cached;
    }

    const prompts = buildSemanticPrompts(query);
    const { vec } = await this.callWorker<{ vec: number[] }>('embedTexts', {
      texts: prompts.length > 0 ? prompts : [query.trim()],
    });
    const f32 = normalizeVector(new Float32Array(vec));
    if (this.textVecCache.size >= 128) {
      const oldestKey = this.textVecCache.keys().next().value;
      if (oldestKey !== undefined) this.textVecCache.delete(oldestKey);
    }
    this.textVecCache.set(key, f32);
    return f32;
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const w = new Worker(WORKER_FILE, {
      workerData: { modelsDir: config.modelsDir },
    });

    w.on('message', (msg: { type: string; reqId?: number; ok?: boolean; result?: unknown; error?: string; stage?: string | null }) => {
      if (msg.type === 'progress') {
        this.modelProgress = msg.stage ?? null;
        return;
      }
      if (msg.type === 'ready') {
        this.modelsReady = true;
        this.modelProgress = null;
        return;
      }
      if (msg.type === 'response' && typeof msg.reqId === 'number') {
        const entry = this.pending.get(msg.reqId);
        if (!entry) return;
        this.pending.delete(msg.reqId);
        if (msg.ok) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error || 'AI worker error'));
      }
    });

    w.on('error', (err) => {
      this.lastError = err.message;
      console.error('[ai-worker] error:', err.message);
      this.rejectAllPending(err);
      this.worker = null;
      this.modelsReady = false;
    });

    w.on('exit', (code) => {
      if (code !== 0) {
        const err = new Error(`AI worker exited with code ${code}`);
        this.lastError = err.message;
        this.rejectAllPending(err);
      }
      this.worker = null;
      this.modelsReady = false;
    });

    this.worker = w;
    return w;
  }

  private rejectAllPending(err: Error) {
    for (const [, p] of this.pending) p.reject(err);
    this.pending.clear();
  }

  private callWorker<T>(action: string, payload?: Record<string, unknown>): Promise<T> {
    this.touchWorkerActivity();
    const worker = this.ensureWorker();
    const reqId = this.nextReqId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(reqId, {
        resolve: (v) => {
          this.touchWorkerActivity();
          resolve(v as T);
        },
        reject: (err) => {
          this.touchWorkerActivity();
          reject(err);
        },
      });
      worker.postMessage({ reqId, action, payload });
    });
  }

  public getStatus(): SearchIndexStatus {
    const counts = getAiIndexCounts();
    if (this.isRefreshingReid && this.reidRefreshProgress) {
      return {
        totalPhotos: counts.totalPhotos,
        indexedPhotos: counts.indexedPhotos,
        pendingPhotos: Math.max(0, this.reidRefreshProgress.total - this.reidRefreshProgress.done),
        clustersCount: counts.clustersCount,
        detectionsCount: counts.detectionsCount,
        isIndexing: true,
        currentPhotoId: this.currentPhotoId,
        modelsReady: this.modelsReady,
        modelProgress:
          this.modelProgress ||
          `Пересчёт Re-ID: ${this.reidRefreshProgress.done}/${this.reidRefreshProgress.total}`,
        lastError: this.lastError,
      };
    }

    const queueActive = this.isProcessingQueue || this.queue.length > 0;
    if (this.subjectsBatchProgress && queueActive) {
      return {
        totalPhotos: counts.totalPhotos,
        indexedPhotos: this.subjectsBatchProgress.done,
        pendingPhotos: Math.max(0, this.subjectsBatchProgress.total - this.subjectsBatchProgress.done),
        clustersCount: counts.clustersCount,
        detectionsCount: counts.detectionsCount,
        isIndexing: true,
        currentPhotoId: this.currentPhotoId,
        modelsReady: this.modelsReady,
        modelProgress:
          this.modelProgress ||
          `Персонажи (без SigLIP): ${this.subjectsBatchProgress.done}/${this.subjectsBatchProgress.total}`,
        lastError: this.lastError,
      };
    }

    return {
      totalPhotos: counts.totalPhotos,
      indexedPhotos: counts.indexedPhotos,
      pendingPhotos: Math.max(0, counts.totalPhotos - counts.indexedPhotos),
      clustersCount: counts.clustersCount,
      detectionsCount: counts.detectionsCount,
      isIndexing: queueActive,
      currentPhotoId: this.currentPhotoId,
      modelsReady: this.modelsReady,
      modelProgress: this.modelProgress,
      lastError: this.lastError,
    };
  }

  private unlinkCropsInBackground(cropFilenames: string[]): void {
    if (cropFilenames.length === 0) return;
    void (async () => {
      for (let i = 0; i < cropFilenames.length; i += 64) {
        const slice = cropFilenames.slice(i, i + 64);
        await Promise.allSettled(slice.map((fn) => removeCropFiles(fn)));
      }
    })();
  }

  public enqueuePhoto(photoId: string): void {
    if (!photoId) return;
    this.queueModeMap.set(photoId, 'full');
    if (this.queuedSet.has(photoId)) return;
    this.queuedSet.add(photoId);
    this.queue.push(photoId);
    void this.drainQueue();
  }

  public enqueueAllUnindexed(): number {
    const unindexed = getUnindexedPhotos(5000);
    for (const p of unindexed) {
      this.queueModeMap.set(p.id, 'full');
      if (!this.queuedSet.has(p.id)) {
        this.queuedSet.add(p.id);
        this.queue.push(p.id);
      }
    }
    if (this.queue.length > 0) {
      void this.drainQueue();
    }
    return unindexed.length;
  }

  public async triggerFullReindex(): Promise<number> {
    const oldCrops = clearAllAiIndex();
    this.invalidateVectorCache();
    this.unlinkCropsInBackground(oldCrops);
    this.queue = [];
    this.queuedSet.clear();
    this.queueModeMap.clear();
    this.subjectsBatchProgress = null;
    this.needsPostBatchRecluster = true;
    return this.enqueueAllUnindexed();
  }

  public async triggerSubjectsReindex(): Promise<number> {
    const { cropsToDelete } = clearSubjectsIndexOnly();
    this.invalidateVectorCache();
    this.unlinkCropsInBackground(cropsToDelete);
    this.queue = [];
    this.queuedSet.clear();
    this.queueModeMap.clear();
    this.needsPostBatchRecluster = true;

    const photoIds = listAllActivePhotoIds();
    this.subjectsBatchProgress = photoIds.length > 0 ? { done: 0, total: photoIds.length } : null;
    for (const id of photoIds) {
      this.queueModeMap.set(id, 'subjects');
      this.queuedSet.add(id);
      this.queue.push(id);
    }
    if (this.queue.length > 0) {
      void this.drainQueue();
    }
    return photoIds.length;
  }

  public async triggerReidRefresh(): Promise<number> {
    if (this.isRefreshingReid) {
      return this.reidRefreshProgress
        ? Math.max(0, this.reidRefreshProgress.total - this.reidRefreshProgress.done)
        : 0;
    }
    const dets = listAllDetectionsForReidRefresh();
    if (dets.length === 0) return 0;

    this.isRefreshingReid = true;
    this.reidRefreshProgress = { done: 0, total: dets.length };
    void (async () => {
      const pendingUpdates: Array<{ id: string; embedding: Float32Array }> = [];
      try {
        for (const det of dets) {
          const cropPath = path.join(config.cropsDir, det.cropFilename);
          if (fsSync.existsSync(cropPath)) {
            try {
              const res = await this.callWorker<{ vec: number[] }>('embedCrop', { cropPath });
              if (Array.isArray(res.vec) && res.vec.length > 0) {
                pendingUpdates.push({ id: det.id, embedding: new Float32Array(res.vec) });
              }
            } catch (err) {
              console.error(`[ai] Failed Re-ID refresh for ${det.id}:`, err instanceof Error ? err.message : err);
            }
          }
          if (pendingUpdates.length >= 64) {
            updateDetectionEmbeddingsBatch(pendingUpdates.splice(0, pendingUpdates.length));
          }
          if (this.reidRefreshProgress) {
            this.reidRefreshProgress.done += 1;
          }
        }
        if (pendingUpdates.length > 0) {
          updateDetectionEmbeddingsBatch(pendingUpdates);
        }
        recomputeAllClusterCentroids();
        reclusterUnnamedSubjects();
        this.invalidateVectorCache();
        this.lastError = null;
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        console.error('[ai] Re-ID refresh error:', this.lastError);
      } finally {
        this.isRefreshingReid = false;
        this.reidRefreshProgress = null;
      }
    })();

    return dets.length;
  }

  private async rescueUnmatchedCuratedClusters(): Promise<void> {
    const unmatched = getUnmatchedCuratedAnchorCrops();
    if (unmatched.length === 0) return;

    for (const item of unmatched) {
      const vecs: Float32Array[] = [];
      for (const cropFn of item.cropFilenames) {
        const cropPath = path.join(config.cropsDir, cropFn);
        if (!fsSync.existsSync(cropPath)) continue;
        try {
          const res = await this.callWorker<{ vec: number[] }>('embedCrop', { cropPath });
          if (Array.isArray(res.vec) && res.vec.length > 0) {
            vecs.push(normalizeVector(new Float32Array(res.vec)));
          }
        } catch {
          // ignore unreadable backup crop
        }
      }
      if (vecs.length === 0) continue;
      const acc = new Float32Array(vecs[0].length);
      for (const v of vecs) {
        if (v.length !== acc.length) continue;
        for (let i = 0; i < acc.length; i += 1) acc[i] += v[i];
      }
      assignUnmatchedCuratedClusterFallback(item.clusterId, normalizeVector(acc));
    }
  }

  private async drainQueue(): Promise<void> {
    if (this.isProcessingQueue || this.uploadHoldCount > 0) return;
    this.isProcessingQueue = true;
    let indexedInBatch = 0;

    try {
      while (this.queue.length > 0 && this.uploadHoldCount === 0) {
        const photoId = this.queue.shift()!;
        this.queuedSet.delete(photoId);
        const mode = this.queueModeMap.get(photoId) || 'full';
        this.queueModeMap.delete(photoId);
        this.currentPhotoId = photoId;

        try {
          const mediumPath = path.join(config.mediumDir, `${photoId}.webp`);
          if (!fsSync.existsSync(mediumPath)) continue;

          if (mode === 'subjects') {
            const res = await this.callWorker<{
              detections: Array<{
                id: string;
                cropFilename: string;
                box: { x: number; y: number; w: number; h: number };
                score: number;
                embedding: number[];
              }>;
            }>('detectSubjectsOnly', {
              imagePath: mediumPath,
              cropsDir: config.cropsDir,
            });

            const oldCrops = clearPhotoDetections(photoId);
            this.unlinkCropsInBackground(oldCrops);

            for (const det of res.detections) {
              insertSubjectDetectionAndAssign({
                id: det.id,
                photoId,
                cropFilename: det.cropFilename,
                box: det.box,
                score: det.score,
                embedding: new Float32Array(det.embedding),
              });
            }
          } else {
            const res = await this.callWorker<{
              semanticVec: number[];
              visualVec: number[];
              detections: Array<{
                id: string;
                cropFilename: string;
                box: { x: number; y: number; w: number; h: number };
                score: number;
                embedding: number[];
              }>;
            }>('indexPhoto', {
              imagePath: mediumPath,
              cropsDir: config.cropsDir,
            });

            // Remove any previous detections/crops for this photo before saving fresh ones
            const oldCrops = clearPhotoDetections(photoId);
            this.unlinkCropsInBackground(oldCrops);

            savePhotoEmbedding(
              photoId,
              new Float32Array(res.semanticVec),
              new Float32Array(res.visualVec)
            );

            for (const det of res.detections) {
              insertSubjectDetectionAndAssign({
                id: det.id,
                photoId,
                cropFilename: det.cropFilename,
                box: det.box,
                score: det.score,
                embedding: new Float32Array(det.embedding),
              });
            }
          }

          indexedInBatch += 1;
          this.invalidateVectorCache();
          this.lastError = null;
        } catch (err) {
          this.lastError = err instanceof Error ? err.message : String(err);
          console.error(`[ai] Failed indexing photo ${photoId}:`, this.lastError);
        } finally {
          if (this.subjectsBatchProgress) {
            this.subjectsBatchProgress.done += 1;
          }
        }
      }

      // Only run global agglomerative reclustering after an explicit full/subjects reindex — never wipe/reshuffle
      // existing clusters on routine single/batch photo uploads (insertSubjectDetectionAndAssign already matches them)
      if (indexedInBatch > 0 && this.needsPostBatchRecluster && this.queue.length === 0) {
        this.needsPostBatchRecluster = false;
        try {
          await this.rescueUnmatchedCuratedClusters();
          reclusterUnnamedSubjects();
          this.invalidateVectorCache();
        } catch (err) {
          console.error('[ai] Post-batch recluster error:', err instanceof Error ? err.message : err);
        } finally {
          const leftoverBackupCrops = finalizeReindexAnchors();
          this.unlinkCropsInBackground(leftoverBackupCrops);
          this.subjectsBatchProgress = null;
        }
      }
    } finally {
      this.currentPhotoId = null;
      this.isProcessingQueue = false;
      if (this.queue.length === 0) {
        this.subjectsBatchProgress = null;
      }
    }
  }

  public async searchSmartText(
    query: string,
    options: {
      isOwner: boolean;
      hidePrivate: boolean;
      mode?: 'auto' | 'text' | 'semantic';
      albumId?: string;
      camera?: string;
      lens?: string;
      limit?: number;
    }
  ): Promise<SearchResultItem[]> {
    const clean = query.trim();
    const limit = options.limit ?? 80;
    const mode = options.mode || 'auto';

    // 1. Metadata & named-subject matches (instant)
    const textMatches = new Map<string, { photo: ReturnType<typeof listPhotos>[number]; score: number; reason: 'text' | 'subject' }>();

    if (clean && mode !== 'semantic') {
      const norm = (s: string) => s.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
      const normQuery = norm(clean);

      // Match named subject clusters first
      const clusters = listSubjectClusters({
        isOwner: options.isOwner,
        hidePrivate: options.hidePrivate,
      });
      const matchedClusterIds = clusters
        .filter((c) => c.name && norm(c.name).includes(normQuery))
        .map((c) => c.id);

      if (matchedClusterIds.length > 0) {
        const dets = this.getCachedDetections({
          isOwner: options.isOwner,
          hidePrivate: options.hidePrivate,
        });
        const clusterSet = new Set(matchedClusterIds);
        const photoIds = Array.from(new Set(dets.filter((d) => d.clusterId && clusterSet.has(d.clusterId)).map((d) => d.photoId)));
        const photoMap = getPhotosMapByIds(photoIds, options);
        for (const [pid, photo] of photoMap) {
          textMatches.set(pid, { photo, score: 1.0, reason: 'subject' });
        }
      }

      // Match photo metadata (title, description, place, camera, lens, album)
      const metaList = listPhotos({
        isOwner: options.isOwner,
        includePrivate: !options.hidePrivate,
        section: 'all',
        search: clean,
      });
      for (const p of metaList) {
        if (!textMatches.has(p.id)) {
          textMatches.set(p.id, { photo: p, score: 0.96, reason: 'text' });
        }
      }
    }

    // 2. Semantic vector search via SigLIP 2 SO400M + bilingual prompt ensemble + gallery hubness removal
    const semanticScores = new Map<string, number>();
    if (clean && mode !== 'text') {
      const embBucket = this.getCachedEmbeddings({
        isOwner: options.isOwner,
        hidePrivate: options.hidePrivate,
      });
      const embeddings = embBucket.rows;
      if (embeddings.length > 0) {
        try {
          const qVec = await this.getQuerySemanticVector(clean);
          const dim = qVec.length;

          const validEmbeds = embeddings.filter((row) => row.semanticVec && row.semanticVec.length === dim);
          if (validEmbeds.length > 0) {
            // Cached gallery mean image vector eliminates hubness in O(1)
            const meanImg = this.getMeanVectorForDim(embBucket, dim);

            const tmpCentered = new Float32Array(dim);
            const scored: Array<{ photoId: string; raw: number; score: number }> = [];
            for (const row of validEmbeds) {
              const v = row.semanticVec!;
              const raw = dotProduct(qVec, v);
              let score = raw;
              if (meanImg) {
                let normSq = 0;
                for (let i = 0; i < dim; i += 1) {
                  const d = v[i] - meanImg[i];
                  tmpCentered[i] = d;
                  normSq += d * d;
                }
                const invNorm = normSq > 1e-12 ? 1 / Math.sqrt(normSq) : 0;
                let cen = 0;
                for (let i = 0; i < dim; i += 1) cen += qVec[i] * tmpCentered[i] * invNorm;
                score = cen * 0.68 + raw * 0.32;
              }
              scored.push({ photoId: row.photoId, raw, score });
            }
            scored.sort((a, b) => b.score - a.score);

            const n = scored.length;
            let sMean = 0;
            for (const s of scored) sMean += s.score;
            sMean /= n;
            let sVar = 0;
            for (const s of scored) sVar += (s.score - sMean) * (s.score - sMean);
            const sStd = Math.sqrt(sVar / n) || 1e-6;

            const top = scored[0];
            const topZ = (top.score - sMean) / sStd;
            const topRaw = top.raw;

            // Reject completely unrelated/nonsense queries instead of showing random photos
            if (topRaw >= 0.074 && (n < 6 || topZ >= 1.35)) {
              const minZ = n >= 6 ? Math.max(1.35, topZ * 0.48) : -Infinity;
              const minRaw = Math.max(0.064, topRaw * 0.68);

              for (const s of scored) {
                const z = (s.score - sMean) / sStd;
                if (z < minZ || s.raw < minRaw) continue;
                const normalized = Math.min(
                  0.95,
                  Math.max(0.32, 0.35 + ((z - minZ) / Math.max(0.6, topZ - minZ + 0.15)) * 0.6)
                );
                semanticScores.set(s.photoId, normalized);
                if (semanticScores.size >= limit) break;
              }
            }
          }
        } catch (err) {
          console.error('[ai] Semantic text search fallback:', err instanceof Error ? err.message : err);
        }
      }
    }

    // 3. Combine & apply optional facet filters (album, camera, lens)
    let allIds = Array.from(new Set([...textMatches.keys(), ...semanticScores.keys()]));
    if (!clean) {
      // Facet-only browsing when query is empty
      const all = listPhotos({
        isOwner: options.isOwner,
        includePrivate: !options.hidePrivate,
        section: 'all',
        albumId: options.albumId,
      });
      return all
        .filter((p) => {
          if (options.camera && p.camera !== options.camera) return false;
          if (options.lens && p.lens !== options.lens) return false;
          return true;
        })
        .slice(0, limit)
        .map((photo) => ({ photo, score: 1, matchReason: 'text' as const }));
    }

    const missingIds = allIds.filter((id) => !textMatches.has(id));
    const fetchedMap = getPhotosMapByIds(missingIds, options);

    const results: SearchResultItem[] = [];
    for (const id of allIds) {
      const tm = textMatches.get(id);
      const photo = tm?.photo || fetchedMap.get(id);
      if (!photo) continue;
      if (options.albumId && photo.albumId !== options.albumId) continue;
      if (options.camera && photo.camera !== options.camera) continue;
      if (options.lens && photo.lens !== options.lens) continue;

      const sem = semanticScores.get(id) || 0;
      const finalScore = tm ? Math.max(tm.score, sem) : sem;
      const matchReason = tm ? tm.reason : 'semantic';
      results.push({ photo, score: Number(finalScore.toFixed(3)), matchReason });
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }

  public async searchByImageFile(
    imagePath: string,
    options: { isOwner: boolean; hidePrivate: boolean; limit?: number }
  ): Promise<SearchResultItem[]> {
    const limit = options.limit ?? 60;
    const analysis = await this.callWorker<{
      semanticVec: number[];
      visualVec: number[];
      subjectEmbeddings: number[][];
    }>('analyzeQueryImage', { imagePath });

    const qSem = new Float32Array(analysis.semanticVec);
    const qVis = new Float32Array(analysis.visualVec);
    const qSubs = analysis.subjectEmbeddings.map((e) => projectHeadEmbedding(new Float32Array(e)));

    const bestPerPhoto = new Map<string, { score: number; reason: 'subject' | 'visual' }>();

    // 1. Crop-to-crop dual-signal (MegaDescriptor + SSCD) Re-ID (finds the exact fursuit/person across angles & group shots!)
    const dets = this.getCachedDetections(options);
    for (const det of dets) {
      const pProj = projectHeadEmbedding(det.embedding);
      let bestDetSim = -1;
      for (const qSub of qSubs) {
        if (qSub.vec.length !== pProj.vec.length) continue;
        const sim = dotProduct(qSub.vec, pProj.vec);
        const mSim = dotProduct(qSub.mega, pProj.mega);
        const sSim = dotProduct(qSub.sscd, pProj.sscd);
        const dualOk = sSim >= 0.3 || (mSim >= 0.62 && sSim >= 0.24);
        if (dualOk && sim > bestDetSim) bestDetSim = sim;
      }
      if (bestDetSim >= 0.44) {
        const boosted = Math.min(0.99, 0.54 + bestDetSim * 0.5);
        const cur = bestPerPhoto.get(det.photoId);
        if (!cur || boosted > cur.score) {
          bestPerPhoto.set(det.photoId, { score: boosted, reason: 'subject' });
        }
      }
    }

    // 2. Whole-image Re-ID + SigLIP 2 SO400M visual match (with dynamic cutoff to prevent irrelevant tail)
    const embeds = this.getCachedEmbeddings(options).rows;
    const visualCandidates: Array<{ photoId: string; combined: number }> = [];
    for (const e of embeds) {
      const vSim = e.visualVec && e.visualVec.length === qVis.length ? dotProduct(qVis, e.visualVec) : 0;
      const sSim = e.semanticVec && e.semanticVec.length === qSem.length ? dotProduct(qSem, e.semanticVec) : 0;
      const combined = vSim * 0.52 + sSim * 0.48;
      if (combined >= 0.44) {
        visualCandidates.push({ photoId: e.photoId, combined });
      }
    }
    visualCandidates.sort((a, b) => b.combined - a.combined);
    const visFloor = visualCandidates.length > 0 ? Math.max(0.46, visualCandidates[0].combined * 0.78) : 0.46;
    for (const vc of visualCandidates) {
      if (vc.combined < visFloor) break;
      const cur = bestPerPhoto.get(vc.photoId);
      if (!cur || vc.combined > cur.score) {
        bestPerPhoto.set(vc.photoId, { score: vc.combined, reason: 'visual' });
      }
    }

    const ranked = Array.from(bestPerPhoto.entries())
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, limit);

    const photoMap = getPhotosMapByIds(
      ranked.map(([id]) => id),
      options
    );

    const results: SearchResultItem[] = [];
    for (const [id, info] of ranked) {
      const photo = photoMap.get(id);
      if (!photo) continue;
      results.push({
        photo,
        score: Number(info.score.toFixed(3)),
        matchReason: info.reason,
      });
    }
    return results;
  }

  public async findSimilarToPhoto(
    photoId: string,
    options: { isOwner: boolean; hidePrivate: boolean; limit?: number }
  ): Promise<SearchResultItem[]> {
    const limit = options.limit ?? 40;
    const baseEmb = getPhotoEmbedding(photoId);
    const baseDets = listPhotoDetections(photoId, options.isOwner);
    const allDets = this.getCachedDetections(options);
    const baseDetIdSet = new Set(baseDets.map((d) => d.id));
    const baseDetVecs = allDets.filter((d) => baseDetIdSet.has(d.detectionId)).map((d) => d.embedding);

    const bestPerPhoto = new Map<string, { score: number; reason: 'subject' | 'visual' }>();

    // Subject Re-ID match first (dual-signal MegaDescriptor + SSCD finds other photos of the exact same fursuiter(s))
    if (baseDetVecs.length > 0) {
      const projBase = baseDetVecs.map((v) => projectHeadEmbedding(v));
      for (const det of allDets) {
        if (det.photoId === photoId) continue;
        const pProj = projectHeadEmbedding(det.embedding);
        let maxSim = -1;
        for (const bv of projBase) {
          if (bv.vec.length !== pProj.vec.length) continue;
          const s = dotProduct(bv.vec, pProj.vec);
          const mSim = dotProduct(bv.mega, pProj.mega);
          const sSim = dotProduct(bv.sscd, pProj.sscd);
          const dualOk = sSim >= 0.3 || (mSim >= 0.62 && sSim >= 0.24);
          if (dualOk && s > maxSim) maxSim = s;
        }
        if (maxSim >= 0.44) {
          const boosted = Math.min(0.99, 0.54 + maxSim * 0.5);
          const cur = bestPerPhoto.get(det.photoId);
          if (!cur || boosted > cur.score) {
            bestPerPhoto.set(det.photoId, { score: boosted, reason: 'subject' });
          }
        }
      }
    }

    // Whole-scene visual/semantic similarity (with dynamic floor so unrelated photos don't leak into the tail)
    if (baseEmb) {
      const allEmbeds = this.getCachedEmbeddings(options).rows;
      const visualCandidates: Array<{ photoId: string; combined: number }> = [];
      for (const e of allEmbeds) {
        if (e.photoId === photoId) continue;
        const vSim =
          baseEmb.visualVec && e.visualVec && baseEmb.visualVec.length === e.visualVec.length
            ? dotProduct(baseEmb.visualVec, e.visualVec)
            : 0;
        const sSim =
          baseEmb.semanticVec && e.semanticVec && baseEmb.semanticVec.length === e.semanticVec.length
            ? dotProduct(baseEmb.semanticVec, e.semanticVec)
            : 0;
        const combined = vSim * 0.52 + sSim * 0.48;
        if (combined >= 0.44) {
          visualCandidates.push({ photoId: e.photoId, combined });
        }
      }
      visualCandidates.sort((a, b) => b.combined - a.combined);
      const visFloor = visualCandidates.length > 0 ? Math.max(0.46, visualCandidates[0].combined * 0.78) : 0.46;
      for (const vc of visualCandidates) {
        if (vc.combined < visFloor) break;
        const cur = bestPerPhoto.get(vc.photoId);
        if (!cur || vc.combined > cur.score) {
          bestPerPhoto.set(vc.photoId, { score: vc.combined, reason: 'visual' });
        }
      }
    }

    const ranked = Array.from(bestPerPhoto.entries())
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, limit);

    const photoMap = getPhotosMapByIds(
      ranked.map(([id]) => id),
      options
    );

    const results: SearchResultItem[] = [];
    for (const [id, info] of ranked) {
      const photo = photoMap.get(id);
      if (!photo) continue;
      results.push({ photo, score: Number(info.score.toFixed(3)), matchReason: info.reason });
    }
    return results;
  }

  public recluster(threshold?: number): { clusters: number } {
    const res = reclusterUnnamedSubjects(threshold);
    this.invalidateVectorCache();
    return res;
  }

  public getCustomModelsStatus(): CustomModelsStatus {
    const slots = (Object.keys(CUSTOM_MODEL_FILES) as CustomModelSlot[]).map((slot) => {
      const meta = CUSTOM_MODEL_FILES[slot];
      const fp = path.join(config.customModelsDir, meta.filename);
      const exists = fsSync.existsSync(fp);
      let sizeMB: number | null = null;
      let updatedAt: string | null = null;
      if (exists) {
        try {
          const st = fsSync.statSync(fp);
          sizeMB = Number((st.size / 1e6).toFixed(2));
          updatedAt = st.mtime.toISOString();
        } catch {
          // ignore
        }
      }
      return {
        slot,
        filename: meta.filename,
        active: exists,
        engineLabel: exists ? meta.customEngine : meta.defaultEngine,
        sizeMB,
        updatedAt,
      };
    });
    return { slots };
  }

  public async reloadWorker(): Promise<void> {
    if (this.worker) {
      const old = this.worker;
      this.worker = null;
      this.modelsReady = false;
      this.modelProgress = null;
      this.rejectAllPending(new Error('Перезагрузка AI-моделей'));
      await old.terminate().catch(() => undefined);
    }
  }

  public async installCustomModel(slot: CustomModelSlot, tempFilePath: string): Promise<CustomModelsStatus> {
    const meta = CUSTOM_MODEL_FILES[slot];
    if (!meta) throw new Error('Неизвестный слот модели');

    // Free AI worker memory before loading/validating large ONNX models (e.g. ~108 MB MegaDescriptor)
    await this.reloadWorker();

    // Validate ONNX structure & tensor contract before installing!
    let sess: ort.InferenceSession | null = null;
    try {
      sess = await ort.InferenceSession.create(tempFilePath, {
        executionProviders: ['cpu'],
        intraOpNumThreads: 1,
        interOpNumThreads: 1,
      });
      const inName = sess.inputNames[0];
      const outName = sess.outputNames[0];
      if (!inName || !outName) {
        throw new Error('ONNX-файл не содержит входного или выходного тензора');
      }

      if (slot === 'yolo') {
        const metaArr = (sess as unknown as { inputMetadata?: Array<{ shape?: Array<number | string> }> }).inputMetadata;
        const sz = Number(metaArr?.[0]?.shape?.[2] || 640);
        const dim = Number.isFinite(sz) && sz >= 320 && sz <= 1024 ? sz : 640;
        const dummy = new ort.Tensor('float32', new Float32Array(3 * dim * dim), [1, 3, dim, dim]);
        const out = await sess.run({ [inName]: dummy });
        if (out[outName].dims.length !== 3) {
          throw new Error(`Ожидался 3D-выход YOLO11 [1, C, N], получено [${out[outName].dims.join(', ')}]`);
        }
      } else if (slot === 'reid_adapter') {
        const dummy = new ort.Tensor('float32', new Float32Array(1280), [1, 1280]);
        const out = await sess.run({ [inName]: dummy });
        if ((out[outName].data as Float32Array).length !== 1280) {
          throw new Error(`Ожидался выход 1280d, получено ${(out[outName].data as Float32Array).length}d`);
        }
      } else if (slot === 'mega') {
        const dummy = new ort.Tensor('float32', new Float32Array(3 * 224 * 224), [1, 3, 224, 224]);
        const out = await sess.run({ [inName]: dummy });
        if ((out[outName].data as Float32Array).length !== 768) {
          throw new Error(`Ожидался выход 768d, получено ${(out[outName].data as Float32Array).length}d`);
        }
      }
    } catch (err) {
      throw new Error(`Некорректный ONNX для слота ${slot}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      if (sess) {
        await (sess as unknown as { release?: () => Promise<void> }).release?.().catch(() => undefined);
      }
    }

    await fs.mkdir(config.customModelsDir, { recursive: true });
    const dest = path.join(config.customModelsDir, meta.filename);
    await fs.copyFile(tempFilePath, dest);
    await this.reloadWorker();
    return this.getCustomModelsStatus();
  }

  public async removeCustomModel(slot: CustomModelSlot): Promise<CustomModelsStatus> {
    const meta = CUSTOM_MODEL_FILES[slot];
    if (!meta) throw new Error('Неизвестный слот модели');
    const dest = path.join(config.customModelsDir, meta.filename);
    await fs.unlink(dest).catch(() => undefined);
    await this.reloadWorker();
    return this.getCustomModelsStatus();
  }
}

export const aiSearch = new AiSearchService();
