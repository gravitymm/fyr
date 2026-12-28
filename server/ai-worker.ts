import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import * as ort from 'onnxruntime-node';
import {
  AutoModelForZeroShotObjectDetection,
  AutoProcessor,
  AutoTokenizer,
  RawImage,
  SiglipTextModel,
  SiglipVisionModel,
  env,
} from '@huggingface/transformers';

const modelsDir = (workerData as { modelsDir: string })?.modelsDir || path.resolve(process.cwd(), 'data/models');
const reidModelsDir = path.join(modelsDir, 'reid');
const customModelsDir = path.join(modelsDir, 'custom');
fs.mkdirSync(reidModelsDir, { recursive: true });
fs.mkdirSync(customModelsDir, { recursive: true });

env.cacheDir = modelsDir;
env.allowLocalModels = true;
env.allowRemoteModels = true;

const SIGLIP_MODEL_ID = 'onnx-community/siglip2-so400m-patch16-256-ONNX';
const DETECTOR_MODEL_ID = 'onnx-community/grounding-dino-tiny-ONNX';
const MEGA_MODEL_URL = 'https://huggingface.co/modiegimorudu/megadescriptor-t224-onnx/resolve/main/model.onnx';
const SSCD_MODEL_URL = 'https://huggingface.co/nutszebra/sscd_onnx/resolve/main/sscd_disc_mixup.onnx';
const MEGA_MODEL_PATH = path.join(reidModelsDir, 'megadescriptor-t224.onnx');
const SSCD_MODEL_PATH = path.join(reidModelsDir, 'sscd_disc_mixup.onnx');
const CUSTOM_YOLO_PATH = path.join(customModelsDir, 'fursuit_head_yolo.onnx');
const CUSTOM_MEGA_PATH = path.join(customModelsDir, 'fursuit_mega.onnx');
const CUSTOM_ADAPTER_PATH = path.join(customModelsDir, 'fursuit_reid_adapter.onnx');

// Grounding DINO dot-separated prompt tuned specifically for tight fursuit heads, mascot heads, and human faces
const GDINO_PROMPT = 'animal head. mascot head. fursuit head. human face.';

// Zero-shot SigLIP 2 SO400M verifier prompts to reject paws, tails, capes/torsos, and blurry background blobs
const HEAD_POS_PROMPTS = [
  'a close-up photo of a fursuit animal head face with eyes and nose',
  'a close-up photo of a fox wolf dog cat mascot head face',
  'a close-up photo of a real human person face looking at camera',
  'a close-up photo of a protogen fursuit glowing helmet visor head',
  'a close-up photo of an animal skull mask head with antlers',
];
const JUNK_NEG_PROMPTS = [
  'a fluffy fursuit paw glove hand with paw pads without a face',
  'a close-up of a furry hand paw pad glove',
  'an animal tail sticking up without a face',
  'a jacket torso cape clothing body without a head',
];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface RawDetection {
  label: string;
  score: number;
  box: { xmin: number; ymin: number; xmax: number; ymax: number };
}

let siglipTokenizer: Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>> | null = null;
let siglipProcessor: Awaited<ReturnType<typeof AutoProcessor.from_pretrained>> | null = null;
let siglipVisionModel: Awaited<ReturnType<typeof SiglipVisionModel.from_pretrained>> | null = null;
let siglipTextModel: Awaited<ReturnType<typeof SiglipTextModel.from_pretrained>> | null = null;
let gdinoProcessor: Awaited<ReturnType<typeof AutoProcessor.from_pretrained>> | null = null;
let gdinoModel: Awaited<ReturnType<typeof AutoModelForZeroShotObjectDetection.from_pretrained>> | null = null;
let customYoloSession: ort.InferenceSession | null = null;
let customYoloSize = 640;
let customAdapterSession: ort.InferenceSession | null = null;
let headPosVecs: Float32Array[] = [];
let junkNegVecs: Float32Array[] = [];
let megaSession: ort.InferenceSession | null = null;
let sscdSession: ort.InferenceSession | null = null;
let loadPromise: Promise<void> | null = null;

function hasValidFile(fp: string, minBytes: number): boolean {
  try {
    return fs.existsSync(fp) && fs.statSync(fp).size >= minBytes;
  } catch {
    return false;
  }
}

function reportProgress(stage: string | null) {
  parentPort?.postMessage({ type: 'progress', stage });
}

function l2Normalize(vec: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < vec.length; i += 1) sum += vec[i] * vec[i];
  const norm = Math.sqrt(sum);
  if (!Number.isFinite(norm) || norm <= 1e-12) return vec;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i += 1) out[i] = vec[i] / norm;
  return out;
}

async function ensureOnnxFile(url: string, destPath: string, label: string): Promise<void> {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 1_000_000) return;
  reportProgress(`Загрузка ${label}...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Не удалось загрузить ${label}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const tmpPath = `${destPath}.tmp`;
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, destPath);
}

async function ensureModelsLoaded(): Promise<void> {
  const detectorReady = Boolean(customYoloSession || (gdinoProcessor && gdinoModel));
  if (siglipVisionModel && siglipTextModel && detectorReady && megaSession && sscdSession) return;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      // Cap ONNX intra-op threads to avoid P+E core oversubscription thrashing on modern multi-core CPUs (4-5x faster!)
      const onnxThreads = Math.min(8, Math.max(2, Math.floor(os.cpus().length / 2)));
      const ortSessionOpts: ort.InferenceSession.SessionOptions = {
        executionProviders: ['cpu'],
        intraOpNumThreads: onnxThreads,
        interOpNumThreads: 1,
      };
      const tfSessionOpts = {
        dtype: 'q8',
        session_options: { intraOpNumThreads: onnxThreads, interOpNumThreads: 1 },
      } as Record<string, unknown>;

      // 1. Head Detector: prefer user-trained custom YOLO11 ONNX (~40-60ms/photo!), fallback to Grounding DINO
      if (hasValidFile(CUSTOM_YOLO_PATH, 500_000)) {
        reportProgress('Загрузка вашей модели YOLO11 (быстрое выделение голов)...');
        customYoloSession = await ort.InferenceSession.create(CUSTOM_YOLO_PATH, ortSessionOpts);
        const meta = (customYoloSession as unknown as { inputMetadata?: Array<{ shape?: Array<number | string> }> })
          .inputMetadata;
        const h = Number(meta?.[0]?.shape?.[2] || 640);
        customYoloSize = Number.isFinite(h) && h >= 320 && h <= 1024 ? h : 640;
        gdinoProcessor = null;
        gdinoModel = null;
      } else {
        reportProgress('Загрузка Grounding DINO (точное выделение голов и лиц)...');
        const [gProc, gMod] = await Promise.all([
          AutoProcessor.from_pretrained(DETECTOR_MODEL_ID),
          AutoModelForZeroShotObjectDetection.from_pretrained(DETECTOR_MODEL_ID, tfSessionOpts),
        ]);
        gdinoProcessor = gProc;
        gdinoModel = gMod;
        customYoloSession = null;
      }

      // 2. Re-ID Backbone: prefer user fine-tuned MegaDescriptor ONNX if installed, else built-in
      const useCustomMega = hasValidFile(CUSTOM_MEGA_PATH, 1_000_000);
      if (!useCustomMega) {
        await ensureOnnxFile(MEGA_MODEL_URL, MEGA_MODEL_PATH, 'MegaDescriptor Re-ID');
      }
      await ensureOnnxFile(SSCD_MODEL_URL, SSCD_MODEL_PATH, 'SSCD Re-ID');

      reportProgress(
        useCustomMega
          ? 'Загрузка вашей MegaDescriptor + SSCD...'
          : 'Загрузка MegaDescriptor + SSCD (точное узнавание сьютов)...'
      );
      const [mega, sscd] = await Promise.all([
        ort.InferenceSession.create(useCustomMega ? CUSTOM_MEGA_PATH : MEGA_MODEL_PATH, ortSessionOpts),
        ort.InferenceSession.create(SSCD_MODEL_PATH, ortSessionOpts),
      ]);
      megaSession = mega;
      sscdSession = sscd;

      // Optional user-trained 1280d Re-ID residual adapter
      if (hasValidFile(CUSTOM_ADAPTER_PATH, 10_000)) {
        reportProgress('Загрузка вашего Re-ID адаптера...');
        customAdapterSession = await ort.InferenceSession.create(CUSTOM_ADAPTER_PATH, ortSessionOpts);
      } else {
        customAdapterSession = null;
      }

      reportProgress('Загрузка SigLIP 2 SO400M (смысловой поиск)...');
      const [tok, proc, visMod, txtMod] = await Promise.all([
        AutoTokenizer.from_pretrained(SIGLIP_MODEL_ID),
        AutoProcessor.from_pretrained(SIGLIP_MODEL_ID),
        SiglipVisionModel.from_pretrained(SIGLIP_MODEL_ID, tfSessionOpts),
        SiglipTextModel.from_pretrained(SIGLIP_MODEL_ID, tfSessionOpts),
      ]);
      siglipTokenizer = tok;
      siglipProcessor = proc;
      siglipVisionModel = visMod;
      siglipTextModel = txtMod;

      // Precompute zero-shot crop verifier text embeddings once (~200ms total)
      headPosVecs = [];
      for (const p of HEAD_POS_PROMPTS) headPosVecs.push(await computeSiglipTextEmbedding(p));
      junkNegVecs = [];
      for (const n of JUNK_NEG_PROMPTS) junkNegVecs.push(await computeSiglipTextEmbedding(n));

      reportProgress(null);
      parentPort?.postMessage({ type: 'ready' });
    } catch (err) {
      loadPromise = null;
      reportProgress(null);
      throw err;
    }
  })();

  return loadPromise;
}

async function fileToRawImage(filePath: string, maxDim = 800): Promise<{ raw: RawImage; width: number; height: number }> {
  const { data, info } = await sharp(filePath, { failOn: 'none' })
    .rotate()
    .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const raw = new RawImage(new Uint8ClampedArray(data), info.width, info.height, info.channels as 1 | 2 | 3 | 4);
  return { raw, width: info.width, height: info.height };
}

async function bufferToNchwTensor(
  buf: Buffer,
  size: number,
  mean: [number, number, number],
  std: [number, number, number],
  flip = false
): Promise<ort.Tensor> {
  let pipe = sharp(buf, { failOn: 'none' }).resize(size, size, { fit: 'cover' });
  if (flip) pipe = pipe.flop();
  const { data } = await pipe.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const plane = size * size;
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i += 1) {
    out[i] = (data[i * 3] / 255 - mean[0]) / std[0];
    out[plane + i] = (data[i * 3 + 1] / 255 - mean[1]) / std[1];
    out[2 * plane + i] = (data[i * 3 + 2] / 255 - mean[2]) / std[2];
  }
  return new ort.Tensor('float32', out, [1, 3, size, size]);
}

async function runFlipAveragedOnnx(
  sess: ort.InferenceSession,
  buf: Buffer,
  size: number,
  mean: [number, number, number],
  std: [number, number, number]
): Promise<Float32Array> {
  const inName = sess.inputNames[0];
  const outName = sess.outputNames[0];
  const tOrig = await bufferToNchwTensor(buf, size, mean, std, false);
  const tFlip = await bufferToNchwTensor(buf, size, mean, std, true);
  const rOrig = await sess.run({ [inName]: tOrig });
  const rFlip = await sess.run({ [inName]: tFlip });
  const v1 = l2Normalize(new Float32Array(rOrig[outName].data as Float32Array));
  const v2 = l2Normalize(new Float32Array(rFlip[outName].data as Float32Array));
  const avg = new Float32Array(v1.length);
  for (let i = 0; i < v1.length; i += 1) avg[i] = v1[i] + v2[i];
  return l2Normalize(avg);
}

// Specialized Fursuit / Individual Re-ID vector: Flip-Averaged MegaDescriptor-T-224 (768d) + SSCD-disc-mixup (512d) = 1280d
// Automatically applies custom user-trained Re-ID adapter (fursuit_reid_adapter.onnx) if installed!
async function computeReIdEmbedding(imgBuf: Buffer): Promise<Float32Array> {
  if (!megaSession || !sscdSession) throw new Error('Re-ID models not loaded');
  const megaVec = await runFlipAveragedOnnx(megaSession, imgBuf, 224, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
  const sscdVec = await runFlipAveragedOnnx(sscdSession, imgBuf, 320, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);

  const fused = new Float32Array(megaVec.length + sscdVec.length);
  for (let i = 0; i < megaVec.length; i += 1) fused[i] = megaVec[i] * 0.74;
  for (let i = 0; i < sscdVec.length; i += 1) fused[megaVec.length + i] = sscdVec[i] * 0.67;
  const baseNorm = l2Normalize(fused);

  if (customAdapterSession && baseNorm.length === 1280) {
    const inName = customAdapterSession.inputNames[0];
    const outName = customAdapterSession.outputNames[0];
    const tIn = new ort.Tensor('float32', baseNorm, [1, 1280]);
    const res = await customAdapterSession.run({ [inName]: tIn });
    return l2Normalize(new Float32Array(res[outName].data as Float32Array));
  }
  return baseNorm;
}

async function computeSiglipImageEmbedding(raw: RawImage): Promise<Float32Array> {
  if (!siglipProcessor || !siglipVisionModel) throw new Error('SigLIP Vision not loaded');
  const inputs = await (siglipProcessor as unknown as (img: RawImage) => Promise<Record<string, unknown>>)(raw);
  const out = await (
    siglipVisionModel as unknown as (inp: Record<string, unknown>) => Promise<{ pooler_output: { data: Float32Array } }>
  )(inputs);
  return l2Normalize(new Float32Array(out.pooler_output.data));
}

async function computeSiglipTextEmbedding(text: string): Promise<Float32Array> {
  if (!siglipTokenizer || !siglipTextModel) throw new Error('SigLIP Text not loaded');
  const clean = text.trim().toLowerCase();
  const inputs = (
    siglipTokenizer as unknown as (
      texts: string[],
      opts: { padding: string; max_length: number; truncation: boolean }
    ) => Record<string, unknown>
  )([clean], { padding: 'max_length', max_length: 64, truncation: true });
  const out = await (
    siglipTextModel as unknown as (inp: Record<string, unknown>) => Promise<{ pooler_output: { data: Float32Array } }>
  )(inputs);
  return l2Normalize(new Float32Array(out.pooler_output.data));
}

async function computeSiglipTextEnsemble(texts: string[]): Promise<Float32Array> {
  const valid = texts.map((t) => t.trim()).filter(Boolean);
  if (valid.length === 0) throw new Error('Empty query');
  if (valid.length === 1) return computeSiglipTextEmbedding(valid[0]);

  const vecs: Float32Array[] = [];
  for (const t of valid) {
    vecs.push(await computeSiglipTextEmbedding(t));
  }
  const acc = new Float32Array(vecs[0].length);
  for (const v of vecs) {
    for (let i = 0; i < acc.length; i += 1) acc[i] += v[i];
  }
  return l2Normalize(acc);
}

function boxIoU(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

function boxContainment(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const minArea = Math.min(a.w * a.h, b.w * b.h);
  return minArea > 0 ? inter / minArea : 0;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function vecDot(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < len; i += 1) s += a[i] * b[i];
  return s;
}

async function runCustomYolo(baseBuf: Buffer, imgW: number, imgH: number): Promise<RawDetection[]> {
  if (!customYoloSession) return [];
  const sz = customYoloSize;
  const scale = Math.min(sz / Math.max(1, imgW), sz / Math.max(1, imgH));
  const nw = Math.max(1, Math.round(imgW * scale));
  const nh = Math.max(1, Math.round(imgH * scale));
  const padX = Math.floor((sz - nw) / 2);
  const padY = Math.floor((sz - nh) / 2);

  const { data } = await sharp(baseBuf, { failOn: 'none' })
    .resize(nw, nh, { fit: 'fill' })
    .extend({
      top: padY,
      bottom: sz - nh - padY,
      left: padX,
      right: sz - nw - padX,
      background: { r: 114, g: 114, b: 114 },
    })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const plane = sz * sz;
  const tensorData = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i += 1) {
    tensorData[i] = data[i * 3] / 255;
    tensorData[plane + i] = data[i * 3 + 1] / 255;
    tensorData[2 * plane + i] = data[i * 3 + 2] / 255;
  }

  const inName = customYoloSession.inputNames[0];
  const outName = customYoloSession.outputNames[0];
  const res = await customYoloSession.run({
    [inName]: new ort.Tensor('float32', tensorData, [1, 3, sz, sz]),
  });

  const outTensor = res[outName];
  const dims = outTensor.dims;
  const out = outTensor.data as Float32Array;
  if (dims.length !== 3) return [];

  // Ultralytics YOLOv8/11 ONNX exports [1, 4 + numClasses, numAnchors] (e.g. [1, 6, 8400])
  const channelsFirst = dims[1] < dims[2];
  const numChannels = channelsFirst ? Number(dims[1]) : Number(dims[2]);
  const numAnchors = channelsFirst ? Number(dims[2]) : Number(dims[1]);
  const numClasses = Math.max(1, numChannels - 4);
  const classNames = ['fursuit_head', 'human_face'];

  const results: RawDetection[] = [];
  for (let a = 0; a < numAnchors; a += 1) {
    let bestScore = 0;
    let bestCls = 0;
    for (let c = 0; c < numClasses; c += 1) {
      const sc = channelsFirst ? out[(4 + c) * numAnchors + a] : out[a * numChannels + 4 + c];
      if (sc > bestScore) {
        bestScore = sc;
        bestCls = c;
      }
    }
    const minScore = bestCls === 1 ? 0.34 : 0.3;
    if (bestScore < minScore) continue;

    const cx = channelsFirst ? out[0 * numAnchors + a] : out[a * numChannels + 0];
    const cy = channelsFirst ? out[1 * numAnchors + a] : out[a * numChannels + 1];
    const bw = channelsFirst ? out[2 * numAnchors + a] : out[a * numChannels + 2];
    const bh = channelsFirst ? out[3 * numAnchors + a] : out[a * numChannels + 3];

    const xmin = clamp01((cx - bw / 2 - padX) / nw);
    const ymin = clamp01((cy - bh / 2 - padY) / nh);
    const xmax = clamp01((cx + bw / 2 - padX) / nw);
    const ymax = clamp01((cy + bh / 2 - padY) / nh);
    if (xmax - xmin < 0.022 || ymax - ymin < 0.022) continue;

    results.push({
      label: classNames[bestCls] || 'fursuit_head',
      score: bestScore,
      box: { xmin, ymin, xmax, ymax },
    });
  }
  return results;
}

async function runGroundingDino(raw: RawImage, width: number, height: number): Promise<RawDetection[]> {
  if (!gdinoProcessor || !gdinoModel) return [];
  const inputs = await (
    gdinoProcessor as unknown as (img: RawImage, text: string) => Promise<Record<string, unknown>>
  )(raw, GDINO_PROMPT);
  const outputs = await (gdinoModel as unknown as (inp: Record<string, unknown>) => Promise<unknown>)(inputs);
  const post = (
    gdinoProcessor as unknown as {
      post_process_grounded_object_detection: (
        out: unknown,
        inputIds: unknown,
        opts: { threshold: number; text_threshold: number; target_sizes: number[][] }
      ) => Array<{ boxes: number[][]; scores: number[]; labels: string[] }>;
    }
  ).post_process_grounded_object_detection(outputs, inputs.input_ids, {
    threshold: 0.22,
    text_threshold: 0.22,
    target_sizes: [[height, width]],
  })[0];

  if (!post) return [];
  const results: RawDetection[] = [];
  for (let i = 0; i < post.boxes.length; i += 1) {
    const [xmin, ymin, xmax, ymax] = post.boxes[i];
    results.push({
      label: String(post.labels[i] || ''),
      score: Number(post.scores[i] || 0),
      box: {
        xmin: clamp01(xmin / Math.max(1, width)),
        ymin: clamp01(ymin / Math.max(1, height)),
        xmax: clamp01(xmax / Math.max(1, width)),
        ymax: clamp01(ymax / Math.max(1, height)),
      },
    });
  }
  return results;
}

async function verifyHeadCropWithSiglip(
  cropBuf: Buffer,
  detScore: number,
  sharpness: number
): Promise<{ ok: boolean; bestPos: number; bestJunk: number }> {
  if (headPosVecs.length === 0 || junkNegVecs.length === 0) {
    return { ok: true, bestPos: 1, bestJunk: 0 };
  }
  const { data, info } = await sharp(cropBuf, { failOn: 'none' })
    .resize(256, 256, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = new RawImage(new Uint8ClampedArray(data), info.width, info.height, info.channels as 1 | 2 | 3 | 4);
  const vec = await computeSiglipImageEmbedding(raw);

  let bestPos = -1;
  for (const pv of headPosVecs) {
    const s = vecDot(vec, pv);
    if (s > bestPos) bestPos = s;
  }
  let bestJunk = -1;
  for (const nv of junkNegVecs) {
    const s = vecDot(vec, nv);
    if (s > bestJunk) bestJunk = s;
  }

  // Reject clear paws, tails, or clothing torsos detected as heads
  if (bestJunk > bestPos - 0.004 && detScore < 0.52) {
    return { ok: false, bestPos, bestJunk };
  }
  // Reject blurry bokeh / featureless back-of-head blobs
  if (sharpness < 115 && bestPos < 0.085 && detScore < 0.45) {
    return { ok: false, bestPos, bestJunk };
  }
  // Reject very weak non-head detections
  if (detScore < 0.3 && bestPos < 0.03 && bestJunk > bestPos) {
    return { ok: false, bestPos, bestJunk };
  }
  return { ok: true, bestPos, bestJunk };
}

function refineSubjectBoxes(rawList: RawDetection[]): Array<{ box: Box; score: number }> {
  const candidates: Array<{ box: Box; score: number; label: string; area: number }> = [];

  for (const det of rawList) {
    if (det.score < 0.22) continue;

    const x = clamp01(det.box.xmin);
    const y = clamp01(det.box.ymin);
    const w = clamp01(det.box.xmax) - x;
    const h = clamp01(det.box.ymax) - y;
    if (w < 0.025 || h < 0.025) continue;

    // Grounding DINO boxes are already accurate; tiny 3% margin avoids clipping ear tips without inflating frames
    const padX = w * 0.03;
    const padY = h * 0.03;
    const rx = clamp01(x - padX);
    const ry = clamp01(y - padY);
    const rw = Math.min(1 - rx, w + padX * 2);
    const rh = Math.min(1 - ry, h + padY * 2);

    candidates.push({
      box: { x: rx, y: ry, w: rw, h: rh },
      score: det.score,
      label: det.label,
      area: rw * rh,
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  // 1. Unwrap giant wrapper boxes that enclose 2+ distinct smaller head boxes (separates hugging/adjacent fursuits!)
  const nonWrappers = candidates.filter((cand, idx) => {
    if (cand.area < 0.26) return true;
    const inner = candidates.filter(
      (other, j) =>
        j !== idx &&
        other.area < cand.area * 0.68 &&
        other.area >= 0.03 &&
        boxContainment(cand.box, other.box) > 0.72
    );
    const distinct: typeof inner = [];
    for (const item of inner) {
      if (distinct.every((d) => boxIoU(d.box, item.box) < 0.32)) distinct.push(item);
    }
    return distinct.length < 2;
  });

  // 2. Clean NMS + strict sub-part suppression (always drop inner ear/eye boxes nested inside a full head!)
  const kept: Array<{ box: Box; score: number; label: string; area: number }> = [];
  for (const cand of nonWrappers) {
    let handled = false;
    let replacedIdx = -1;
    for (let i = 0; i < kept.length; i += 1) {
      const existing = kept[i];
      const iou = boxIoU(existing.box, cand.box);
      const contain = boxContainment(existing.box, cand.box);

      if (iou > 0.42) {
        // Same head detected twice: prefer tighter head box if comparable score
        if (cand.area < existing.area * 0.75 && existing.area > 0.16 && cand.score >= existing.score * 0.75) {
          kept[i] = cand;
          replacedIdx = i;
        }
        handled = true;
        break;
      }

      if (contain > 0.72) {
        if (cand.area <= existing.area) {
          // Smaller sub-part (ear, eye, muzzle) inside an already-kept head -> ALWAYS drop
          handled = true;
          break;
        } else {
          // Existing was a tiny sub-part (< 35%) inside a real full head (cand) -> replace the sub-part!
          if (existing.area < cand.area * 0.35 && cand.area <= 0.55) {
            kept[i] = cand;
            replacedIdx = i;
          }
          handled = true;
          break;
        }
      }
    }

    if (replacedIdx >= 0) {
      const rep = kept[replacedIdx];
      for (let j = kept.length - 1; j >= 0; j -= 1) {
        if (j === replacedIdx) continue;
        if (boxIoU(rep.box, kept[j].box) > 0.42 || boxContainment(rep.box, kept[j].box) > 0.72) {
          kept.splice(j, 1);
          if (j < replacedIdx) replacedIdx -= 1;
        }
      }
    }

    if (!handled) {
      kept.push(cand);
    }
    if (kept.length >= 50) break;
  }

  return kept.map(({ box, score }) => ({ box, score }));
}

async function computeNativeSharpness(rawRegionBuf: Buffer): Promise<number> {
  const { data, info } = await sharp(rawRegionBuf)
    .resize({ width: 112, height: 112, fit: 'inside', withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  if (w < 4 || h < 4) return 0;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const lap = -4 * data[i] + data[i - 1] + data[i + 1] + data[i - w] + data[i + w];
      sum += lap;
      sumSq += lap * lap;
      n += 1;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

const MIN_CROP_SHARPNESS = 70;

async function detectAndExtractSubjectCrops(
  imagePath: string,
  saveCropsDir: string | null
): Promise<{
  rawFull: RawImage;
  baseBuf: Buffer;
  subjects: Array<{
    id: string;
    cropFilename: string;
    box: Box;
    score: number;
    embedding: Float32Array;
  }>;
}> {
  const baseBuf = await sharp(imagePath, { failOn: 'none' })
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer();
  const meta = await sharp(baseBuf).metadata();
  const imgW = meta.width || 1;
  const imgH = meta.height || 1;

  const { raw: rawFull, width: rawW, height: rawH } = await fileToRawImage(imagePath, 768);
  const usingCustomYolo = Boolean(customYoloSession);
  const rawDetections = usingCustomYolo
    ? await runCustomYolo(baseBuf, imgW, imgH)
    : await runGroundingDino(rawFull, rawW, rawH);

  let boxes = refineSubjectBoxes(rawDetections);

  // Fallback for extreme close-ups where head fills the whole frame
  if (boxes.length === 0) {
    boxes = [{ box: { x: 0.08, y: 0.04, w: 0.84, h: 0.86 }, score: 0.4 }];
  }

  // Extract crops & filter out blurry bokeh (+ paws/tails/torsos via SigLIP 2 for Grounding DINO or low-conf YOLO hits)
  const candidateCrops: Array<{
    box: Box;
    score: number;
    cropBuf: Buffer;
    sharpness: number;
    verifiedOk: boolean;
    bestPos: number;
  }> = [];

  for (const item of boxes) {
    const left = Math.max(0, Math.min(imgW - 2, Math.floor(item.box.x * imgW)));
    const top = Math.max(0, Math.min(imgH - 2, Math.floor(item.box.y * imgH)));
    const width = Math.max(2, Math.min(imgW - left, Math.floor(item.box.w * imgW)));
    const height = Math.max(2, Math.min(imgH - top, Math.floor(item.box.h * imgH)));

    const nativeRegion = await sharp(baseBuf).extract({ left, top, width, height }).toBuffer();
    const sharpness = await computeNativeSharpness(nativeRegion);

    const cropBuf = await sharp(nativeRegion)
      .resize({ width: 256, height: 256, fit: 'cover', position: 'centre' })
      .webp({ quality: 84 })
      .toBuffer();

    const siglipCheck =
      usingCustomYolo && item.score >= 0.45
        ? { ok: true, bestPos: 0.2, bestJunk: 0 }
        : await verifyHeadCropWithSiglip(cropBuf, item.score, sharpness);

    candidateCrops.push({
      box: item.box,
      score: item.score,
      cropBuf,
      sharpness,
      verifiedOk: sharpness >= MIN_CROP_SHARPNESS && siglipCheck.ok,
      bestPos: siglipCheck.bestPos,
    });
  }

  let selectedCrops = candidateCrops.filter((c) => c.verifiedOk);
  if (selectedCrops.length === 0 && candidateCrops.length > 0) {
    // Keep the single strongest candidate if all were borderline
    candidateCrops.sort((a, b) => b.bestPos * 2 + b.score - (a.bestPos * 2 + a.score));
    selectedCrops = [candidateCrops[0]];
  }

  const subjects: Array<{
    id: string;
    cropFilename: string;
    box: Box;
    score: number;
    embedding: Float32Array;
  }> = [];

  for (const item of selectedCrops) {
    const embedding = await computeReIdEmbedding(item.cropBuf);

    // Drop overlapping duplicate crop of the exact same head on this photo
    let isSameHeadDup = false;
    for (const prev of subjects) {
      const ov = boxIoU(prev.box, item.box);
      const ct = boxContainment(prev.box, item.box);
      let sim = 0;
      for (let k = 0; k < embedding.length; k += 1) sim += embedding[k] * prev.embedding[k];
      if (ov > 0.45 || ((ov > 0.2 || ct > 0.55) && sim > 0.52)) {
        isSameHeadDup = true;
        break;
      }
    }
    if (isSameHeadDup) continue;

    const detId = `det_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const cropFilename = `${detId}.webp`;
    if (saveCropsDir) {
      await sharp(item.cropBuf).toFile(path.join(saveCropsDir, cropFilename));
    }

    subjects.push({
      id: detId,
      cropFilename,
      box: item.box,
      score: item.score,
      embedding,
    });
  }

  return { rawFull, baseBuf, subjects };
}

interface WorkerRequest {
  reqId: number;
  action: 'warmup' | 'indexPhoto' | 'detectSubjectsOnly' | 'embedCrop' | 'embedText' | 'embedTexts' | 'analyzeQueryImage';
  payload?: Record<string, unknown>;
}

parentPort?.on('message', async (msg: WorkerRequest) => {
  const { reqId, action, payload } = msg;
  try {
    await ensureModelsLoaded();

    if (action === 'warmup') {
      parentPort?.postMessage({ type: 'response', reqId, ok: true, result: { ready: true } });
      return;
    }

    if (action === 'embedText') {
      const text = String(payload?.text || '');
      const vec = await computeSiglipTextEmbedding(text);
      parentPort?.postMessage({
        type: 'response',
        reqId,
        ok: true,
        result: { vec: Array.from(vec) },
      });
      return;
    }

    if (action === 'embedTexts') {
      const texts = Array.isArray(payload?.texts) ? payload.texts.map((x) => String(x || '')) : [];
      const vec = await computeSiglipTextEnsemble(texts);
      parentPort?.postMessage({
        type: 'response',
        reqId,
        ok: true,
        result: { vec: Array.from(vec) },
      });
      return;
    }

    if (action === 'embedCrop') {
      const cropPath = String(payload?.cropPath || '');
      const buf = await fs.promises.readFile(cropPath);
      const vec = await computeReIdEmbedding(buf);
      parentPort?.postMessage({
        type: 'response',
        reqId,
        ok: true,
        result: { vec: Array.from(vec) },
      });
      return;
    }

    if (action === 'detectSubjectsOnly') {
      const imagePath = String(payload?.imagePath || '');
      const cropsDir = String(payload?.cropsDir || '');
      const { subjects } = await detectAndExtractSubjectCrops(imagePath, cropsDir);
      parentPort?.postMessage({
        type: 'response',
        reqId,
        ok: true,
        result: {
          detections: subjects.map((s) => ({
            id: s.id,
            cropFilename: s.cropFilename,
            box: s.box,
            score: s.score,
            embedding: Array.from(s.embedding),
          })),
        },
      });
      return;
    }

    if (action === 'indexPhoto') {
      const imagePath = String(payload?.imagePath || '');
      const cropsDir = String(payload?.cropsDir || '');
      const { rawFull, baseBuf, subjects } = await detectAndExtractSubjectCrops(imagePath, cropsDir);
      // Run sequentially to avoid ONNX Runtime CPU thread-pool contention between sessions
      const semanticVec = await computeSiglipImageEmbedding(rawFull);
      const visualVec = await computeReIdEmbedding(baseBuf);

      parentPort?.postMessage({
        type: 'response',
        reqId,
        ok: true,
        result: {
          semanticVec: Array.from(semanticVec),
          visualVec: Array.from(visualVec),
          detections: subjects.map((s) => ({
            id: s.id,
            cropFilename: s.cropFilename,
            box: s.box,
            score: s.score,
            embedding: Array.from(s.embedding),
          })),
        },
      });
      return;
    }

    if (action === 'analyzeQueryImage') {
      const imagePath = String(payload?.imagePath || '');
      const { rawFull, baseBuf, subjects } = await detectAndExtractSubjectCrops(imagePath, null);
      // Run sequentially to avoid ONNX Runtime CPU thread-pool contention between sessions
      const semanticVec = await computeSiglipImageEmbedding(rawFull);
      const visualVec = await computeReIdEmbedding(baseBuf);

      parentPort?.postMessage({
        type: 'response',
        reqId,
        ok: true,
        result: {
          semanticVec: Array.from(semanticVec),
          visualVec: Array.from(visualVec),
          subjectEmbeddings: subjects.map((s) => Array.from(s.embedding)),
        },
      });
      return;
    }

    throw new Error(`Unknown worker action: ${action}`);
  } catch (err) {
    parentPort?.postMessage({
      type: 'response',
      reqId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
