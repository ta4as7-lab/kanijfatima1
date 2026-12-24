import { ImageFormatKey, ImageQualityKey } from './reportImageExporter';
import { compressPayloadToBase64Url, CompactReportPayload } from './reportPayload';

export const ON_DEVICE_IMAGES_MESSAGE_TYPE = 'hisab-report-images';

export interface OnDeviceImageFile {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
}

export interface OnDeviceImagesResult {
  files: OnDeviceImageFile[];
  pageCount: number;
}

export interface OnDeviceImagePayloadItem {
  name: string;
  mime: string;
  width: number;
  height: number;
  buffer: ArrayBuffer;
}

interface OnDeviceImagesMessage {
  type: typeof ON_DEVICE_IMAGES_MESSAGE_TYPE;
  ok: boolean;
  pageCount?: number;
  files?: OnDeviceImagePayloadItem[];
  error?: string;
}

/**
 * Builds report page images entirely on the device, with no server or internet.
 * A hidden same-origin iframe loads the bundled report viewer (report.html) in
 * "embed=image" mode; it paginates the report into A4 pages, renders them with
 * the bundled Bengali fonts and posts the finished image buffers back.
 */
export async function generateReportImagesOnDevice(
  payload: CompactReportPayload,
  options: {
    quality?: ImageQualityKey;
    format?: ImageFormatKey;
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {}
): Promise<OnDeviceImagesResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('On-device image generation needs a browser environment');
  }

  const quality: ImageQualityKey = options.quality ?? 'high';
  const format: ImageFormatKey = options.format ?? 'png';
  const defaultMime = format === 'jpeg' ? 'image/jpeg' : 'image/png';

  const token = await compressPayloadToBase64Url(payload);
  const pageUrl = new URL('./report.html', window.location.href);
  pageUrl.search = new URLSearchParams({
    embed: 'image',
    q: quality,
    fmt: format,
  }).toString();
  pageUrl.hash = `d=${token}`;

  const timeoutMs = options.timeoutMs ?? 120_000;

  return new Promise<OnDeviceImagesResult>((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.tabIndex = -1;
    iframe.style.cssText =
      'position:fixed;left:-10000px;top:0;width:820px;height:1200px;border:0;opacity:0;pointer-events:none;';

    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      options.signal?.removeEventListener('abort', onAbort);
      if (timer) clearTimeout(timer);
      iframe.remove();
    };

    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      action();
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as OnDeviceImagesMessage | undefined;
      if (!data || data.type !== ON_DEVICE_IMAGES_MESSAGE_TYPE) return;

      if (data.ok && Array.isArray(data.files) && data.files.length > 0) {
        const files: OnDeviceImageFile[] = data.files.map((item) => ({
          blob: new Blob([item.buffer], { type: item.mime || defaultMime }),
          fileName: item.name,
          width: item.width,
          height: item.height,
        }));
        finish(() =>
          resolve({
            files,
            pageCount: data.pageCount ?? files.length,
          })
        );
      } else {
        finish(() => reject(new Error(data.error || 'On-device image generation failed')));
      }
    };

    const onAbort = () => finish(() => reject(new Error('Image generation cancelled')));

    window.addEventListener('message', onMessage);
    options.signal?.addEventListener('abort', onAbort);
    timer = setTimeout(
      () => finish(() => reject(new Error('On-device image generation timed out'))),
      timeoutMs
    );

    if (options.signal?.aborted) {
      onAbort();
      return;
    }

    iframe.src = pageUrl.href;
    document.body.appendChild(iframe);
  });
}
