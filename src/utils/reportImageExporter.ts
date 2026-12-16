import { toPng } from 'html-to-image';
import JSZip from 'jszip';
import { Language } from '../types';
import { formatDigits } from './bengali';
import { deliverFileOrFallback, FileExportResult } from './exports';
import { blobToBase64, getNativePlugins, isNativeFileEnvironment } from './nativeFiles';
import { A4_PAGE_HEIGHT, A4_PAGE_WIDTH } from './reportPaginator';

export type ImageQualityKey = 'standard' | 'high' | 'ultra';
export type ImageFormatKey = 'png' | 'jpeg';

export interface RenderedReportImage {
  pageIndex: number; // 1-based
  totalPages: number;
  width: number;
  height: number;
  scaleUsed: number;
  format: ImageFormatKey;
  mimeType: 'image/png' | 'image/jpeg';
  blob: Blob;
  objectUrl: string;
  fileName: string;
  zipEntryName: string;
}

export interface RenderReportImagesOptions {
  pages: HTMLElement[];
  filenameBase: string;
  lang: Language;
  quality: ImageQualityKey;
  format: ImageFormatKey;
  onProgress?: (message: string, current: number, total: number) => void;
  onRetryWarning?: (message: string) => void;
}

const MAX_CANVAS_SIDE = 8000;
const MAX_CANVAS_PIXELS = 16_000_000;

const FONT_EMBED_SPECS = [
  {
    url: './fonts/noto-sans-bengali-bengali-400.woff2',
    weight: 400,
    range:
      'U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0, U+1CD2, U+1CD5-1CD6, U+1CD8, U+1CE1, U+1CEA, U+1CED, U+1CF2, U+1CF5-1CF7, U+200C-200D, U+20B9, U+25CC, U+A8F1',
  },
  {
    url: './fonts/noto-sans-bengali-latin-400.woff2',
    weight: 400,
    range:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
  },
  {
    url: './fonts/noto-sans-bengali-bengali-500.woff2',
    weight: 500,
    range:
      'U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0, U+1CD2, U+1CD5-1CD6, U+1CD8, U+1CE1, U+1CEA, U+1CED, U+1CF2, U+1CF5-1CF7, U+200C-200D, U+20B9, U+25CC, U+A8F1',
  },
  {
    url: './fonts/noto-sans-bengali-latin-500.woff2',
    weight: 500,
    range:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
  },
  {
    url: './fonts/noto-sans-bengali-bengali-600.woff2',
    weight: 600,
    range:
      'U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0, U+1CD2, U+1CD5-1CD6, U+1CD8, U+1CE1, U+1CEA, U+1CED, U+1CF2, U+1CF5-1CF7, U+200C-200D, U+20B9, U+25CC, U+A8F1',
  },
  {
    url: './fonts/noto-sans-bengali-latin-600.woff2',
    weight: 600,
    range:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
  },
  {
    url: './fonts/noto-sans-bengali-bengali-700.woff2',
    weight: 700,
    range:
      'U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0, U+1CD2, U+1CD5-1CD6, U+1CD8, U+1CE1, U+1CEA, U+1CED, U+1CF2, U+1CF5-1CF7, U+200C-200D, U+20B9, U+25CC, U+A8F1',
  },
  {
    url: './fonts/noto-sans-bengali-latin-700.woff2',
    weight: 700,
    range:
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
  },
];

let cachedFontEmbedCssPromise: Promise<string> | null = null;

async function fetchAsDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load bundled font: ${url}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Font FileReader error'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Loads all bundled Noto Sans Bengali WOFF2 files locally and encodes them
 * as base64 data URLs inside @font-face rules so SVG <foreignObject> inside
 * html-to-image always renders authentic Bengali glyphs offline/online.
 */
export function getEmbeddedNotoBengaliFontCss(): Promise<string> {
  if (!cachedFontEmbedCssPromise) {
    cachedFontEmbedCssPromise = (async () => {
      const settled = await Promise.allSettled(
        FONT_EMBED_SPECS.map(async (spec) => ({
          ...spec,
          dataUrl: await fetchAsDataUrl(spec.url),
        }))
      );
      return settled
        .filter(
          (r): r is PromiseFulfilledResult<(typeof FONT_EMBED_SPECS)[number] & { dataUrl: string }> =>
            r.status === 'fulfilled' && Boolean(r.value.dataUrl)
        )
        .map(
          ({ value }) => `@font-face {
  font-family: "Noto Sans Bengali";
  font-style: normal;
  font-weight: ${value.weight};
  font-display: block;
  src: url("${value.dataUrl}") format("woff2");
  unicode-range: ${value.range};
}`
        )
        .join('\n');
    })();
  }
  return cachedFontEmbedCssPromise;
}

export function normalizeHisabFilePrefix(filenameBase: string): string {
  const cleaned = String(filenameBase || 'Amar-Hisab-report')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-');
  if (cleaned.toLowerCase().startsWith('amar-hisab-')) {
    return `Amar-Hisab-${cleaned.slice(11)}`;
  }
  if (cleaned.toLowerCase().startsWith('hisab-')) {
    return `Amar-Hisab-${cleaned.slice(6)}`;
  }
  if (cleaned.toLowerCase() === 'hisab' || cleaned.toLowerCase() === 'amar-hisab') {
    return 'Amar-Hisab';
  }
  return `Amar-Hisab-${cleaned}`;
}

export function getScaleChainForQuality(quality: ImageQualityKey): number[] {
  if (quality === 'ultra') return [4, 3, 2, 1.5];
  if (quality === 'high') return [3, 2, 1.5];
  return [2, 1.5];
}

export async function waitForReportAssetsAndFonts(container?: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await Promise.race([
        Promise.all([
          document.fonts.load('400 13px "Noto Sans Bengali"'),
          document.fonts.load('500 13px "Noto Sans Bengali"'),
          document.fonts.load('600 14px "Noto Sans Bengali"'),
          document.fonts.load('700 16px "Noto Sans Bengali"'),
          document.fonts.ready,
        ]),
        new Promise<void>((resolve) => setTimeout(resolve, 4000)),
      ]);
    } catch {
      // Ignore font API rejection
    }
  }

  if (container) {
    const imgs = Array.from(container.querySelectorAll('img'));
    if (imgs.length > 0) {
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
              })
        )
      );
    }
  }

  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );
}

function yieldForPaint(delayMs = 16): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

function releaseCanvasMemory(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore
  }
}

function isCanvasWithinLimits(width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false;
  if (width > MAX_CANVAS_SIDE || height > MAX_CANVAS_SIDE) return false;
  if (width * height > MAX_CANVAS_PIXELS) return false;
  return true;
}

function isCanvasMostlyBlank(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return true;
  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) return true;

  const cols = 32;
  const rows = 40;
  let nonWhiteCount = 0;

  for (let r = 0; r < rows; r++) {
    const y = Math.min(h - 1, Math.floor(((r + 0.5) / rows) * h));
    for (let c = 0; c < cols; c++) {
      const x = Math.min(w - 1, Math.floor(((c + 0.5) / cols) * w));
      const data = ctx.getImageData(x, y, 1, 1).data;
      if (data[3] > 20 && (data[0] < 246 || data[1] < 246 || data[2] < 246)) {
        nonWhiteCount++;
        if (nonWhiteCount >= 4) return false;
      }
    }
  }
  return true;
}

function decodeImageDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode generated page PNG'));
    img.src = dataUrl;
  });
}

function canvasToVerifiedBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg'
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size < 512) {
            reject(new Error('Generated image blob was empty'));
            return;
          }
          resolve(blob);
        },
        mimeType,
        mimeType === 'image/jpeg' ? 0.92 : undefined
      );
    } catch (err) {
      reject(err);
    }
  });
}

function mountUnscaledRenderHost(pageEl: HTMLElement): {
  host: HTMLDivElement;
  clone: HTMLElement;
} {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = [
    'position: fixed',
    'left: -20000px',
    'top: 0',
    `width: ${A4_PAGE_WIDTH}px`,
    `height: ${A4_PAGE_HEIGHT}px`,
    'background: #ffffff',
    'margin: 0',
    'padding: 0',
    'pointer-events: none',
    'z-index: -1',
  ].join(';');

  const clone = pageEl.cloneNode(true) as HTMLElement;
  clone.style.margin = '0';
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';
  clone.style.borderRadius = '0';
  clone.style.transform = 'none';
  host.appendChild(clone);
  document.body.appendChild(host);
  return { host, clone };
}

async function renderSinglePageToBlobWithFallback(
  pageEl: HTMLElement,
  scaleChain: number[],
  fontEmbedCSS: string,
  mimeType: 'image/png' | 'image/jpeg',
  lang: Language,
  onRetryWarning?: (message: string) => void
): Promise<{ blob: Blob; width: number; height: number; scaleUsed: number }> {
  const { host, clone } = mountUnscaledRenderHost(pageEl);
  let warningEmitted = false;

  const notifyRetry = () => {
    if (!warningEmitted && onRetryWarning) {
      warningEmitted = true;
      onRetryWarning(
        lang === 'en'
          ? 'Retrying at lower quality to fit device memory...'
          : 'ছবি তৈরি হয়নি, কোয়ালিটি কমিয়ে আবার চেষ্টা করছি...'
      );
    }
  };

  let lastError: unknown = null;

  try {
    await waitForReportAssetsAndFonts(clone);

    for (let i = 0; i < scaleChain.length; i++) {
      const scale = scaleChain[i];
      const targetW = Math.round(A4_PAGE_WIDTH * scale);
      const targetH = Math.round(A4_PAGE_HEIGHT * scale);
      if (!isCanvasWithinLimits(targetW, targetH)) {
        continue;
      }

      let canvas: HTMLCanvasElement | null = null;
      try {
        const pngDataUrl = await toPng(clone, {
          width: A4_PAGE_WIDTH,
          height: A4_PAGE_HEIGHT,
          pixelRatio: scale,
          backgroundColor: '#ffffff',
          cacheBust: false,
          fontEmbedCSS,
          style: {
            margin: '0',
            transform: 'none',
            boxShadow: 'none',
            border: 'none',
            borderRadius: '0',
          },
        });

        const img = await decodeImageDataUrl(pngDataUrl);
        const w = img.naturalWidth || targetW;
        const h = img.naturalHeight || targetH;
        if (!isCanvasWithinLimits(w, h)) {
          img.src = '';
          throw new Error('Rendered image exceeded browser canvas bounds');
        }

        canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          img.src = '';
          throw new Error('Canvas 2D context unavailable');
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        img.src = '';

        if (isCanvasMostlyBlank(canvas)) {
          throw new Error('Rendered page image appears blank');
        }

        const blob = await canvasToVerifiedBlob(canvas, mimeType);
        releaseCanvasMemory(canvas);
        canvas = null;

        return { blob, width: w, height: h, scaleUsed: scale };
      } catch (err) {
        lastError = err;
        releaseCanvasMemory(canvas);
        if (i < scaleChain.length - 1) {
          notifyRetry();
          await yieldForPaint(40);
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Image rendering failed');
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

export async function renderReportImages(
  opts: RenderReportImagesOptions
): Promise<RenderedReportImage[]> {
  const {
    pages,
    filenameBase,
    lang,
    quality,
    format,
    onProgress,
    onRetryWarning,
  } = opts;

  if (pages.length === 0) {
    throw new Error(lang === 'en' ? 'No report pages to export' : 'রপ্তানি করার মতো কোনো পেজ নেই');
  }

  const mimeType: 'image/png' | 'image/jpeg' =
    format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const filePrefix = normalizeHisabFilePrefix(filenameBase);
  const fontEmbedCSS = await getEmbeddedNotoBengaliFontCss();
  await waitForReportAssetsAndFonts();

  const total = pages.length;
  const scaleChain = getScaleChainForQuality(quality);
  const results: RenderedReportImage[] = [];

  try {
    for (let i = 0; i < total; i++) {
      const progressText =
        lang === 'en'
          ? `Generating image... page ${i + 1}/${total}`
          : `ছবি তৈরি হচ্ছে... পেজ ${formatDigits(i + 1, 'bn')}/${formatDigits(total, 'bn')}`;
      onProgress?.(progressText, i + 1, total);
      await yieldForPaint(16);

      const { blob, width, height, scaleUsed } = await renderSinglePageToBlobWithFallback(
        pages[i],
        scaleChain,
        fontEmbedCSS,
        mimeType,
        lang,
        onRetryWarning
      );

      const objectUrl = URL.createObjectURL(blob);
      const fileName =
        total === 1 ? `${filePrefix}.${ext}` : `${filePrefix}-page-${i + 1}.${ext}`;

      results.push({
        pageIndex: i + 1,
        totalPages: total,
        width,
        height,
        scaleUsed,
        format,
        mimeType,
        blob,
        objectUrl,
        fileName,
        zipEntryName: `page-${i + 1}.${ext}`,
      });
    }
    return results;
  } catch (err) {
    revokeRenderedImageUrls(results);
    throw err;
  }
}

export function revokeRenderedImageUrls(images: RenderedReportImage[]): void {
  for (const img of images) {
    try {
      URL.revokeObjectURL(img.objectUrl);
    } catch {
      // Ignore
    }
  }
}

export function downloadBlobViaAnchor(blob: Blob, fileName: string): boolean {
  if (!blob || blob.size === 0) {
    throw new Error('Cannot download an empty file');
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  }, 2500);
  return true;
}

export async function saveRenderedBlob(
  blob: Blob,
  fileName: string
): Promise<FileExportResult> {
  return deliverFileOrFallback(blob, fileName, undefined, { category: 'reports' });
}

export async function downloadAllPagesZip(
  images: RenderedReportImage[],
  filenameBase: string
): Promise<{ filename: string; result: FileExportResult }> {
  const zip = new JSZip();
  for (const img of images) {
    zip.file(img.zipEntryName, img.blob);
  }
  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  if (!zipBlob || zipBlob.size === 0) {
    throw new Error('Generated ZIP file was empty');
  }
  const zipName = `${normalizeHisabFilePrefix(filenameBase)}.zip`;
  const result = await deliverFileOrFallback(zipBlob, zipName, undefined, {
    category: 'reports',
  });
  if (result.status === 'failed') {
    throw new Error(result.error || 'ZIP export failed');
  }
  return { filename: zipName, result };
}

export async function downloadPagesIndividually(
  images: RenderedReportImage[]
): Promise<FileExportResult[]> {
  const results: FileExportResult[] = [];
  for (let i = 0; i < images.length; i++) {
    const res = await deliverFileOrFallback(images[i].blob, images[i].fileName, undefined, {
      category: 'reports',
    });
    if (res.status === 'failed') {
      throw new Error(res.error || 'Image export failed');
    }
    results.push(res);
    if (i < images.length - 1 && !isNativeFileEnvironment()) {
      await yieldForPaint(350);
    }
  }
  return results;
}

export function canShareReportImageFiles(mimeType: 'image/png' | 'image/jpeg' = 'image/png'): boolean {
  if (isNativeFileEnvironment()) {
    const plugins = getNativePlugins();
    return Boolean(plugins?.Filesystem?.writeFile && plugins?.Filesystem?.getUri && plugins?.Share?.share);
  }
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    const ext = mimeType === 'image/jpeg' ? 'jpg' : 'png';
    const probeFile = new File([new Blob(['hisab'], { type: mimeType })], `probe.${ext}`, {
      type: mimeType,
    });
    return navigator.canShare({ files: [probeFile] });
  } catch {
    return false;
  }
}

export async function shareRenderedReportImages(
  images: RenderedReportImage[],
  title: string,
  text: string
): Promise<'shared' | 'aborted' | 'unsupported'> {
  if (images.length === 0) return 'unsupported';

  if (isNativeFileEnvironment()) {
    const plugins = getNativePlugins();
    if (!plugins?.Filesystem?.writeFile || !plugins?.Filesystem?.getUri || !plugins?.Share?.share) {
      return 'unsupported';
    }
    try {
      const uris: string[] = [];
      for (const img of images) {
        const base64 = await blobToBase64(img.blob);
        await plugins.Filesystem.writeFile({
          path: img.fileName,
          data: base64,
          directory: 'CACHE',
          recursive: true,
        });
        const uriRes = await plugins.Filesystem.getUri({
          path: img.fileName,
          directory: 'CACHE',
        });
        if (uriRes?.uri) {
          uris.push(uriRes.uri);
        }
      }
      if (uris.length === 0) return 'unsupported';
      await plugins.Share.share({
        title,
        text,
        ...(uris.length === 1 ? { url: uris[0] } : { files: uris }),
        dialogTitle: title,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && /cancel/i.test(err.message)) {
        return 'aborted';
      }
      throw err;
    }
  }

  if (!canShareReportImageFiles(images[0].mimeType)) {
    return 'unsupported';
  }
  const files = images.map(
    (img) => new File([img.blob], img.fileName, { type: img.mimeType })
  );
  if (!navigator.canShare({ files })) {
    return 'unsupported';
  }
  try {
    await navigator.share({
      files,
      title,
      text,
    });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'aborted';
    }
    throw err;
  }
}
