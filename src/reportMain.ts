import './reportViewer.css';
import { formatDigits } from './utils/bengali';
import { BRAND_LOGO_DATA_URI } from './utils/brandLogo';
import { buildReportDocumentFromPayload } from './utils/reportBuilder';
import {
  canShareReportImageFiles,
  downloadAllPagesZip,
  downloadPagesIndividually,
  ImageFormatKey,
  ImageQualityKey,
  normalizeHisabFilePrefix,
  RenderedReportImage,
  renderReportImages,
  revokeRenderedImageUrls,
  saveRenderedBlob,
  shareRenderedReportImages,
  waitForReportAssetsAndFonts,
} from './utils/reportImageExporter';
import { A4_PAGE_HEIGHT, A4_PAGE_WIDTH, paginateReportHtml } from './utils/reportPaginator';
import { ON_DEVICE_PDF_MESSAGE_TYPE } from './utils/onDevicePdf';
import {
  ON_DEVICE_IMAGES_MESSAGE_TYPE,
  OnDeviceImagePayloadItem,
} from './utils/onDeviceImages';
import { buildPdfFromJpegPages } from './utils/simplePdf';
import { decompressBase64UrlToPayload, extractHashDataToken } from './utils/reportPayload';

/** True when this page is loaded inside the app's hidden iframe to build a PDF on the device. */
function isEmbeddedPdfMode(): boolean {
  try {
    return (
      new URLSearchParams(window.location.search).get('embed') === 'pdf' &&
      window.parent !== window
    );
  } catch {
    return false;
  }
}

function postEmbeddedPdfMessage(
  message: { ok: boolean; buffer?: ArrayBuffer; pageCount?: number; error?: string },
  transfer: Transferable[] = []
): void {
  try {
    window.parent.postMessage(
      { type: ON_DEVICE_PDF_MESSAGE_TYPE, ...message },
      window.location.origin,
      transfer
    );
  } catch {
    // ignore: parent may be gone
  }
}

/** True when this page is loaded inside the app's hidden iframe to build report images on the device. */
function isEmbeddedImageMode(): boolean {
  try {
    return (
      new URLSearchParams(window.location.search).get('embed') === 'image' &&
      window.parent !== window
    );
  } catch {
    return false;
  }
}

function parseEmbeddedImageOptions(): { quality: ImageQualityKey; format: ImageFormatKey } {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('q');
  const fmt = params.get('fmt');
  const quality: ImageQualityKey =
    q === 'standard' || q === 'high' || q === 'ultra' ? q : 'high';
  const format: ImageFormatKey = fmt === 'png' || fmt === 'jpeg' ? fmt : 'png';
  return { quality, format };
}

function postEmbeddedImagesMessage(
  message: {
    ok: boolean;
    pageCount?: number;
    files?: OnDeviceImagePayloadItem[];
    error?: string;
  },
  transfer: Transferable[] = []
): void {
  try {
    window.parent.postMessage(
      { type: ON_DEVICE_IMAGES_MESSAGE_TYPE, ...message },
      window.location.origin,
      transfer
    );
  } catch {
    // ignore: parent may be gone
  }
}

let activeImages: RenderedReportImage[] = [];
let activeResizeCleanup: (() => void) | null = null;

function registerOfflineServiceWorker(): void {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        // Ignore if registration is unavailable in dev or restricted context
      });
    });
  }
}

function escapeText(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytesLabel(bytes: number, lang: 'bn' | 'en'): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  if (kb >= 1024) {
    const mb = (kb / 1024).toFixed(1);
    return lang === 'en' ? `${mb} MB` : `${formatDigits(mb, 'bn')} MB`;
  }
  return lang === 'en' ? `${kb} KB` : `${formatDigits(kb, 'bn')} KB`;
}

function handleCloseOrReturn(): void {
  try {
    window.close();
  } catch {
    // ignore
  }
  setTimeout(() => {
    if (document.visibilityState === 'hidden') return;
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.location.href = new URL('./', window.location.href).href;
  }, 300);
}

function wireCloseButton(): void {
  document.getElementById('report-close-back-btn')?.addEventListener('click', handleCloseOrReturn);
}

function renderEmptyError(root: HTMLElement): void {
  if (activeResizeCleanup) {
    activeResizeCleanup();
    activeResizeCleanup = null;
  }
  revokeRenderedImageUrls(activeImages);
  activeImages = [];

  if (isEmbeddedPdfMode()) {
    postEmbeddedPdfMessage({ ok: false, error: 'Report data could not be loaded' });
  }
  if (isEmbeddedImageMode()) {
    postEmbeddedImagesMessage({ ok: false, error: 'Report data could not be loaded' });
  }
  document.documentElement.lang = 'bn';
  document.title = 'Amar Hisab — Report Not Found';
  root.innerHTML = `
    <div class="report-empty-card">
      <div class="hisab-logo-badge"><img class="hisab-logo-icon" src="${BRAND_LOGO_DATA_URI}" alt="" /><span class="hisab-logo-text">আমার হিসাব</span></div>
      <h1>রিপোর্টের ডেটা পাওয়া যায়নি, অ্যাপ থেকে আবার চেষ্টা করুন।</h1>
      <p>Report data could not be loaded from this link. Please create the report image again from the Amar Hisab app.</p>
      <div class="report-return-row" style="justify-content:center;margin-top:16px;">
        <button type="button" id="report-close-back-btn" class="report-secondary-btn">✕ বন্ধ করুন / ফিরে যান</button>
        <a href="./" class="report-return-link">অ্যাপে ফিরে যান</a>
        <a href="hisab://home" class="report-return-link">অ্যাপ খুলুন</a>
      </div>
      <p style="margin-top:10px;font-size:11.5px;color:#64748b;">ট্যাব বন্ধ না হলে Chrome-এর ব্যাক বা ট্যাব বন্ধ করুন।</p>
    </div>
  `;
  wireCloseButton();
}

/** Real (laid out) content height versus the space available in each mounted page body. */
function measurePageFill(pages: HTMLElement[]): { real: number; avail: number }[] {
  return pages.map((pageEl) => {
    const body = pageEl.querySelector('.report-page-body') as HTMLElement | null;
    const doc = body?.querySelector('.report-document') as HTMLElement | null;
    return { real: doc ? doc.offsetHeight : 0, avail: body ? body.clientHeight : 0 };
  });
}

function mountHiddenPagesRenderHost(
  container: HTMLElement,
  pages: HTMLElement[]
): () => void {
  container.innerHTML = '';
  const frames: { frame: HTMLDivElement; inner: HTMLDivElement }[] = [];

  for (const pageEl of pages) {
    const frame = document.createElement('div');
    frame.className = 'report-page-scale-frame';

    const inner = document.createElement('div');
    inner.className = 'report-page-scale-inner';
    inner.appendChild(pageEl);

    frame.appendChild(inner);
    container.appendChild(frame);
    frames.push({ frame, inner });
  }

  const updateScale = () => {
    const availW = Math.max(260, container.clientWidth || window.innerWidth - 24);
    const scale = Math.min(1, availW / A4_PAGE_WIDTH);
    const scaledW = Math.floor(A4_PAGE_WIDTH * scale);
    const scaledH = Math.ceil(A4_PAGE_HEIGHT * scale);

    for (const { frame, inner } of frames) {
      frame.style.width = `${scaledW}px`;
      frame.style.height = `${scaledH}px`;
      inner.style.transform = `scale(${scale})`;
    }
  };

  updateScale();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScale) : null;
  ro?.observe(container);
  window.addEventListener('resize', updateScale);

  return () => {
    ro?.disconnect();
    window.removeEventListener('resize', updateScale);
  };
}

async function renderReportFromHash(): Promise<void> {
  const root = document.getElementById('viewer-root');
  if (!root) return;

  if (activeResizeCleanup) {
    activeResizeCleanup();
    activeResizeCleanup = null;
  }
  revokeRenderedImageUrls(activeImages);
  activeImages = [];

  const token = extractHashDataToken(window.location.hash);
  if (!token) {
    renderEmptyError(root);
    return;
  }

  const payload = await decompressBase64UrlToPayload(token);
  if (!payload) {
    renderEmptyError(root);
    return;
  }

  const report = buildReportDocumentFromPayload(payload);
  if (!report.hasData || !report.bodyHtml) {
    renderEmptyError(root);
    return;
  }

  const isEn = report.lang === 'en';
  document.documentElement.lang = isEn ? 'en' : 'bn';
  document.title = `Amar Hisab — ${report.title}`;

  let selectedQuality: ImageQualityKey = 'high';
  let selectedFormat: ImageFormatKey = 'png';
  let generationId = 0;

  const langText = isEn ? 'English' : 'বাংলা';

  root.innerHTML = `
    <div class="report-topbar">
      <div class="report-topbar-inner">
        <div class="report-topbar-header">
          <div class="report-topbar-title-wrap">
            <span class="report-topbar-logo"><img class="hisab-logo-icon" src="${BRAND_LOGO_DATA_URI}" alt="" /><span>আমার হিসাব</span></span>
            <h1 class="report-topbar-title">${escapeText(report.title)}</h1>
            <span class="report-topbar-meta">
              ${escapeText(report.periodLabel)} · ${escapeText(langText)} · <span id="page-count-label">${escapeText(
                isEn ? 'Preparing pages...' : 'পেজ তৈরি হচ্ছে...'
              )}</span>
            </span>
          </div>
          <div class="report-topbar-right-controls">
            <span id="image-ready-pill" class="report-ready-pill" hidden>
              ${escapeText(isEn ? 'Image ready' : 'ছবি তৈরি হয়েছে')}
            </span>
            <button type="button" id="report-close-back-btn" class="report-close-back-btn">
              ${escapeText(isEn ? '✕ Close / Back' : '✕ বন্ধ করুন / ফিরে যান')}
            </button>
          </div>
        </div>

        <div class="report-controls-grid">
          <div class="report-control-group">
            <span class="report-control-label">${escapeText(isEn ? 'কোয়ালিটি (Quality):' : 'কোয়ালিটি:')}</span>
            <div class="report-seg-group" role="group" aria-label="কোয়ালিটি">
              <button type="button" class="report-seg-btn" data-quality="standard">স্ট্যান্ডার্ড</button>
              <button type="button" class="report-seg-btn active" data-quality="high">হাই</button>
              <button type="button" class="report-seg-btn" data-quality="ultra">আল্ট্রা</button>
            </div>
          </div>

          <div class="report-control-group">
            <label class="report-long-toggle">
              <input type="checkbox" id="jpeg-format-checkbox" />
              <span>ছোট ফাইল (JPEG)</span>
            </label>
          </div>
        </div>

        <div class="report-topbar-actions" id="primary-actions-bar">
          <button type="button" id="save-image-btn" class="report-save-btn" disabled>
            ছবি সেভ করুন
          </button>
          <button type="button" id="download-zip-btn" class="report-secondary-btn" hidden>
            সব পেজ ZIP
          </button>
          <button type="button" id="download-all-sep-btn" class="report-secondary-btn" hidden>
            প্রতিটি পেজ আলাদা
          </button>
          <button type="button" id="share-image-btn" class="report-share-btn" hidden>
            শেয়ার করুন
          </button>
        </div>

        <div class="report-return-row">
          <a href="./" class="report-return-link">${escapeText(isEn ? 'Return to App' : 'অ্যাপে ফিরে যান')}</a>
          <a href="hisab://home" class="report-return-link">${escapeText(isEn ? 'Open App' : 'অ্যাপ খুলুন')}</a>
          <span class="report-return-note">${escapeText(
            isEn
              ? 'If the tab does not close, use Chrome Back or close the tab.'
              : 'ট্যাব বন্ধ না হলে Chrome-এর ব্যাক বা ট্যাব বন্ধ করুন।'
          )}</span>
        </div>

        <div id="render-status-box" class="report-status-box info">
          <div>${escapeText(isEn ? 'Loading Bengali fonts...' : 'ফন্ট লোড হচ্ছে...')}</div>
        </div>
      </div>
    </div>

    <main class="report-stage">
      <section id="generated-gallery" class="generated-gallery" hidden></section>
      <section id="pages-preview-stack" class="report-pages-stack"></section>
    </main>
  `;

  wireCloseButton();

  const saveImageBtn = document.getElementById('save-image-btn') as HTMLButtonElement | null;
  const zipBtn = document.getElementById('download-zip-btn') as HTMLButtonElement | null;
  const sepBtn = document.getElementById('download-all-sep-btn') as HTMLButtonElement | null;
  const shareImageBtn = document.getElementById('share-image-btn') as HTMLButtonElement | null;
  const jpegCheckbox = document.getElementById('jpeg-format-checkbox') as HTMLInputElement | null;
  const pageCountLabel = document.getElementById('page-count-label');
  const readyPill = document.getElementById('image-ready-pill');
  const statusBox = document.getElementById('render-status-box');
  const pagesStack = document.getElementById('pages-preview-stack');
  const gallerySection = document.getElementById('generated-gallery');

  const qualityBtns = Array.from(
    root.querySelectorAll<HTMLButtonElement>('[data-quality]')
  );

  // Wait for bundled Noto Sans Bengali fonts + SVGs before measuring page breaks
  await waitForReportAssetsAndFonts();
  let paginated = paginateReportHtml(report.bodyHtml, report.lang);

  if (pagesStack) {
    activeResizeCleanup = mountHiddenPagesRenderHost(pagesStack, paginated.pages);

    // Some Android WebViews measure the off-screen sandbox taller than the real layout,
    // which leaves blank space at the bottom of pages. Compare the measured heights with
    // the real mounted heights and, if they differ, paginate again with a correction.
    const realRatios = measurePageFill(paginated.pages)
      .map((fill, i) =>
        paginated.measuredPageHeights[i] > 150 ? fill.real / paginated.measuredPageHeights[i] : null
      )
      .filter((r): r is number => r !== null)
      .sort((a, b) => a - b);
    const medianRatio = realRatios.length > 0 ? realRatios[Math.floor(realRatios.length / 2)] : 1;

    if (paginated.pageCount > 1 && medianRatio < 0.94) {
      const retry = paginateReportHtml(report.bodyHtml, report.lang, {
        measureScale: Math.max(0.5, medianRatio),
      });
      if (retry.pageCount <= paginated.pageCount) {
        activeResizeCleanup?.();
        activeResizeCleanup = null;
        const trialCleanup = mountHiddenPagesRenderHost(pagesStack, retry.pages);
        const overflows = measurePageFill(retry.pages).some((fill) => fill.real > fill.avail + 1);
        if (!overflows) {
          paginated = retry;
          activeResizeCleanup = trialCleanup;
        } else {
          trialCleanup();
          activeResizeCleanup = mountHiddenPagesRenderHost(pagesStack, paginated.pages);
        }
      }
    }
  }

  if (pageCountLabel) {
    pageCountLabel.textContent = isEn
      ? `${paginated.pageCount} ${paginated.pageCount === 1 ? 'page' : 'pages'}`
      : `${formatDigits(paginated.pageCount, 'bn')}টি পেজ`;
  }

  const setStatus = (
    kind: 'info' | 'warn' | 'error' | 'success',
    html: string
  ) => {
    if (!statusBox) return;
    statusBox.hidden = false;
    statusBox.className = `report-status-box ${kind}`;
    statusBox.innerHTML = html;
  };

  const syncControlVisuals = (busy: boolean) => {
    for (const btn of qualityBtns) {
      const q = btn.dataset.quality as ImageQualityKey;
      btn.classList.toggle('active', q === selectedQuality);
      btn.disabled = busy;
    }
    if (jpegCheckbox) {
      jpegCheckbox.checked = selectedFormat === 'jpeg';
      jpegCheckbox.disabled = busy;
    }
    const hasImages = !busy && activeImages.length > 0;
    const isMulti = hasImages && activeImages.length > 1;
    const currentMime = activeImages[0]?.mimeType || (selectedFormat === 'jpeg' ? 'image/jpeg' : 'image/png');
    const canShare = hasImages && canShareReportImageFiles(currentMime);

    if (saveImageBtn) {
      saveImageBtn.disabled = !hasImages;
    }
    if (zipBtn) {
      zipBtn.hidden = !isMulti;
      zipBtn.disabled = !isMulti;
    }
    if (sepBtn) {
      sepBtn.hidden = !isMulti;
      sepBtn.disabled = !isMulti;
    }
    if (shareImageBtn) {
      shareImageBtn.hidden = !canShare;
      shareImageBtn.disabled = !canShare;
    }
    if (readyPill) {
      readyPill.hidden = !hasImages;
    }
  };

  const renderGallery = (images: RenderedReportImage[]) => {
    if (!gallerySection || images.length === 0) return;

    const totalCount = images.length;
    const isMultiPage = totalCount > 1;
    const extLabel = selectedFormat === 'jpeg' ? 'JPEG' : 'PNG';

    setStatus(
      'success',
      isMultiPage
        ? `<div>${escapeText(
            `${formatDigits(totalCount, 'bn')}টি পেজের ${extLabel} ছবি তৈরি হয়েছে। নিচে সোয়াইপ করে দেখুন বা "ছবি সেভ করুন" / "সব পেজ ZIP" চাপুন।`
          )}</div>`
        : `<div>${escapeText(
            `ছবি তৈরি হয়েছে (${images[0].fileName})। সেভ করতে "ছবি সেভ করুন" চাপুন।`
          )}</div>`
    );

    gallerySection.hidden = false;
    gallerySection.innerHTML = `
      <div class="generated-gallery-banner">
        <p class="generated-gallery-hint">ছবি চেপে ধরে 'Download image' বা 'ছবি সেভ' দিয়েও সেভ করা যাবে।</p>
      </div>
      <div class="generated-gallery-scroll">
        ${images
          .map(
            (img, idx) => `
          <article class="generated-image-card">
            <div class="generated-image-card-head">
              <div>
                <div class="generated-image-meta">
                  ${escapeText(
                    totalCount === 1
                      ? img.fileName
                      : `পেজ ${formatDigits(img.pageIndex, 'bn')} / ${formatDigits(totalCount, 'bn')}`
                  )}
                </div>
                <div class="generated-image-sub">
                  ${escapeText(
                    `${formatDigits(img.width, report.lang)} × ${formatDigits(img.height, report.lang)} px · ${formatBytesLabel(img.blob.size, report.lang)}`
                  )}
                </div>
              </div>
              <button type="button" class="report-secondary-btn" data-dl-idx="${idx}">
                ডাউনলোড
              </button>
            </div>
            <img
              src="${img.objectUrl}"
              alt="${escapeText(`${report.title} - page ${img.pageIndex}`)}"
              class="generated-image-preview"
            />
          </article>
        `
          )
          .join('')}
      </div>
    `;

    if (pagesStack) {
      pagesStack.hidden = true;
    }

    gallerySection
      .querySelectorAll<HTMLButtonElement>('[data-dl-idx]')
      .forEach((btn) => {
        btn.addEventListener('click', async () => {
          const i = Number(btn.dataset.dlIdx);
          const item = images[i];
          if (!item) return;
          try {
            const res = await saveRenderedBlob(item.blob, item.fileName);
            if (res.status === 'saved' || res.status === 'downloaded' || res.status === 'shared') {
              const origLabel = btn.textContent;
              btn.textContent = res.status === 'shared' ? 'শেয়ার হয়েছে' : 'সেভ হয়েছে';
              const detail =
                res.status === 'saved' && res.location === 'app'
                  ? 'অ্যাপের ভেতরে সেভ হয়েছে (সেটিংস > সেভ করা ফাইল)।'
                  : res.status === 'saved' && res.path
                    ? `সেভ হয়েছে — ${res.path}`
                    : res.status === 'shared'
                      ? 'শেয়ার মেনুতে দেওয়া হয়েছে, কোথায় সেভ করবেন বেছে নিন।'
                      : `সেভ হয়েছে (${item.fileName})।`;
              setStatus('success', `<div>${escapeText(detail)}</div>`);
              setTimeout(() => {
                btn.textContent = origLabel || 'ডাউনলোড';
              }, 2000);
            } else {
              setStatus('error', '<div>ছবি ডাউনলোড শুরু করা যায়নি। ছবিটি চেপে ধরে সেভ করুন।</div>');
            }
          } catch {
            setStatus('error', '<div>ছবি ডাউনলোড শুরু করা যায়নি। ছবিটি চেপে ধরে সেভ করুন।</div>');
          }
        });
      });
  };

  const generateAllPagesAutomatically = async () => {
    const myGenId = ++generationId;
    revokeRenderedImageUrls(activeImages);
    activeImages = [];
    if (gallerySection) {
      gallerySection.hidden = true;
      gallerySection.innerHTML = '';
    }
    if (pagesStack) {
      pagesStack.hidden = false;
    }
    syncControlVisuals(true);

    let retryWarnNotice = '';
    const initialMsg = `ছবি তৈরি হচ্ছে... পেজ ${formatDigits(1, 'bn')}/${formatDigits(paginated.pageCount, 'bn')}`;
    setStatus(
      'info',
      `
        <div>${escapeText(initialMsg)}</div>
        <div class="report-progress-track">
          <div class="report-progress-fill" style="width:${Math.round(100 / Math.max(1, paginated.pageCount))}%;"></div>
        </div>
      `
    );

    try {
      const images = await renderReportImages({
        pages: paginated.pages,
        filenameBase: report.filenameBase,
        lang: report.lang,
        quality: selectedQuality,
        format: selectedFormat,
        onProgress: (msg, curr, tot) => {
          if (myGenId !== generationId) return;
          const pct = Math.min(100, Math.round((curr / Math.max(1, tot)) * 100));
          const warnHtml = retryWarnNotice
            ? `<div style="color:#b45309;font-size:12px;">${escapeText(retryWarnNotice)}</div>`
            : '';
          setStatus(
            'info',
            `
              <div>${escapeText(msg)}</div>
              ${warnHtml}
              <div class="report-progress-track">
                <div class="report-progress-fill" style="width:${pct}%;"></div>
              </div>
            `
          );
        },
        onRetryWarning: (msg) => {
          if (myGenId !== generationId) return;
          retryWarnNotice = msg;
          setStatus('warn', `<div>${escapeText(msg)}</div>`);
        },
      });

      if (myGenId !== generationId) {
        revokeRenderedImageUrls(images);
        return;
      }

      activeImages = images;
      syncControlVisuals(false);
      renderGallery(images);
    } catch {
      if (myGenId !== generationId) return;
      syncControlVisuals(false);
      setStatus(
        'error',
        `
          <div>ছবি তৈরি হয়নি। দয়া করে "স্ট্যান্ডার্ড" কোয়ালিটি বেছে আবার চেষ্টা করুন।</div>
          <div>
            <button type="button" id="retry-generate-btn" class="report-secondary-btn">আবার চেষ্টা করুন</button>
          </div>
        `
      );
      document.getElementById('retry-generate-btn')?.addEventListener('click', () => {
        selectedQuality = 'standard';
        void generateAllPagesAutomatically();
      });
    }
  };

  qualityBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.quality as ImageQualityKey;
      if (!q || q === selectedQuality) return;
      selectedQuality = q;
      void generateAllPagesAutomatically();
    });
  });

  jpegCheckbox?.addEventListener('change', () => {
    const nextFmt: ImageFormatKey = jpegCheckbox.checked ? 'jpeg' : 'png';
    if (nextFmt === selectedFormat) return;
    selectedFormat = nextFmt;
    void generateAllPagesAutomatically();
  });

  const handleSaveZip = async () => {
    if (activeImages.length === 0 || !zipBtn || !saveImageBtn) return;
    zipBtn.disabled = true;
    saveImageBtn.disabled = true;
    const origSave = saveImageBtn.textContent;
    const origZip = zipBtn.textContent;
    zipBtn.textContent = 'ZIP তৈরি হচ্ছে...';
    try {
      const { filename: zipName, result } = await downloadAllPagesZip(
        activeImages,
        report.filenameBase
      );
      const fallbackZip = `${normalizeHisabFilePrefix(report.filenameBase)}.zip`;
      const detail =
        result.status === 'saved' && result.location === 'app'
          ? 'অ্যাপের ভেতরে সেভ হয়েছে (সেটিংস > সেভ করা ফাইল)।'
          : result.status === 'saved' && result.path
            ? `সেভ হয়েছে — ${result.path}`
            : result.status === 'shared'
              ? 'ZIP শেয়ার মেনুতে দেওয়া হয়েছে, কোথায় সেভ করবেন বেছে নিন।'
              : `সেভ হয়েছে (${zipName || fallbackZip})।`;
      setStatus('success', `<div>${escapeText(detail)}</div>`);
      zipBtn.textContent = result.status === 'shared' ? 'শেয়ার হয়েছে' : 'সেভ হয়েছে';
      setTimeout(() => {
        zipBtn.textContent = origZip || 'সব পেজ ZIP';
        zipBtn.disabled = false;
        saveImageBtn.disabled = false;
        saveImageBtn.textContent = origSave || 'ছবি সেভ করুন';
      }, 2200);
    } catch {
      zipBtn.disabled = false;
      saveImageBtn.disabled = false;
      zipBtn.textContent = origZip || 'সব পেজ ZIP';
      saveImageBtn.textContent = origSave || 'ছবি সেভ করুন';
      setStatus('error', '<div>ZIP তৈরি করা যায়নি। প্রতিটি পেজ আলাদাভাবে সেভ করুন।</div>');
    }
  };

  saveImageBtn?.addEventListener('click', async () => {
    if (activeImages.length === 0) return;
    if (activeImages.length === 1) {
      try {
        const res = await saveRenderedBlob(activeImages[0].blob, activeImages[0].fileName);
        if (res.status === 'saved' || res.status === 'downloaded' || res.status === 'shared') {
          const detail =
            res.status === 'saved' && res.location === 'app'
              ? 'অ্যাপের ভেতরে সেভ হয়েছে (সেটিংস > সেভ করা ফাইল)।'
              : res.status === 'saved' && res.path
                ? `সেভ হয়েছে — ${res.path}`
                : res.status === 'shared'
                  ? 'শেয়ার মেনুতে দেওয়া হয়েছে, কোথায় সেভ করবেন বেছে নিন।'
                  : `সেভ হয়েছে (${activeImages[0].fileName})।`;
          setStatus('success', `<div>${escapeText(detail)}</div>`);
        } else {
          setStatus('error', '<div>ছবি ডাউনলোড শুরু করা যায়নি। নিচের ছবি চেপে ধরে সেভ করুন।</div>');
        }
      } catch {
        setStatus('error', '<div>ছবি ডাউনলোড শুরু করা যায়নি। নিচের ছবি চেপে ধরে সেভ করুন।</div>');
      }
      return;
    }
    await handleSaveZip();
  });

  zipBtn?.addEventListener('click', () => {
    void handleSaveZip();
  });

  sepBtn?.addEventListener('click', async () => {
    if (activeImages.length === 0 || !sepBtn) return;
    sepBtn.disabled = true;
    const orig = sepBtn.textContent;
    try {
      const results = await downloadPagesIndividually(activeImages);
      const firstSavedPath = results.find((r) => r.status === 'saved' && r.path)?.path;
      const savedInApp = results.some((r) => r.status === 'saved' && r.location === 'app');
      const detail = savedInApp
        ? `অ্যাপের ভেতরে সেভ হয়েছে (সেটিংস > সেভ করা ফাইল) · ${formatDigits(activeImages.length, 'bn')}টি পেজ`
        : firstSavedPath
          ? `সেভ হয়েছে — ${firstSavedPath}`
          : `সেভ হয়েছে (${formatDigits(activeImages.length, 'bn')}টি পেজ আলাদাভাবে)।`;
      setStatus('success', `<div>${escapeText(detail)}</div>`);
      sepBtn.textContent = 'সেভ হয়েছে';
      setTimeout(() => {
        sepBtn.textContent = orig || 'প্রতিটি পেজ আলাদা';
        sepBtn.disabled = false;
      }, 2200);
    } catch {
      sepBtn.disabled = false;
      sepBtn.textContent = orig || 'প্রতিটি পেজ আলাদা';
      setStatus('error', '<div>পেজগুলো ডাউনলোড শুরু করা যায়নি। নিচের প্রতিটি ছবির ডাউনলোড চাপুন।</div>');
    }
  });

  shareImageBtn?.addEventListener('click', async () => {
    if (activeImages.length === 0) return;
    try {
      const res = await shareRenderedReportImages(
        activeImages,
        report.title,
        `${report.title} · ${report.periodLabel}`
      );
      if (res === 'shared') {
        setStatus('success', '<div>শেয়ার সম্পন্ন হয়েছে।</div>');
      } else if (res === 'unsupported') {
        syncControlVisuals(false);
      }
    } catch {
      setStatus('warn', '<div>শেয়ার চালু করা যায়নি। "ছবি সেভ করুন" ব্যবহার করুন।</div>');
    }
  });

  // Embedded on-device PDF mode: build the PDF from rendered pages and hand it to the app
  if (isEmbeddedPdfMode()) {
    let renderedForPdf: RenderedReportImage[] = [];
    try {
      renderedForPdf = await renderReportImages({
        pages: paginated.pages,
        filenameBase: report.filenameBase,
        lang: report.lang,
        quality: 'high',
        format: 'jpeg',
      });
      const pdfPages = [];
      for (const img of renderedForPdf) {
        pdfPages.push({
          data: new Uint8Array(await img.blob.arrayBuffer()),
          width: img.width,
          height: img.height,
        });
      }
      const pdfBlob = buildPdfFromJpegPages(pdfPages, { title: report.title });
      const buffer = await pdfBlob.arrayBuffer();
      postEmbeddedPdfMessage({ ok: true, buffer, pageCount: paginated.pageCount }, [buffer]);
    } catch (err) {
      postEmbeddedPdfMessage({
        ok: false,
        error: err instanceof Error ? err.message : 'PDF rendering failed',
      });
    } finally {
      revokeRenderedImageUrls(renderedForPdf);
    }
    return;
  }

  // Embedded on-device IMAGE mode: render pages to images and hand buffers to the app
  if (isEmbeddedImageMode()) {
    const { quality, format } = parseEmbeddedImageOptions();
    let renderedForImage: RenderedReportImage[] = [];
    try {
      renderedForImage = await renderReportImages({
        pages: paginated.pages,
        filenameBase: report.filenameBase,
        lang: report.lang,
        quality,
        format,
      });
      const files: OnDeviceImagePayloadItem[] = [];
      const transfer: Transferable[] = [];
      for (const img of renderedForImage) {
        const buffer = await img.blob.arrayBuffer();
        files.push({
          name: img.fileName,
          mime: img.mimeType,
          width: img.width,
          height: img.height,
          buffer,
        });
        transfer.push(buffer);
      }
      postEmbeddedImagesMessage(
        { ok: true, pageCount: paginated.pageCount, files },
        transfer
      );
    } catch (err) {
      postEmbeddedImagesMessage({
        ok: false,
        error: err instanceof Error ? err.message : 'Image rendering failed',
      });
    } finally {
      revokeRenderedImageUrls(renderedForImage);
    }
    return;
  }

  // Automatically start generating images as soon as the page & fonts are ready
  await generateAllPagesAutomatically();
}

registerOfflineServiceWorker();
void renderReportFromHash();
window.addEventListener('hashchange', () => {
  void renderReportFromHash();
});
