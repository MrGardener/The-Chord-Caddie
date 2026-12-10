// Photo reader: cleans up a photo, reads it offline with the files in ocr/, and returns songs.
import type { OcrLine } from './layout';
import { songsFromOcr, type FoundSong } from './split';

/** Roughly what the first use downloads, shown to the player. */
export const READER_SIZE_MB = 6;

export interface ReadProgress {
  /** 1-based photo being read. */
  photo: number;
  total: number;
  /** 0-100 for this photo. */
  percent: number;
  /** True while the reader itself is still being fetched or started. */
  starting: boolean;
}

export interface PrepareOptions {
  /** Longest side after scaling. */
  size: number;
  /** Flatten uneven lighting and whiten faint print from the other side of the page. */
  clean: boolean;
  /** Paper-relative brightness at or below which a mark is full ink. */
  inkBelow?: number;
  /** Paper-relative brightness at or above which a mark is paper. */
  paperAbove?: number;
}
export const DEFAULT_PREPARE: PrepareOptions = { size: 2400, clean: true };

/** Photo → grayscale canvas, upright, scaled, with the paper evened out. */
export async function preparePhoto(file: Blob, opts: PrepareOptions = DEFAULT_PREPARE): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = opts.size / Math.max(bmp.width, bmp.height);
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const img = ctx.getImageData(0, 0, w, h);
  grayAndClean(img.data, w, h, opts.clean, opts.inkBelow ?? 0.5, opts.paperAbove ?? 0.9);
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** In place: grayscale, then (optionally) divide out the paper shade and push faint marks to white. */
export function grayAndClean(px: Uint8ClampedArray, w: number, h: number, clean: boolean, ink = 0.5, paperAt = 0.9): void {
  const n = w * h;
  const gray = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) gray[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000;
  if (clean) {
    // Paper shade: bright-ish value of each block, smoothed.
    const B = 24;
    const bw = Math.ceil(w / B), bh = Math.ceil(h / B);
    const bg = new Float32Array(bw * bh);
    for (let by = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++) {
        const hist = new Uint16Array(256);
        let cnt = 0;
        for (let y = by * B; y < Math.min(h, by * B + B); y++) {
          for (let x = bx * B; x < Math.min(w, bx * B + B); x++) { hist[gray[y * w + x]]++; cnt++; }
        }
        let acc = 0, v = 255;
        for (; v > 0; v--) { acc += hist[v]; if (acc >= cnt * 0.2) break; }
        bg[by * bw + bx] = Math.max(v, 1);
      }
    }
    const smooth = new Float32Array(bg.length);
    for (let by = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++) {
        let sum = 0, c = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const yy = by + dy, xx = bx + dx;
          if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) { sum += bg[yy * bw + xx]; c++; }
        }
        smooth[by * bw + bx] = sum / c;
      }
    }
    // Marks darker than `ink` (a share of the paper's brightness) stay; fainter ones (bleed-through) fade to white.
    for (let y = 0; y < h; y++) {
      const fy = Math.min(bh - 1, Math.max(0, (y + 0.5) / B - 0.5));
      const y0 = Math.floor(fy), y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.min(bw - 1, Math.max(0, (x + 0.5) / B - 0.5));
        const x0 = Math.floor(fx), x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
        const paper =
          (smooth[y0 * bw + x0] * (1 - tx) + smooth[y0 * bw + x1] * tx) * (1 - ty) +
          (smooth[y1 * bw + x0] * (1 - tx) + smooth[y1 * bw + x1] * tx) * ty;
        const r = gray[y * w + x] / paper; // 1 = paper
        const t = (r - ink) / (paperAt - ink);
        gray[y * w + x] = Math.round(255 * Math.min(1, Math.max(0, t)));
      }
    }
  }
  for (let i = 0; i < n; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = gray[i]; px[i * 4 + 3] = 255; }
}

interface Worker {
  setParameters(p: Record<string, string>): Promise<unknown>;
  recognize(img: unknown, opts: object, out: object): Promise<{ data: { blocks: RawBlock[] | null } }>;
  terminate(): Promise<unknown>;
}
interface RawBox { x0: number; y0: number; x1: number; y1: number }
interface RawWord { text: string; confidence: number; bbox: RawBox; symbols?: { text: string; bbox: RawBox }[] }
interface RawBlock { paragraphs: { lines: { words: RawWord[] }[] }[] }

export function blocksToLines(blocks: RawBlock[] | null | undefined): OcrLine[] {
  return (blocks ?? []).flatMap((b) =>
    b.paragraphs.flatMap((p) => p.lines.map((l) => ({ words: l.words.map(({ text, confidence, bbox, symbols }) => ({
      text,
      confidence,
      bbox,
      // Letter boxes tell a full-height # from a small raised 7.
      ...(symbols?.length ? { symbols: symbols.map((s) => ({ text: s.text, bbox: s.bbox })) } : {}),
    })) }))),
  );
}

const assetUrl = (p: string) => new URL(p, document.baseURI).href;

async function startWorker(onStatus: (progress: number, loading: boolean) => void): Promise<Worker> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('spa', 1, {
    workerPath: assetUrl('ocr/worker.min.js'),
    corePath: assetUrl('ocr'),
    langPath: assetUrl('ocr'),
    gzip: true,
    workerBlobURL: false,
    cacheMethod: 'none',
    logger: (m: { status: string; progress: number }) => onStatus(m.progress, m.status !== 'recognizing text'),
  });
  await worker.setParameters({ preserve_interword_spaces: '1' });
  return worker as unknown as Worker;
}

/** One reader that keeps the photo reader loaded between pages, so the engine downloads and starts only once. */
export interface PageReader {
  read(file: Blob, onProgress?: (percent: number, starting: boolean) => void): Promise<OcrLine[]>;
  close(): Promise<void>;
}

export function createPageReader(opts: PrepareOptions = DEFAULT_PREPARE): PageReader {
  let worker: Promise<Worker> | null = null;
  let current: (percent: number, starting: boolean) => void = () => {};
  return {
    async read(file, onProgress = () => {}) {
      current = onProgress;
      onProgress(0, true);
      worker ??= startWorker((p, loading) => current(loading ? 0 : Math.round(p * 100), loading));
      let w: Worker;
      try { w = await worker; } catch (e) { worker = null; throw e; }
      onProgress(0, false);
      const canvas = await preparePhoto(file, opts);
      const { data } = await w.recognize(canvas, {}, { blocks: true });
      return blocksToLines(data.blocks);
    },
    async close() {
      const w = worker;
      worker = null;
      if (w) await (await w.catch(() => null))?.terminate();
    },
  };
}

/** Reads each photo and returns the lines found on each. */
export async function readLines(
  files: Blob[],
  onProgress: (p: ReadProgress) => void,
  opts: PrepareOptions = DEFAULT_PREPARE,
): Promise<OcrLine[][]> {
  const reader = createPageReader(opts);
  try {
    const pages: OcrLine[][] = [];
    for (let i = 0; i < files.length; i++) {
      pages.push(await reader.read(files[i], (percent, starting) => onProgress({ photo: i + 1, total: files.length, percent, starting })));
    }
    return pages;
  } finally {
    await reader.close();
  }
}

/** Reads each photo and returns the songs found, in order. */
export async function readPhotos(
  files: Blob[],
  onProgress: (p: ReadProgress) => void,
  opts: PrepareOptions = DEFAULT_PREPARE,
): Promise<FoundSong[]> {
  return songsFromOcr(await readLines(files, onProgress, opts));
}
