import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { getReportPageUrl, REPORT_PAGE_URL } from '../config/reportViewer';
import { HisabData } from '../types';
import { formatDigits } from '../utils/bengali';
import { emitSavedFileNotice } from '../utils/deviceSavedFiles';
import { isNativeCapacitor } from '../utils/notifications';
import {
  buildReportLinks,
  BuiltHtmlReport,
  ReportLinkPart,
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
  const isNative = isNativeCapacitor();

  const [kind, setKind] = useState<ReportKind>(() => normalizeReportKind(initialKind).kind);
  const [form, setForm] = useState<ReportOptionsFormState>(() =>
    createInitialReportFormState(data, initialKind, initialMonth)
  );

  // Generated link & Chrome handoff state
  const [builtReport, setBuiltReport] = useState<BuiltHtmlReport | null>(null);
  const [reportParts, setReportParts] = useState<ReportLinkPart[]>([]);
  const [wasSplit, setWasSplit] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [openedNotice, setOpenedNotice] = useState(false);
  const [copiedPartIdx, setCopiedPartIdx] = useState<number | null>(null);
  const [noDataMessage, setNoDataMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'build' | 'open' | 'csv' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const normalized = normalizeReportKind(initialKind);
    setKind(normalized.kind);
    setForm(createInitialReportFormState(data, initialKind, initialMonth));
    setBuiltReport(null);
    setReportParts([]);
    setWasSplit(false);
    setOpenError(null);
    setOpenedNotice(false);
    setCopiedPartIdx(null);
    setNoDataMessage(null);
  }, [isOpen, initialKind, initialMonth, data]);

  if (!isOpen) return null;

  const patchForm = (patch: Partial<ReportOptionsFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setNoDataMessage(null);
  };

  const resetGeneratedView = () => {
    setBuiltReport(null);
    setReportParts([]);
    setWasSplit(false);
    setOpenError(null);
    setOpenedNotice(false);
    setCopiedPartIdx(null);
  };

  const openPartExternally = async (part: ReportLinkPart) => {
    setOpenError(null);
    try {
      await openReportLinkExternally(part.url, isNative);
      setOpenedNotice(true);
      onNotify(
        isNative
          ? isUiEn
            ? 'Opened in Chrome — creating image automatically'
            : 'Chrome-এ খোলা হয়েছে — স্বয়ংক্রিয়ভাবে ছবি তৈরি হচ্ছে'
          : isUiEn
            ? 'Opened in new tab — creating image automatically'
            : 'নতুন ট্যাবে খোলা হয়েছে — স্বয়ংক্রিয়ভাবে ছবি তৈরি হচ্ছে'
      );
    } catch {
      const errMsg = isNative
        ? isUiEn
          ? 'Could not open Chrome automatically. Copy the link below and paste it into Chrome.'
          : 'স্বয়ংক্রিয়ভাবে Chrome খোলা যায়নি। নিচের "লিংক কপি করুন" দিয়ে লিংক কপি করে Chrome-এ খুলুন।'
        : isUiEn
          ? 'Browser blocked the new tab. Copy the link below to open it manually.'
          : 'নতুন ট্যাব খোলা যায়নি। নিচের "লিংক কপি করুন" দিয়ে লিংক কপি করে খুলুন।';
      setOpenError(errMsg);
      onNotify(errMsg);
    }
  };

  const handleCreateReportImage = async () => {
    if (busyAction) return;
    setNoDataMessage(null);
    setOpenError(null);
    setOpenedNotice(false);
    setCopiedPartIdx(null);
    setBusyAction('build');
    try {
      const baseUrl = getReportPageUrl(data.settings?.reportPageUrl || REPORT_PAGE_URL);
      const opts = buildReportOptionsFromForm(kind, form, data);
      const result = await buildReportLinks(data, kind, opts, baseUrl);
      if (!result.hasData || result.parts.length === 0) {
        setNoDataMessage(
          isUiEn
            ? 'No matching records found for the selected period or filter.'
            : 'নির্বাচিত সময় বা ফিল্টারে কোনো তথ্য পাওয়া যায়নি।'
        );
        resetGeneratedView();
        return;
      }

      setBuiltReport(result.report);
      setReportParts(result.parts);
      setWasSplit(result.wasSplit);

      if (result.parts.length === 1) {
        await openPartExternally(result.parts[0]);
      }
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

  const handleOpenPart = async (part: ReportLinkPart) => {
    if (busyAction) return;
    setBusyAction('open');
    try {
      await openPartExternally(part);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyPartLink = async (part: ReportLinkPart) => {
    const ok = await copyReportLinkToClipboard(part.url);
    if (ok) {
      setCopiedPartIdx(part.index);
      setTimeout(() => {
        setCopiedPartIdx((curr) => (curr === part.index ? null : curr));
      }, 2500);
      onNotify(
        isUiEn
          ? 'Report link copied. Paste it in Chrome.'
          : 'রিপোর্ট লিংক কপি হয়েছে। Chrome-এ পেস্ট করে খুলুন।'
      );
    } else {
      onNotify(isUiEn ? 'Failed to copy link' : 'লিংক কপি করা যায়নি');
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
              {builtReport && (
                <p className="text-[11px] text-[#7A8190] dark:text-slate-400 truncate">
                  {builtReport.title} · {builtReport.periodLabel}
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
          {!builtReport ? (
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
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={resetGeneratedView}
                className="min-h-[36px] px-3 rounded-[12px] wallet-btn-secondary text-xs font-semibold"
              >
                ← {isUiEn ? 'Change Options' : 'বিকল্প বদলান'}
              </button>

              {wasSplit && (
                <div className="rounded-[14px] bg-[#F5A524]/15 border border-[#F5A524]/35 px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-[#F5A524] shrink-0 mt-0.5" />
                  <span>
                    {isUiEn
                      ? `Report is large, split into ${reportParts.length} parts so no data is lost.`
                      : `রিপোর্ট বড়, কয়েকটি অংশে ভাগ করা হয়েছে (${formatDigits(reportParts.length, uiLang)}টি অংশ)`}
                  </span>
                </div>
              )}

              {openedNotice && !openError && (
                <div className="rounded-[14px] bg-[#1FA971]/12 border border-[#1FA971]/30 px-3.5 py-3 text-xs font-semibold text-[#1FA971] dark:text-[#34D399] space-y-1">
                  <p>
                    {isNative
                      ? isUiEn
                        ? 'Opened in Chrome. Your report image is being created automatically there.'
                        : 'Chrome-এ খোলা হয়েছে। সেখানে স্বয়ংক্রিয়ভাবে রিপোর্টের ছবি তৈরি হচ্ছে।'
                      : isUiEn
                        ? 'Opened in a new browser tab. Your report image is being created automatically there.'
                        : 'নতুন ট্যাবে খোলা হয়েছে। সেখানে স্বয়ংক্রিয়ভাবে রিপোর্টের ছবি তৈরি হচ্ছে।'}
                  </p>
                </div>
              )}

              {openError && (
                <div className="rounded-[14px] bg-[#E8590C]/10 border border-[#E8590C]/30 px-3.5 py-2.5 text-xs font-semibold text-[#E8590C] dark:text-[#FB923C]">
                  {openError}
                </div>
              )}

              <div className="space-y-2">
                {reportParts.map((part) => (
                  <div key={part.index} className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleOpenPart(part)}
                      disabled={busyAction !== null}
                      className="col-span-3 min-h-[46px] px-3 rounded-[14px] wallet-btn-primary text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <ExternalLink className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {reportParts.length > 1
                          ? isNative
                            ? isUiEn
                              ? `Open Part ${part.index}/${part.total} in Chrome (${part.label})`
                              : `Chrome-এ খুলুন · অংশ ${formatDigits(part.index, uiLang)} (${part.label})`
                            : isUiEn
                              ? `Open Part ${part.index}/${part.total} (${part.label})`
                              : `নতুন ট্যাবে খুলুন · অংশ ${formatDigits(part.index, uiLang)} (${part.label})`
                          : isNative
                            ? isUiEn
                              ? 'Open in Chrome Again'
                              : 'আবার Chrome-এ খুলুন'
                            : isUiEn
                              ? 'Open Report Page'
                              : 'রিপোর্ট পেজ খুলুন'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyPartLink(part)}
                      className="min-h-[46px] px-2 rounded-[14px] wallet-btn-secondary text-xs font-bold flex items-center justify-center gap-1"
                    >
                      {copiedPartIdx === part.index ? (
                        <Check className="w-3.5 h-3.5 text-[#1FA971] shrink-0" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">
                        {copiedPartIdx === part.index
                          ? isUiEn
                            ? 'Copied'
                            : 'কপি হয়েছে'
                          : isUiEn
                            ? 'Copy'
                            : 'কপি'}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-4 py-3 border-t border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] shrink-0">
          {!builtReport ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={busyAction !== null || isFamilySelectionEmpty}
                className="min-h-[48px] px-3.5 rounded-[14px] wallet-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0 text-[#E2136E] dark:text-[#FF4D94]" />
                <span>{isUiEn ? 'CSV' : 'CSV'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCreateReportImage()}
                disabled={busyAction !== null || isFamilySelectionEmpty}
                className="flex-1 min-h-[48px] px-4 rounded-[14px] wallet-btn-primary text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span>
                  {busyAction === 'build'
                    ? isUiEn
                      ? 'Preparing...'
                      : 'তৈরি হচ্ছে...'
                    : isUiEn
                      ? 'Create report image'
                      : 'রিপোর্ট ছবি করুন'}
                </span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#E2136E] dark:text-[#FF4D94]">
                {isNative
                  ? isUiEn
                    ? 'Chrome opens report.html and builds sharp PNG images automatically.'
                    : 'Chrome-এ গিয়ে স্বয়ংক্রিয়ভাবে ছবি তৈরি হবে এবং সেভ করা যাবে।'
                  : isUiEn
                    ? 'report.html builds sharp PNG images automatically.'
                    : 'নতুন পেজে স্বয়ংক্রিয়ভাবে ছবি তৈরি হবে এবং সেভ করা যাবে।'}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 rounded-[12px] wallet-btn-secondary text-xs font-bold shrink-0"
              >
                {isUiEn ? 'Close' : 'বন্ধ করুন'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
