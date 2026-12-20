import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderDown,
  Loader2,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { getReportPageUrl, REPORT_MAX_URL_LENGTH, REPORT_PAGE_URL } from '../config/reportViewer';
import { HisabData, Language } from '../types';
import { formatDigits } from '../utils/bengali';
import { isNativeCapacitor } from '../utils/notifications';
import { blobToBase64, getNativePlugins } from '../utils/nativeFiles';
import { emitSavedFileNotice } from '../utils/deviceSavedFiles';
import { deliverFileOrFallback } from '../utils/exports';
import { API_BASE } from '../utils/aiClient';
import { generateReportPdfOnDevice } from '../utils/onDevicePdf';
import {
  buildCompactReportPayload,
  buildReportDocumentFromPayload,
} from '../utils/reportBuilder';
import {
  LegacyOrCurrentReportKind,
  normalizeReportKind,
  ReportKind,
} from '../utils/reportCatalog';
import { exportReportCsv } from '../utils/reportCsv';
import {
  copyReportLinkToClipboard,
  openReportLinkExternally,
} from '../utils/reportLinkOpener';
import { sanitizePdfDownloadFilename } from '../utils/reportPdfCss';
import {
  CompactReportPayload,
  compressPayloadToBase64Url,
} from '../utils/reportPayload';
import { ReportKindSelector } from './ReportKindSelector';
import {
  buildReportOptionsFromForm,
  createInitialReportFormState,
  ReportOptionsFormState,
  ReportOptionsPanel,
} from './ReportOptionsPanel';

interface ReportPdfModalProps {
  isOpen: boolean;
  initialKind: LegacyOrCurrentReportKind;
  initialMonth: string;
  data: HisabData;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

interface GeneratedPdfState {
  blob: Blob;
  objectUrl: string;
  fileName: string;
  title: string;
  periodLabel: string;
  sizeBytes: number;
}

function formatBytesLabel(bytes: number, lang: Language): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  if (kb >= 1024) {
    const mb = (kb / 1024).toFixed(1);
    return lang === 'en' ? `${mb} MB` : `${formatDigits(mb, 'bn')} MB`;
  }
  return lang === 'en' ? `${kb} KB` : `${formatDigits(kb, 'bn')} KB`;
}

function canSharePdfViaNavigator(blob: Blob, fileName: string): boolean {
  if (typeof navigator === 'undefined' || !('share' in navigator)) return false;
  const nav = navigator as Navigator & { canShare?: (d: { files?: File[] }) => boolean };
  if (typeof nav.canShare !== 'function') return false;
  try {
    const f = new File([blob], fileName, { type: 'application/pdf' });
    return nav.canShare({ files: [f] });
  } catch {
    return false;
  }
}

export const ReportPdfModal: React.FC<ReportPdfModalProps> = ({
  isOpen,
  initialKind,
  initialMonth,
  data,
  onClose,
  onNotify,
}) => {
  const uiLang = data.settings.language;
  const isUiEn = uiLang === 'en';
  const isNative = isNativeCapacitor();

  const [kind, setKind] = useState<ReportKind>(() => normalizeReportKind(initialKind).kind);
  const [form, setForm] = useState<ReportOptionsFormState>(() =>
    createInitialReportFormState(data, initialKind, initialMonth)
  );

  const [phase, setPhase] = useState<'form' | 'loading' | 'ready' | 'error'>('form');
  const [noDataMessage, setNoDataMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [generatedPdf, setGeneratedPdf] = useState<GeneratedPdfState | null>(null);
  const [lastPayload, setLastPayload] = useState<CompactReportPayload | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [nativeBusy, setNativeBusy] = useState<'share' | 'download' | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [fallbackTooLarge, setFallbackTooLarge] = useState(false);
  const [copiedFallback, setCopiedFallback] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const revokeCurrentPdf = (curr: GeneratedPdfState | null) => {
    if (curr?.objectUrl) {
      try {
        URL.revokeObjectURL(curr.objectUrl);
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      abortRef.current = null;
      setGeneratedPdf((prev) => {
        revokeCurrentPdf(prev);
        return null;
      });
      return;
    }

    const normalized = normalizeReportKind(initialKind);
    setKind(normalized.kind);
    setForm(createInitialReportFormState(data, initialKind, initialMonth));
    setPhase('form');
    setNoDataMessage(null);
    setErrorMessage(null);
    setLastPayload(null);
    setSavedNotice(null);
    setNativeBusy(null);
    setCsvBusy(false);
    setFallbackUrl(null);
    setFallbackTooLarge(false);
    setCopiedFallback(false);
    setGeneratedPdf((prev) => {
      revokeCurrentPdf(prev);
      return null;
    });
  }, [isOpen, initialKind, initialMonth, data]);

  if (!isOpen) return null;

  const patchForm = (patch: Partial<ReportOptionsFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setNoDataMessage(null);
  };

  const resolveServerBaseOrigin = (): string => {
    if (!isNative && typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)) {
      return window.location.origin;
    }
    const configured = getReportPageUrl(data.settings?.reportPageUrl || REPORT_PAGE_URL);
    try {
      return new URL(configured).origin;
    } catch {
      return new URL(REPORT_PAGE_URL).origin;
    }
  };

  const handleGeneratePdf = async () => {
    setNoDataMessage(null);
    setErrorMessage(null);
    setSavedNotice(null);
    setFallbackUrl(null);
    setFallbackTooLarge(false);

    const opts = buildReportOptionsFromForm(kind, form, data);
    const payload = buildCompactReportPayload(data, kind, opts);
    if (!payload) {
      setNoDataMessage(
        isUiEn
          ? 'No matching records found for the selected period or filter.'
          : 'নির্বাচিত সময় বা ফিল্টারে কোনো তথ্য পাওয়া যায়নি।'
      );
      return;
    }

    const built = buildReportDocumentFromPayload(payload);
    if (!built.hasData || !built.bodyHtml) {
      setNoDataMessage(
        isUiEn
          ? 'No matching records found for the selected period or filter.'
          : 'নির্বাচিত সময় বা ফিল্টারে কোনো তথ্য পাওয়া যায়নি।'
      );
      return;
    }

    setLastPayload(payload);
    setGeneratedPdf((prev) => {
      revokeCurrentPdf(prev);
      return null;
    });
    setPhase('loading');

    const controller = new AbortController();
    abortRef.current = controller;

    // Server PDF: selectable text, needs the report server to be reachable.
    const generateViaServer = async (): Promise<Blob> => {
      // Own controller so a slow server timeout never cancels the on-device fallback.
      const serverController = new AbortController();
      const abortServer = () => serverController.abort();
      controller.signal.addEventListener('abort', abortServer);
      const timeoutId = setTimeout(abortServer, 45_000);
      try {
        const endpoint = API_BASE
          ? `${API_BASE}/api/report-pdf`
          : isNative
            ? `${resolveServerBaseOrigin()}/api/report-pdf`
            : `${API_BASE}/api/report-pdf`;

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payload }),
          signal: serverController.signal,
        });

        if (!response.ok) {
          throw new Error(`Server returned status ${response.status}`);
        }

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.toLowerCase().includes('pdf')) {
          throw new Error('Unexpected response content type');
        }

        const serverBlob = await response.blob();
        if (!serverBlob || serverBlob.size < 100) {
          throw new Error('Empty PDF returned');
        }
        return serverBlob;
      } finally {
        clearTimeout(timeoutId);
        controller.signal.removeEventListener('abort', abortServer);
      }
    };

    // On-device PDF: no server and no internet needed.
    const generateViaDevice = async (): Promise<Blob> => {
      const result = await generateReportPdfOnDevice(payload, { signal: controller.signal });
      if (!result.blob || result.blob.size < 100) {
        throw new Error('Empty PDF returned');
      }
      return result.blob;
    };

    try {
      // In the installed app go straight to the on-device PDF and use the server only
      // as a backup. On the web the server (selectable text) goes first, then on-device.
      const strategies = isNative
        ? [generateViaDevice, generateViaServer]
        : [generateViaServer, generateViaDevice];

      let blob: Blob | null = null;
      for (const strategy of strategies) {
        if (controller.signal.aborted) break;
        try {
          blob = await strategy();
          break;
        } catch {
          // try the next strategy
        }
      }
      if (!blob) {
        throw new Error('PDF generation failed');
      }

      const fileName = sanitizePdfDownloadFilename(built.filenameBase);
      const objectUrl = URL.createObjectURL(blob);

      setGeneratedPdf({
        blob,
        objectUrl,
        fileName,
        title: built.title,
        periodLabel: built.periodLabel,
        sizeBytes: blob.size,
      });
      setPhase('ready');
    } catch {
      setPhase('error');
      setErrorMessage(
        isUiEn
          ? 'Could not generate the PDF. Please try again, or open in Chrome to save as PDF.'
          : 'PDF তৈরি করা যায়নি। আবার চেষ্টা করুন, অথবা Chrome-এ খুলে PDF সেভ করুন।'
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const handleExportCsv = async () => {
    if (csvBusy) return;
    setNoDataMessage(null);
    setCsvBusy(true);
    try {
      const opts = buildReportOptionsFromForm(kind, form, data);
      const res = await exportReportCsv(data, kind, opts, uiLang);
      if (res.status === 'no_data') {
        setNoDataMessage(
          isUiEn
            ? 'No matching records found for CSV export.'
            : 'CSV তৈরির জন্য নির্বাচিত সময়ে কোনো তথ্য পাওয়া যায়নি।'
        );
        return;
      }
      if (res.status === 'saved' && res.location === 'app') {
        emitSavedFileNotice({
          path: res.path || `AmarHisab/exports/${res.filename || 'report.csv'}`,
          filename: res.filename || 'report.csv',
          category: res.category || 'exports',
        });
      } else if (res.status === 'saved') {
        const savedTarget = res.path || res.filename || '';
        onNotify(isUiEn ? `CSV saved to ${savedTarget}` : `CSV সেভ হয়েছে — ${savedTarget}`);
      } else if (res.status === 'shared') {
        onNotify(
          isUiEn
            ? 'CSV shared. Choose where to save it'
            : 'CSV শেয়ার মেনুতে দেওয়া হয়েছে, কোথায় সেভ করবেন বেছে নিন'
        );
      } else if (res.status === 'downloaded') {
        onNotify(isUiEn ? `CSV exported (${res.filename})` : `CSV সেভ হয়েছে (${res.filename})`);
      } else if (res.status === 'copied') {
        onNotify(isUiEn ? 'CSV copied to clipboard' : 'CSV ডাটা ক্লিপবোর্ডে কপি হয়েছে');
      } else {
        onNotify(isUiEn ? 'CSV export failed. Please try again.' : 'CSV এক্সপোর্ট করা যায়নি। আবার চেষ্টা করুন।');
      }
    } finally {
      setCsvBusy(false);
    }
  };

  const handleBrowserSavePdf = () => {
    if (!generatedPdf) return;
    try {
      const a = document.createElement('a');
      a.href = generatedPdf.objectUrl;
      a.download = generatedPdf.fileName;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setSavedNotice(
        isUiEn
          ? `Saved (${generatedPdf.fileName})`
          : `সেভ হয়েছে (${generatedPdf.fileName})`
      );
      onNotify(isUiEn ? 'PDF download started' : 'সেভ হয়েছে');
    } catch {
      onNotify(isUiEn ? 'Could not start PDF download' : 'PDF ডাউনলোড শুরু করা যায়নি');
    }
  };

  const handleBrowserSharePdf = async () => {
    if (!generatedPdf) return;
    try {
      const file = new File([generatedPdf.blob], generatedPdf.fileName, {
        type: 'application/pdf',
      });
      await navigator.share({
        files: [file],
        title: generatedPdf.title,
        text: `${generatedPdf.title} · ${generatedPdf.periodLabel}`,
      });
      setSavedNotice(isUiEn ? 'Shared' : 'শেয়ার সম্পন্ন হয়েছে');
    } catch {
      // User cancelled or share unavailable
    }
  };

  const handleNativeShareOrOpen = async () => {
    if (!generatedPdf || nativeBusy) return;
    const plugins = getNativePlugins();
    if (!plugins?.Filesystem?.writeFile || !plugins?.Filesystem?.getUri || !plugins?.Share?.share) {
      handleBrowserSavePdf();
      return;
    }
    setNativeBusy('share');
    try {
      const base64 = await blobToBase64(generatedPdf.blob);
      await plugins.Filesystem.writeFile({
        path: generatedPdf.fileName,
        data: base64,
        directory: 'CACHE',
      });
      const uriRes = await plugins.Filesystem.getUri({
        path: generatedPdf.fileName,
        directory: 'CACHE',
      });
      await plugins.Share.share({
        title: generatedPdf.title,
        text: `${generatedPdf.title} · ${generatedPdf.periodLabel}`,
        url: uriRes.uri,
        dialogTitle: isUiEn ? 'Share or Open PDF' : 'PDF শেয়ার বা খুলুন',
      });
      setSavedNotice(isUiEn ? 'Opened / Shared' : 'শেয়ার / খোলা হয়েছে');
    } catch {
      onNotify(
        isUiEn
          ? 'Could not share PDF directly. Try saving to Documents.'
          : 'PDF সরাসরি শেয়ার করা যায়নি। ডাউনলোডে সেভ করে দেখুন।'
      );
    } finally {
      setNativeBusy(null);
    }
  };

  const handleNativeSaveToApp = async () => {
    if (!generatedPdf || nativeBusy) return;
    setNativeBusy('download');
    try {
      const res = await deliverFileOrFallback(
        generatedPdf.blob,
        generatedPdf.fileName,
        undefined,
        {
          category: 'reports',
          dialogTitle: isUiEn ? 'Share or Open PDF' : 'PDF শেয়ার বা খুলুন',
          shareTitle: generatedPdf.title,
          shareText: `${generatedPdf.title} · ${generatedPdf.periodLabel}`,
        }
      );
      if (res.status === 'saved' && res.location === 'app') {
        const noticeMsg = isUiEn
          ? 'Saved in the app (Settings > Saved files). Tap Share to keep a copy outside the app.'
          : 'অ্যাপের ভেতরে সেভ হয়েছে (সেটিংস > সেভ করা ফাইল)। ফোনের বাইরে কপি রাখতে শেয়ার করুন।';
        setSavedNotice(noticeMsg);
        emitSavedFileNotice({
          path: res.path || `AmarHisab/reports/${generatedPdf.fileName}`,
          filename: res.filename || generatedPdf.fileName,
          category: 'reports',
          shareTitle: generatedPdf.title,
          shareText: `${generatedPdf.title} · ${generatedPdf.periodLabel}`,
        });
      } else if (res.status === 'shared') {
        setSavedNotice(isUiEn ? 'Opened / Shared' : 'শেয়ার / খোলা হয়েছে');
      } else if (res.status === 'downloaded') {
        setSavedNotice(
          isUiEn
            ? `Saved (${generatedPdf.fileName})`
            : `সেভ হয়েছে (${generatedPdf.fileName})`
        );
        onNotify(isUiEn ? 'PDF download started' : 'সেভ হয়েছে');
      } else {
        onNotify(
          isUiEn
            ? 'Could not save PDF directly. Try "Share / Open" instead.'
            : 'PDF সরাসরি সেভ করা যায়নি। "শেয়ার / খুলুন" ব্যবহার করুন।'
        );
      }
    } finally {
      setNativeBusy(null);
    }
  };

  const handleOpenChromeFallback = async () => {
    if (!lastPayload) return;
    try {
      const token = await compressPayloadToBase64Url(lastPayload);
      const origin = resolveServerBaseOrigin();
      const basePage = isNative
        ? `${origin}/report-pdf.html`
        : typeof window !== 'undefined'
          ? new URL('./report-pdf.html', window.location.href).href
          : `${origin}/report-pdf.html`;
      const fullUrl = `${basePage}#d=${token}`;
      setFallbackUrl(fullUrl);
      setFallbackTooLarge(fullUrl.length > REPORT_MAX_URL_LENGTH);

      await openReportLinkExternally(fullUrl, isNative);
      onNotify(
        isNative
          ? isUiEn
            ? 'Opened fallback PDF view in Chrome'
            : 'Chrome-এ PDF পেজ খোলা হয়েছে'
          : isUiEn
            ? 'Opened fallback PDF view in new tab'
            : 'নতুন ট্যাবে PDF পেজ খোলা হয়েছে'
      );
    } catch {
      setErrorMessage(
        isUiEn
          ? 'Could not open Chrome automatically. Copy the link below and open it manually.'
          : 'স্বয়ংক্রিয়ভাবে Chrome খোলা যায়নি। নিচের লিংক কপি করে Chrome-এ খুলুন।'
      );
    }
  };

  const handleCopyFallbackUrl = async () => {
    if (!fallbackUrl) return;
    const ok = await copyReportLinkToClipboard(fallbackUrl);
    if (ok) {
      setCopiedFallback(true);
      setTimeout(() => setCopiedFallback(false), 2500);
      onNotify(isUiEn ? 'Link copied' : 'লিংক কপি হয়েছে');
    } else {
      onNotify(isUiEn ? 'Failed to copy link' : 'লিংক কপি করা যায়নি');
    }
  };

  const handleBackToForm = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setGeneratedPdf((prev) => {
      revokeCurrentPdf(prev);
      return null;
    });
    setPhase('form');
    setErrorMessage(null);
    setSavedNotice(null);
    setFallbackUrl(null);
  };

  const switchKind = (nextKind: ReportKind) => {
    setKind(nextKind);
    setNoDataMessage(null);
  };

  const showNavigatorShare =
    !isNative &&
    generatedPdf !== null &&
    canSharePdfViaNavigator(generatedPdf.blob, generatedPdf.fileName);

  const isFamilySelectionEmpty =
    kind === 'family' &&
    ((form.familyMode === 'trip' && (data.bazarHistory || []).length === 0) ||
      (form.familyMode === 'errand' && (data.errands || []).length === 0));

  return (
    <div
      className="fixed inset-0 z-[72] bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 modal-above-nav"
      role="dialog"
      aria-modal="true"
      aria-label={isUiEn ? 'Create PDF Report' : 'PDF রিপোর্ট তৈরি করুন'}
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#1C1923] rounded-t-[24px] sm:rounded-[20px] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden animate-wallet-in">
        {/* Top Header with visible Close button */}
        <div className="px-4 py-3.5 border-b border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#FDE7F1] dark:bg-[#FF4D94]/15 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                {isUiEn ? 'PDF Report' : 'PDF রিপোর্ট'}
              </h2>
              {generatedPdf && (
                <p className="text-[11px] text-[#7A8190] dark:text-slate-400 truncate">
                  {generatedPdf.title} · {generatedPdf.periodLabel}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isUiEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] flex items-center justify-center gap-1 text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#ECECF1] dark:hover:bg-[#2A2536] shrink-0"
          >
            <X className="w-4 h-4 shrink-0" />
            <span>{isUiEn ? 'Close' : 'বন্ধ করুন'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
          {phase === 'form' && (
            <>
              <ReportKindSelector
                selectedKind={kind}
                uiLang={uiLang}
                onSelectKind={switchKind}
              />

              <ReportOptionsPanel
                kind={kind}
                data={data}
                uiLang={uiLang}
                form={form}
                onPatchForm={patchForm}
              />

              {noDataMessage && (
                <div className="rounded-[14px] bg-[#F5A524]/15 border border-[#F5A524]/30 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  {noDataMessage}
                </div>
              )}
            </>
          )}

          {phase === 'loading' && (
            <div className="py-10 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-14 h-14 rounded-full bg-[#FDE7F1] dark:bg-[#FF4D94]/15 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-[#E2136E] dark:text-[#FF4D94] animate-spin" />
              </div>
              <p className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isUiEn ? 'Creating PDF...' : 'PDF তৈরি হচ্ছে...'}
              </p>
              <p className="text-xs text-[#7A8190] dark:text-slate-400 max-w-xs">
                {isUiEn
                  ? 'Rendering crisp A4 layout with Noto Sans Bengali fonts on the server.'
                  : 'বাংলা ফন্ট ও সুন্দর A4 লেআউটে PDF তৈরি করা হচ্ছে।'}
              </p>
            </div>
          )}

          {phase === 'ready' && generatedPdf && (
            <div className="space-y-3.5">
              <button
                type="button"
                onClick={handleBackToForm}
                className="min-h-[36px] px-3 rounded-[12px] wallet-btn-secondary text-xs font-semibold"
              >
                ← {isUiEn ? 'Back / Change Options' : 'ফিরে যান / বিকল্প বদলান'}
              </button>

              <div className="rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-[14px] bg-[#1FA971]/15 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-[#1FA971] dark:text-[#34D399]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#1FA971] dark:text-[#34D399]">
                      {isUiEn ? 'PDF Ready' : 'PDF তৈরি হয়েছে'}
                    </p>
                    <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] break-all mt-0.5">
                      {generatedPdf.fileName}
                    </p>
                    <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-0.5">
                      {generatedPdf.title} · {generatedPdf.periodLabel} ·{' '}
                      {formatBytesLabel(generatedPdf.sizeBytes, uiLang)}
                    </p>
                  </div>
                </div>

                {savedNotice && (
                  <div className="rounded-[12px] bg-[#1FA971]/12 border border-[#1FA971]/30 px-3 py-2 text-xs font-bold text-[#1FA971] dark:text-[#34D399]">
                    {savedNotice}
                  </div>
                )}

                {isNative ? (
                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleNativeShareOrOpen()}
                      disabled={nativeBusy !== null}
                      className="w-full min-h-[48px] px-4 rounded-[14px] wallet-btn-primary text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Share2 className="w-4 h-4 shrink-0" />
                      <span>
                        {nativeBusy === 'share'
                          ? isUiEn
                            ? 'Opening...'
                            : 'খোলা হচ্ছে...'
                          : isUiEn
                            ? 'Share / Open'
                            : 'শেয়ার / খুলুন'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleNativeSaveToApp()}
                      disabled={nativeBusy !== null}
                      className="w-full min-h-[46px] px-4 rounded-[14px] wallet-btn-secondary text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <FolderDown className="w-4 h-4 shrink-0 text-[#E2136E] dark:text-[#FF4D94]" />
                      <span>
                        {nativeBusy === 'download'
                          ? isUiEn
                            ? 'Saving...'
                            : 'সেভ হচ্ছে...'
                          : isUiEn
                            ? 'Save on this device'
                            : 'ডিভাইসে সেভ করুন'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      onClick={handleBrowserSavePdf}
                      className="w-full min-h-[48px] px-4 rounded-[14px] wallet-btn-primary text-sm font-bold flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>{isUiEn ? 'Save PDF' : 'PDF সেভ করুন'}</span>
                    </button>
                    {showNavigatorShare && (
                      <button
                        type="button"
                        onClick={() => void handleBrowserSharePdf()}
                        className="w-full min-h-[46px] px-4 rounded-[14px] wallet-btn-secondary text-sm font-bold flex items-center justify-center gap-2"
                      >
                        <Share2 className="w-4 h-4 shrink-0 text-[#E2136E] dark:text-[#FF4D94]" />
                        <span>{isUiEn ? 'Share' : 'শেয়ার করুন'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {phase === 'error' && (
            <div className="space-y-3.5">
              <button
                type="button"
                onClick={handleBackToForm}
                className="min-h-[36px] px-3 rounded-[12px] wallet-btn-secondary text-xs font-semibold"
              >
                ← {isUiEn ? 'Back / Change Options' : 'ফিরে যান / বিকল্প বদলান'}
              </button>

              <div className="rounded-[18px] bg-[#E8590C]/10 border border-[#E8590C]/30 p-4 space-y-2.5">
                <div className="flex items-start gap-2.5 text-sm font-bold text-[#E8590C] dark:text-[#FB923C]">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void handleGeneratePdf()}
                  className="w-full min-h-[48px] px-4 rounded-[14px] wallet-btn-primary text-sm font-bold flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>{isUiEn ? 'Try Again' : 'আবার চেষ্টা করুন'}</span>
                </button>

                {lastPayload && (
                  <button
                    type="button"
                    onClick={() => void handleOpenChromeFallback()}
                    className="w-full min-h-[46px] px-4 rounded-[14px] wallet-btn-secondary text-xs sm:text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0 text-[#E2136E] dark:text-[#FF4D94]" />
                    <span>
                      {isUiEn ? 'Open in Chrome to Save PDF' : 'Chrome-এ খুলে PDF সেভ করুন'}
                    </span>
                  </button>
                )}

                {fallbackUrl && (
                  <div className="space-y-2 pt-1">
                    {fallbackTooLarge && (
                      <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        {isUiEn
                          ? 'Notice: Very large report link; if Chrome truncates it, filter to a shorter range.'
                          : 'লিংকটি বড় — প্রয়োজনে সময়কাল ছোট করে আবার চেষ্টা করুন।'}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyFallbackUrl()}
                      className="w-full min-h-[42px] px-3 rounded-[12px] border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] flex items-center justify-center gap-1.5"
                    >
                      {copiedFallback ? (
                        <Check className="w-3.5 h-3.5 text-[#1FA971]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedFallback
                          ? isUiEn
                            ? 'Copied'
                            : 'কপি হয়েছে'
                          : isUiEn
                            ? 'Copy Fallback Link'
                            : 'ফলব্যাক লিংক কপি করুন'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        <div className="px-4 py-3 border-t border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] shrink-0">
          {phase === 'form' ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={csvBusy || isFamilySelectionEmpty}
                className="min-h-[48px] px-3.5 rounded-[14px] wallet-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0 text-[#E2136E] dark:text-[#FF4D94]" />
                <span>{isUiEn ? 'CSV' : 'CSV'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleGeneratePdf()}
                disabled={csvBusy || isFamilySelectionEmpty}
                className="flex-1 min-h-[48px] px-4 rounded-[14px] wallet-btn-primary text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>{isUiEn ? 'Create PDF' : 'PDF তৈরি করুন'}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleBackToForm}
                className="min-h-[42px] px-3 rounded-[12px] wallet-btn-secondary text-xs font-bold"
              >
                ← {isUiEn ? 'Back' : 'ফিরে যান'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 rounded-[12px] wallet-btn-secondary text-xs font-bold"
              >
                ✕ {isUiEn ? 'Close' : 'বন্ধ করুন'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
