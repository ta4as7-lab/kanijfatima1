import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { HisabData, Language } from '../types';
import { formatDigits } from '../utils/bengali';
import { emitSavedFileNotice } from '../utils/deviceSavedFiles';
import { generateReportImagesOnDevice } from '../utils/onDeviceImages';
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
  canShareReportImageFiles,
  downloadAllPagesZip,
  downloadPagesIndividually,
  ImageFormatKey,
  ImageQualityKey,
  normalizeHisabFilePrefix,
  RenderedReportImage,
  revokeRenderedImageUrls,
  saveRenderedBlob,
  shareRenderedReportImages,
} from '../utils/reportImageExporter';
import { CompactReportPayload } from '../utils/reportPayload';
import { ReportKindSelector } from './ReportKindSelector';
import {
  buildReportOptionsFromForm,
  createInitialReportFormState,
  ReportOptionsFormState,
  ReportOptionsPanel,
} from './ReportOptionsPanel';

export type { ReportKind };

interface ReportImageModalProps {
  isOpen: boolean;
  initialKind: LegacyOrCurrentReportKind;
  initialMonth: string;
  data: HisabData;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

interface GeneratedReportMeta {
  title: string;
  periodLabel: string;
  filenameBase: string;
  lang: Language;
  pageCount: number;
}

function formatBytesLabel(bytes: number, lang: Language): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  if (kb >= 1024) {
    const mb = (kb / 1024).toFixed(1);
    return lang === 'en' ? `${mb} MB` : `${formatDigits(mb, 'bn')} MB`;
  }
  return lang === 'en' ? `${kb} KB` : `${formatDigits(kb, 'bn')} KB`;
}

export const ReportImageModal: React.FC<ReportImageModalProps> = ({
  isOpen,
  initialKind,
  initialMonth,
  data,
  onClose,
  onNotify,
}) => {
  const uiLang = data.settings.language;
  const isUiEn = uiLang === 'en';

  const [kind, setKind] = useState<ReportKind>(() => normalizeReportKind(initialKind).kind);
  const [form, setForm] = useState<ReportOptionsFormState>(() =>
    createInitialReportFormState(data, initialKind, initialMonth)
  );
  const [quality, setQuality] = useState<ImageQualityKey>('high');
  const [format, setFormat] = useState<ImageFormatKey>('png');

  const [phase, setPhase] = useState<'form' | 'loading' | 'ready' | 'error'>('form');
  const [reportMeta, setReportMeta] = useState<GeneratedReportMeta | null>(null);
  const [lastPayload, setLastPayload] = useState<CompactReportPayload | null>(null);
  const [renderedImages, setRenderedImages] = useState<RenderedReportImage[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [noDataMessage, setNoDataMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'save' | 'sep' | 'share' | 'csv' | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const imagesRef = useRef<RenderedReportImage[]>([]);
  const generationIdRef = useRef(0);

  const clearRenderedImages = () => {
    if (imagesRef.current.length > 0) {
      revokeRenderedImageUrls(imagesRef.current);
      imagesRef.current = [];
    }
    setRenderedImages([]);
  };

  useEffect(() => {
    if (!isOpen) {
      generationIdRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      clearRenderedImages();
      return;
    }

    const normalized = normalizeReportKind(initialKind);
    setKind(normalized.kind);
    setForm(createInitialReportFormState(data, initialKind, initialMonth));
    setQuality('high');
    setFormat('png');
    setPhase('form');
    setReportMeta(null);
    setLastPayload(null);
    setErrorMessage(null);
    setSavedNotice(null);
    setNoDataMessage(null);
    setBusyAction(null);
    clearRenderedImages();
  }, [isOpen, initialKind, initialMonth, data]);

  useEffect(() => {
    return () => {
      generationIdRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      if (imagesRef.current.length > 0) {
        revokeRenderedImageUrls(imagesRef.current);
        imagesRef.current = [];
      }
    };
  }, []);

  if (!isOpen) return null;

  const patchForm = (patch: Partial<ReportOptionsFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setNoDataMessage(null);
  };

  const resetGeneratedView = () => {
    generationIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    clearRenderedImages();
    setPhase('form');
    setReportMeta(null);
    setLastPayload(null);
    setErrorMessage(null);
    setSavedNotice(null);
    setBusyAction(null);
  };

  const runOnDeviceGeneration = async (
    payload: CompactReportPayload,
    meta: Omit<GeneratedReportMeta, 'pageCount'>,
    nextQuality: ImageQualityKey,
    nextFormat: ImageFormatKey
  ) => {
    const myGenId = ++generationIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    clearRenderedImages();
    setReportMeta({ ...meta, pageCount: 0 });
    setLastPayload(payload);
    setErrorMessage(null);
    setSavedNotice(null);
    setPhase('loading');

    try {
      const result = await generateReportImagesOnDevice(payload, {
        quality: nextQuality,
        format: nextFormat,
        signal: controller.signal,
      });

      if (myGenId !== generationIdRef.current) return;

      const defaultMime: 'image/png' | 'image/jpeg' =
        nextFormat === 'jpeg' ? 'image/jpeg' : 'image/png';
      const ext = nextFormat === 'jpeg' ? 'jpg' : 'png';
      const builtImages: RenderedReportImage[] = result.files.map((item, idx) => {
        const mimeType: 'image/png' | 'image/jpeg' =
          item.blob.type === 'image/jpeg' || nextFormat === 'jpeg'
            ? 'image/jpeg'
            : defaultMime;
        return {
          pageIndex: idx + 1,
          totalPages: result.pageCount,
          width: item.width,
          height: item.height,
          scaleUsed: 0,
          format: nextFormat,
          mimeType,
          blob: item.blob,
          objectUrl: URL.createObjectURL(item.blob),
          fileName: item.fileName,
          zipEntryName: `page-${idx + 1}.${ext}`,
        };
      });

      imagesRef.current = builtImages;
      setRenderedImages(builtImages);
      setReportMeta({ ...meta, pageCount: result.pageCount });
      setPhase('ready');
    } catch (err) {
      if (myGenId !== generationIdRef.current) return;
      const rawMsg = err instanceof Error ? err.message : '';
      if (/cancel/i.test(rawMsg)) return;

      const isTimeout = /timed out/i.test(rawMsg);
      setErrorMessage(
        isTimeout
          ? isUiEn
            ? 'Creating the report images took too long. Try Standard quality and retry.'
            : 'ছবি তৈরি করতে বেশি সময় লেগেছে। স্ট্যান্ডার্ড কোয়ালিটি বেছে আবার চেষ্টা করুন।'
          : isUiEn
            ? 'Could not create the report images on this device. Please retry.'
            : 'এই ডিভাইসে রিপোর্ট ছবি তৈরি করা যায়নি। আবার চেষ্টা করুন।'
      );
      setPhase('error');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const handleCreateReportImage = async () => {
    if (busyAction || phase === 'loading') return;
    setNoDataMessage(null);
    setErrorMessage(null);
    setSavedNotice(null);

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

    await runOnDeviceGeneration(
      payload,
      {
        title: built.title,
        periodLabel: built.periodLabel,
        filenameBase: built.filenameBase,
        lang: built.lang,
      },
      quality,
      format
    );
  };

  const handleRetry = async () => {
    if (!lastPayload || !reportMeta) {
      await handleCreateReportImage();
      return;
    }
    await runOnDeviceGeneration(
      lastPayload,
      {
        title: reportMeta.title,
        periodLabel: reportMeta.periodLabel,
        filenameBase: reportMeta.filenameBase,
        lang: reportMeta.lang,
      },
      quality,
      format
    );
  };

  const handleQualityChange = (nextQuality: ImageQualityKey) => {
    if (nextQuality === quality) return;
    setQuality(nextQuality);
    if ((phase === 'ready' || phase === 'error') && lastPayload && reportMeta) {
      void runOnDeviceGeneration(
        lastPayload,
        {
          title: reportMeta.title,
          periodLabel: reportMeta.periodLabel,
          filenameBase: reportMeta.filenameBase,
          lang: reportMeta.lang,
        },
        nextQuality,
        format
      );
    }
  };

  const handleFormatChange = (nextFormat: ImageFormatKey) => {
    if (nextFormat === format) return;
    setFormat(nextFormat);
    if ((phase === 'ready' || phase === 'error') && lastPayload && reportMeta) {
      void runOnDeviceGeneration(
        lastPayload,
        {
          title: reportMeta.title,
          periodLabel: reportMeta.periodLabel,
          filenameBase: reportMeta.filenameBase,
          lang: reportMeta.lang,
        },
        quality,
        nextFormat
      );
    }
  };

  const describeSaveResult = (
    status: 'saved' | 'downloaded' | 'shared' | 'copied' | 'failed',
    fileName: string,
    path?: string,
    location?: 'app' | 'device'
  ): string => {
    if (status === 'saved' && location === 'app') {
      emitSavedFileNotice({
        path: path || `AmarHisab/reports/${fileName}`,
        filename: fileName,
        category: 'reports',
      });
      return isUiEn
        ? 'Saved inside the app (Settings > Saved files).'
        : 'অ্যাপের ভেতরে সেভ হয়েছে (সেটিংস > সেভ করা ফাইল)।';
    }
    if (status === 'saved' && path) {
      return isUiEn ? `Saved to ${path}` : `সেভ হয়েছে — ${path}`;
    }
    if (status === 'shared') {
      return isUiEn
        ? 'Opened in share menu. Choose where to save.'
        : 'শেয়ার মেনুতে দেওয়া হয়েছে, কোথায় সেভ করবেন বেছে নিন।';
    }
    return isUiEn ? `Saved (${fileName}).` : `সেভ হয়েছে (${fileName})।`;
  };

  const handleSaveSingleImage = async (img: RenderedReportImage) => {
    if (busyAction) return;
    setSavedNotice(null);
    setBusyAction('save');
    try {
      const res = await saveRenderedBlob(img.blob, img.fileName);
      if (res.status === 'saved' || res.status === 'downloaded' || res.status === 'shared') {
        const detail = describeSaveResult(res.status, img.fileName, res.path, res.location);
        setSavedNotice(detail);
        onNotify(detail);
      } else {
        const errText = isUiEn
          ? 'Could not save the image. Please try again.'
          : 'ছবি সেভ করা যায়নি। আবার চেষ্টা করুন।';
        onNotify(errText);
      }
    } catch {
      onNotify(
        isUiEn
          ? 'Could not save the image. Please try again.'
          : 'ছবি সেভ করা যায়নি। আবার চেষ্টা করুন।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveImages = async () => {
    if (busyAction || renderedImages.length === 0 || !reportMeta) return;
    setSavedNotice(null);
    if (renderedImages.length === 1) {
      await handleSaveSingleImage(renderedImages[0]);
      return;
    }

    setBusyAction('save');
    try {
      const { filename, result } = await downloadAllPagesZip(
        renderedImages,
        reportMeta.filenameBase
      );
      const fallbackZip = `${normalizeHisabFilePrefix(reportMeta.filenameBase)}.zip`;
      const detail = describeSaveResult(
        result.status,
        filename || fallbackZip,
        result.path,
        result.location
      );
      setSavedNotice(detail);
      onNotify(detail);
    } catch {
      onNotify(
        isUiEn
          ? 'Could not save images as ZIP. Try saving each page separately.'
          : 'ZIP হিসেবে সেভ করা যায়নি। প্রতিটি পেজ আলাদাভাবে সেভ করুন।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePagesSeparately = async () => {
    if (busyAction || renderedImages.length <= 1) return;
    setSavedNotice(null);
    setBusyAction('sep');
    try {
      const results = await downloadPagesIndividually(renderedImages);
      const firstSaved = results.find((r) => r.status === 'saved' && r.path);
      const savedInApp = results.some((r) => r.status === 'saved' && r.location === 'app');
      if (savedInApp) {
        const sample = renderedImages[0];
        emitSavedFileNotice({
          path: firstSaved?.path || `AmarHisab/reports/${sample.fileName}`,
          filename: sample.fileName,
          category: 'reports',
        });
      }
      const detail = savedInApp
        ? isUiEn
          ? `Saved ${renderedImages.length} pages inside the app (Settings > Saved files).`
          : `অ্যাপের ভেতরে সেভ হয়েছে (সেটিংস > সেভ করা ফাইল) · ${formatDigits(renderedImages.length, 'bn')}টি পেজ`
        : firstSaved?.path
          ? isUiEn
            ? `Saved ${renderedImages.length} pages to ${firstSaved.path}`
            : `সেভ হয়েছে — ${firstSaved.path}`
          : isUiEn
            ? `Saved ${renderedImages.length} pages.`
            : `সেভ হয়েছে (${formatDigits(renderedImages.length, 'bn')}টি পেজ আলাদাভাবে)।`;
      setSavedNotice(detail);
      onNotify(detail);
    } catch {
      onNotify(
        isUiEn
          ? 'Could not save all pages. Try downloading each card individually.'
          : 'সব পেজ সেভ করা যায়নি। প্রতিটি ছবির ডাউনলোড বাটনে চেষ্টা করুন।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareImages = async () => {
    if (busyAction || renderedImages.length === 0 || !reportMeta) return;
    setBusyAction('share');
    try {
      const res = await shareRenderedReportImages(
        renderedImages,
        reportMeta.title,
        `${reportMeta.title} · ${reportMeta.periodLabel}`
      );
      if (res === 'shared') {
        const msg = isUiEn ? 'Images shared.' : 'শেয়ার সম্পন্ন হয়েছে।';
        setSavedNotice(msg);
        onNotify(msg);
      } else if (res === 'unsupported') {
        onNotify(
          isUiEn
            ? 'Sharing is not supported on this browser. Use Save images instead.'
            : 'এই ব্রাউজারে শেয়ার সাপোর্ট করে না। "ছবি সেভ করুন" ব্যবহার করুন।'
        );
      }
    } catch {
      onNotify(
        isUiEn
          ? 'Could not open share sheet. Use Save images instead.'
          : 'শেয়ার চালু করা যায়নি। "ছবি সেভ করুন" ব্যবহার করুন।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportCsv = async () => {
    if (busyAction) return;
    setNoDataMessage(null);
    setBusyAction('csv');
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
      setBusyAction(null);
    }
  };

  const switchKind = (nextKind: ReportKind) => {
    setKind(nextKind);
    resetGeneratedView();
    setNoDataMessage(null);
  };

  const isFamilySelectionEmpty =
    kind === 'family' &&
    ((form.familyMode === 'trip' && (data.bazarHistory || []).length === 0) ||
      (form.familyMode === 'errand' && (data.errands || []).length === 0));

  const currentMime: 'image/png' | 'image/jpeg' =
    renderedImages[0]?.mimeType || (format === 'jpeg' ? 'image/jpeg' : 'image/png');
  const canShare = renderedImages.length > 0 && canShareReportImageFiles(currentMime);

  const renderQualityAndFormatControls = (disabled: boolean) => (
    <div className="rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
          {isUiEn ? 'Quality' : 'কোয়ালিটি'}
        </span>
        <div className="inline-flex rounded-[10px] border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] p-0.5">
          {([
            { key: 'standard', en: 'Standard', bn: 'স্ট্যান্ডার্ড' },
            { key: 'high', en: 'High', bn: 'হাই' },
            { key: 'ultra', en: 'Ultra', bn: 'আল্ট্রা' },
          ] as const).map((opt) => (
            <button
              key={opt.key}
              type="button"
              disabled={disabled}
              onClick={() => handleQualityChange(opt.key)}
              className={`min-h-[30px] px-2.5 rounded-[8px] text-[11px] font-bold transition-colors disabled:opacity-50 ${
                quality === opt.key
                  ? 'bg-[#E2136E] text-white'
                  : 'text-[#1F2430] dark:text-slate-300 hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]'
              }`}
            >
              {isUiEn ? opt.en : opt.bn}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
          {isUiEn ? 'Format' : 'ফরম্যাট'}
        </span>
        <div className="inline-flex rounded-[10px] border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] p-0.5">
          {([
            { key: 'png', label: 'PNG' },
            { key: 'jpeg', label: 'JPEG' },
          ] as const).map((opt) => (
            <button
              key={opt.key}
              type="button"
              disabled={disabled}
              onClick={() => handleFormatChange(opt.key)}
              className={`min-h-[30px] px-3 rounded-[8px] text-[11px] font-bold transition-colors disabled:opacity-50 ${
                format === opt.key
                  ? 'bg-[#E2136E] text-white'
                  : 'text-[#1F2430] dark:text-slate-300 hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 modal-above-nav"
      role="dialog"
      aria-modal="true"
      aria-label={isUiEn ? 'Create report image' : 'রিপোর্ট ছবি করুন'}
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#1C1923] rounded-t-[24px] sm:rounded-[20px] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden animate-wallet-in">
        {/* Top Modal Header */}
        <div className="px-4 py-3.5 border-b border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#FDE7F1] dark:bg-[#FF4D94]/15 flex items-center justify-center shrink-0">
              <ImageIcon className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                {isUiEn ? 'Create report image' : 'রিপোর্ট ছবি করুন'}
              </h2>
              {reportMeta && phase !== 'form' && (
                <p className="text-[11px] text-[#7A8190] dark:text-slate-400 truncate">
                  {reportMeta.title} · {reportMeta.periodLabel}
                  {phase === 'ready' && renderedImages.length > 0
                    ? isUiEn
                      ? ` · ${renderedImages.length} ${renderedImages.length === 1 ? 'page' : 'pages'}`
                      : ` · ${formatDigits(renderedImages.length, 'bn')}টি পেজ`
                    : ''}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isUiEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content Area */}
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

              {renderQualityAndFormatControls(false)}

              {noDataMessage && (
                <div className="rounded-[14px] bg-[#F5A524]/15 border border-[#F5A524]/30 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  {noDataMessage}
                </div>
              )}
            </>
          )}

          {phase === 'loading' && (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
              <div className="w-12 h-12 rounded-full bg-[#FDE7F1] dark:bg-[#FF4D94]/15 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-[#E2136E] dark:text-[#FF4D94] animate-spin" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isUiEn ? 'Generating pages...' : 'পেজ তৈরি হচ্ছে...'}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-slate-400">
                  {isUiEn
                    ? 'Building sharp report images offline on this device.'
                    : 'অফলাইনে এই ডিভাইসেই রিপোর্টের ছবি তৈরি হচ্ছে।'}
                </p>
              </div>
            </div>
          )}

          {phase === 'error' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={resetGeneratedView}
                className="min-h-[36px] px-3 rounded-[12px] wallet-btn-secondary text-xs font-semibold"
              >
                ← {isUiEn ? 'Change Options' : 'বিকল্প বদলান'}
              </button>

              {renderQualityAndFormatControls(false)}

              <div className="rounded-[14px] bg-[#E8590C]/10 border border-[#E8590C]/30 px-3.5 py-3 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#E8590C] dark:text-[#FB923C] shrink-0 mt-0.5" />
                <div className="space-y-2 min-w-0">
                  <p className="text-xs font-semibold text-[#E8590C] dark:text-[#FB923C]">
                    {errorMessage ||
                      (isUiEn
                        ? 'Could not create the report images.'
                        : 'রিপোর্ট ছবি তৈরি করা যায়নি।')}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleRetry()}
                    className="min-h-[36px] px-3.5 rounded-[10px] wallet-btn-primary text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>{isUiEn ? 'Retry' : 'আবার চেষ্টা করুন'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {phase === 'ready' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={resetGeneratedView}
                  className="min-h-[36px] px-3 rounded-[12px] wallet-btn-secondary text-xs font-semibold"
                >
                  ← {isUiEn ? 'Change Options' : 'বিকল্প বদলান'}
                </button>
                <span className="text-[11px] font-bold text-[#1FA971] dark:text-[#34D399]">
                  {isUiEn
                    ? `${renderedImages.length} ${renderedImages.length === 1 ? 'page' : 'pages'} ready`
                    : `${formatDigits(renderedImages.length, 'bn')}টি পেজ তৈরি`}
                </span>
              </div>

              {renderQualityAndFormatControls(busyAction !== null)}

              {savedNotice && (
                <div className="rounded-[12px] bg-[#1FA971]/12 border border-[#1FA971]/30 px-3 py-2 text-xs font-semibold text-[#1FA971] dark:text-[#34D399]">
                  {savedNotice}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {renderedImages.map((img) => (
                  <article
                    key={img.pageIndex}
                    className="rounded-[14px] border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] overflow-hidden"
                  >
                    <div className="px-3 py-2 flex items-center justify-between gap-2 border-b border-[#ECECF1] dark:border-[#2A2536]">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                          {renderedImages.length === 1
                            ? img.fileName
                            : isUiEn
                              ? `Page ${img.pageIndex} / ${img.totalPages}`
                              : `পেজ ${formatDigits(img.pageIndex, 'bn')} / ${formatDigits(img.totalPages, 'bn')}`}
                        </p>
                        <p className="text-[10px] text-[#7A8190] dark:text-slate-400">
                          {formatDigits(img.width, uiLang)} × {formatDigits(img.height, uiLang)} px ·{' '}
                          {formatBytesLabel(img.blob.size, uiLang)} ·{' '}
                          {img.format === 'jpeg' ? 'JPEG' : 'PNG'}
                        </p>
                      </div>
                      {renderedImages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => void handleSaveSingleImage(img)}
                          disabled={busyAction !== null}
                          aria-label={isUiEn ? `Save page ${img.pageIndex}` : `পেজ ${img.pageIndex} সেভ করুন`}
                          className="min-h-[32px] px-2.5 rounded-[10px] wallet-btn-secondary text-[11px] font-bold flex items-center gap-1 shrink-0 disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>{isUiEn ? 'Save' : 'সেভ'}</span>
                        </button>
                      )}
                    </div>
                    <div className="p-2 bg-white dark:bg-[#1C1923]">
                      <img
                        src={img.objectUrl}
                        alt={`${reportMeta?.title || 'Report'} - page ${img.pageIndex}`}
                        className="w-full h-auto rounded-[8px] border border-[#ECECF1] dark:border-[#2A2536] block"
                      />
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-4 py-3 border-t border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] shrink-0">
          {phase === 'form' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={busyAction !== null || isFamilySelectionEmpty}
                className="min-h-[48px] px-3.5 rounded-[14px] wallet-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0 text-[#E2136E] dark:text-[#FF4D94]" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCreateReportImage()}
                disabled={busyAction !== null || isFamilySelectionEmpty}
                className="flex-1 min-h-[48px] px-4 rounded-[14px] wallet-btn-primary text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span>{isUiEn ? 'Create report image' : 'রিপোর্ট ছবি করুন'}</span>
              </button>
            </div>
          )}

          {phase === 'loading' && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#7A8190] dark:text-slate-400">
                {isUiEn ? 'Generating pages...' : 'পেজ তৈরি হচ্ছে...'}
              </p>
              <button
                type="button"
                onClick={resetGeneratedView}
                className="min-h-[42px] px-4 rounded-[12px] wallet-btn-secondary text-xs font-bold shrink-0"
              >
                {isUiEn ? 'Cancel' : 'বাতিল'}
              </button>
            </div>
          )}

          {phase === 'error' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={busyAction !== null || isFamilySelectionEmpty}
                className="min-h-[44px] px-3.5 rounded-[12px] wallet-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0 text-[#E2136E] dark:text-[#FF4D94]" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRetry()}
                className="flex-1 min-h-[44px] px-4 rounded-[12px] wallet-btn-primary text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>{isUiEn ? 'Retry' : 'আবার চেষ্টা করুন'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-[12px] wallet-btn-secondary text-xs font-bold shrink-0"
              >
                {isUiEn ? 'Close' : 'বন্ধ করুন'}
              </button>
            </div>
          )}

          {phase === 'ready' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={busyAction !== null}
                className="min-h-[44px] px-3 rounded-[12px] wallet-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0 text-[#E2136E] dark:text-[#FF4D94]" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveImages()}
                disabled={busyAction !== null || renderedImages.length === 0}
                className="flex-1 min-h-[44px] px-3.5 rounded-[12px] wallet-btn-primary text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>
                  {busyAction === 'save'
                    ? isUiEn
                      ? 'Saving...'
                      : 'সেভ হচ্ছে...'
                    : renderedImages.length > 1
                      ? isUiEn
                        ? 'Save images (ZIP)'
                        : 'ছবি সেভ করুন (ZIP)'
                      : isUiEn
                        ? 'Save images'
                        : 'ছবি সেভ করুন'}
                </span>
              </button>

              {renderedImages.length > 1 && (
                <button
                  type="button"
                  onClick={() => void handleSavePagesSeparately()}
                  disabled={busyAction !== null}
                  className="min-h-[44px] px-3 rounded-[12px] wallet-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <span>
                    {busyAction === 'sep'
                      ? isUiEn
                        ? 'Saving...'
                        : 'সেভ হচ্ছে...'
                      : isUiEn
                        ? 'Each page'
                        : 'প্রতিটি পেজ'}
                  </span>
                </button>
              )}

              {canShare && (
                <button
                  type="button"
                  onClick={() => void handleShareImages()}
                  disabled={busyAction !== null || renderedImages.length === 0}
                  className="min-h-[44px] px-3.5 rounded-[12px] wallet-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>{isUiEn ? 'Share' : 'শেয়ার'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
