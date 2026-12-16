import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Database,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { HisabData, Language } from '../types';
import { formatBengaliDate, formatDigits } from '../utils/bengali';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';
import {
  deleteSavedDeviceFile,
  listSavedDeviceFiles,
  readSavedBackupText,
  SavedDeviceFile,
  shareSavedDeviceFile,
} from '../utils/deviceSavedFiles';
import { SavedDeviceFileCategory } from '../utils/exports';
import { validateBackupJson } from '../storage/db';

interface SavedFilesModalProps {
  isOpen: boolean;
  lang: Language;
  onClose: () => void;
  onRestoreData: (data: HisabData) => void;
  onNotify?: (msg: string) => void;
}

const CATEGORY_ORDER: SavedDeviceFileCategory[] = ['backups', 'reports', 'exports'];

function formatFileSize(bytes: number, lang: Language): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) {
    return `${formatDigits(safe, lang)} B`;
  }
  if (safe < 1024 * 1024) {
    const kb = Math.max(1, Math.round(safe / 1024));
    return `${formatDigits(kb, lang)} KB`;
  }
  const mb = (safe / (1024 * 1024)).toFixed(1);
  return `${formatDigits(mb, lang)} MB`;
}

function formatSavedTimestamp(mtime: number, lang: Language): string {
  if (!mtime || !Number.isFinite(mtime)) {
    return lang === 'en' ? 'Date unknown' : 'তারিখ অজানা';
  }
  const dt = new Date(mtime);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const dateLabel = formatBengaliDate(`${yy}-${mm}-${dd}`, true, lang);
  const timeStr = dt.toLocaleTimeString(lang === 'en' ? 'en-US' : 'bn-BD', {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${dateLabel} · ${timeStr}`;
}

function FileTypeIcon({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.json')) {
    return <Database className="w-4 h-4 text-[#E2136E] dark:text-[#FF5FA4]" />;
  }
  if (lower.endsWith('.pdf')) {
    return <FileText className="w-4 h-4 text-[#E8590C] dark:text-[#FB923C]" />;
  }
  if (lower.endsWith('.csv')) {
    return <FileSpreadsheet className="w-4 h-4 text-[#1FA971] dark:text-[#34D399]" />;
  }
  if (lower.endsWith('.zip')) {
    return <FileArchive className="w-4 h-4 text-[#7C5CFC] dark:text-[#A78BFA]" />;
  }
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp')
  ) {
    return <ImageIcon className="w-4 h-4 text-[#0EA5E9] dark:text-[#38BDF8]" />;
  }
  return <FileText className="w-4 h-4 text-[#6B7280] dark:text-[#9CA3AF]" />;
}

export const SavedFilesModal: React.FC<SavedFilesModalProps> = ({
  isOpen,
  lang,
  onClose,
  onRestoreData,
  onNotify,
}) => {
  const isEn = lang === 'en';
  const [loading, setLoading] = useState(false);
  const [supported, setSupported] = useState(true);
  const [files, setFiles] = useState<SavedDeviceFile[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [confirmRestoreFile, setConfirmRestoreFile] = useState<SavedDeviceFile | null>(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<SavedDeviceFile | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useDialogBackAndCooldown(isOpen, onClose, !busyPath);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await listSavedDeviceFiles();
      setSupported(res.supported);
      setFiles(res.files);
      setTotalBytes(res.totalBytes);
    } catch {
      setErrorMsg(isEn ? 'Could not read saved files.' : 'সেভ করা ফাইল পড়া যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [isEn]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmRestoreFile(null);
      setConfirmDeleteFile(null);
      setErrorMsg(null);
      return;
    }
    void loadFiles();
  }, [isOpen, loadFiles]);

  const grouped = useMemo(() => {
    const map: Record<SavedDeviceFileCategory, SavedDeviceFile[]> = {
      backups: [],
      reports: [],
      exports: [],
    };
    for (const file of files) {
      map[file.category].push(file);
    }
    return map;
  }, [files]);

  if (!isOpen) return null;

  const categoryLabel = (cat: SavedDeviceFileCategory): string => {
    if (cat === 'backups') return isEn ? 'Backups' : 'ব্যাকআপ';
    if (cat === 'reports') return isEn ? 'Reports' : 'রিপোর্ট';
    return isEn ? 'Exports' : 'এক্সপোর্ট';
  };

  const handleShare = async (file: SavedDeviceFile) => {
    setBusyPath(file.path);
    setErrorMsg(null);
    try {
      const res = await shareSavedDeviceFile({
        path: file.path,
        name: file.name,
        category: file.category,
        shareTitle: file.name,
      });
      if (res.status === 'failed') {
        setErrorMsg(res.error || (isEn ? 'Could not share file.' : 'ফাইল শেয়ার করা যায়নি।'));
      }
    } finally {
      setBusyPath(null);
    }
  };

  const handleConfirmRestore = async () => {
    if (!confirmRestoreFile) return;
    const target = confirmRestoreFile;
    setBusyPath(target.path);
    setErrorMsg(null);
    try {
      const jsonText = await readSavedBackupText(target.path);
      if (!jsonText) {
        setErrorMsg(isEn ? 'Could not read backup file.' : 'ব্যাকআপ ফাইলটি পড়া যায়নি।');
        return;
      }
      const parsed = validateBackupJson(jsonText);
      if (!parsed) {
        setErrorMsg(isEn ? 'Invalid or corrupted backup file.' : 'অবৈধ বা নষ্ট ব্যাকআপ ফাইল।');
        return;
      }
      setConfirmRestoreFile(null);
      onRestoreData(parsed);
      onNotify?.(isEn ? 'Backup restored' : 'ব্যাকআপ রিস্টোর হয়েছে');
      onClose();
    } finally {
      setBusyPath(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteFile) return;
    const target = confirmDeleteFile;
    setBusyPath(target.path);
    setErrorMsg(null);
    try {
      const ok = await deleteSavedDeviceFile(target.path);
      setConfirmDeleteFile(null);
      if (ok) {
        await loadFiles();
        onNotify?.(isEn ? 'File deleted' : 'ফাইল মুছে ফেলা হয়েছে');
      } else {
        setErrorMsg(isEn ? 'Could not delete file.' : 'ফাইল মুছে ফেলা যায়নি।');
      }
    } finally {
      setBusyPath(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[76] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => {
        if (!busyPath) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] bg-white dark:bg-[#1C1923] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#ECECF1] dark:border-[#2C2836] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[#ECECF1] dark:border-[#2C2836] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FDF2F8] dark:bg-[#3A1429] flex items-center justify-center shrink-0">
              <FolderOpen className="w-4.5 h-4.5 text-[#E2136E] dark:text-[#FF5FA4]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-[#1F2430] dark:text-[#F3F4F6] truncate">
                {isEn ? 'Saved on this device' : 'ডিভাইসে সেভ করা ফাইল'}
              </h2>
              <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF]">
                {supported
                  ? isEn
                    ? `${formatDigits(files.length, lang)} files · ${formatFileSize(totalBytes, lang)} used`
                    : `${formatDigits(files.length, lang)}টি ফাইল · ${formatFileSize(totalBytes, lang)} ব্যবহৃত`
                  : isEn
                  ? 'Available in the Android app'
                  : 'অ্যান্ড্রয়েড অ্যাপে উপলব্ধ'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadFiles()}
              disabled={loading || Boolean(busyPath)}
              className="w-8 h-8 rounded-full bg-[#F5F6FA] dark:bg-[#272330] text-[#5C6372] dark:text-[#D1D5DB] flex items-center justify-center hover:bg-[#ECEEF5] dark:hover:bg-[#312C3C] disabled:opacity-50"
              aria-label={isEn ? 'Refresh' : 'রিফ্রেশ'}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={Boolean(busyPath)}
              className="w-8 h-8 rounded-full bg-[#F5F6FA] dark:bg-[#272330] text-[#5C6372] dark:text-[#D1D5DB] flex items-center justify-center hover:bg-[#ECEEF5] dark:hover:bg-[#312C3C] disabled:opacity-50"
              aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {/* Honest app-private storage notice */}
          <div className="rounded-2xl bg-[#FFF8EB] dark:bg-[#2B2214] border border-[#FDE2B8] dark:border-[#533D1B] p-3 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#D97706] dark:text-[#FBBF24] shrink-0 mt-0.5" />
            <p className="text-[11.5px] leading-relaxed text-[#7C4A03] dark:text-[#FDE68A]">
              {isEn
                ? 'These files live inside the app. They are removed if you uninstall the app or clear its data. Keep a copy outside the phone with Share.'
                : 'এই ফাইলগুলো অ্যাপের ভেতরে থাকে। অ্যাপ আনইনস্টল বা ডেটা ক্লিয়ার করলে এগুলো মুছে যাবে। শেয়ার করে ফোনের বাইরে কপি রাখুন।'}
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-[#FEF2F2] dark:bg-[#35181C] border border-[#FECACA] dark:border-[#7F1D1D] px-3 py-2 text-[12px] text-[#B91C1C] dark:text-[#FCA5A5]">
              {errorMsg}
            </div>
          )}

          {/* Inline Restore confirmation */}
          {confirmRestoreFile && (
            <div className="rounded-2xl bg-[#FDF2F8] dark:bg-[#321728] border border-[#FBCFE8] dark:border-[#6B214A] p-3.5 space-y-2.5">
              <div className="text-[13px] font-semibold text-[#1F2430] dark:text-[#F9FAFB]">
                {isEn ? 'Restore this backup?' : 'এই ব্যাকআপটি রিস্টোর করবেন?'}
              </div>
              <p className="text-[11.5px] text-[#6B7280] dark:text-[#D1D5DB] break-all">
                {confirmRestoreFile.name}
              </p>
              <p className="text-[11.5px] text-[#9D174D] dark:text-[#F9A8D4]">
                {isEn
                  ? 'Current records in the app will be replaced by this backup.'
                  : 'অ্যাপের বর্তমান সব হিসাব এই ব্যাকআপের তথ্য দিয়ে প্রতিস্থাপিত হবে।'}
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmRestoreFile(null)}
                  disabled={Boolean(busyPath)}
                  className="px-3 py-1.5 rounded-xl text-[12px] font-semibold bg-white dark:bg-[#272330] text-[#4B5563] dark:text-[#E5E7EB] border border-[#E5E7EB] dark:border-[#3A3447]"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmRestore()}
                  disabled={Boolean(busyPath)}
                  className="px-3.5 py-1.5 rounded-xl text-[12px] font-semibold bg-[#E2136E] text-white hover:bg-[#C81061] disabled:opacity-50"
                >
                  {isEn ? 'Yes, Restore' : 'হ্যাঁ, রিস্টোর করুন'}
                </button>
              </div>
            </div>
          )}

          {/* Inline Delete confirmation */}
          {confirmDeleteFile && (
            <div className="rounded-2xl bg-[#FEF2F2] dark:bg-[#33161B] border border-[#FECACA] dark:border-[#7F1D1D] p-3.5 space-y-2.5">
              <div className="text-[13px] font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
                {isEn ? 'Delete saved file?' : 'সেভ করা ফাইলটি মুছে ফেলবেন?'}
              </div>
              <p className="text-[11.5px] text-[#6B7280] dark:text-[#D1D5DB] break-all">
                {confirmDeleteFile.name}
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteFile(null)}
                  disabled={Boolean(busyPath)}
                  className="px-3 py-1.5 rounded-xl text-[12px] font-semibold bg-white dark:bg-[#272330] text-[#4B5563] dark:text-[#E5E7EB] border border-[#E5E7EB] dark:border-[#3A3447]"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={Boolean(busyPath)}
                  className="px-3.5 py-1.5 rounded-xl text-[12px] font-semibold bg-[#DC2626] text-white hover:bg-[#B91C1C] disabled:opacity-50"
                >
                  {isEn ? 'Delete' : 'মুছুন'}
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-[13px] text-[#7A8190] dark:text-[#9CA3AF]">
              {isEn ? 'Loading saved files...' : 'সেভ করা ফাইল লোড হচ্ছে...'}
            </div>
          ) : !supported ? (
            <div className="py-10 px-4 text-center space-y-2">
              <FolderOpen className="w-10 h-10 mx-auto text-[#C4C9D4] dark:text-[#4B5563]" />
              <p className="text-[13px] font-semibold text-[#1F2430] dark:text-[#E5E7EB]">
                {isEn
                  ? 'Browser downloads go directly to your device Downloads folder.'
                  : 'ব্রাউজারে ডাউনলোড করা ফাইল সরাসরি আপনার ডিভাইসের Downloads ফোল্ডারে যায়।'}
              </p>
              <p className="text-[11.5px] text-[#7A8190] dark:text-[#9CA3AF]">
                {isEn
                  ? 'In the Android app, backups, reports, and exports are listed here without needing storage permissions.'
                  : 'অ্যান্ড্রয়েড অ্যাপে ব্যাকআপ, রিপোর্ট এবং এক্সপোর্ট কোনো স্টোরেজ পারমিশন ছাড়াই এখানে দেখা যায়।'}
              </p>
            </div>
          ) : files.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2">
              <FolderOpen className="w-10 h-10 mx-auto text-[#C4C9D4] dark:text-[#4B5563]" />
              <p className="text-[13px] font-semibold text-[#1F2430] dark:text-[#E5E7EB]">
                {isEn ? 'No saved files yet' : 'এখনো কোনো ফাইল সেভ করা হয়নি'}
              </p>
              <p className="text-[11.5px] text-[#7A8190] dark:text-[#9CA3AF]">
                {isEn
                  ? 'Backups, PDF reports, summary images, and CSV exports you save in the app will appear here.'
                  : 'অ্যাপে সেভ করা ব্যাকআপ, পিডিএফ রিপোর্ট, সারাংশ ছবি এবং সিএসভি এক্সপোর্ট এখানে দেখা যাবে।'}
              </p>
            </div>
          ) : (
            <div className="space-y-4 pb-2">
              {CATEGORY_ORDER.map((category) => {
                const items = grouped[category];
                if (items.length === 0) return null;
                return (
                  <section key={category} className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-[12px] font-bold uppercase tracking-wide text-[#6B7280] dark:text-[#9CA3AF]">
                        {categoryLabel(category)}
                      </h3>
                      <span className="text-[11px] font-semibold text-[#7A8190] dark:text-[#9CA3AF]">
                        {formatDigits(items.length, lang)}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {items.map((file) => {
                        const isBusy = busyPath === file.path;
                        const isBackupJson =
                          file.category === 'backups' && file.name.toLowerCase().endsWith('.json');
                        return (
                          <div
                            key={file.id}
                            className="rounded-2xl border border-[#ECECF1] dark:border-[#2C2836] bg-[#FAFAFC] dark:bg-[#231F2C] p-3 space-y-2.5"
                          >
                            <div className="flex items-start gap-2.5">
                              <div className="w-8 h-8 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2E2939] flex items-center justify-center shrink-0 mt-0.5">
                                <FileTypeIcon name={file.name} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[13px] font-semibold text-[#1F2430] dark:text-[#F3F4F6] break-all">
                                    {file.name}
                                  </span>
                                  {file.isAutoBackup && (
                                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-[#EDE9FE] dark:bg-[#2E244D] text-[#6D28D9] dark:text-[#C4B5FD]">
                                      {isEn ? 'Auto' : 'অটো'}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF] mt-0.5">
                                  {formatFileSize(file.size, lang)} · {formatSavedTimestamp(file.mtime, lang)}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                              <button
                                type="button"
                                onClick={() => void handleShare(file)}
                                disabled={isBusy}
                                className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[12px] font-semibold bg-white dark:bg-[#1C1923] text-[#1F2430] dark:text-[#E5E7EB] border border-[#E5E7EB] dark:border-[#342F42] hover:bg-[#F3F4F6] dark:hover:bg-[#2C2738] disabled:opacity-50"
                              >
                                <Share2 className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF5FA4]" />
                                <span>{isEn ? 'Open / Share' : 'খুলুন / শেয়ার'}</span>
                              </button>
                              {isBackupJson && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteFile(null);
                                    setConfirmRestoreFile(file);
                                  }}
                                  disabled={isBusy}
                                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[12px] font-semibold bg-[#ECFDF5] dark:bg-[#123326] text-[#059669] dark:text-[#34D399] border border-[#A7F3D0] dark:border-[#1E5940] hover:bg-[#D1FAE5] dark:hover:bg-[#174231] disabled:opacity-50"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>{isEn ? 'Restore' : 'রিস্টোর'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmRestoreFile(null);
                                  setConfirmDeleteFile(file);
                                }}
                                disabled={isBusy}
                                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-semibold bg-[#FEF2F2] dark:bg-[#33161B] text-[#DC2626] dark:text-[#FCA5A5] border border-[#FECACA] dark:border-[#6E232C] hover:bg-[#FEE2E2] dark:hover:bg-[#471D23] disabled:opacity-50"
                                aria-label={isEn ? 'Delete' : 'মুছুন'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
