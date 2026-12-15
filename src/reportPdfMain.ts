import { BRAND_LOGO_DATA_URI } from './utils/brandLogo';
import { buildReportDocumentFromPayload } from './utils/reportBuilder';
import { REPORT_PDF_STYLES } from './utils/reportPdfCss';
import { decompressBase64UrlToPayload, extractHashDataToken } from './utils/reportPayload';

function escapeText(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function injectPdfViewerStyles(): void {
  if (document.getElementById('hisab-report-pdf-styles')) return;
  const style = document.createElement('style');
  style.id = 'hisab-report-pdf-styles';
  style.textContent = `
${REPORT_PDF_STYLES}

@media screen {
  body {
    background: #eef2f6;
    color: #0f172a;
    padding-bottom: 40px;
  }
}

.pdf-topbar {
  background: #ffffff;
  border-bottom: 1px solid #cbd5e1;
  padding: 12px 16px;
  position: sticky;
  top: 0;
  z-index: 40;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
}

.pdf-topbar-inner {
  max-width: 840px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pdf-topbar-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.pdf-topbar-brand {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
}

.pdf-topbar-logo {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #fff8eb;
  color: #0f172a;
  border: 1.5px solid #e87503;
  border-radius: 7px;
  padding: 3px 10px;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0;
  white-space: nowrap;
  flex-shrink: 0;
}

.pdf-topbar-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.4;
  min-width: 0;
  overflow-wrap: anywhere;
}

.pdf-topbar-meta {
  font-size: 12.5px;
  font-weight: 600;
  color: #0f766e;
}

.pdf-actions-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pdf-primary-btn {
  background: #e2136e;
  color: #ffffff;
  border: none;
  border-radius: 10px;
  min-height: 44px;
  padding: 10px 18px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
  cursor: pointer;
  white-space: nowrap;
}

.pdf-primary-btn:hover {
  background: #b80f5a;
}

.pdf-close-btn {
  background: #ffffff;
  color: #0f172a;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  min-height: 42px;
  padding: 8px 14px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.4;
  cursor: pointer;
  white-space: nowrap;
}

.pdf-close-btn:hover {
  background: #f8fafc;
  border-color: #94a3b8;
}

.pdf-hint-box {
  background: #f0fdfa;
  border: 1px solid #99f6e4;
  color: #0f766e;
  border-radius: 10px;
  padding: 9px 12px;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.45;
}

.pdf-nav-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: #475569;
}

.pdf-nav-link {
  color: #e2136e;
  font-weight: 700;
  text-decoration: none;
  padding: 4px 8px;
  border-radius: 8px;
  background: #fde7f1;
}

.pdf-nav-link:hover {
  text-decoration: underline;
}

.pdf-nav-note {
  color: #64748b;
  font-size: 11.5px;
}

.pdf-sheet-stage {
  max-width: 840px;
  margin: 18px auto 0 auto;
  padding: 0 12px;
}

.pdf-sheet-paper {
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 28px 32px;
  box-shadow: 0 4px 18px rgba(15, 23, 42, 0.08);
}

.pdf-empty-card {
  max-width: 540px;
  margin: 48px auto;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 12px;
  padding: 28px 22px;
  text-align: center;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.06);
}

@media (max-width: 640px) {
  .pdf-sheet-paper {
    padding: 16px 14px;
  }
}

@media print {
  .no-print {
    display: none !important;
  }
  html,
  body {
    background: #ffffff !important;
    padding: 0 !important;
    margin: 0 !important;
  }
  .pdf-sheet-stage {
    max-width: none !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  .pdf-sheet-paper {
    border: none !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    padding: 0 !important;
  }
}
`;
  document.head.appendChild(style);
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

function wireCloseAndReturnHandlers(): void {
  const closeBtn = document.getElementById('pdf-close-back-btn');
  closeBtn?.addEventListener('click', handleCloseOrReturn);
}

function renderEmptyError(root: HTMLElement): void {
  document.documentElement.lang = 'bn';
  document.title = 'Amar Hisab — PDF Report Not Found';
  root.innerHTML = `
    <div class="pdf-empty-card no-print">
      <div class="hisab-logo-badge"><img class="hisab-logo-icon" src="${BRAND_LOGO_DATA_URI}" alt="" /><span class="hisab-logo-text">আমার হিসাব</span></div>
      <h1 style="margin:14px 0 8px 0;font-size:18px;font-weight:700;">রিপোর্টের ডেটা পাওয়া যায়নি, অ্যাপ থেকে আবার চেষ্টা করুন।</h1>
      <p style="margin:0 0 16px 0;font-size:13px;color:#475569;">Report data could not be loaded from this link.</p>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-bottom:12px;">
        <button type="button" id="pdf-close-back-btn" class="pdf-close-btn">✕ বন্ধ করুন / ফিরে যান</button>
        <a href="./" class="pdf-nav-link">অ্যাপে ফিরে যান</a>
        <a href="hisab://home" class="pdf-nav-link">অ্যাপ খুলুন</a>
      </div>
      <div class="pdf-nav-note">ট্যাব বন্ধ না হলে Chrome-এর ব্যাক বা ট্যাব বন্ধ করুন।</div>
    </div>
  `;
  wireCloseAndReturnHandlers();
}

async function renderFallbackPdfPage(): Promise<void> {
  injectPdfViewerStyles();
  const root = document.getElementById('pdf-viewer-root');
  if (!root) return;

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

  const savePdfLabel = isEn ? 'Save PDF' : 'PDF সেভ করুন';
  const closeLabel = isEn ? '✕ Close / Back' : '✕ বন্ধ করুন / ফিরে যান';
  const returnAppLabel = isEn ? 'Return to App' : 'অ্যাপে ফিরে যান';
  const openAppLabel = isEn ? 'Open App' : 'অ্যাপ খুলুন';
  const printHint = isEn
    ? 'Choose "Save as PDF". Margins: Default, Headers and footers: Off.'
    : 'Save as PDF বেছে নিন। Margins: Default, Headers and footers: বন্ধ।';
  const tabHint = isEn
    ? 'If the tab does not close, use Chrome Back or close the tab.'
    : 'ট্যাব বন্ধ না হলে Chrome-এর ব্যাক বা ট্যাব বন্ধ করুন।';

  root.innerHTML = `
    <div class="pdf-topbar no-print">
      <div class="pdf-topbar-inner">
        <div class="pdf-topbar-head">
          <div class="pdf-topbar-brand">
            <span class="pdf-topbar-logo"><img class="hisab-logo-icon" src="${BRAND_LOGO_DATA_URI}" alt="" /><span>আমার হিসাব</span></span>
            <h1 class="pdf-topbar-title">${escapeText(report.title)}</h1>
            <span class="pdf-topbar-meta">${escapeText(report.periodLabel)}</span>
          </div>
          <button type="button" id="pdf-close-back-btn" class="pdf-close-btn">${escapeText(closeLabel)}</button>
        </div>

        <div class="pdf-actions-row">
          <button type="button" id="pdf-save-print-btn" class="pdf-primary-btn">${escapeText(savePdfLabel)}</button>
        </div>

        <div class="pdf-hint-box">${escapeText(printHint)}</div>

        <div class="pdf-nav-links">
          <a href="./" class="pdf-nav-link">${escapeText(returnAppLabel)}</a>
          <a href="hisab://home" class="pdf-nav-link">${escapeText(openAppLabel)}</a>
          <span class="pdf-nav-note">${escapeText(tabHint)}</span>
        </div>
      </div>
    </div>

    <main class="pdf-sheet-stage">
      <div class="pdf-sheet-paper">
        ${report.bodyHtml}
      </div>
    </main>
  `;

  wireCloseAndReturnHandlers();
  const printBtn = document.getElementById('pdf-save-print-btn');
  printBtn?.addEventListener('click', () => {
    window.print();
  });
}

void renderFallbackPdfPage();
window.addEventListener('hashchange', () => {
  void renderFallbackPdfPage();
});
