import { compressPayloadToBase64Url, CompactReportPayload } from './reportPayload';

export const ON_DEVICE_PDF_MESSAGE_TYPE = 'hisab-report-pdf';

export interface OnDevicePdfResult {
  blob: Blob;
  pageCount: number;
}

interface OnDevicePdfMessage {
  type: typeof ON_DEVICE_PDF_MESSAGE_TYPE;
  ok: boolean;
  buffer?: ArrayBuffer;
  pageCount?: number;
  error?: string;
}

/**
 * Builds a report PDF entirely on the device, with no server or internet.
 * A hidden same-origin iframe loads the bundled report viewer (report.html) in
 * "embed=pdf" mode; it paginates the report into A4 pages, renders them to
 * images with the bundled Bengali fonts and posts the finished PDF back.
 */
export async function generateReportPdfOnDevice(
  payload: CompactReportPayload,
  options: { timeoutMs?: number; signal?: AbortSignal } = {}
): Promise<OnDevicePdfResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('On-device PDF needs a browser environment');
  }

  const token = await compressPayloadToBase64Url(payload);
  const pageUrl = new URL('./report.html', window.location.href);
  pageUrl.search = 'embed=pdf';
  pageUrl.hash = `d=${token}`;

  const timeoutMs = options.timeoutMs ?? 120_000;

  return new Promise<OnDevicePdfResult>((resolve, reject) => {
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
      const data = event.data as OnDevicePdfMessage | undefined;
      if (!data || data.type !== ON_DEVICE_PDF_MESSAGE_TYPE) return;

      if (data.ok && data.buffer) {
        const blob = new Blob([data.buffer], { type: 'application/pdf' });
        finish(() => resolve({ blob, pageCount: data.pageCount ?? 0 }));
      } else {
        finish(() => reject(new Error(data.error || 'On-device PDF failed')));
      }
    };

    const onAbort = () => finish(() => reject(new Error('PDF generation cancelled')));

    window.addEventListener('message', onMessage);
    options.signal?.addEventListener('abort', onAbort);
    timer = setTimeout(
      () => finish(() => reject(new Error('On-device PDF timed out'))),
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
