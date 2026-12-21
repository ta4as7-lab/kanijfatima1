import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  Briefcase,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  FolderPlus,
  Globe,
  KeyRound,
  Languages,
  Loader2,
  Lock,
  Moon,
  Pencil,
  PieChart,
  Plus,
  RotateCcw,
  Share2,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  User,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  runDataConsistencyCheck,
  ConsistencyCheckResult,
} from '../utils/balanceCarryForward';
import { REPORT_PAGE_URL, normalizeReportPageUrl } from '../config/reportViewer';
import { openReportLinkExternally } from '../utils/reportLinkOpener';
import { isNativeCapacitor } from '../utils/notifications';
import {
  AiConnectionPath,
  DEFAULT_GEMINI_MODEL,
  getGeminiModel,
  getUserGeminiKey,
  removeUserGeminiKey,
  setGeminiModel,
  setUserGeminiKey,
  testAiConnection,
} from '../utils/aiClient';
import {
  CashAccountId,
  CategoryGroupId,
  ExpenseTemplate,
  HisabData,
  Language,
  ReminderSettings,
} from '../types';
import { validateBackupJson } from '../storage/db';
import {
  CASH_ACCOUNTS,
  formatBengaliDate,
  formatDigits,
  formatTaka,
  getAccountLabel,
  hashPin,
  parseNumericInput,
  toEnglishDigits,
} from '../utils/bengali';
import {
  CATEGORY_GROUPS,
  getParentCategories,
  getSubCategoriesForParent,
  getTwoLevelCategoryDisplay,
  isCategoryHidden,
  isNoteSameAsCategoryName,
  normalizeParentCategoryId,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { EMOJI_PICKER_OPTIONS, getCategoryEmoji, getTwoLevelCategoryEmoji } from '../utils/emoji';
import {
  DuplicatePreviewPair,
  buildInitialErrandCategories,
  hasErrandCategoryConflict,
  inspectErrandCategoryDuplicates,
} from '../utils/errandCategories';
import { isErrandCategoryLinkedToDaily } from '../utils/errandCategorySync';
import { emitSavedFileNotice } from '../utils/deviceSavedFiles';
import { copyTextToClipboard, deliverFileOrFallback, shareFile } from '../utils/exports';
import {
  requestNotificationPermission,
  sendTestNotification,
} from '../utils/notifications';
import { CategoryIcon } from './CategoryIcon';
import { PWAInstallButton } from './PWAComponents';
import { computeTrashSizeBytes, TRASH_SIZE_WARNING_BYTES } from '../utils/trash';

interface SettingsContentProps {
  data: HisabData;
  onToggleTheme: () => void;
  onToggleCountExpensesInBudget: () => void;
  onToggleBudgetCarryForward?: () => void;
  onToggleAllowPayingFromReserve?: () => void;
  onChangeLanguage: (lang: Language) => void;

  onUpdatePin: (enabled: boolean, pinHash: string) => void;
  onUpdateLowBalanceSettings: (
    total: number,
    byAccount: Partial<Record<CashAccountId, number>>
  ) => void;
  onUpdateReminderSettings: (reminders: ReminderSettings) => void;
  onUpdateReportPageUrl: (url: string) => void;
  onUpdateUserName?: (userName: string) => void;
  onToggleSeasonalEvening?: () => void;
  onUpdateDebtClearReminderSettings?: (patch: {
    enabled?: boolean;
    buffer?: number;
  }) => void;
  onSaveTemplate?: (tpl: Omit<ExpenseTemplate, 'id' | 'createdAt'>, editId?: string) => void;
  onDeleteTemplate?: (id: string) => void;
  onCreateCustomCategory: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  onDeleteCustomCategory: (id: string) => void;
  onAddCustomParentCategory?: (input: {
    nameBn: string;
    nameEn: string;
    emoji?: string;
  }) => string;
  onDeleteCustomParentCategory?: (id: string) => void;
  onUpdateCategoryOverride?: (
    key: string,
    patch: { nameBn?: string; nameEn?: string; emoji?: string } | null
  ) => void;
  onToggleHideCategory?: (key: string) => void;
  onReorderCategories?: (scope: string, orderedIds: string[]) => void;
  onRelocateLegacyCategory?: (customCatId: string, newParentId: string) => void;
  onUndoCategoryMigration?: () => void;
  onRerunCategoryMigration?: () => void;
  hasCategoryMigrationBackup?: boolean;
  onCreateErrandCategory?: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  onUpdateErrandCategoryEmoji?: (id: string, emoji: string) => void;
  onDeleteErrandCategory?: (id: string) => void;
  onImportDailyToErrandCategories?: () => void;
  onFixErrandCategoryDuplicates?: (selectedPairKeys?: Set<string>) => void;
  onUndoErrandCategoryMerge?: () => void;
  hasErrandMergeBackup?: boolean;
  onUndoErrandTwoLevelMigration?: () => void;
  hasErrandTwoLevelBackup?: boolean;
  lastErrandMergeResult?: { summaryBn: string; summaryEn: string; mergedCount: number } | null;
  onRestoreData: (newData: HisabData) => void;
  onLoadSampleData: () => void;
  onResetAllData: () => void;
  onEmptyTrash?: () => void;
  onRepairData?: () => void;
  onUndoDataRepair?: () => void;
  hasRepairBackup?: boolean;
  lastRepairResult?: any;
  onNotify: (msg: string) => void;
  onBackupExported?: () => void;
  onOpenSavedFiles?: () => void;
  onUpdateBackupSettings?: (patch: {
    autoDeviceBackupEnabled?: boolean;
    autoDeviceBackupKeepCount?: 3 | 7 | 14;
    externalBackupReminderEnabled?: boolean;
  }) => void;
  onExternalBackupShared?: () => void;
  onClose?: () => void;
}

interface SettingsModalProps extends SettingsContentProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsView: React.FC<SettingsContentProps> = ({
  onClose,
  data,
  onToggleTheme,
  onToggleCountExpensesInBudget,
  onToggleBudgetCarryForward,
  onToggleAllowPayingFromReserve,
  onChangeLanguage,
  onUpdatePin,
  onUpdateLowBalanceSettings,
  onUpdateReminderSettings,
  onUpdateReportPageUrl,
  onUpdateUserName,
  onToggleSeasonalEvening,
  onUpdateDebtClearReminderSettings,
  onSaveTemplate,
  onDeleteTemplate,
  onCreateCustomCategory,
  onDeleteCustomCategory,
  onAddCustomParentCategory,
  onDeleteCustomParentCategory,
  onUpdateCategoryOverride,
  onToggleHideCategory,
  onReorderCategories,
  onRelocateLegacyCategory,
  onUndoCategoryMigration,
  onRerunCategoryMigration,
  hasCategoryMigrationBackup,
  onCreateErrandCategory,
  onUpdateErrandCategoryEmoji,
  onDeleteErrandCategory,
  onImportDailyToErrandCategories,
  onFixErrandCategoryDuplicates,
  onUndoErrandCategoryMerge,
  hasErrandMergeBackup,
  onUndoErrandTwoLevelMigration,
  hasErrandTwoLevelBackup,
  lastErrandMergeResult,
  onRestoreData,
  onLoadSampleData,
  onResetAllData,
  onEmptyTrash,
  onRepairData,
  onUndoDataRepair,
  hasRepairBackup,
  lastRepairResult,
  onNotify,
  onBackupExported,
  onOpenSavedFiles,
  onUpdateBackupSettings,
  onExternalBackupShared,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinMode, setPinMode] = useState<'idle' | 'setup'>('idle');
  const [pinError, setPinError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmSample, setConfirmSample] = useState(false);

  // User name input
  const [userNameInput, setUserNameInput] = useState(data.settings.userName || '');

  // Consistency check
  const [consistencyResult, setConsistencyResult] = useState<ConsistencyCheckResult | null>(null);
  const [checkingConsistency, setCheckingConsistency] = useState(false);

  // Low balance alert inputs
  const [lowTotalStr, setLowTotalStr] = useState('');
  const [lowAccStrs, setLowAccStrs] = useState<Record<CashAccountId, string>>({
    bkash: '',
    bank: '',
    cash: '',
  });
  const [debtBufferStr, setDebtBufferStr] = useState(() =>
    (data.settings.debtClearReminderBuffer || 0) > 0
      ? String(data.settings.debtClearReminderBuffer)
      : ''
  );

  // Custom category & two-level category tree state
  const [catNameBn, setCatNameBn] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catParentId, setCatParentId] = useState<string>('others');
  const [catEmoji, setCatEmoji] = useState('📦');
  const [catError, setCatError] = useState('');
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [showAddParentForm, setShowAddParentForm] = useState(false);
  const [newParentNameBn, setNewParentNameBn] = useState('');
  const [newParentNameEn, setNewParentNameEn] = useState('');
  const [newParentEmoji, setNewParentEmoji] = useState('📦');
  const [editingTreeKey, setEditingTreeKey] = useState<string | null>(null);
  const [editTreeBn, setEditTreeBn] = useState('');
  const [editTreeEn, setEditTreeEn] = useState('');
  const [editTreeEmoji, setEditTreeEmoji] = useState('📦');

  // Quick template inline form
  const [showTplForm, setShowTplForm] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplAmtStr, setTplAmtStr] = useState('');
  const [tplCategory, setTplCategory] = useState('food');
  const [tplSubCategory, setTplSubCategory] = useState('general');
  const [tplNote, setTplNote] = useState('');
  const [tplAccount, setTplAccount] = useState<CashAccountId>('cash');
  const [tplEmoji, setTplEmoji] = useState('🍽️');

  // Errand category inline form & duplicate merge preview
  const [errCatNameBn, setErrCatNameBn] = useState('');
  const [errCatNameEn, setErrCatNameEn] = useState('');
  const [errCatGroupId, setErrCatGroupId] = useState<CategoryGroupId>('others');
  const [errCatEmoji, setErrCatEmoji] = useState('📋');
  const [errCatError, setErrCatError] = useState('');
  const [showErrCatList, setShowErrCatList] = useState(false);
  const [editingErrandEmojiId, setEditingErrandEmojiId] = useState<string | null>(null);
  const [errandDupPreviewPairs, setErrandDupPreviewPairs] = useState<DuplicatePreviewPair[] | null>(null);
  const [errandDupMergeChoice, setErrandDupMergeChoice] = useState<Record<string, boolean>>({});
  const [errandDupHasExactCount, setErrandDupHasExactCount] = useState(0);

  // Report viewer link input
  const [reportUrlInput, setReportUrlInput] = useState(
    data.settings.reportPageUrl || REPORT_PAGE_URL
  );

  // Backup export / share feedback state
  const [backupBusy, setBackupBusy] = useState<'export' | 'share' | null>(null);
  const [backupStatusMsg, setBackupStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showCopyBackupFallback, setShowCopyBackupFallback] = useState(false);

  // Smart Add AI model settings & server/direct connection test state
  const [aiModelDraft, setAiModelDraft] = useState<string>(() => getGeminiModel());
  const [savedUserKeyLast4, setSavedUserKeyLast4] = useState<string>(() => {
    const saved = getUserGeminiKey();
    return saved ? saved.slice(-4) : '';
  });
  const [userKeyDraft, setUserKeyDraft] = useState('');
  const [showUserKey, setShowUserKey] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{
    ok: boolean;
    path: AiConnectionPath;
    model: string;
    elapsedMs: number;
    message: string;
    reason: string;
  } | null>(null);

  const handleSaveUserAiKey = () => {
    const clean = userKeyDraft.replace(/\s+/g, '').replace(/^["']|["']$/g, '').trim();
    if (!clean) return;
    setUserGeminiKey(clean);
    const saved = getUserGeminiKey();
    setSavedUserKeyLast4(saved ? saved.slice(-4) : '');
    setUserKeyDraft('');
    setShowUserKey(false);
    setAiTestResult(null);
    onNotify?.(isEn ? 'AI key saved on this phone' : 'AI কী এই ফোনে সেভ হয়েছে');
  };

  const handleRemoveUserAiKey = () => {
    removeUserGeminiKey();
    setSavedUserKeyLast4('');
    setUserKeyDraft('');
    setShowUserKey(false);
    setAiTestResult(null);
    onNotify?.(isEn ? 'AI key removed' : 'AI কী মুছে ফেলা হয়েছে');
  };

  const handleSaveAiSettings = () => {
    setGeminiModel(aiModelDraft);
    setAiModelDraft(getGeminiModel());
    setAiTestResult(null);
    onNotify?.(
      isEn
        ? 'AI model saved on this device'
        : 'AI মডেল এই ডিভাইসে সেভ হয়েছে'
    );
  };

  const handleTestAiConnection = async () => {
    if (aiTesting) return;
    const cleanModel = aiModelDraft.trim().replace(/^models\//i, '') || DEFAULT_GEMINI_MODEL;
    if (cleanModel !== getGeminiModel()) {
      setGeminiModel(cleanModel);
    }
    setAiTesting(true);
    setAiTestResult(null);
    try {
      const res = await testAiConnection();
      setAiModelDraft(getGeminiModel());
      setAiTestResult({
        ok: res.ok,
        path: res.path,
        model: res.model,
        elapsedMs: res.elapsedMs,
        message: res.message,
        reason: res.reason,
      });
    } finally {
      setAiTesting(false);
    }
  };

  useEffect(() => {
    setUserNameInput(data.settings.userName || '');
    setLowTotalStr(data.settings.lowBalanceTotal > 0 ? String(data.settings.lowBalanceTotal) : '');
    setLowAccStrs({
      bkash: (data.settings.lowBalanceByAccount?.bkash || 0) > 0 ? String(data.settings.lowBalanceByAccount.bkash) : '',
      bank: (data.settings.lowBalanceByAccount?.bank || 0) > 0 ? String(data.settings.lowBalanceByAccount.bank) : '',
      cash: (data.settings.lowBalanceByAccount?.cash || 0) > 0 ? String(data.settings.lowBalanceByAccount.cash) : '',
    });
    setCatError('');
    setErrCatError('');
    setReportUrlInput(data.settings.reportPageUrl || REPORT_PAGE_URL);
    setDebtBufferStr(
      (data.settings.debtClearReminderBuffer || 0) > 0
        ? String(data.settings.debtClearReminderBuffer)
        : ''
    );
  }, [
    data.settings.userName,
    data.settings.lowBalanceTotal,
    data.settings.lowBalanceByAccount,
    data.settings.reportPageUrl,
    data.settings.debtClearReminderBuffer,
  ]);

  const isDark = data.settings.theme === 'dark';
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const reminders: ReminderSettings = {
    upcomingEnabled: data.settings.reminders?.upcomingEnabled ?? true,
    debtDueEnabled: data.settings.reminders?.debtDueEnabled ?? true,
    storeCreditWeeklyEnabled: data.settings.reminders?.storeCreditWeeklyEnabled ?? true,
    errandStaleEnabled: data.settings.reminders?.errandStaleEnabled ?? true,
    dailyEnabled: data.settings.reminders?.dailyEnabled ?? false,
    dailyTime: data.settings.reminders?.dailyTime || '21:00',
    lowBalanceEnabled: data.settings.reminders?.lowBalanceEnabled ?? true,
  };
  const errandCategoriesList =
    data.errandCategories && data.errandCategories.length > 0
      ? data.errandCategories
      : buildInitialErrandCategories(data.customCategories);
  const parentCategoriesTree = getParentCategories(
    data.customParentCategories,
    data.categoryOverrides,
    data.hiddenCategoryIds,
    data.categoryOrder,
    false,
    true
  );
  const visibleParentCategories = parentCategoriesTree.filter(
    (p) => !isCategoryHidden(p.id, undefined, data.hiddenCategoryIds)
  );
  const tplSubCategories = getSubCategoriesForParent(
    tplCategory,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    data.hiddenCategoryIds,
    data.categoryOrder,
    false
  );
  const legacyRelocateCustomCats = (data.categoryMigrationInfo?.legacyCustomCategoryIds || [])
    .map((cid) => data.customCategories.find((c) => c.id === cid))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const buildBackupPayload = () => {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const filename = `amar-hisab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    return { json, blob, filename };
  };

  const handleExport = async () => {
    if (backupBusy) return;
    setBackupBusy('export');
    setBackupStatusMsg(null);
    try {
      const { json, blob, filename } = buildBackupPayload();
      const res = await deliverFileOrFallback(blob, filename, json, {
        category: 'backups',
        dialogTitle: isEn ? 'Share Backup' : 'ব্যাকআপ শেয়ার করুন',
        shareTitle: filename,
        shareText: isEn ? 'Amar Hisab backup file' : 'আমার হিসাব ব্যাকআপ ফাইল',
      });
      if (res.status === 'saved' && res.location === 'app') {
        const msg = isEn
          ? 'Saved in the app (Settings > Saved files). Tap Share to keep a copy outside the app.'
          : 'অ্যাপের ভেতরে সেভ হয়েছে (সেটিংস > সেভ করা ফাইল)। ফোনের বাইরে কপি রাখতে শেয়ার করুন।';
        onBackupExported?.();
        setShowCopyBackupFallback(false);
        setBackupStatusMsg({ type: 'success', text: msg });
        emitSavedFileNotice({
          path: res.path || `AmarHisab/backups/${filename}`,
          filename,
          category: 'backups',
          shareTitle: filename,
          shareText: isEn ? 'Amar Hisab backup file' : 'আমার হিসাব ব্যাকআপ ফাইল',
        });
      } else if (res.status === 'saved') {
        const savedPath = res.path || filename;
        const msg = isEn
          ? `Backup saved to ${savedPath}`
          : `ব্যাকআপ সেভ হয়েছে — ${savedPath}`;
        onBackupExported?.();
        setShowCopyBackupFallback(false);
        setBackupStatusMsg({ type: 'success', text: msg });
        onNotify(msg);
      } else if (res.status === 'shared') {
        const msg = isEn
          ? 'Backup shared. Choose where to save it'
          : 'ব্যাকআপ শেয়ার মেনুতে দেওয়া হয়েছে, কোথায় সেভ করবেন বেছে নিন';
        onBackupExported?.();
        onExternalBackupShared?.();
        setShowCopyBackupFallback(false);
        setBackupStatusMsg({ type: 'success', text: msg });
        onNotify(msg);
      } else if (res.status === 'downloaded') {
        const msg = isEn ? 'Backup file downloaded' : 'ব্যাকআপ ফাইল ডাউনলোড হয়েছে';
        onBackupExported?.();
        setShowCopyBackupFallback(false);
        setBackupStatusMsg({ type: 'success', text: msg });
        onNotify(msg);
      } else if (res.status === 'copied') {
        const msg = isEn
          ? 'Could not download file; backup JSON copied to clipboard'
          : 'ফাইল ডাউনলোড করা যায়নি, ব্যাকআপ ডাটা ক্লিপবোর্ডে কপি হয়েছে';
        setShowCopyBackupFallback(false);
        setBackupStatusMsg({ type: 'success', text: msg });
        onNotify(msg);
      } else {
        const msg = isEn
          ? 'Could not save backup file. Try again, use "Share backup", or copy the JSON below.'
          : 'ব্যাকআপ ফাইল সেভ করা যায়নি। আবার চেষ্টা করুন, "ব্যাকআপ শেয়ার করুন" ব্যবহার করুন অথবা নিচ থেকে JSON কপি করুন।';
        setShowCopyBackupFallback(true);
        setBackupStatusMsg({ type: 'error', text: msg });
        onNotify(msg);
      }
    } finally {
      setBackupBusy(null);
    }
  };

  const handleShareBackup = async () => {
    if (backupBusy) return;
    setBackupBusy('share');
    setBackupStatusMsg(null);
    try {
      const { blob, filename } = buildBackupPayload();
      const res = await shareFile(blob, filename, {
        category: 'backups',
        dialogTitle: isEn ? 'Share Backup' : 'ব্যাকআপ শেয়ার করুন',
        shareTitle: filename,
        shareText: isEn ? 'Amar Hisab backup file' : 'আমার হিসাব ব্যাকআপ ফাইল',
      });
      if (res.status === 'shared') {
        const msg = isEn
          ? 'Backup shared. Choose where to save it'
          : 'ব্যাকআপ শেয়ার মেনুতে দেওয়া হয়েছে, কোথায় সেভ করবেন বেছে নিন';
        onBackupExported?.();
        onExternalBackupShared?.();
        setShowCopyBackupFallback(false);
        setBackupStatusMsg({ type: 'success', text: msg });
        onNotify(msg);
      } else {
        const msg = isEn
          ? 'Could not open Share menu. Try saving backup or copy the JSON below.'
          : 'শেয়ার মেনু খোলা যায়নি। আবার চেষ্টা করুন অথবা নিচ থেকে ব্যাকআপ JSON কপি করুন।';
        setShowCopyBackupFallback(true);
        setBackupStatusMsg({ type: 'error', text: msg });
        onNotify(msg);
      }
    } finally {
      setBackupBusy(null);
    }
  };

  const handleCopyBackupJson = async () => {
    const json = JSON.stringify(data, null, 2);
    const ok = await copyTextToClipboard(json);
    if (ok) {
      const msg = isEn
        ? 'Backup JSON copied to clipboard. Paste it somewhere safe.'
        : 'ব্যাকআপ JSON ক্লিপবোর্ডে কপি হয়েছে। নিরাপদ জায়গায় পেস্ট করে রাখুন।';
      setBackupStatusMsg({ type: 'success', text: msg });
      onNotify(msg);
    } else {
      const msg = isEn
        ? 'Could not copy to clipboard. Please try again.'
        : 'ক্লিপবোর্ডে কপি করা যায়নি। আবার চেষ্টা করুন।';
      setBackupStatusMsg({ type: 'error', text: msg });
      onNotify(msg);
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const validated = validateBackupJson(content);
      if (!validated) {
        onNotify(isEn ? 'Invalid Amar Hisab backup file' : 'সঠিক আমার হিসাব ব্যাকআপ ফাইল নয়');
        return;
      }
      onRestoreData(validated);
      onNotify(isEn ? 'Data restored from backup' : 'ব্যাকআপ থেকে ডাটা রিস্টোর হয়েছে');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSavePin = (e: React.FormEvent) => {
    e.preventDefault();
    const eng = toEnglishDigits(pinInput).replace(/\D/g, '');
    if (eng.length !== 4) {
      setPinError(isEn ? 'Enter a 4-digit PIN' : 'ঠিক ৪ সংখ্যার পিন দিন');
      return;
    }
    onUpdatePin(true, hashPin(eng));
    setPinInput('');
    setPinError('');
    setPinMode('idle');
    onNotify(isEn ? 'PIN lock enabled' : 'পিন লক চালু হয়েছে');
  };

  const handleSaveLowBalance = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTotal = lowTotalStr.trim() ? parseNumericInput(lowTotalStr) : 0;
    const byAcc: Partial<Record<CashAccountId, number>> = {};
    for (const acc of CASH_ACCOUNTS) {
      const raw = lowAccStrs[acc].trim();
      const val = raw ? parseNumericInput(raw) : 0;
      if (Number.isFinite(val) && val > 0) {
        byAcc[acc] = Math.round(val);
      }
    }
    onUpdateLowBalanceSettings(
      Number.isFinite(parsedTotal) && parsedTotal > 0 ? Math.round(parsedTotal) : 0,
      byAcc
    );
    onNotify(isEn ? 'Low balance alert thresholds saved' : 'কম ব্যালেন্স সতর্কতার সীমা সংরক্ষিত হয়েছে');
  };

  const toggleReminder = async (key: keyof ReminderSettings) => {
    if (key === 'dailyTime') return;
    const nextVal = !reminders[key];
    if (nextVal) {
      await requestNotificationPermission();
    }
    onUpdateReminderSettings({
      ...reminders,
      [key]: nextVal,
    });
  };

  const handleSaveReportUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeReportPageUrl(reportUrlInput);
    onUpdateReportPageUrl(cleaned);
    setReportUrlInput(cleaned);
    onNotify(isEn ? 'Report link address saved' : 'রিপোর্ট লিংক ঠিকানা সংরক্ষিত হয়েছে');
  };

  const handleResetDefaultReportUrl = () => {
    onUpdateReportPageUrl(REPORT_PAGE_URL);
    setReportUrlInput(REPORT_PAGE_URL);
    onNotify(
      isEn
        ? 'Report link reset to default address'
        : 'রিপোর্ট লিংক ডিফল্ট ঠিকানায় ফিরিয়ে আনা হয়েছে'
    );
  };

  const handleTestReportUrl = async () => {
    const targetUrl = normalizeReportPageUrl(reportUrlInput);
    try {
      await openReportLinkExternally(targetUrl, isNativeCapacitor());
      onNotify(
        isEn
          ? 'Opening report link in Chrome...'
          : 'Chrome-এ টেস্ট লিংক খোলা হচ্ছে...'
      );
    } catch {
      onNotify(
        isEn
          ? 'Could not open Chrome automatically'
          : 'স্বয়ংক্রিয়ভাবে Chrome খোলা যায়নি'
      );
    }
  };

  const handleAddCustomCat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNameBn.trim() && !catNameEn.trim()) {
      setCatError(isEn ? 'Enter a category name' : 'ক্যাটাগরির নাম লিখুন');
      return;
    }
    const targetParent = normalizeParentCategoryId(
      catParentId,
      data.customCategories,
      data.customParentCategories
    );
    onCreateCustomCategory({
      nameBn: catNameBn.trim() || catNameEn.trim(),
      nameEn: catNameEn.trim() || catNameBn.trim(),
      groupId: (CATEGORY_GROUPS.some((g) => g.id === targetParent)
        ? targetParent
        : 'others') as CategoryGroupId,
      parentId: targetParent,
      emoji: catEmoji,
    });
    setExpandedParents((prev) => ({ ...prev, [targetParent]: true }));
    setCatNameBn('');
    setCatNameEn('');
    setCatEmoji('📦');
    setCatError('');
    onNotify(isEn ? 'Sub-category added' : 'নতুন উপ-ক্যাটাগরি যোগ হয়েছে');
  };

  const handleAddCustomParent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newParentNameBn.trim() && !newParentNameEn.trim()) {
      onNotify(isEn ? 'Enter a main category name' : 'মূল ক্যাটাগরির নাম লিখুন');
      return;
    }
    const createdId = onAddCustomParentCategory?.({
      nameBn: newParentNameBn.trim() || newParentNameEn.trim(),
      nameEn: newParentNameEn.trim() || newParentNameBn.trim(),
      emoji: newParentEmoji,
    });
    if (createdId) {
      setExpandedParents((prev) => ({ ...prev, [createdId]: true }));
      setCatParentId(createdId);
    }
    setNewParentNameBn('');
    setNewParentNameEn('');
    setNewParentEmoji('📦');
    setShowAddParentForm(false);
  };

  const moveItemInList = (scope: string, ids: string[], idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= ids.length) return;
    const copy = [...ids];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    onReorderCategories?.(scope, copy);
  };

  const handleAddErrandCat = (e: React.FormEvent) => {
    e.preventDefault();
    const bn = errCatNameBn.trim();
    const en = errCatNameEn.trim();
    if (!bn && !en) {
      setErrCatError(isEn ? 'Enter a category name' : 'ক্যাটাগরির নাম লিখুন');
      return;
    }
    const conflict = hasErrandCategoryConflict(errandCategoriesList, {
      nameBn: bn || en,
      nameEn: en || bn,
    });
    if (conflict) {
      setErrCatError(
        isEn
          ? `Category already exists: ${conflict.nameEn || conflict.nameBn}`
          : `এই ক্যাটাগরি আগে থেকেই আছে: ${conflict.nameBn || conflict.nameEn}`
      );
      return;
    }
    onCreateErrandCategory?.({
      nameBn: bn || en,
      nameEn: en || bn,
      groupId: errCatGroupId,
      emoji: errCatEmoji,
    });
    setErrCatNameBn('');
    setErrCatNameEn('');
    setErrCatEmoji('📋');
    setErrCatError('');
    onNotify(isEn ? 'Family errand category added' : 'ফ্যামিলি কাজের ক্যাটাগরি যোগ হয়েছে');
  };

  const handleStartErrandDuplicateFix = () => {
    const inspection = inspectErrandCategoryDuplicates(data, {
      includeSemanticAliases: true,
    });
    if (!inspection.hasAnyDuplicates) {
      setErrandDupPreviewPairs(null);
      onFixErrandCategoryDuplicates?.();
      return;
    }
    if (inspection.requiresPreview && inspection.unequalPairs.length > 0) {
      const defaults: Record<string, boolean> = {};
      for (const pair of inspection.unequalPairs) {
        defaults[pair.pairKey] = true;
      }
      setErrandDupMergeChoice(defaults);
      setErrandDupHasExactCount(
        inspection.pairs.filter((p) => p.namesEqual).length
      );
      setErrandDupPreviewPairs(inspection.unequalPairs);
      return;
    }
    setErrandDupPreviewPairs(null);
    onFixErrandCategoryDuplicates?.();
  };

  const handleConfirmErrandDuplicatePreview = () => {
    const selectedKeys = new Set<string>();
    for (const [k, checked] of Object.entries(errandDupMergeChoice)) {
      if (checked) selectedKeys.add(k);
    }
    if (selectedKeys.size === 0 && errandDupHasExactCount === 0) {
      setErrandDupPreviewPairs(null);
      onNotify(
        isEn ? 'Kept all categories separate' : 'সবগুলো ক্যাটাগরি আলাদা রাখা হয়েছে'
      );
      return;
    }
    setErrandDupPreviewPairs(null);
    onFixErrandCategoryDuplicates?.(selectedKeys);
  };

  const handleAddQuickTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseNumericInput(tplAmtStr);
    if (!tplName.trim() || !Number.isFinite(amt) || amt <= 0) {
      onNotify(isEn ? 'Enter template name and valid amount' : 'টেমপ্লেটের নাম ও সঠিক টাকা লিখুন');
      return;
    }
    const pair = resolveTwoLevelCategory(
      tplCategory,
      tplSubCategory,
      data.customCategories,
      data.customParentCategories
    );
    const cleanedNote = tplNote.trim();
    const safeNote =
      cleanedNote &&
      !isNoteSameAsCategoryName(
        cleanedNote,
        pair.category,
        pair.subCategory,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      )
        ? cleanedNote
        : undefined;
    onSaveTemplate?.({
      name: tplName.trim(),
      amount: Math.round(amt * 100) / 100,
      category: pair.category,
      subCategory: pair.subCategory,
      note: safeNote,
      account: tplAccount,
      emoji: tplEmoji,
    });
    setTplName('');
    setTplAmtStr('');
    setTplNote('');
    setTplSubCategory('general');
    setShowTplForm(false);
  };

  return (
    <div className={onClose ? 'space-y-4' : 'space-y-4 max-w-2xl mx-auto'}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          {isEn ? 'Settings & Security' : 'সেটিংস ও নিরাপত্তা'}
        </h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="space-y-4">
          {/* User Name (Home Greeting) */}
          {onUpdateUserName && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateUserName(userNameInput);
              }}
              className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/15 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Your Name (Home Greeting)' : 'আপনার নাম (হোম স্বাগতম)'}
                  </p>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {isEn
                      ? 'Shown in the friendly greeting on the Home screen'
                      : 'হোম স্ক্রিনে আপনার নামে স্বাগতম দেখাবে'}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={userNameInput}
                  onChange={(e) => setUserNameInput(e.target.value)}
                  placeholder={isEn ? 'e.g. Rahim' : 'যেমন: ইমন'}
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white shrink-0"
                >
                  {isEn ? 'Save' : 'সেভ'}
                </button>
              </div>
            </form>
          )}

          {/* Dhaka Seasonal Evening Greeting Toggle */}
          {onToggleSeasonalEvening && (
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#FEF3C7] dark:bg-[#F5A524]/15 flex items-center justify-center shrink-0">
                  <Sun className="w-4 h-4 text-[#D97706] dark:text-[#FBBF24]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn
                      ? 'Adjust evening by season (Dhaka)'
                      : 'সন্ধ্যার সময় ঋতু অনুযায়ী বদলান'}
                  </p>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {data.settings.seasonalEveningEnabled !== false
                      ? isEn
                        ? 'On: follows Dhaka sunset & twilight times each month'
                        : 'চালু: ঢাকার প্রতি মাসের সূর্যাস্ত অনুযায়ী সন্ধ্যা ও রাত নির্ধারণ'
                      : isEn
                        ? 'Off: fixed 5:30 PM evening & 7:30 PM night'
                        : 'বন্ধ: সারাবছর সন্ধ্যা ৫:৩০ ও রাত ৭:৩০'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={data.settings.seasonalEveningEnabled !== false}
                onClick={onToggleSeasonalEvening}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                  data.settings.seasonalEveningEnabled !== false
                    ? 'bg-[#E2136E] text-white'
                    : 'bg-slate-200 dark:bg-[#2A2536] text-[#1F2430] dark:text-slate-200 hover:bg-slate-300'
                }`}
              >
                {data.settings.seasonalEveningEnabled !== false
                  ? isEn
                    ? 'On'
                    : 'চালু'
                  : isEn
                    ? 'Off'
                    : 'বন্ধ'}
              </button>
            </div>
          )}

          {/* Language Option */}
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/15 flex items-center justify-center shrink-0">
                <Languages className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Language / ভাষা' : 'ভাষা / Language'}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'Switch between Bengali & English' : 'বাংলা ও ইংরেজি পরিবর্তন করুন'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] shrink-0">
              <button
                type="button"
                onClick={() => onChangeLanguage('bn')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors ${
                  lang === 'bn'
                    ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white'
                    : 'text-[#7A8190] dark:text-slate-300 hover:bg-[#FDE7F1]/50 dark:hover:bg-white/5'
                }`}
              >
                বাং
              </button>
              <button
                type="button"
                onClick={() => onChangeLanguage('en')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors ${
                  lang === 'en'
                    ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white'
                    : 'text-[#7A8190] dark:text-slate-300 hover:bg-[#FDE7F1]/50 dark:hover:bg-white/5'
                }`}
              >
                EN
              </button>
            </div>
          </div>

          {/* Dark Mode */}
          <div className="flex items-center justify-between p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/15 flex items-center justify-center shrink-0">
                {isDark ? (
                  <Moon className="w-4 h-4 text-[#FF4D94]" />
                ) : (
                  <Sun className="w-4 h-4 text-[#F5A524]" />
                )}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isEn ? 'Dark Mode' : 'ডার্ক মোড'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isDark
                    ? isEn
                      ? 'Dark theme enabled'
                      : 'রাতের আরামদায়ক অন্ধকার থিম চালু'
                    : isEn
                      ? 'Clean light theme enabled'
                      : 'পরিষ্কার দিনের থিম চালু'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isDark}
              onClick={onToggleTheme}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition-colors ${
                isDark
                  ? 'bg-[#E2136E] text-white'
                  : 'bg-slate-200 text-[#1F2430] hover:bg-slate-300'
              }`}
            >
              {isDark ? (isEn ? 'On' : 'চালু') : isEn ? 'Off' : 'বন্ধ'}
            </button>
          </div>

          {/* Count All Expenses in Budget Toggle */}
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/15 flex items-center justify-center shrink-0">
                <PieChart className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Count all expenses in budget' : 'সব খরচ বাজেটে ধরুন'}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-slate-400">
                  {data.settings.countExpensesInBudget
                    ? isEn
                      ? 'On: every daily expense counts in the monthly budget'
                      : 'চালু: এই মাসের সব দৈনিক খরচই বাজেটে ধরা হচ্ছে'
                    : isEn
                      ? 'Off: only ticked estimated expenses count in the monthly budget'
                      : 'বন্ধ: শুধু টিক দেওয়া সম্ভাব্য খরচই বাজেটে ধরা হচ্ছে'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={data.settings.countExpensesInBudget}
              onClick={onToggleCountExpensesInBudget}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                data.settings.countExpensesInBudget
                  ? 'bg-[#E2136E] text-white'
                  : 'bg-slate-200 dark:bg-[#2A2536] text-[#1F2430] dark:text-slate-200 hover:bg-slate-300'
              }`}
            >
              {data.settings.countExpensesInBudget
                ? isEn
                  ? 'On'
                  : 'চালু'
                : isEn
                  ? 'Off'
                  : 'বন্ধ'}
            </button>
          </div>

          {/* Budget Carry Forward Toggle */}
          <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[#1FA971]/10 flex items-center justify-center shrink-0">
                <RotateCcw className="w-4 h-4 text-[#1FA971] dark:text-[#34D399]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Carry Forward Leftover Budget' : 'বাকি বাজেট পরের মাসে যোগ করুন'}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-slate-400">
                  {data.settings.budgetCarryForward
                    ? isEn
                      ? 'On: Unspent budget automatically rolls over to the next month'
                      : 'চালু: চলতি মাসের অবশিষ্টাংশ পরবর্তী মাসের বাজেটে যোগ হবে'
                    : isEn
                      ? 'Off: Each month starts with its own clean budget (default)'
                      : 'বন্ধ: প্রতি মাসের বাজেট আলাদা থাকে (ডিফল্ট)'}
                </p>
              </div>
            </div>
            {onToggleBudgetCarryForward && (
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(data.settings.budgetCarryForward)}
                onClick={onToggleBudgetCarryForward}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                  data.settings.budgetCarryForward
                    ? 'bg-[#1FA971] text-white'
                    : 'bg-slate-200 dark:bg-[#2A2536] text-[#1F2430] dark:text-slate-200 hover:bg-slate-300'
                }`}
              >
                {data.settings.budgetCarryForward
                  ? isEn
                    ? 'On'
                    : 'চালু'
                  : isEn
                    ? 'Off'
                    : 'বন্ধ'}
              </button>
            )}
          </div>

          {/* Allow Paying Directly From Reserve Toggle */}
          {onToggleAllowPayingFromReserve && (
            <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#0D9488]/10 flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Allow paying from Reserve' : 'রিজার্ভ থেকে সরাসরি পরিশোধ'}
                  </p>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {data.settings.allowPayingFromReserve
                      ? isEn
                        ? 'On: Reserve can be selected directly as a payment account in expense & debt forms'
                        : 'চালু: খরচ ও দেনা-পাওনা পরিশোধে সরাসরি রিজার্ভ অ্যাকাউন্ট বেছে নেওয়া যাবে'
                      : isEn
                        ? 'Off: Move money out of Reserve to bKash/Bank/Cash before spending (default)'
                        : 'বন্ধ: খরচের আগে রিজার্ভ থেকে বিকাশ/ব্যাংক/নগদে টাকা নিতে হবে (ডিফল্ট)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(data.settings.allowPayingFromReserve)}
                onClick={onToggleAllowPayingFromReserve}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                  data.settings.allowPayingFromReserve
                    ? 'bg-[#0D9488] text-white'
                    : 'bg-slate-200 dark:bg-[#2A2536] text-[#1F2430] dark:text-slate-200 hover:bg-slate-300'
                }`}
              >
                {data.settings.allowPayingFromReserve
                  ? isEn
                    ? 'On'
                    : 'চালু'
                  : isEn
                    ? 'Off'
                    : 'বন্ধ'}
              </button>
            </div>
          )}


          {/* Low Balance Alert Thresholds */}
          <form
            onSubmit={handleSaveLowBalance}
            className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#F5A524] shrink-0" />
              <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Low Balance Alert Thresholds' : 'কম ব্যালেন্স সতর্কতার সীমা'}
              </p>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                {isEn ? 'Total Available Balance Alert (৳)' : 'মোট ব্যালেন্স এর নিচে নামলে সতর্কতা (৳)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder={isEn ? 'e.g. 500 (0 = off)' : 'যেমন: ৫০০ (০ = বন্ধ)'}
                value={lowTotalStr}
                onChange={(e) => setLowTotalStr(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {CASH_ACCOUNTS.map((acc) => (
                <div key={acc}>
                  <label className="block text-[11px] text-[#7A8190] dark:text-slate-400 mb-1 truncate">
                    {getAccountLabel(acc, lang)}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="০"
                    value={lowAccStrs[acc]}
                    onChange={(e) =>
                      setLowAccStrs((prev) => ({ ...prev, [acc]: e.target.value }))
                    }
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                  />
                </div>
              ))}
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] hover:brightness-105 text-xs font-bold text-white shadow-[0_4px_12px_rgba(226,19,110,0.2)]"
            >
              {isEn ? 'Save Thresholds' : 'সতর্কতার সীমা সেভ করুন'}
            </button>
          </form>

          {/* Notification Reminders */}
          <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Notification Reminders' : 'নোটিফিকেশন রিমাইন্ডার'}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await sendTestNotification(lang);
                  onNotify(
                    ok
                      ? isEn
                        ? 'Test notification sent'
                        : 'টেস্ট নোটিফিকেশন পাঠানো হয়েছে'
                      : isEn
                        ? 'Notification permission not granted'
                        : 'নোটিফিকেশন অনুমতি দেওয়া হয়নি'
                  );
                }}
                className="min-h-[32px] px-2.5 rounded-lg border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-[11px] font-semibold text-[#1F2430] dark:text-slate-200"
              >
                {isEn ? 'Test Alert' : 'টেস্ট করুন'}
              </button>
            </div>

            {(
              [
                {
                  key: 'upcomingEnabled',
                  labelBn: 'আপকামিং খরচের তারিখ (আজ ও আগামীকাল)',
                  labelEn: 'Upcoming expense due dates',
                },
                {
                  key: 'debtDueEnabled',
                  labelBn: 'ঋণ ও দেনা পরিশোধের তারিখ',
                  labelEn: 'Loan & debt due date alerts',
                },
                {
                  key: 'storeCreditWeeklyEnabled',
                  labelBn: 'বাকিতে ক্রয় সাপ্তাহিক রিমাইন্ডার',
                  labelEn: 'Weekly store credit reminder',
                },
                {
                  key: 'errandStaleEnabled',
                  labelBn: '৩+ দিন খোলা ফ্যামিলি কাজের রিমাইন্ডার',
                  labelEn: '3+ day open Family Errand reminder',
                },
                {
                  key: 'lowBalanceEnabled',
                  labelBn: 'ব্যালেন্স সীমার নিচে নামলে নোটিফিকেশন',
                  labelEn: 'Low balance notification alert',
                },
                {
                  key: 'dailyEnabled',
                  labelBn: 'প্রতিদিন "আজকের খরচ লিখেছেন?" রিমাইন্ডার',
                  labelEn: 'Daily expense check-in reminder',
                },
              ] as const
            ).map((item) => {
              const checked = Boolean(reminders[item.key]);
              return (
                <div key={item.key} className="flex items-center justify-between gap-2 py-1">
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    {isEn ? item.labelEn : item.labelBn}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => void toggleReminder(item.key)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold shrink-0 ${
                      checked
                        ? 'bg-[#E2136E] text-white'
                        : 'bg-slate-200 dark:bg-[#2A2536] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {checked ? (isEn ? 'On' : 'চালু') : isEn ? 'Off' : 'বন্ধ'}
                  </button>
                </div>
              );
            })}

            {reminders.dailyEnabled && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
                <label className="text-xs text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'Daily reminder time' : 'দৈনিক রিমাইন্ডারের সময়'}
                </label>
                <input
                  type="time"
                  value={reminders.dailyTime || '21:00'}
                  onChange={(e) =>
                    onUpdateReminderSettings({
                      ...reminders,
                      dailyTime: e.target.value || '21:00',
                    })
                  }
                  className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
                />
              </div>
            )}
          </div>

          {/* Debt-Clearing Reminder & Safety Buffer */}
          {onUpdateDebtClearReminderSettings && (() => {
            const debtReminderEnabled = data.settings.debtClearReminderEnabled !== false;
            return (
              <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/15 flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                        {isEn ? 'Debt-clearing reminder' : 'ঋণ শোধের মনে করিয়ে দেওয়া'}
                      </p>
                      <p className="text-xs text-[#7A8190] dark:text-slate-400">
                        {debtReminderEnabled
                          ? isEn
                            ? 'On: gentle Home reminder when balance covers all debts'
                            : 'চালু: ব্যালেন্সে সব দেনা শোধ করা গেলে হোম স্ক্রিনে জানাবে'
                          : isEn
                            ? 'Off: Home debt-clearing reminder is hidden'
                            : 'বন্ধ: হোম স্ক্রিনে ঋণ শোধের মনে করানো দেখাবে না'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={debtReminderEnabled}
                    onClick={() =>
                      onUpdateDebtClearReminderSettings({ enabled: !debtReminderEnabled })
                    }
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                      debtReminderEnabled
                        ? 'bg-[#E2136E] text-white'
                        : 'bg-slate-200 dark:bg-[#2A2536] text-[#1F2430] dark:text-slate-200 hover:bg-slate-300'
                    }`}
                  >
                    {debtReminderEnabled ? (isEn ? 'On' : 'চালু') : isEn ? 'Off' : 'বন্ধ'}
                  </button>
                </div>

                <div
                  className={`pt-2.5 border-t border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-between gap-3 ${
                    debtReminderEnabled ? '' : 'opacity-50'
                  }`}
                >
                  <div className="min-w-0">
                    <label
                      htmlFor="debt-clear-buffer-input"
                      className="block text-xs font-medium text-[#1F2430] dark:text-slate-200"
                    >
                      {isEn ? 'Keep a safety buffer' : 'নিরাপত্তা বাফার রাখুন'}
                    </label>
                    <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
                      {isEn
                        ? 'Remind only if this extra amount stays after paying (default ৳0)'
                        : 'দেনা শোধের পরও এই টাকা হাতে থাকলে তবেই মনে করাবে (ডিফল্ট ৳০)'}
                    </p>
                  </div>
                  <div className="relative w-28 shrink-0">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#7A8190] dark:text-slate-400">
                      ৳
                    </span>
                    <input
                      id="debt-clear-buffer-input"
                      type="text"
                      inputMode="decimal"
                      disabled={!debtReminderEnabled}
                      placeholder={isEn ? '0' : '০'}
                      value={debtBufferStr}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setDebtBufferStr(raw);
                        if (raw.trim() === '') {
                          onUpdateDebtClearReminderSettings({ buffer: 0 });
                          return;
                        }
                        const parsed = parseNumericInput(raw);
                        if (Number.isFinite(parsed) && parsed >= 0) {
                          onUpdateDebtClearReminderSettings({ buffer: Math.round(parsed) });
                        }
                      }}
                      className="w-full min-h-[40px] pl-6 pr-2.5 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold text-right text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Quick Expense Templates Manager */}
          {(onSaveTemplate || onDeleteTemplate) && (
            <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                  <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Quick Expense Templates' : 'দ্রুত খরচ টেমপ্লেট'}
                  </p>
                </div>
                {onSaveTemplate && (
                  <button
                    type="button"
                    onClick={() => setShowTplForm((v) => !v)}
                    className="min-h-[32px] px-2.5 rounded-lg border border-[#E2136E]/25 bg-white dark:bg-[#1C1923] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? 'New' : 'নতুন'}</span>
                  </button>
                )}
              </div>

              {data.expenseTemplates.length > 0 ? (
                <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536] rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] px-3">
                  {data.expenseTemplates.map((tpl) => {
                    const disp = getTwoLevelCategoryDisplay(
                      tpl.category,
                      tpl.subCategory,
                      lang,
                      data.customCategories,
                      data.customParentCategories,
                      data.categoryOverrides
                    );
                    const catLabel = disp.secondaryLabel
                      ? `${disp.categoryLabel} · ${disp.subCategoryLabel}`
                      : disp.categoryLabel;
                    return (
                      <div key={tpl.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-base shrink-0">
                            {tpl.emoji || disp.emoji || getCategoryEmoji(tpl.category, data.customCategories)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#1F2430] dark:text-slate-200 truncate">
                              {tpl.name}
                            </p>
                            <p className="text-[11px] text-[#7A8190] dark:text-slate-400 truncate tabular-nums">
                              {formatTaka(tpl.amount, { lang })} · {catLabel} · {getAccountLabel(tpl.account, lang)}
                              {tpl.note?.trim() ? ` · ${tpl.note.trim()}` : ''}
                            </p>
                          </div>
                        </div>
                        {onDeleteTemplate && (
                          <button
                            type="button"
                            onClick={() => onDeleteTemplate(tpl.id)}
                            aria-label={isEn ? 'Delete template' : 'টেমপ্লেট মুছুন'}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'No quick expense templates yet.' : 'কোনো দ্রুত খরচ টেমপ্লেট নেই।'}
                </p>
              )}

              {showTplForm && onSaveTemplate && (
                <form onSubmit={handleAddQuickTemplate} className="space-y-2 pt-2 border-t border-[#ECECF1] dark:border-[#2A2536]">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder={isEn ? 'Name *' : 'নাম *'}
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder={isEn ? 'Amount (৳) *' : 'টাকা (৳) *'}
                      value={tplAmtStr}
                      onChange={(e) => setTplAmtStr(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-bold tabular-nums text-[#1F2430] dark:text-[#F1EEF5]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={tplCategory}
                      onChange={(e) => {
                        const nextParent = e.target.value;
                        setTplCategory(nextParent);
                        setTplSubCategory('general');
                        setTplEmoji(
                          getTwoLevelCategoryEmoji(
                            nextParent,
                            'general',
                            data.customCategories,
                            data.customParentCategories,
                            data.categoryOverrides
                          )
                        );
                      }}
                      className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                    >
                      {visibleParentCategories.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.emoji} {isEn ? p.nameEn : p.nameBn}
                        </option>
                      ))}
                    </select>
                    <select
                      value={tplSubCategory}
                      onChange={(e) => {
                        const nextSub = e.target.value;
                        setTplSubCategory(nextSub);
                        setTplEmoji(
                          getTwoLevelCategoryEmoji(
                            tplCategory,
                            nextSub,
                            data.customCategories,
                            data.customParentCategories,
                            data.categoryOverrides
                          )
                        );
                      }}
                      className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                    >
                      {tplSubCategories.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.emoji || ''} {isEn ? s.nameEn : s.nameBn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={tplAccount}
                      onChange={(e) => setTplAccount(e.target.value as CashAccountId)}
                      className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                    >
                      {CASH_ACCOUNTS.map((a) => (
                        <option key={a} value={a}>
                          {getAccountLabel(a, lang)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder={isEn ? 'Optional note' : 'ঐচ্ছিক নোট'}
                      value={tplNote}
                      onChange={(e) => setTplNote(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {EMOJI_PICKER_OPTIONS.slice(0, 18).map((em, idx) => (
                      <button
                        key={`${em}-${idx}`}
                        type="button"
                        onClick={() => setTplEmoji(em)}
                        className={`min-w-[32px] h-8 rounded-lg text-sm flex items-center justify-center shrink-0 border ${
                          tplEmoji === em
                            ? 'bg-[#FDE7F1] border-[#E2136E] dark:bg-[#E2136E]/25'
                            : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536]'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[38px] rounded-lg bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white"
                  >
                    {isEn ? 'Save Quick Template' : 'টেমপ্লেট সেভ করুন'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Two-Level Categories & Sub-categories Manager */}
          <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Categories & Sub-categories' : 'ক্যাটাগরি ও উপ-ক্যাটাগরি'}
                  </p>
                  <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
                    {isEn
                      ? 'Add, rename, hide, or reorder 2-level categories'
                      : 'মূল ক্যাটাগরি ও উপ-ক্যাটাগরি যোগ, এডিট ও সাজান'}
                  </p>
                </div>
              </div>
              {onAddCustomParentCategory && (
                <button
                  type="button"
                  onClick={() => setShowAddParentForm((v) => !v)}
                  className="min-h-[32px] px-2.5 rounded-lg border border-[#E2136E]/25 bg-white dark:bg-[#1C1923] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] shrink-0"
                >
                  {isEn ? '+ Main Category' : '+ মূল ক্যাটাগরি'}
                </button>
              )}
            </div>

            {showAddParentForm && onAddCustomParentCategory && (
              <form
                onSubmit={handleAddCustomParent}
                className="p-2.5 rounded-xl bg-white dark:bg-[#1C1923] border border-[#E2136E]/25 space-y-2"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder={isEn ? 'Bengali name *' : 'বাংলা নাম *'}
                    value={newParentNameBn}
                    onChange={(e) => setNewParentNameBn(e.target.value)}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                  <input
                    type="text"
                    placeholder={isEn ? 'English name' : 'ইংরেজি নাম'}
                    value={newParentNameEn}
                    onChange={(e) => setNewParentNameEn(e.target.value)}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {EMOJI_PICKER_OPTIONS.slice(0, 18).map((em, idx) => (
                    <button
                      key={`par-${em}-${idx}`}
                      type="button"
                      onClick={() => setNewParentEmoji(em)}
                      className={`min-w-[30px] h-7 rounded-lg text-sm flex items-center justify-center shrink-0 border ${
                        newParentEmoji === em
                          ? 'bg-[#FDE7F1] border-[#E2136E] dark:bg-[#E2136E]/25'
                          : 'bg-[#F6F6F8] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536]'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddParentForm(false)}
                    className="flex-1 min-h-[34px] rounded-lg border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#7A8190]"
                  >
                    {isEn ? 'Cancel' : 'বাতিল'}
                  </button>
                  <button
                    type="submit"
                    className="flex-[2] min-h-[34px] rounded-lg bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white"
                  >
                    {isEn ? 'Save Main Category' : 'সেভ করুন'}
                  </button>
                </div>
              </form>
            )}

            {/* Legacy Custom Categories Relocation */}
            {legacyRelocateCustomCats.length > 0 && onRelocateLegacyCategory && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2">
                <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                  {isEn
                    ? 'Place legacy custom categories under a main category:'
                    : 'পুরোনো কাস্টম ক্যাটাগরিগুলো সঠিক মূল ক্যাটাগরিতে রাখুন:'}
                </p>
                {legacyRelocateCustomCats.map((lc) => (
                  <div key={lc.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#1F2430] dark:text-slate-200 truncate">
                      {lc.emoji || '📦'} {isEn ? lc.nameEn || lc.nameBn : lc.nameBn || lc.nameEn}
                    </span>
                    <select
                      value={lc.parentId || lc.groupId || 'others'}
                      onChange={(e) => onRelocateLegacyCategory(lc.id, e.target.value)}
                      className="min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                    >
                      {parentCategoriesTree.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.emoji} {isEn ? p.nameEn : p.nameBn}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            {/* Expandable Parent -> Sub-category Tree */}
            <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
              {parentCategoriesTree.map((p, pIdx) => {
                const parentKey = `parent:${p.id}`;
                const parentHidden = isCategoryHidden(p.id, undefined, data.hiddenCategoryIds);
                const isExpanded = Boolean(expandedParents[p.id]);
                const subs = getSubCategoriesForParent(
                  p.id,
                  data.customCategories,
                  data.customParentCategories,
                  data.categoryOverrides,
                  data.hiddenCategoryIds,
                  data.categoryOrder,
                  true
                );
                const parentIds = parentCategoriesTree.map((x) => x.id);
                const editingThisParent = editingTreeKey === parentKey;

                return (
                  <div
                    key={p.id}
                    className={`rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] overflow-hidden ${
                      parentHidden ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="px-2.5 py-2 flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedParents((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                        }
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                        )}
                        <span className="text-sm shrink-0">{p.emoji}</span>
                        <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                          {isEn ? p.nameEn : p.nameBn}
                        </span>
                        <span className="text-[10px] text-[#7A8190] dark:text-slate-400 shrink-0">
                          ({formatDigits(subs.length, lang)})
                        </span>
                        {parentHidden && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                            {isEn ? 'Hidden' : 'লুকানো'}
                          </span>
                        )}
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {onReorderCategories && (
                          <>
                            <button
                              type="button"
                              disabled={pIdx === 0}
                              onClick={() => moveItemInList('__parents__', parentIds, pIdx, -1)}
                              aria-label={isEn ? 'Move up' : 'উপরে নিন'}
                              className="p-1 text-slate-400 hover:text-[#1F2430] disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={pIdx === parentIds.length - 1}
                              onClick={() => moveItemInList('__parents__', parentIds, pIdx, 1)}
                              aria-label={isEn ? 'Move down' : 'নিচে নিন'}
                              className="p-1 text-slate-400 hover:text-[#1F2430] disabled:opacity-30"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </>
                        )}
                        {onUpdateCategoryOverride && (
                          <button
                            type="button"
                            onClick={() => {
                              if (editingThisParent) {
                                setEditingTreeKey(null);
                              } else {
                                setEditingTreeKey(parentKey);
                                setEditTreeBn(p.nameBn);
                                setEditTreeEn(p.nameEn);
                                setEditTreeEmoji(p.emoji);
                              }
                            }}
                            aria-label={isEn ? 'Edit category' : 'এডিট'}
                            className="p-1 text-slate-400 hover:text-[#E2136E]"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                        {onToggleHideCategory && p.id !== 'others' && (
                          <button
                            type="button"
                            onClick={() => onToggleHideCategory(parentKey)}
                            aria-label={parentHidden ? (isEn ? 'Show' : 'দেখান') : isEn ? 'Hide' : 'লুকান'}
                            className="p-1 text-slate-400 hover:text-[#E2136E]"
                          >
                            {parentHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          </button>
                        )}
                        {p.isCustom && onDeleteCustomParentCategory && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomParentCategory(p.id)}
                            aria-label={isEn ? 'Delete category' : 'মুছুন'}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {editingThisParent && onUpdateCategoryOverride && (
                      <div className="px-2.5 pb-2 pt-1 bg-[#F6F6F8] dark:bg-[#121018] border-t border-[#ECECF1] dark:border-[#2A2536] space-y-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={editTreeBn}
                            onChange={(e) => setEditTreeBn(e.target.value)}
                            placeholder={isEn ? 'Bengali' : 'বাংলা নাম'}
                            className="min-h-[32px] px-2 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs"
                          />
                          <input
                            type="text"
                            value={editTreeEn}
                            onChange={(e) => setEditTreeEn(e.target.value)}
                            placeholder={isEn ? 'English' : 'ইংরেজি নাম'}
                            className="min-h-[32px] px-2 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                          {EMOJI_PICKER_OPTIONS.slice(0, 14).map((em, i) => (
                            <button
                              key={`ed-p-${em}-${i}`}
                              type="button"
                              onClick={() => setEditTreeEmoji(em)}
                              className={`min-w-[26px] h-6 rounded text-xs border ${
                                editTreeEmoji === em
                                  ? 'bg-[#FDE7F1] border-[#E2136E]'
                                  : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536]'
                              }`}
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingTreeKey(null)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#7A8190]"
                          >
                            {isEn ? 'Cancel' : 'বাতিল'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateCategoryOverride(parentKey, {
                                nameBn: editTreeBn.trim() || undefined,
                                nameEn: editTreeEn.trim() || undefined,
                                emoji: editTreeEmoji,
                              });
                              setEditingTreeKey(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#E2136E] text-white text-[11px] font-bold flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>{isEn ? 'Save' : 'সেভ'}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {isExpanded && (
                      <div className="pl-5 pr-2 pb-2 pt-1 border-t border-[#ECECF1] dark:border-[#2A2536] divide-y divide-[#ECECF1]/70 dark:divide-[#2A2536]/70 bg-[#FAFAFC] dark:bg-[#16131D]">
                        {subs.map((s, sIdx) => {
                          const subKey = `sub:${p.id}::${s.id}`;
                          const subHidden = isCategoryHidden(p.id, s.id, data.hiddenCategoryIds);
                          const reorderableSubs = subs.filter((x) => x.id !== 'general');
                          const rIdx = reorderableSubs.findIndex((x) => x.id === s.id);
                          const editingThisSub = editingTreeKey === subKey;
                          return (
                            <div key={s.id} className={`py-1.5 ${subHidden ? 'opacity-60' : ''}`}>
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-xs shrink-0">{s.emoji || p.emoji}</span>
                                  <span className="text-xs font-medium text-[#1F2430] dark:text-slate-200 truncate">
                                    {isEn ? s.nameEn : s.nameBn}
                                  </span>
                                  {subHidden && (
                                    <span className="text-[9px] px-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                      {isEn ? 'Hidden' : 'লুকানো'}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  {onReorderCategories && s.id !== 'general' && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={rIdx <= 0}
                                        onClick={() =>
                                          moveItemInList(
                                            p.id,
                                            reorderableSubs.map((x) => x.id),
                                            rIdx,
                                            -1
                                          )
                                        }
                                        aria-label={isEn ? 'Move up' : 'উপরে নিন'}
                                        className="p-1 text-slate-400 hover:text-[#1F2430] disabled:opacity-30"
                                      >
                                        <ArrowUp className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={rIdx === -1 || rIdx >= reorderableSubs.length - 1}
                                        onClick={() =>
                                          moveItemInList(
                                            p.id,
                                            reorderableSubs.map((x) => x.id),
                                            rIdx,
                                            1
                                          )
                                        }
                                        aria-label={isEn ? 'Move down' : 'নিচে নিন'}
                                        className="p-1 text-slate-400 hover:text-[#1F2430] disabled:opacity-30"
                                      >
                                        <ArrowDown className="w-3 h-3" />
                                      </button>
                                    </>
                                  )}
                                  {onUpdateCategoryOverride && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (editingThisSub) {
                                          setEditingTreeKey(null);
                                        } else {
                                          setEditingTreeKey(subKey);
                                          setEditTreeBn(s.nameBn);
                                          setEditTreeEn(s.nameEn);
                                          setEditTreeEmoji(s.emoji || p.emoji);
                                        }
                                      }}
                                      aria-label={isEn ? 'Edit sub-category' : 'এডিট'}
                                      className="p-1 text-slate-400 hover:text-[#E2136E]"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}
                                  {onToggleHideCategory && s.id !== 'general' && (
                                    <button
                                      type="button"
                                      onClick={() => onToggleHideCategory(subKey)}
                                      aria-label={subHidden ? (isEn ? 'Show' : 'দেখান') : isEn ? 'Hide' : 'লুকান'}
                                      className="p-1 text-slate-400 hover:text-[#E2136E]"
                                    >
                                      {subHidden ? (
                                        <EyeOff className="w-3 h-3" />
                                      ) : (
                                        <Eye className="w-3 h-3" />
                                      )}
                                    </button>
                                  )}
                                  {s.isCustom && (
                                    <button
                                      type="button"
                                      onClick={() => onDeleteCustomCategory(s.id)}
                                      aria-label={isEn ? 'Delete custom sub-category' : 'মুছুন'}
                                      className="p-1 text-slate-400 hover:text-red-600"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                              {editingThisSub && onUpdateCategoryOverride && (
                                <div className="mt-1.5 p-2 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] space-y-1.5">
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <input
                                      type="text"
                                      value={editTreeBn}
                                      onChange={(e) => setEditTreeBn(e.target.value)}
                                      className="min-h-[30px] px-2 rounded bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={editTreeEn}
                                      onChange={(e) => setEditTreeEn(e.target.value)}
                                      className="min-h-[30px] px-2 rounded bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs"
                                    />
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1 overflow-x-auto">
                                      {EMOJI_PICKER_OPTIONS.slice(0, 10).map((em, i) => (
                                        <button
                                          key={`ed-s-${sIdx}-${em}-${i}`}
                                          type="button"
                                          onClick={() => setEditTreeEmoji(em)}
                                          className={`min-w-[24px] h-6 rounded text-xs border ${
                                            editTreeEmoji === em
                                              ? 'bg-[#FDE7F1] border-[#E2136E]'
                                              : 'bg-[#F6F6F8] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536]'
                                          }`}
                                        >
                                          {em}
                                        </button>
                                      ))}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onUpdateCategoryOverride(subKey, {
                                          nameBn: editTreeBn.trim() || undefined,
                                          nameEn: editTreeEn.trim() || undefined,
                                          emoji: editTreeEmoji,
                                        });
                                        setEditingTreeKey(null);
                                      }}
                                      className="px-2.5 py-1 rounded bg-[#E2136E] text-white text-[11px] font-bold shrink-0"
                                    >
                                      {isEn ? 'Save' : 'সেভ'}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add Custom Sub-category under chosen Parent */}
            <form onSubmit={handleAddCustomCat} className="space-y-2 pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
              <p className="text-xs font-semibold text-[#1F2430] dark:text-slate-200">
                {isEn ? '+ Add Custom Sub-category' : '+ নতুন উপ-ক্যাটাগরি যোগ করুন'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder={isEn ? 'Bengali name *' : 'বাংলা নাম *'}
                  value={catNameBn}
                  onChange={(e) => {
                    setCatNameBn(e.target.value);
                    setCatError('');
                  }}
                  className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                />
                <input
                  type="text"
                  placeholder={isEn ? 'English (optional)' : 'ইংরেজি (ঐচ্ছিক)'}
                  value={catNameEn}
                  onChange={(e) => {
                    setCatNameEn(e.target.value);
                    setCatError('');
                  }}
                  className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {EMOJI_PICKER_OPTIONS.map((em, idx) => (
                  <button
                    key={`cat-${em}-${idx}`}
                    type="button"
                    onClick={() => setCatEmoji(em)}
                    className={`min-w-[32px] h-8 rounded-lg text-sm flex items-center justify-center shrink-0 border ${
                      catEmoji === em
                        ? 'bg-[#FDE7F1] border-[#E2136E] dark:bg-[#E2136E]/25'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536]'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <select
                  value={catParentId}
                  onChange={(e) => setCatParentId(e.target.value)}
                  className="flex-1 min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                >
                  {parentCategoriesTree.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.emoji} {isEn ? p.nameEn : p.nameBn}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="min-h-[38px] px-3 rounded-lg bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white whitespace-nowrap"
                >
                  {isEn ? '+ Add' : '+ যোগ করুন'}
                </button>
              </div>
              {catError && <p className="text-[11px] text-red-600 dark:text-red-400">{catError}</p>}
            </form>

            {/* Migration Re-run & Undo */}
            {(onRerunCategoryMigration || (hasCategoryMigrationBackup && onUndoCategoryMigration)) && (
              <div className="pt-2 border-t border-[#ECECF1] dark:border-[#2A2536] flex flex-wrap gap-2">
                {onRerunCategoryMigration && (
                  <button
                    type="button"
                    onClick={onRerunCategoryMigration}
                    className="flex-1 min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-slate-200 hover:bg-slate-50"
                  >
                    {isEn ? 'Organize 2-Level Categories' : '২-লেভেল ক্যাটাগরি সাজান'}
                  </button>
                )}
                {hasCategoryMigrationBackup && onUndoCategoryMigration && (
                  <button
                    type="button"
                    onClick={onUndoCategoryMigration}
                    className="min-h-[38px] px-3 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Undo Category Migration' : 'আগের ক্যাটাগরিতে ফিরুন'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Family Errand Categories Manager */}
          {onCreateErrandCategory && (
            <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#2B7BE4] shrink-0" />
                  <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Family Errand Categories' : 'ফ্যামিলি কাজের ক্যাটাগরি'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowErrCatList((v) => !v)}
                  className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-[11px] font-semibold text-[#1F2430] dark:text-slate-200"
                >
                  {showErrCatList
                    ? isEn
                      ? 'Hide list'
                      : 'লুকান'
                    : isEn
                      ? `View (${errandCategoriesList.length})`
                      : `দেখুন (${formatDigits(errandCategoriesList.length, lang)})`}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {onImportDailyToErrandCategories && (
                  <button
                    type="button"
                    onClick={onImportDailyToErrandCategories}
                    className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#2B7BE4]/30 bg-[#EAF2FD]/70 dark:bg-[#2B7BE4]/15 text-xs font-semibold text-[#2B7BE4] dark:text-[#60A5FA]"
                  >
                    {isEn ? 'Import New Daily Categories' : 'ডেইলি ক্যাটাগরি থেকে নতুনগুলো আনুন'}
                  </button>
                )}
                {onFixErrandCategoryDuplicates && (
                  <button
                    type="button"
                    onClick={handleStartErrandDuplicateFix}
                    className="min-h-[38px] px-3 rounded-xl border border-[#E2136E]/30 bg-[#FDE7F1]/80 dark:bg-[#E2136E]/15 text-xs font-semibold text-[#E2136E] dark:text-[#FF4D94] whitespace-nowrap"
                  >
                    {isEn ? 'Fix Duplicates' : 'ডুপ্লিকেট ঠিক করুন'}
                  </button>
                )}
              </div>

              {errandDupPreviewPairs && errandDupPreviewPairs.length > 0 && (
                <div className="rounded-xl bg-white dark:bg-[#1C1923] border border-[#E2136E]/30 p-3 space-y-2.5">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                      {isEn
                        ? 'Preview categories with different names before merging'
                        : 'একত্র করার আগে ভিন্ন নামের ক্যাটাগরিগুলো যাচাই করুন'}
                    </p>
                    <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
                      {isEn
                        ? 'Choose Merge or Keep Separate for each pair.'
                        : 'প্রতিটি জোড়ার জন্য "একত্র করুন" বা "আলাদা রাখুন" বেছে নিন।'}
                    </p>
                  </div>
                  <div className="space-y-2">
                    {errandDupPreviewPairs.map((pair) => {
                      const willMerge = Boolean(errandDupMergeChoice[pair.pairKey]);
                      const keptLabel = isEn
                        ? pair.kept.nameEn || pair.kept.nameBn
                        : pair.kept.nameBn || pair.kept.nameEn;
                      const dupLabel = isEn
                        ? pair.duplicate.nameEn || pair.duplicate.nameBn
                        : pair.duplicate.nameBn || pair.duplicate.nameEn;
                      return (
                        <div
                          key={pair.pairKey}
                          className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-2.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                              {pair.kept.emoji} {keptLabel}
                              {pair.keptErrandCount > 0
                                ? ` (${formatDigits(pair.keptErrandCount, lang)})`
                                : ''}
                            </span>
                            <span className="text-[#7A8190] shrink-0">←</span>
                            <span className="font-semibold text-[#7A8190] dark:text-slate-300 truncate">
                              {pair.duplicate.emoji} {dupLabel}
                              {pair.duplicateErrandCount > 0
                                ? ` (${formatDigits(pair.duplicateErrandCount, lang)})`
                                : ''}
                            </span>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setErrandDupMergeChoice((prev) => ({
                                  ...prev,
                                  [pair.pairKey]: true,
                                }))
                              }
                              className={`flex-1 min-h-[32px] px-2 rounded-lg text-[11px] font-bold border transition-colors ${
                                willMerge
                                  ? 'bg-[#E2136E] border-[#E2136E] text-white'
                                  : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-slate-200'
                              }`}
                            >
                              {isEn ? 'Merge' : 'একত্র করুন'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setErrandDupMergeChoice((prev) => ({
                                  ...prev,
                                  [pair.pairKey]: false,
                                }))
                              }
                              className={`flex-1 min-h-[32px] px-2 rounded-lg text-[11px] font-bold border transition-colors ${
                                !willMerge
                                  ? 'bg-[#2B7BE4] border-[#2B7BE4] text-white'
                                  : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-slate-200'
                              }`}
                            >
                              {isEn ? 'Keep Separate' : 'আলাদা রাখুন'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setErrandDupPreviewPairs(null)}
                      className="min-h-[36px] px-3 rounded-lg border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#7A8190] dark:text-slate-300"
                    >
                      {isEn ? 'Cancel' : 'বাতিল'}
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmErrandDuplicatePreview}
                      className="flex-1 min-h-[36px] px-3 rounded-lg bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white"
                    >
                      {isEn ? 'Apply Selected Merges' : 'নির্বাচিতগুলো একত্র করুন'}
                    </button>
                  </div>
                </div>
              )}

              {(lastErrandMergeResult || (hasErrandMergeBackup && onUndoErrandCategoryMerge)) && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums">
                    {lastErrandMergeResult
                      ? isEn
                        ? lastErrandMergeResult.summaryEn
                        : lastErrandMergeResult.summaryBn
                      : isEn
                        ? 'Merged duplicate categories'
                        : 'ডুপ্লিকেট ক্যাটাগরি একত্র করা হয়েছে'}
                  </span>
                  {hasErrandMergeBackup && onUndoErrandCategoryMerge && (
                    <button
                      type="button"
                      onClick={onUndoErrandCategoryMerge}
                      className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-emerald-500/30 text-[11px] font-bold text-[#1F2430] dark:text-slate-200 flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3 shrink-0" />
                      <span>{isEn ? 'Undo' : 'আগের অবস্থায় ফিরুন'}</span>
                    </button>
                  )}
                </div>
              )}

              {hasErrandTwoLevelBackup && onUndoErrandTwoLevelMigration && (
                <div className="rounded-xl bg-[#EAF2FD]/80 dark:bg-[#2B7BE4]/15 border border-[#2B7BE4]/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#1F2430] dark:text-slate-200">
                    {isEn
                      ? 'Errand categories regrouped into two levels'
                      : 'কাজের ক্যাটাগরি দুই স্তরে সাজানো হয়েছে'}
                  </span>
                  <button
                    type="button"
                    onClick={onUndoErrandTwoLevelMigration}
                    className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#2B7BE4]/30 text-[11px] font-bold text-[#1F2430] dark:text-slate-200 flex items-center gap-1 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" />
                    <span>{isEn ? 'Undo' : 'আগের অবস্থায় ফিরুন'}</span>
                  </button>
                </div>
              )}

              {showErrCatList && (
                <div className="max-h-72 overflow-y-auto divide-y divide-[#ECECF1] dark:divide-[#2A2536] rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] px-3">
                  {errandCategoriesList.map((ec) => {
                    const isLinked = isErrandCategoryLinkedToDaily(ec);
                    const effectiveEmoji = getCategoryEmoji(
                      ec.sourceCategoryId || ec.id,
                      data.customCategories,
                      errandCategoriesList,
                      ec.sourceSubCategoryId,
                      data.customParentCategories,
                      data.categoryOverrides
                    );
                    const isPickingEmoji = !isLinked && editingErrandEmojiId === ec.id;
                    return (
                      <div key={ec.id} className="py-2 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <button
                              type="button"
                              disabled={isLinked || !onUpdateErrandCategoryEmoji}
                              onClick={() => {
                                if (isLinked) return;
                                setEditingErrandEmojiId((prev) => (prev === ec.id ? null : ec.id));
                              }}
                              title={
                                isLinked
                                  ? isEn
                                    ? 'Comes from daily categories — edit there'
                                    : 'ডেইলি ক্যাটাগরি থেকে আসা, ওখান থেকে বদলান'
                                  : isEn
                                    ? 'Change emoji'
                                    : 'ইমোজি বদলান'
                              }
                              className={`min-w-[32px] h-8 rounded-lg flex items-center justify-center text-base shrink-0 border transition-colors ${
                                isLinked
                                  ? 'bg-slate-100 dark:bg-white/5 border-transparent opacity-60 cursor-not-allowed'
                                  : 'bg-[#FFF4F9] dark:bg-[#150B14] border-[rgba(226,19,110,0.20)] hover:border-[#E2136E]'
                              }`}
                            >
                              {effectiveEmoji}
                            </button>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-[#1F2430] dark:text-slate-200 truncate">
                                {ec.nameBn}
                                {ec.nameEn && ec.nameEn !== ec.nameBn ? ` · ${ec.nameEn}` : ''}
                              </p>
                              {isLinked && (
                                <p className="text-[10px] text-[#7A8190] dark:text-slate-400 truncate">
                                  {isEn
                                    ? 'Comes from daily categories — edit there'
                                    : 'ডেইলি ক্যাটাগরি থেকে আসা, ওখান থেকে বদলান'}
                                </p>
                              )}
                            </div>
                          </div>
                          {onDeleteErrandCategory && !ec.isBuiltinErrandOnly && (
                            <button
                              type="button"
                              onClick={() => onDeleteErrandCategory(ec.id)}
                              aria-label={isEn ? 'Delete errand category' : 'কাজের ক্যাটাগরি মুছুন'}
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {isPickingEmoji && onUpdateErrandCategoryEmoji && (
                          <div className="flex items-center gap-1 overflow-x-auto pb-1 pl-9">
                            {EMOJI_PICKER_OPTIONS.map((em, idx) => (
                              <button
                                key={`eec-${ec.id}-${idx}`}
                                type="button"
                                onClick={() => {
                                  onUpdateErrandCategoryEmoji(ec.id, em);
                                  setEditingErrandEmojiId(null);
                                }}
                                className={`min-w-[30px] h-7 rounded-lg text-sm flex items-center justify-center shrink-0 border ${
                                  effectiveEmoji === em
                                    ? 'bg-[#EAF2FD] border-[#2B7BE4] dark:bg-[#2B7BE4]/25'
                                    : 'bg-[#F6F6F8] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536]'
                                }`}
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <form onSubmit={handleAddErrandCat} className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder={isEn ? 'Bengali name *' : 'বাংলা নাম *'}
                    value={errCatNameBn}
                    onChange={(e) => {
                      setErrCatNameBn(e.target.value);
                      setErrCatError('');
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                  <input
                    type="text"
                    placeholder={isEn ? 'English (optional)' : 'ইংরেজি (ঐচ্ছিক)'}
                    value={errCatNameEn}
                    onChange={(e) => {
                      setErrCatNameEn(e.target.value);
                      setErrCatError('');
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {EMOJI_PICKER_OPTIONS.map((em, idx) => (
                    <button
                      key={`errc-${em}-${idx}`}
                      type="button"
                      onClick={() => setErrCatEmoji(em)}
                      className={`min-w-[32px] h-8 rounded-lg text-sm flex items-center justify-center shrink-0 border ${
                        errCatEmoji === em
                          ? 'bg-[#EAF2FD] border-[#2B7BE4] dark:bg-[#2B7BE4]/25'
                          : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536]'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={errCatGroupId}
                    onChange={(e) => setErrCatGroupId(e.target.value as CategoryGroupId)}
                    className="min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
                  >
                    {CATEGORY_GROUPS.filter((g) => g.id !== 'system').map((g) => (
                      <option key={g.id} value={g.id}>
                        {isEn ? g.nameEn : g.nameBn}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="flex-1 min-h-[38px] rounded-lg bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white"
                  >
                    {isEn ? '+ Add Category' : '+ ক্যাটাগরি যোগ করুন'}
                  </button>
                </div>
                {errCatError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">{errCatError}</p>
                )}
              </form>
            </div>
          )}

          {/* PIN Lock */}
          <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                {data.settings.pinEnabled ? (
                  <ShieldCheck className="w-5 h-5 text-[#1FA971] dark:text-[#34D399] shrink-0" />
                ) : (
                  <Lock className="w-5 h-5 text-[#7A8190] dark:text-slate-400 shrink-0" />
                )}
                <div>
                  <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'PIN Lock Security' : 'পিন লক নিরাপত্তা'}
                  </p>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {data.settings.pinEnabled
                      ? isEn
                        ? '4-digit PIN required to open'
                        : 'অ্যাপ খুলতে ৪ সংখ্যার পিন লাগবে'
                      : isEn
                        ? 'PIN lock is currently off'
                        : 'বর্তমানে পিন লক বন্ধ আছে'}
                  </p>
                </div>
              </div>
              {data.settings.pinEnabled ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPinMode(pinMode === 'setup' ? 'idle' : 'setup');
                      setPinError('');
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-slate-200"
                  >
                    {isEn ? 'Change' : 'বদলান'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdatePin(false, '');
                      setPinMode('idle');
                      onNotify(isEn ? 'PIN lock disabled' : 'পিন লক বন্ধ করা হয়েছে');
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg bg-red-600/10 text-xs font-medium text-red-700 dark:text-red-400"
                  >
                    {isEn ? 'Disable' : 'বন্ধ করুন'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPinMode(pinMode === 'setup' ? 'idle' : 'setup');
                    setPinError('');
                  }}
                  className="min-h-[40px] px-3 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white"
                >
                  {isEn ? 'Set PIN' : 'সেট করুন'}
                </button>
              )}
            </div>

            {pinMode === 'setup' && (
              <form onSubmit={handleSavePin} className="pt-2 border-t border-[#ECECF1] dark:border-[#2A2536] space-y-2.5">
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400">
                  {isEn
                    ? 'Enter new 4-digit PIN (e.g. 1234)'
                    : `নতুন ৪ সংখ্যার পিন লিখুন (যেমন: ${formatDigits('1234', lang)})`}
                </label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      setPinError('');
                    }}
                    placeholder="••••"
                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-base tracking-widest text-center text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-sm font-bold text-white"
                  >
                    {isEn ? 'Save' : 'সংরক্ষণ'}
                  </button>
                </div>
                {pinError && <p className="text-xs text-red-600 dark:text-red-400">{pinError}</p>}
              </form>
            )}
          </div>

          {/* Smart Add AI — model settings & server connection test */}
          <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-5 h-5 shrink-0 text-[#E2136E] dark:text-[#FF4D94]" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Smart Add AI' : 'স্মার্ট এন্ট্রি AI'}
                  </p>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {isEn
                      ? 'Choose the Gemini model used by the server for Smart Entry.'
                      : 'স্মার্ট এন্ট্রির জন্য সার্ভারে ব্যবহৃত Gemini মডেল বেছে নিন।'}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {isEn ? 'AI model' : 'AI মডেল'}
              </label>
              <input
                type="text"
                value={aiModelDraft}
                onChange={(e) => setAiModelDraft(e.target.value)}
                placeholder={DEFAULT_GEMINI_MODEL}
                autoComplete="off"
                spellCheck={false}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-mono text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-0.5">
              <button
                type="button"
                onClick={handleSaveAiSettings}
                className="min-h-[40px] px-4 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-bold text-[#1F2430] dark:text-slate-200 whitespace-nowrap"
              >
                {isEn ? 'Save model' : 'মডেল সেভ'}
              </button>
              <button
                type="button"
                onClick={() => void handleTestAiConnection()}
                disabled={aiTesting}
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#E2136E]/25 bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-xs font-semibold text-[#E2136E] dark:text-[#FF4D94] hover:brightness-95 flex items-center justify-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
              >
                {aiTesting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {aiTesting
                    ? isEn
                      ? 'Testing…'
                      : 'পরীক্ষা চলছে…'
                    : isEn
                      ? 'Test AI connection'
                      : 'AI সংযোগ পরীক্ষা'}
                </span>
              </button>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[#ECECF1] dark:border-[#2A2536]">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <KeyRound className="w-3.5 h-3.5 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                  <span>{isEn ? 'AI key' : 'AI কী'}</span>
                </label>
                {savedUserKeyLast4 && (
                  <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                    {isEn ? `Saved: •••• ${savedUserKeyLast4}` : `সেভ করা: •••• ${savedUserKeyLast4}`}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type={showUserKey ? 'text' : 'password'}
                  value={userKeyDraft}
                  onChange={(e) => setUserKeyDraft(e.target.value)}
                  placeholder={
                    savedUserKeyLast4
                      ? `•••• ${savedUserKeyLast4}`
                      : isEn
                        ? 'Paste Gemini API key'
                        : 'Gemini API কী পেস্ট করুন'
                  }
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-mono text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
                <button
                  type="button"
                  onClick={() => setShowUserKey((v) => !v)}
                  aria-label={
                    showUserKey
                      ? isEn
                        ? 'Hide key'
                        : 'কী লুকান'
                      : isEn
                        ? 'Show key'
                        : 'কী দেখান'
                  }
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] flex items-center justify-center text-slate-500 dark:text-slate-300 shrink-0"
                >
                  {showUserKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveUserAiKey}
                  disabled={!userKeyDraft.trim()}
                  className="min-h-[38px] px-4 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white disabled:opacity-40 whitespace-nowrap"
                >
                  {isEn ? 'Save' : 'সেভ'}
                </button>
                {savedUserKeyLast4 && (
                  <button
                    type="button"
                    onClick={handleRemoveUserAiKey}
                    className="min-h-[38px] px-3 rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-[#1C1923] text-xs font-semibold text-red-600 dark:text-red-400 whitespace-nowrap"
                  >
                    {isEn ? 'Remove' : 'মুছুন'}
                  </button>
                )}
              </div>
              <p className="text-[11px] leading-snug text-[#7A8190] dark:text-slate-400">
                {isEn
                  ? 'Get a free key at aistudio.google.com/apikey. The key stays on this phone.'
                  : 'aistudio.google.com/apikey থেকে বিনামূল্যে কী নিন। কী শুধু এই ফোনে থাকে।'}
              </p>
            </div>

            {aiTestResult && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs space-y-0.5 ${
                  aiTestResult.ok
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                }`}
              >
                <p className="font-semibold">
                  {aiTestResult.ok
                    ? isEn
                      ? 'Success'
                      : 'সফল'
                    : isEn
                      ? 'Connection failed'
                      : 'সংযোগ ব্যর্থ'}
                </p>
                <p className="text-[11px] font-mono break-words leading-snug">
                  {isEn ? 'Path' : 'পথ'}: {aiTestResult.path}
                </p>
                <p className="text-[11px] font-mono break-words leading-snug">
                  {isEn ? 'Model' : 'মডেল'}: {aiTestResult.model}
                </p>
                <p className="text-[11px] font-mono break-words leading-snug">
                  {isEn ? 'Time' : 'সময়'}: {Math.round(aiTestResult.elapsedMs)}ms
                </p>
                <p className="text-[11px] font-mono break-words leading-snug">
                  {isEn ? 'Reason' : 'কারণ'}: {aiTestResult.reason.slice(0, 220)}
                </p>
              </div>
            )}
          </div>

          {/* Report Link Configuration (রিপোর্ট লিংক) */}
          <form
            onSubmit={handleSaveReportUrl}
            className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-3"
          >
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Report Image Link (রিপোর্ট লিংক)' : 'রিপোর্ট লিংক'}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-slate-400">
                  {isEn
                    ? 'The fixed web address where Chrome opens and renders report.html'
                    : 'Chrome-এ ছবি রিপোর্ট তৈরির মূল ঠিকানা (report.html)'}
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <input
                type="url"
                value={reportUrlInput}
                onChange={(e) => setReportUrlInput(e.target.value)}
                placeholder={REPORT_PAGE_URL}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-mono text-[#1F2430] dark:text-[#F1EEF5] break-all focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white whitespace-nowrap"
              >
                {isEn ? 'Save' : 'সংরক্ষণ'}
              </button>
              <button
                type="button"
                onClick={handleResetDefaultReportUrl}
                className="min-h-[38px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-semibold text-[#1F2430] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Reset to Default' : 'ডিফল্টে ফিরুন'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleTestReportUrl()}
                className="min-h-[38px] px-3 rounded-xl border border-[#E2136E]/25 bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-xs font-semibold text-[#E2136E] dark:text-[#FF4D94] hover:brightness-95 flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Open Test Link' : 'টেস্ট লিংক খুলুন'}</span>
              </button>
            </div>
          </form>

          {/* Data Repair ("ডেটা ঠিক করুন") */}
          <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
              <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Data Repair & Deduplication' : 'ডাটা ঠিক ও ডুপ্লিকেট দূর করুন'}
              </p>
            </div>
            <p className="text-xs text-[#7A8190] dark:text-slate-400">
              {isEn
                ? 'Fix and merge duplicate loan/credit records and clean up data consistency.'
                : 'ডুপ্লিকেট ঋণ বা ক্রেডিট রেকর্ড একত্র করুন এবং ডাটা ঠিক করুন।'}
            </p>
            {lastRepairResult && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums">
                {isEn ? lastRepairResult.summaryEn : lastRepairResult.summaryBn}
              </div>
            )}
            <div className="flex gap-2 pt-1">
              {onRepairData && (
                <button
                  type="button"
                  onClick={() => onRepairData()}
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white shadow-xs"
                >
                  {isEn ? 'Fix Data Now' : 'ডেটা ঠিক করুন'}
                </button>
              )}
              {hasRepairBackup && onUndoDataRepair && (
                <button
                  type="button"
                  onClick={() => onUndoDataRepair()}
                  className="min-h-[40px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-semibold text-[#1F2430] dark:text-slate-200 hover:bg-slate-100 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Undo Repair' : 'আগের অবস্থায় ফিরুন'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Data Consistency Check ("ডেটা মিল চেক") */}
          <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1FA971] dark:text-[#34D399] shrink-0" />
              <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Data Consistency Check (Balance Audit)' : 'ডেটা মিল চেক (ব্যালেন্স অডিট)'}
              </p>
            </div>
            <p className="text-xs text-[#7A8190] dark:text-slate-400">
              {isEn
                ? 'Verify that every month\'s closing balance equals the next month\'s opening balance and matches today\'s live balance.'
                : 'প্রতি মাসের শেষ ব্যালেন্সের সাথে পরের মাসের শুরুর ব্যালেন্সের নিখুঁত মিল এবং আজকের লাইভ ব্যালেন্স যাচাই করুন।'}
            </p>
            {consistencyResult && (
              <div
                className={`rounded-xl p-3 border text-xs space-y-1.5 ${
                  consistencyResult.allConsistent
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-300'
                }`}
              >
                <p className="font-bold">
                  {consistencyResult.allConsistent
                    ? isEn
                      ? '✓ All balances and carry-forwards are 100% consistent!'
                      : '✓ সব মাসের ব্যালেন্স ও ক্যারি-ফরওয়ার্ড সম্পূর্ণ নির্ভুল ও মিলেছে!'
                    : isEn
                      ? '⚠ Some balance mismatches detected:'
                      : '⚠ কিছু ব্যালেন্সে অমিল পাওয়া গেছে:'}
                </p>
                <div className="space-y-1">
                  {(isEn ? consistencyResult.messagesEn : consistencyResult.messages).map(
                    (msg, idx) => (
                      <p key={idx} className="tabular-nums">
                        {msg}
                      </p>
                    )
                  )}
                </div>
              </div>
            )}
            <div className="pt-1">
              <button
                type="button"
                disabled={checkingConsistency}
                onClick={() => {
                  setCheckingConsistency(true);
                  setTimeout(() => {
                    const res = runDataConsistencyCheck(data);
                    setConsistencyResult(res);
                    setCheckingConsistency(false);
                  }, 120);
                }}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-semibold text-[#1F2430] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center justify-center gap-1.5 transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#1FA971] dark:text-[#34D399]" />
                <span>
                  {checkingConsistency
                    ? isEn
                      ? 'Checking...'
                      : 'চেক করা হচ্ছে...'
                    : isEn
                      ? 'Run Data Consistency Check'
                      : 'ডেটা মিল চেক করুন'}
                </span>
              </button>
            </div>
          </div>


          {/* Backup & Restore */}
          <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isEn ? 'Backup & Restore (JSON)' : 'ডাটা ব্যাকআপ ও রিস্টোর (JSON)'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'All data is stored on your device. Export a JSON file to keep a safe backup.'
                : 'সব হিসাব আপনার ডিভাইসে সংরক্ষিত। নিরাপদ রাখতে ফাইল হিসেবে ব্যাকআপ নিতে পারেন।'}
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleExport()}
                disabled={backupBusy !== null}
                className="min-h-[44px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] flex items-center justify-center gap-2 text-xs font-semibold text-[#1F2430] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>
                  {backupBusy === 'export'
                    ? isEn
                      ? 'Saving...'
                      : 'সেভ হচ্ছে...'
                    : isEn
                      ? 'Export Backup'
                      : 'ব্যাকআপ নিন'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={backupBusy !== null}
                className="min-h-[44px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] flex items-center justify-center gap-2 text-xs font-semibold text-[#1F2430] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-50"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>{isEn ? 'Restore File' : 'রিস্টোর করুন'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleShareBackup()}
              disabled={backupBusy !== null}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2136E]/25 bg-[#FDE7F1]/70 dark:bg-[#E2136E]/15 flex items-center justify-center gap-2 text-xs font-semibold text-[#E2136E] dark:text-[#FF4D94] hover:brightness-95 disabled:opacity-50"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>
                {backupBusy === 'share'
                  ? isEn
                    ? 'Opening Share...'
                    : 'শেয়ার হচ্ছে...'
                  : isEn
                    ? 'Share backup (Drive / WhatsApp / Email)'
                    : 'ব্যাকআপ শেয়ার করুন (WhatsApp / Drive)'}
              </span>
            </button>

            {onOpenSavedFiles && (
              <button
                type="button"
                onClick={onOpenSavedFiles}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] flex items-center justify-between gap-2 text-xs font-semibold text-[#1F2430] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <span className="flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
                  <span>{isEn ? 'Saved on this device' : 'ডিভাইসে সেভ করা ফাইল'}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            )}

            {/* Honest app-private storage notice & external copy status */}
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2.5 space-y-1">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
                  {isEn
                    ? 'These files live inside the app. They are removed if you uninstall the app or clear its data. Keep a copy outside the phone with Share.'
                    : 'এই ফাইলগুলো অ্যাপের ভেতরে থাকে। অ্যাপ আনইনস্টল বা ডেটা ক্লিয়ার করলে এগুলো মুছে যাবে। শেয়ার করে ফোনের বাইরে কপি রাখুন।'}
                </p>
              </div>
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 pl-5">
                {isEn ? 'Last copy outside the app: ' : 'অ্যাপের বাইরে শেষ কপি: '}
                <span className="text-[#1F2430] dark:text-white">
                  {data.settings.lastExternalBackupDate
                    ? formatBengaliDate(data.settings.lastExternalBackupDate, true, lang)
                    : isEn
                      ? 'Never'
                      : 'কখনো না'}
                </span>
              </p>
            </div>

            {/* Automatic device backup toggle + keep count */}
            <div className="rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1F2430] dark:text-slate-100">
                    {isEn ? 'Automatic backup on this device' : 'ডিভাইসে অটো ব্যাকআপ'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'Saves a daily safety snapshot silently when data changes.'
                      : 'হিসাব বদলালে দিনে একবার নীরবে অটো ব্যাকআপ সেভ হয়।'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={data.settings.autoDeviceBackupEnabled !== false}
                  onClick={() =>
                    onUpdateBackupSettings?.({
                      autoDeviceBackupEnabled: data.settings.autoDeviceBackupEnabled === false,
                    })
                  }
                  className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                    data.settings.autoDeviceBackupEnabled !== false
                      ? 'bg-[#E2136E]'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      data.settings.autoDeviceBackupEnabled !== false
                        ? 'translate-x-5.5'
                        : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {data.settings.autoDeviceBackupEnabled !== false && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
                  <span className="text-[11px] text-slate-600 dark:text-slate-300">
                    {isEn ? 'Keep snapshots' : 'কতগুলো রাখবে'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {([3, 7, 14] as const).map((cnt) => {
                      const active = (data.settings.autoDeviceBackupKeepCount ?? 7) === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() =>
                            onUpdateBackupSettings?.({ autoDeviceBackupKeepCount: cnt })
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-[#E2136E] text-white'
                              : 'bg-[#F6F6F8] dark:bg-[#272330] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {formatDigits(cnt, lang)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#ECECF1] dark:border-[#2A2536]">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1F2430] dark:text-slate-100">
                    {isEn ? '14-day external backup reminder' : '১৪ দিনের বাইরের ব্যাকআপ রিমাইন্ডার'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'Remind on Home if no copy has been shared outside the app.'
                      : 'বাইরে কপি না নিলে হোম স্ক্রিনে মনে করিয়ে দেবে।'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={data.settings.externalBackupReminderEnabled !== false}
                  onClick={() =>
                    onUpdateBackupSettings?.({
                      externalBackupReminderEnabled:
                        data.settings.externalBackupReminderEnabled === false,
                    })
                  }
                  className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                    data.settings.externalBackupReminderEnabled !== false
                      ? 'bg-[#E2136E]'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      data.settings.externalBackupReminderEnabled !== false
                        ? 'translate-x-5.5'
                        : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>

            {backupStatusMsg && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-semibold break-all ${
                  backupStatusMsg.type === 'error'
                    ? 'bg-red-600/10 border border-red-600/25 text-red-700 dark:text-red-300'
                    : 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {backupStatusMsg.text}
              </div>
            )}

            {showCopyBackupFallback && (
              <button
                type="button"
                onClick={() => void handleCopyBackupJson()}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] flex items-center justify-center gap-2 text-xs font-semibold text-[#1F2430] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <Copy className="w-4 h-4 shrink-0" />
                <span>{isEn ? 'Copy backup JSON to clipboard' : 'ব্যাকআপ JSON কপি করুন'}</span>
              </button>
            )}
          </div>

          {/* PWA Install */}
          <PWAInstallButton variant="full" lang={lang} />

          {/* Trash Size > 20 MB Warning */}
          {(() => {
            const trashBytes = computeTrashSizeBytes(data.trash);
            if (trashBytes <= TRASH_SIZE_WARNING_BYTES) return null;
            const trashMb = Number((trashBytes / (1024 * 1024)).toFixed(1));
            return (
              <div className="p-3.5 rounded-[18px] bg-amber-500/10 border border-amber-500/35 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                      {isEn ? 'Trash storage is over 20 MB' : 'ট্র্যাশের আকার ২০ MB ছাড়িয়েছে'}
                    </p>
                    <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed tabular-nums">
                      {isEn
                        ? `Deleted items in Trash are using ${trashMb} MB. Empty Trash to free up device storage.`
                        : `ট্র্যাশে বর্তমানে ${formatDigits(trashMb, lang)} MB ডেটা জমা আছে। জায়গা খালি করতে ট্র্যাশ খালি করুন।`}
                    </p>
                  </div>
                </div>
                {onEmptyTrash && (
                  <button
                    type="button"
                    onClick={onEmptyTrash}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>{isEn ? 'Empty Trash' : 'ট্র্যাশ খালি করুন'}</span>
                  </button>
                )}
              </div>
            );
          })()}

          {/* Sample data & Reset */}
          <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5">
            <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Sample Data & Reset' : 'নমুনা ও রিসেট'}
            </p>

            {!confirmSample ? (
              <button
                type="button"
                onClick={() => setConfirmSample(true)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] flex items-center justify-center gap-2 text-xs font-semibold text-[#1F2430] dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <Database className="w-4 h-4 shrink-0" />
                <span>{isEn ? 'Load Sample Data' : 'নমুনা ডাটা লোড করুন'}</span>
              </button>
            ) : (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  {isEn
                    ? 'Current records will be replaced with sample data. Continue?'
                    : 'বর্তমান হিসাবের বদলে নমুনা ডাটা লোড হবে। নিশ্চিত?'}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmSample(false)}
                    className="flex-1 min-h-[38px] rounded-lg border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-slate-300"
                  >
                    {isEn ? 'No' : 'না'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onLoadSampleData();
                      setConfirmSample(false);
                      onClose?.();
                    }}
                    className="flex-1 min-h-[38px] rounded-lg bg-amber-600 text-xs font-semibold text-white"
                  >
                    {isEn ? 'Yes, Load' : 'হ্যাঁ, লোড করুন'}
                  </button>
                </div>
              </div>
            )}

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-red-600/10 border border-red-600/25 flex items-center justify-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-600/15"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{isEn ? 'Reset All Data' : 'সব ডাটা মুছে ফেলুন'}</span>
              </button>
            ) : (
              <div className="p-2.5 rounded-xl bg-red-600/10 border border-red-600/30 space-y-2">
                <p className="text-xs text-red-700 dark:text-red-300">
                  {isEn
                    ? 'Warning: All expenses, budgets, and debts will be permanently deleted.'
                    : 'সতর্কতা: সব খরচ, বাজেট ও দেনা-পাওনার হিসাব স্থায়ীভাবে মুছে যাবে।'}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="flex-1 min-h-[38px] rounded-lg border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-slate-300"
                  >
                    {isEn ? 'Cancel' : 'বাতিল'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetAllData();
                      setConfirmReset(false);
                      onClose?.();
                    }}
                    className="flex-1 min-h-[38px] rounded-lg bg-red-600 text-xs font-semibold text-white"
                  >
                    {isEn ? 'Yes, Delete All' : 'হ্যাঁ, সব মুছুন'}
                  </button>
                </div>
              </div>
            )}
          </div>
      </div>
    </div>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, ...rest }) => {
  if (!isOpen) return null;
  const isEn = rest.data.settings.language === 'en';

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Settings' : 'সেটিংস'}
    >
      <div className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
        <SettingsView onClose={onClose} {...rest} />
      </div>
    </div>
  );
};
