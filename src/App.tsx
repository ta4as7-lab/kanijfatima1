import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Moon, Search, Settings, Sun } from 'lucide-react';
import {
  AccountId,
  BazarCatalogLevel1,
  BazarCatalogLevel2,
  BazarCatalogLevel3,
  BazarDebtResolution,
  BazarFinishedTrip,
  BazarLeftoverAction,
  BazarListItem,
  BazarPurchaseRecord,
  BazarSavedTemplate,
  BazarTripBudget,
  BazarUnit,
  CashAccountId,
  CashOrReserveAccountId,
  CategoryGroupId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  DebtPaymentSplitPart,
  DebtSettlement,
  DebtTransaction,
  ErrandCategory,
  ErrandLeftoverAction,
  ErrandTripBudget,
  EstimatedExpenseItem,
  ExpenseCategory,
  ExpenseEntry,
  ExpensePaymentSource,
  ExpensePaymentSplitItem,
  ExpenseTemplate,
  FamilyErrand,
  Friend,
  HisabData,
  IncomeEntry,
  Language,
  LoanEntry,
  LoanRepayment,
  PartyType,
  ReminderSettings,
  SavingsGoal,
  SavingsTransaction,
  TabId,
  TransferEntry,
  TrashEntry,
  TrashEntryKind,
  UpcomingItem,
} from './types';
import {
  clearInitialAutoErrandMergeInfo,
  clearInitialCategoryMigrationInfo,
  createEmptyData,
  createSampleData,
  getInitialAutoErrandMergeInfo,
  getInitialCategoryMigrationInfo,
  loadFromIndexedDB,
  loadInitialDataSync,
  persistData,
  restoreCategoryMigrationBackupJson,
} from './storage/db';
import { normalizeReportPageUrl } from './config/reportViewer';
import {
  computeAccountBalances,
  daysBetween,
  formatDigits,
  formatTaka,
  generateId,
  getAccountLabel,
  getBazarExtraDebtSummary,
  getCurrentMonthKey,
  getDaysInMonth,
  getDebtTxExpensePortion,
  getDebtTxRemainingExpensePortion,
  getMonthKeyFromDate,
  getNextMonthKey,
  getPrevMonthKey,
  getTodayISO,
  isCashAccount,
  isCashOrReserveAccount,
} from './utils/bengali';
import {
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
  normalizeParentCategoryId,
  resolveTwoLevelCategory,
} from './utils/categories';
import { migrateDataToTwoLevelCategories } from './utils/categoryMigration';

import {
  getCreditKind,
  getCreditRemaining,
  roundMoney,
  SettlementReceiptItem,
  SettlementReceiptSummary,
  summarizePartsByAccount,
} from './utils/creditRecords';
import { formatDebtSplitSummary } from './utils/systemNotes';
import {
  hasDialogOnBackStack,
  tryPopDialogBackHandler,
  useDialogBackAndCooldown,
} from './utils/dialogBackStack';
import {
  exitNativeApp,
  isNativePlatform,
  resolveNativeAppPlugin,
  setNativeBackHandlerActive,
} from './utils/nativeApp';
import { ExitConfirmDialog } from './components/ExitConfirmDialog';
import { DataRepairResult, repairDuplicateData } from './utils/dataRepair';
import {
  assertLinkedModeUnchangedInDev,
  getEstimatedCompletionMode,
  getEstimatedLinkedDebtIds,
  getEstimatedLinkedExpenseIds,
  getIncomeSystemLinkInfo,
  getUpcomingCompletionMode,
  getUpcomingLinkedDebtIds,
  getUpcomingLinkedExpenseIds,
  isDebtTxEligibleForEstimatedLink,
  isDebtTxEligibleForUpcomingLink,
  isEstimatedLinkedFromExisting,
  isExpenseEligibleForEstimatedLink,
  isExpenseEligibleForUpcomingLink,
  isUpcomingLinkedFromExisting,
  pickLargestExpenseAccount,
  recomputeEstimatedFromExpenses,
  recomputeUpcomingFromExpenses,
  resetEstimatedToPending,
  resetUpcomingToPending,
} from './utils/estimatedLinks';
import {
  getBazarNodeName,
  makeBazarItemKey,
  mapBazarL1ToTwoLevelCategory,
  resolveBazarCatalog,
} from './utils/bazarCatalog';
import {
  buildInitialErrandCategories,
  hasErrandCategoryConflict,
  importMissingDailyToErrandCategories,
  mergeErrandCategoryDuplicates,
  migrateErrandsToTwoLevel,
  needsErrandTwoLevelMigration,
  resolveErrandTwoLevelCategory,
  STARTER_ERRAND_TEMPLATES,
} from './utils/errandCategories';
import { isErrandCategoryLinkedToDaily } from './utils/errandCategorySync';
import { getTwoLevelCategoryEmoji } from './utils/emoji';
import { syncAppNotifications } from './utils/notifications';
import {
  analyzeTrashRestore,
  buildTrashEntry,
  TrashRemovedRecords,
  TrashRestoreAnalysis,
} from './utils/trash';
import { BottomNav } from './components/BottomNav';
import { MoreMenuSheet } from './components/MoreMenuSheet';
import { OfflineIndicator } from './components/PWAComponents';
import { PinLockScreen } from './components/PinLockScreen';
import { QuickExpenseSheet } from './components/QuickExpenseSheet';
import { SettingsView } from './components/SettingsModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { ExpensesNavigationFilters } from './components/HomeDailyExpensesCard';
import { HomeView } from './components/HomeView';
import { ExpensesView } from './components/ExpensesView';
import { UpcomingView } from './components/UpcomingView';
import { FamilyExpenseView } from './components/FamilyExpenseView';
import { DebtsView } from './components/DebtsView';
import { ReportsView } from './components/ReportsView';
import { AccountsView } from './components/AccountsView';
import { SavingsView } from './components/SavingsView';
import { SupportModal } from './components/SupportModal';
import { MyRealCostModal } from './components/MyRealCostModal';
import { TrashModal } from './components/TrashModal';
import { ReportKind, ReportImageModal } from './components/ReportImageModal';
import { ReportPdfModal } from './components/ReportPdfModal';
import { SavedFilesModal } from './components/SavedFilesModal';
import { SmartEntryBar } from './components/SmartEntryBar';
import { bootstrapFromHistory, learnFromExpense } from './utils/offlineLearn';
import {
  bootstrapBazarLearn,
  learnBazarAlias,
  learnBazarItem,
} from './utils/bazarLearn';
import { correctNoteSpelling } from './utils/offlineDetect';
import { shareFile } from './utils/exports';
import {
  emitExternalBackupShared,
  HISAB_EXTERNAL_BACKUP_SHARED_EVENT,
  HISAB_FILE_SAVED_EVENT,
  HISAB_OPEN_SAVED_FILES_EVENT,
  runAutoDeviceBackupIfNeeded,
  SavedFileToastPayload,
  shareSavedDeviceFile,
} from './utils/deviceSavedFiles';

export default function App() {
  const [{ data: initialData, isBrandNew }] = useState(() => loadInitialDataSync());
  const [data, setData] = useState<HisabData>(initialData);
  const [isLocked, setIsLocked] = useState<boolean>(
    () => Boolean(initialData.settings.pinEnabled && initialData.settings.pinHash)
  );
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());

  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false);
  const [expenseQuickMode, setExpenseQuickMode] = useState(true);
  const [expenseSheetInitialSource, setExpenseSheetInitialSource] = useState<
    ExpensePaymentSource | undefined
  >(undefined);
  const [editingExpense, setEditingExpense] = useState<ExpenseEntry | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [expensesNavFilter, setExpensesNavFilter] =
    useState<ExpensesNavigationFilters | null>(null);
  const [debtsNavTarget, setDebtsNavTarget] = useState<{
    friendId: string;
    openSmartSettle?: boolean;
    nonce: number;
  } | null>(null);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [hasOpenModal, setHasOpenModal] = useState(false);
  const [reportImageState, setReportImageState] = useState<{
    open: boolean;
    kind: ReportKind;
    monthKey?: string;
  }>({ open: false, kind: 'monthly' });
  const [reportPdfState, setReportPdfState] = useState<{
    open: boolean;
    kind: ReportKind;
    monthKey?: string;
  }>({ open: false, kind: 'monthly' });
  const [supportOpen, setSupportOpen] = useState(false);
  const [myRealCostOpen, setMyRealCostOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [savedFilesOpen, setSavedFilesOpen] = useState(false);
  const [pendingTrashConflict, setPendingTrashConflict] = useState<{
    entry: TrashEntry;
    analysis: TrashRestoreAnalysis;
  } | null>(null);

  const [toast, setToast] = useState<{
    msg: string;
    onUndo?: () => void;
    actions?: Array<{ label: string; onClick: () => void | Promise<void>; primary?: boolean }>;
  } | null>(null);
  const [preRepairBackup, setPreRepairBackup] = useState<HisabData | null>(null);
  const [lastRepairResult, setLastRepairResult] = useState<DataRepairResult | null>(null);
  const [preCategoryMigrationBackupJson, setPreCategoryMigrationBackupJson] = useState<
    string | null
  >(() => getInitialCategoryMigrationInfo()?.backupJson ?? null);
  const [preErrandMergeBackupJson, setPreErrandMergeBackupJson] = useState<string | null>(
    () => getInitialAutoErrandMergeInfo()?.backupJson ?? null
  );
  const [preErrandTwoLevelBackupJson, setPreErrandTwoLevelBackupJson] = useState<string | null>(
    null
  );
  const skipErrandTwoLevelAutoRef = useRef<boolean>(false);
  const [lastErrandMergeResult, setLastErrandMergeResult] = useState<{
    summaryBn: string;
    summaryEn: string;
    mergedCount: number;
  } | null>(() => {
    const info = getInitialAutoErrandMergeInfo();
    return info
      ? {
          summaryBn: info.summaryBn,
          summaryEn: info.summaryEn,
          mergedCount: Object.keys(info.remappedIds).length,
        }
      : null;
  });

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);
  const wasBackgroundLockedRef = useRef<boolean>(false);
  const tabHistoryRef = useRef<TabId[]>(['home']);
  const activeTabRef = useRef<TabId>('home');
  const dataRef = useRef<HisabData>(data);
  dataRef.current = data;
  const overlaysRef = useRef({
    moreMenuOpen: false,
    expenseSheetOpen: false,
    searchOpen: false,
    reportImageOpen: false,
    reportPdfOpen: false,
    supportOpen: false,
    myRealCostOpen: false,
    trashOpen: false,
    savedFilesOpen: false,
    pendingTrashConflictOpen: false,
  });

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    overlaysRef.current = {
      moreMenuOpen,
      expenseSheetOpen,
      searchOpen,
      reportImageOpen: reportImageState.open,
      reportPdfOpen: reportPdfState.open,
      supportOpen,
      myRealCostOpen,
      trashOpen,
      savedFilesOpen,
      pendingTrashConflictOpen: Boolean(pendingTrashConflict),
    };
  }, [
    moreMenuOpen,
    expenseSheetOpen,
    searchOpen,
    reportImageState.open,
    reportPdfState.open,
    supportOpen,
    myRealCostOpen,
    trashOpen,
    savedFilesOpen,
    pendingTrashConflict,
  ]);

  const lang = data.settings.language;
  const isEn = lang === 'en';

  // Exit confirmation (Android Back on Home with nothing left to close)
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const exitConfirmOpenRef = useRef(false);
  exitConfirmOpenRef.current = exitConfirmOpen;
  const isLockedRef = useRef(isLocked);
  isLockedRef.current = isLocked;
  useDialogBackAndCooldown(exitConfirmOpen, () => setExitConfirmOpen(false));

  const accountBalances = useMemo(() => computeAccountBalances(data), [data]);

  const validTrash = useMemo(() => {
    const now = Date.now();
    return (data.trash || []).filter((t) => t.expiresAt > now);
  }, [data.trash]);

  const hasDueDot = useMemo(() => {
    const today = getTodayISO();
    if (data.upcoming.some((u) => !u.completed && u.expectedDate < today)) {
      return true;
    }
    if (
      data.debtTransactions.some(
        (t) =>
          t.isLoanExpense &&
          getCreditRemaining(t) > 0 &&
          Boolean(t.dueDate && t.dueDate <= today)
      )
    ) {
      return true;
    }
    if (
      (data.errands || []).some(
        (e) => e.status === 'active' && daysBetween(e.date, today) >= 3
      )
    ) {
      return true;
    }
    return false;
  }, [data.upcoming, data.debtTransactions, data.errands]);

  const notify = useCallback(
    (
      msg: string,
      opts?:
        | (() => void)
        | {
            onUndo?: () => void;
            actions?: Array<{ label: string; onClick: () => void | Promise<void>; primary?: boolean }>;
          }
    ) => {
      if (typeof opts === 'function') {
        setToast({ msg, onUndo: opts });
      } else if (opts) {
        setToast({ msg, onUndo: opts.onUndo, actions: opts.actions });
      } else {
        setToast({ msg });
      }
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(
      () => setToast(null),
      toast.actions && toast.actions.length > 0 ? 7500 : toast.onUndo ? 6000 : 2600
    );
    return () => clearTimeout(t);
  }, [toast]);

  // Event bridge: app-private file save notices, external backup shared tracking, and open saved files
  useEffect(() => {
    const handleFileSaved = (e: Event) => {
      const custom = e as CustomEvent<SavedFileToastPayload>;
      const detail = custom.detail;
      if (!detail) return;
      const liveEn = dataRef.current.settings.language === 'en';
      const msg = liveEn
        ? 'Saved in the app (Settings > Saved files). Tap Share to keep a copy outside the app.'
        : 'অ্যাপের ভেতরে সেভ হয়েছে (সেটিংস > সেভ করা ফাইল)। ফোনের বাইরে কপি রাখতে শেয়ার করুন।';

      notify(msg, {
        actions: [
          {
            label: liveEn ? 'Share a copy' : 'একটি কপি শেয়ার করুন',
            primary: true,
            onClick: async () => {
              await shareSavedDeviceFile({
                path: detail.path,
                name: detail.filename,
                category: detail.category,
                shareTitle: detail.shareTitle,
                shareText: detail.shareText,
              });
            },
          },
          {
            label: liveEn ? 'Saved files' : 'সেভ করা ফাইল',
            onClick: () => setSavedFilesOpen(true),
          },
        ],
      });
    };

    const handleExternalBackupShared = () => {
      updateData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          lastExternalBackupDate: getTodayISO(),
        },
      }));
    };

    const handleOpenSavedFiles = () => {
      setSavedFilesOpen(true);
    };

    window.addEventListener(HISAB_FILE_SAVED_EVENT, handleFileSaved);
    window.addEventListener(HISAB_EXTERNAL_BACKUP_SHARED_EVENT, handleExternalBackupShared);
    window.addEventListener(HISAB_OPEN_SAVED_FILES_EVENT, handleOpenSavedFiles);

    return () => {
      window.removeEventListener(HISAB_FILE_SAVED_EVENT, handleFileSaved);
      window.removeEventListener(HISAB_EXTERNAL_BACKUP_SHARED_EVENT, handleExternalBackupShared);
      window.removeEventListener(HISAB_OPEN_SAVED_FILES_EVENT, handleOpenSavedFiles);
    };
  }, [notify]);

  // Daily automatic device safety backup snapshot (silent, non-blocking)
  useEffect(() => {
    const t = setTimeout(() => {
      void runAutoDeviceBackupIfNeeded(
        dataRef.current,
        dataRef.current.settings.autoDeviceBackupKeepCount || 7
      );
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  // Recover from IndexedDB if localStorage was empty
  useEffect(() => {
    if (!isBrandNew) return;
    let active = true;
    void loadFromIndexedDB().then((idbData) => {
      if (!active || !idbData) return;
      const hasRecords =
        idbData.expenses.length > 0 ||
        idbData.incomes.length > 0 ||
        idbData.friends.length > 0 ||
        idbData.upcoming.length > 0 ||
        (idbData.bazarList && idbData.bazarList.length > 0) ||
        (idbData.bazarHistory && idbData.bazarHistory.length > 0) ||
        (idbData.errands && idbData.errands.length > 0) ||
        (idbData.transfers && idbData.transfers.length > 0) ||
        (idbData.loans && idbData.loans.length > 0) ||
        (idbData.savingsGoals && idbData.savingsGoals.length > 0) ||
        Object.values(idbData.openingBalances || {}).some((v) => v > 0) ||
        Object.values(idbData.months).some((m) => m.budget > 0);
      if (hasRecords) {
        setData(idbData);
        if (idbData.settings.pinEnabled && idbData.settings.pinHash) {
          setIsLocked(true);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [isBrandNew]);

  // Bootstrap offline Smart Entry learning store once from existing expense history
  useEffect(() => {
    if (data.expenses.length > 0) {
      bootstrapFromHistory(data.expenses);
    }
  }, [data.expenses]);

  // Bootstrap offline Bazar learning store once from existing metadata & list
  useEffect(() => {
    if (
      Object.keys(data.bazarItemMeta || {}).length > 0 ||
      (data.bazarList || []).length > 0
    ) {
      bootstrapBazarLearn(data.bazarItemMeta, data.bazarList);
    }
  }, [data.bazarItemMeta, data.bazarList]);

  // Seed errand categories/templates if missing and purge expired trash items
  useEffect(() => {
    const now = Date.now();
    const needsErrandCats = !data.errandCategories || data.errandCategories.length === 0;
    const needsErrandTpls = !data.errandTemplates || data.errandTemplates.length === 0;
    const hasExpiredTrash = (data.trash || []).some((t) => t.expiresAt <= now);
    if (!needsErrandCats && !needsErrandTpls && !hasExpiredTrash) return;
    setData((prev) => ({
      ...prev,
      errandCategories:
        prev.errandCategories && prev.errandCategories.length > 0
          ? prev.errandCategories
          : buildInitialErrandCategories(prev.customCategories),
      errandTemplates:
        prev.errandTemplates && prev.errandTemplates.length > 0
          ? prev.errandTemplates
          : STARTER_ERRAND_TEMPLATES,
      trash: (prev.trash || []).filter((t) => t.expiresAt > now),
    }));
  }, [data.errandCategories, data.errandTemplates, data.trash]);

  // Auto-migrate flat errand entries & templates to 2-level categories and sync linked emojis
  useEffect(() => {
    if (skipErrandTwoLevelAutoRef.current) return;
    if (!needsErrandTwoLevelMigration(data)) return;
    const res = migrateErrandsToTwoLevel(data);
    if (!res.didMigrate) return;
    if (res.backupJson) {
      setPreErrandTwoLevelBackupJson(res.backupJson);
    }
    setData(res.data);
    if (res.migratedErrands > 0 || res.migratedLines > 0) {
      notify(isEn ? res.summaryEn : res.summaryBn);
    }
  }, [data, isEn, notify]);

  // Persist data & sync theme/language/notifications
  useEffect(() => {
    persistData(data);
    const isDark = data.settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.lang = data.settings.language;
    document.title = 'Amar Hisab — Personal Budget & Expenses';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isDark ? '#150B14' : '#E2136E');
    }
    void syncAppNotifications(data);
  }, [data]);

  const updateData = useCallback((updater: (prev: HisabData) => HisabData) => {
    setData((prev) => updater(prev));
  }, []);

  const moveToTrash = (
    kind: TrashEntryKind,
    labelBn: string,
    labelEn: string,
    removedRecords: TrashRemovedRecords,
    extraUpdater?: (filteredState: HisabData, prevState: HisabData) => HisabData,
    toastMsgOverride?: string
  ): string => {
    const trashId = generateId();
    updateData((prev) => {
      const now = Date.now();
      const trashEntry = buildTrashEntry(trashId, kind, labelBn, labelEn, removedRecords, now);

      const rmFriendIds = new Set((removedRecords.friends || []).map((f) => f.id));
      const rmDebtIds = new Set((removedRecords.debtTransactions || []).map((d) => d.id));
      const rmExpIds = new Set((removedRecords.expenses || []).map((e) => e.id));
      const rmIncIds = new Set((removedRecords.incomes || []).map((i) => i.id));
      const rmTransferIds = new Set((removedRecords.transfers || []).map((t) => t.id));
      const rmUpcomingIds = new Set((removedRecords.upcoming || []).map((u) => u.id));
      const rmEstimatedIds = new Set((removedRecords.estimatedExpenses || []).map((e) => e.id));
      const rmBazarTripIds = new Set((removedRecords.bazarHistory || []).map((b) => b.id));
      const rmBazarLogIds = new Set((removedRecords.bazarPurchaseLog || []).map((r) => r.id));
      const rmExpTplIds = new Set((removedRecords.expenseTemplates || []).map((t) => t.id));
      const rmBazarTplIds = new Set((removedRecords.bazarTemplates || []).map((t) => t.id));
      const rmErrandTplIds = new Set((removedRecords.errandTemplates || []).map((t) => t.id));
      const rmRecTplIds = new Set((removedRecords.recurringTemplates || []).map((t) => t.id));
      const rmGoalIds = new Set((removedRecords.savingsGoals || []).map((g) => g.id));
      const rmSavingsTxIds = new Set((removedRecords.savingsTransactions || []).map((s) => s.id));
      const rmLoanIds = new Set((removedRecords.loans || []).map((l) => l.id));
      const rmRepayIds = new Set((removedRecords.loanRepayments || []).map((r) => r.id));
      const rmErrandIds = new Set((removedRecords.errands || []).map((e) => e.id));

      let nextState: HisabData = {
        ...prev,
        friends:
          rmFriendIds.size > 0
            ? prev.friends.filter((f) => !rmFriendIds.has(f.id))
            : prev.friends,
        debtTransactions:
          rmDebtIds.size > 0
            ? prev.debtTransactions.filter((d) => !rmDebtIds.has(d.id))
            : prev.debtTransactions,
        expenses:
          rmExpIds.size > 0
            ? prev.expenses.filter((e) => !rmExpIds.has(e.id))
            : prev.expenses,
        incomes:
          rmIncIds.size > 0
            ? prev.incomes.filter((i) => !rmIncIds.has(i.id))
            : prev.incomes,
        transfers:
          rmTransferIds.size > 0
            ? prev.transfers.filter((t) => !rmTransferIds.has(t.id))
            : prev.transfers,
        upcoming:
          rmUpcomingIds.size > 0
            ? prev.upcoming.filter((u) => !rmUpcomingIds.has(u.id))
            : prev.upcoming,
        estimatedExpenses:
          rmEstimatedIds.size > 0
            ? (prev.estimatedExpenses || []).filter((e) => !rmEstimatedIds.has(e.id))
            : prev.estimatedExpenses,
        bazarHistory:
          rmBazarTripIds.size > 0
            ? (prev.bazarHistory || []).filter((b) => !rmBazarTripIds.has(b.id))
            : prev.bazarHistory,
        bazarPurchaseLog:
          rmBazarLogIds.size > 0
            ? (prev.bazarPurchaseLog || []).filter((r) => !rmBazarLogIds.has(r.id))
            : prev.bazarPurchaseLog,
        expenseTemplates:
          rmExpTplIds.size > 0
            ? (prev.expenseTemplates || []).filter((t) => !rmExpTplIds.has(t.id))
            : prev.expenseTemplates,
        bazarTemplates:
          rmBazarTplIds.size > 0
            ? (prev.bazarTemplates || []).filter((t) => !rmBazarTplIds.has(t.id))
            : prev.bazarTemplates,
        errandTemplates:
          rmErrandTplIds.size > 0
            ? (prev.errandTemplates || []).filter((t) => !rmErrandTplIds.has(t.id))
            : prev.errandTemplates,
        recurringTemplates:
          rmRecTplIds.size > 0
            ? prev.recurringTemplates.filter((t) => !rmRecTplIds.has(t.id))
            : prev.recurringTemplates,
        savingsGoals:
          rmGoalIds.size > 0
            ? (prev.savingsGoals || []).filter((g) => !rmGoalIds.has(g.id))
            : prev.savingsGoals,
        savingsTransactions:
          rmSavingsTxIds.size > 0
            ? (prev.savingsTransactions || []).filter((s) => !rmSavingsTxIds.has(s.id))
            : prev.savingsTransactions,
        loans:
          rmLoanIds.size > 0
            ? (prev.loans || []).filter((l) => !rmLoanIds.has(l.id))
            : prev.loans,
        loanRepayments:
          rmRepayIds.size > 0
            ? (prev.loanRepayments || []).filter((r) => !rmRepayIds.has(r.id))
            : prev.loanRepayments,
        errands:
          rmErrandIds.size > 0
            ? (prev.errands || []).filter((e) => !rmErrandIds.has(e.id))
            : prev.errands,
        trash: [...(prev.trash || []).filter((t) => t.expiresAt > now), trashEntry],
      };

      if (extraUpdater) {
        nextState = extraUpdater(nextState, prev);
      }
      return nextState;
    });

    notify(
      toastMsgOverride || (isEn ? 'Deleted' : 'মুছে ফেলা হয়েছে'),
      () => handleRestoreTrash(trashId)
    );
    return trashId;
  };

  const handleToggleTheme = () => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  };

  const handleChangeLanguage = (nextLang: Language) => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        language: nextLang,
      },
    }));
  };

  const handleUpdatePin = (enabled: boolean, pinHash: string) => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        pinEnabled: enabled,
        pinHash,
      },
    }));
  };

  const handleToggleCountExpensesInBudget = () => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        countExpensesInBudget: !prev.settings.countExpensesInBudget,
      },
    }));
  };

  const handleToggleBudgetCarryForward = () => {
    const nextVal = !data.settings.budgetCarryForward;
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        budgetCarryForward: nextVal,
      },
    }));
    notify(
      nextVal
        ? isEn
          ? 'Unspent budget carry-forward enabled'
          : 'বাকি বাজেট পরবর্তী মাসে যোগ করার সুবিধা চালু হয়েছে'
        : isEn
          ? 'Unspent budget carry-forward disabled'
          : 'বাকি বাজেট পরবর্তী মাসে যোগ করার সুবিধা বন্ধ করা হয়েছে'
    );
  };

  const handleToggleAllowPayingFromReserve = () => {
    const nextVal = !data.settings.allowPayingFromReserve;
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        allowPayingFromReserve: nextVal,
      },
    }));
    notify(
      nextVal
        ? isEn
          ? 'Paying directly from Reserve enabled'
          : 'রিজার্ভ থেকে সরাসরি পরিশোধ চালু হয়েছে'
        : isEn
          ? 'Paying directly from Reserve disabled'
          : 'রিজার্ভ থেকে সরাসরি পরিশোধ বন্ধ করা হয়েছে'
    );
  };

  const handleToggleCloseMonth = (monthKey: string) => {
    const isCurrentlyClosed = Boolean(data.closedMonths?.[monthKey]);
    updateData((prev) => {
      const nextClosed = { ...(prev.closedMonths || {}) };
      if (isCurrentlyClosed) {
        delete nextClosed[monthKey];
      } else {
        nextClosed[monthKey] = true;
      }
      return {
        ...prev,
        closedMonths: nextClosed,
      };
    });
    notify(
      isCurrentlyClosed
        ? isEn
          ? `Month ${monthKey} reopened`
          : `${monthKey} মাস পুনরায় খোলা হয়েছে`
        : isEn
          ? `Month ${monthKey} closed & frozen`
          : `${monthKey} মাস সফলভাবে বন্ধ করা হয়েছে`
    );
  };

  const handleCopyPreviousMonthBudget = (targetMonthKey: string) => {
    const prevM = getPrevMonthKey(targetMonthKey);
    const prevRec = data.months[prevM];
    if (!prevRec || prevRec.budget <= 0) {
      notify(isEn ? 'No budget found in previous month' : 'গত মাসে কোনো বাজেট নির্ধারণ করা ছিল না');
      return;
    }
    updateData((prev) => ({
      ...prev,
      months: {
        ...prev.months,
        [targetMonthKey]: {
          budget: prevRec.budget,
          categoryBudgets: { ...prevRec.categoryBudgets },
          ...(prevRec.subCategoryBudgets
            ? { subCategoryBudgets: { ...prevRec.subCategoryBudgets } }
            : {}),
        },
      },
    }));
    notify(
      isEn
        ? `Budget copied from ${prevM}`
        : `গত মাসের (${prevM}) বাজেট সফলভাবে কপি হয়েছে`
    );
  };

  const [closedMonthPrompt, setClosedMonthPrompt] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);
  useDialogBackAndCooldown(Boolean(closedMonthPrompt?.isOpen), () => setClosedMonthPrompt(null));

  const checkClosedMonthWarning = (
    dateISO: string,
    actionDesc: string,
    onProceed: () => void
  ): boolean => {
    const mKey = getMonthKeyFromDate(dateISO);
    if (data.closedMonths?.[mKey]) {
      setClosedMonthPrompt({
        isOpen: true,
        title: isEn ? 'This Month is Closed' : 'এই মাস বন্ধ করা আছে',
        message: isEn
          ? `The month ${mKey} is marked as closed. Modifying or deleting this record will update this month's balance and subsequent carry-forwards. Do you still want to ${actionDesc}?`
          : `এই মাস (${mKey}) বন্ধ/ফ্রিজ করা আছে। এটি পরিবর্তন বা মুছে ফেললে মাসের হিসাব ও পরবর্তী মাসের ক্যারি-ফরওয়ার্ড বদলে যাবে। তবুও কি ${actionDesc} করতে চান?`,
        onConfirm: () => {
          setClosedMonthPrompt(null);
          onProceed();
        },
      });
      return true;
    }
    onProceed();
    return false;
  };


  const handleToggleDailyCardExpanded = () => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        dailyCardExpanded: !prev.settings.dailyCardExpanded,
      },
    }));
  };

  const handleUpdateLowBalanceSettings = (
    total: number,
    byAccount: Partial<Record<CashAccountId, number>>
  ) => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        lowBalanceTotal: total,
        lowBalanceByAccount: byAccount,
      },
    }));
  };

  const handleUpdateReminderSettings = (reminders: ReminderSettings) => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        reminders,
      },
    }));
  };

  const handleUpdateReportPageUrl = (url: string) => {
    const cleaned = normalizeReportPageUrl(url);
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        reportPageUrl: cleaned,
      },
    }));
  };

  const handleUpdateUserName = (userName: string) => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        userName: userName.trim(),
        namePromptDismissed: true,
      },
    }));
    notify(isEn ? 'Name updated' : 'নাম সেভ হয়েছে');
  };

  const handleDismissNamePrompt = () => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        namePromptDismissed: true,
      },
    }));
  };

  const handleToggleSeasonalEvening = () => {
    const nextVal = dataRef.current.settings.seasonalEveningEnabled === false;
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        seasonalEveningEnabled: nextVal,
      },
    }));
    notify(
      nextVal
        ? isEn
          ? 'Dhaka seasonal greeting times enabled'
          : 'ঢাকার ঋতু অনুযায়ী সন্ধ্যার সময় চালু হয়েছে'
        : isEn
          ? 'Fixed year-round evening time enabled'
          : 'সারাবছর নির্দিষ্ট সন্ধ্যার সময় চালু হয়েছে'
    );
  };

  const handleToggleHideBalances = (hidden: boolean) => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        hideBalances: hidden,
      },
    }));
  };

  const handleSnoozeDebtClearReminder = (payload: {
    untilIsoDate?: string;
    snoozeUntilIncomeAfter?: number;
  }) => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        debtClearReminderSnoozedUntil: payload.untilIsoDate,
        debtClearReminderSnoozeUntilIncomeAfter: payload.snoozeUntilIncomeAfter,
        debtClearReminderDismissedDate: undefined,
      },
    }));
  };

  const handleDismissDebtClearReminderToday = (todayIso: string) => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        debtClearReminderDismissedDate: todayIso,
      },
    }));
  };

  const handleUpdateDebtClearReminderSettings = (patch: {
    enabled?: boolean;
    buffer?: number;
  }) => {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...(typeof patch.enabled === 'boolean'
          ? {
              debtClearReminderEnabled: patch.enabled,
              ...(patch.enabled
                ? {
                    debtClearReminderSnoozedUntil: undefined,
                    debtClearReminderDismissedDate: undefined,
                  }
                : {}),
            }
          : {}),
        ...(typeof patch.buffer === 'number' && Number.isFinite(patch.buffer)
          ? {
              debtClearReminderBuffer: Math.max(0, Math.round(patch.buffer)),
            }
          : {}),
      },
    }));
  };

  const handleCreateCustomCategory = (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }): string => {
    const id = `custom_${generateId()}`;
    const resolvedParent = normalizeParentCategoryId(
      input.parentId || input.groupId || 'others',
      dataRef.current.customCategories,
      dataRef.current.customParentCategories
    );
    const newCat: CustomCategory = {
      id,
      groupId: input.groupId,
      parentId: resolvedParent,
      nameBn: input.nameBn.trim(),
      nameEn: input.nameEn.trim() || input.nameBn.trim(),
      color: '#0F766E',
      emoji: input.emoji,
      createdAt: Date.now(),
    };
    updateData((prev) => ({
      ...prev,
      customCategories: [...(prev.customCategories || []), newCat],
    }));
    return id;
  };

  const handleAddCustomParentCategory = (input: {
    nameBn: string;
    nameEn: string;
    emoji?: string;
  }): string => {
    const id = `parent_${generateId()}`;
    const newParent: CustomParentCategory = {
      id,
      nameBn: input.nameBn.trim(),
      nameEn: input.nameEn.trim() || input.nameBn.trim(),
      color: '#E2136E',
      emoji: input.emoji || '📦',
      createdAt: Date.now(),
    };
    updateData((prev) => ({
      ...prev,
      customParentCategories: [...(prev.customParentCategories || []), newParent],
    }));
    notify(isEn ? 'Main category added' : 'মূল ক্যাটাগরি যোগ হয়েছে');
    return id;
  };

  const handleDeleteCustomParentCategory = (id: string) => {
    updateData((prev) => ({
      ...prev,
      customParentCategories: (prev.customParentCategories || []).filter((p) => p.id !== id),
      expenses: prev.expenses.map((e) =>
        e.category === id ? { ...e, category: 'others', subCategory: 'general' } : e
      ),
      customCategories: (prev.customCategories || []).map((c) =>
        c.parentId === id ? { ...c, parentId: 'others', groupId: 'others' } : c
      ),
    }));
    notify(isEn ? 'Main category removed' : 'মূল ক্যাটাগরি মুছে ফেলা হয়েছে');
  };

  const handleUpdateCategoryOverride = (
    key: string,
    patch: { nameBn?: string; nameEn?: string; emoji?: string } | null
  ) => {
    updateData((prev) => {
      const nextOverrides: Record<string, CategoryOverride> = {
        ...(prev.categoryOverrides || {}),
      };
      if (!patch) {
        delete nextOverrides[key];
      } else {
        nextOverrides[key] = {
          ...(nextOverrides[key] || {}),
          ...patch,
        };
      }
      return {
        ...prev,
        categoryOverrides: nextOverrides,
      };
    });
    notify(isEn ? 'Category updated' : 'ক্যাটাগরি আপডেট হয়েছে');
  };

  const handleToggleHideCategory = (key: string) => {
    updateData((prev) => {
      const current = new Set(prev.hiddenCategoryIds || []);
      if (current.has(key)) current.delete(key);
      else current.add(key);
      return {
        ...prev,
        hiddenCategoryIds: Array.from(current),
      };
    });
  };

  const handleReorderCategories = (scope: string, orderedIds: string[]) => {
    updateData((prev) => ({
      ...prev,
      categoryOrder: {
        ...(prev.categoryOrder || {}),
        [scope]: orderedIds,
      },
    }));
  };

  const handleRelocateLegacyCategory = (customCatId: string, newParentId: string) => {
    const validGroup = (
      [
        'food',
        'transport',
        'stay',
        'education',
        'health',
        'bills',
        'personal',
        'home_repair',
        'social',
        'tech',
        'others',
        'savings',
      ].includes(newParentId)
        ? newParentId
        : 'others'
    ) as CategoryGroupId;

    updateData((prev) => {
      const nextRemainingLegacy = (
        prev.categoryMigrationInfo?.legacyCustomCategoryIds || []
      ).filter((id) => id !== customCatId);
      return {
        ...prev,
        customCategories: (prev.customCategories || []).map((c) =>
          c.id === customCatId
            ? { ...c, parentId: newParentId, groupId: validGroup }
            : c
        ),
        expenses: prev.expenses.map((e) =>
          e.subCategory === customCatId || e.category === customCatId
            ? { ...e, category: newParentId, subCategory: customCatId }
            : e
        ),
        categoryMigrationInfo: prev.categoryMigrationInfo
          ? {
              ...prev.categoryMigrationInfo,
              legacyCustomCategoryIds: nextRemainingLegacy,
            }
          : prev.categoryMigrationInfo,
      };
    });
    notify(isEn ? 'Custom category moved' : 'কাস্টম ক্যাটাগরি সরানো হয়েছে');
  };

  const handleRerunCategoryMigration = () => {
    const snapshot = JSON.parse(JSON.stringify(dataRef.current)) as HisabData;
    delete snapshot.categoryMigrationInfo;
    const res = migrateDataToTwoLevelCategories(snapshot);
    if (res.didMigrate && res.backupJson) {
      setPreCategoryMigrationBackupJson(res.backupJson);
      setData(res.data);
      clearInitialCategoryMigrationInfo();
      notify(isEn ? res.summaryEn : res.summaryBn);
    } else {
      notify(
        isEn
          ? 'All records are already in 2-level format'
          : 'সব হিসাব আগে থেকেই ২-লেভেল ক্যাটাগরিতে সাজানো আছে'
      );
    }
  };

  const handleUndoCategoryMigration = () => {
    if (!preCategoryMigrationBackupJson) return;
    const restored = restoreCategoryMigrationBackupJson(preCategoryMigrationBackupJson);
    if (restored) {
      setData(restored);
      setPreCategoryMigrationBackupJson(null);
      clearInitialCategoryMigrationInfo();
      notify(
        isEn
          ? 'Restored pre-migration categories'
          : 'আগের ক্যাটাগরি অবস্থায় ফিরিয়ে আনা হয়েছে'
      );
    } else {
      notify(isEn ? 'Could not restore category backup' : 'ক্যাটাগরি ব্যাকআপ ফেরানো যায়নি');
    }
  };

  const handleQuickCategorizeExpense = (
    expenseId: string,
    category: string,
    subCategory: string
  ) => {
    const pair = resolveTwoLevelCategory(
      category,
      subCategory,
      dataRef.current.customCategories,
      dataRef.current.customParentCategories
    );
    updateData((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) =>
        e.id === expenseId
          ? { ...e, category: pair.category, subCategory: pair.subCategory }
          : e
      ),
    }));
    notify(isEn ? 'Category updated' : 'ক্যাটাগরি আপডেট হয়েছে');
  };

  const handleCreateErrandCategory = (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }): string => {
    const cleanBn = input.nameBn.trim();
    const cleanEn = input.nameEn.trim() || cleanBn;
    const currentList =
      dataRef.current.errandCategories && dataRef.current.errandCategories.length > 0
        ? dataRef.current.errandCategories
        : buildInitialErrandCategories(dataRef.current.customCategories);
    const existingConflict = hasErrandCategoryConflict(currentList, {
      nameBn: cleanBn,
      nameEn: cleanEn,
    });
    if (existingConflict) {
      notify(
        isEn
          ? `Category already exists: ${existingConflict.nameEn || existingConflict.nameBn}`
          : `এই ক্যাটাগরি আগে থেকেই আছে: ${existingConflict.nameBn || existingConflict.nameEn}`
      );
      return existingConflict.id;
    }

    const parentRef = input.parentId || input.groupId || 'others';
    const validGroup = (
      [
        'food',
        'transport',
        'stay',
        'education',
        'health',
        'bills',
        'personal',
        'home_repair',
        'social',
        'tech',
        'others',
        'savings',
      ].includes(parentRef)
        ? parentRef
        : input.groupId && input.groupId !== 'system'
          ? input.groupId
          : 'others'
    ) as CategoryGroupId;

    const id = `err_c_${generateId()}`;
    const newErrCat: ErrandCategory = {
      id,
      nameBn: cleanBn,
      nameEn: cleanEn,
      emoji: input.emoji || '📦',
      color: '#0F766E',
      groupId: validGroup,
      isBuiltinErrandOnly: false,
      createdAt: Date.now(),
    };
    updateData((prev) => {
      const base =
        prev.errandCategories && prev.errandCategories.length > 0
          ? prev.errandCategories
          : buildInitialErrandCategories(prev.customCategories);
      const dup = hasErrandCategoryConflict(base, newErrCat);
      if (dup) return prev;
      return {
        ...prev,
        errandCategories: [...base, newErrCat],
      };
    });
    return id;
  };

  const handleDeleteCustomCategory = (id: string) => {
    updateData((prev) => ({
      ...prev,
      customCategories: (prev.customCategories || []).filter((c) => c.id !== id),
    }));
    notify(isEn ? 'Custom category removed' : 'কাস্টম ক্যাটাগরি মুছে ফেলা হয়েছে');
  };

  const handleDeleteErrandCategory = (id: string) => {
    updateData((prev) => {
      const base =
        prev.errandCategories && prev.errandCategories.length > 0
          ? prev.errandCategories
          : buildInitialErrandCategories(prev.customCategories);
      return {
        ...prev,
        errandCategories: base.filter((c) => c.id !== id),
      };
    });
    notify(isEn ? 'Errand category removed' : 'কাজের ক্যাটাগরি মুছে ফেলা হয়েছে');
  };

  const handleImportDailyToErrandCategories = () => {
    let added = 0;
    updateData((prev) => {
      const base =
        prev.errandCategories && prev.errandCategories.length > 0
          ? prev.errandCategories
          : buildInitialErrandCategories(prev.customCategories);
      const res = importMissingDailyToErrandCategories(base, prev.customCategories);
      added = res.addedCount;
      if (res.addedCount === 0) return prev;
      return {
        ...prev,
        errandCategories: res.next,
      };
    });
    if (added > 0) {
      notify(
        isEn
          ? `Imported ${added} new daily categories`
          : `${added}টি নতুন ডেইলি ক্যাটাগরি যোগ হয়েছে`
      );
    } else {
      notify(isEn ? 'Nothing new to add' : 'নতুন কিছু নেই');
    }
  };

  const handleFixErrandCategoryDuplicates = (selectedPairKeys?: Set<string>) => {
    const backupJson = JSON.stringify(dataRef.current);
    const parsedSnapshot: HisabData = JSON.parse(backupJson);
    const res = mergeErrandCategoryDuplicates(parsedSnapshot, {
      includeSemanticAliases: Boolean(selectedPairKeys),
      selectedPairKeys,
    });
    if (res.mergedCount > 0 || res.data !== parsedSnapshot) {
      setPreErrandMergeBackupJson(backupJson);
      setData(res.data);
      setLastErrandMergeResult({
        summaryBn: res.summaryBn,
        summaryEn: res.summaryEn,
        mergedCount: res.mergedCount,
      });
      clearInitialAutoErrandMergeInfo();
      notify(isEn ? res.summaryEn : res.summaryBn);
    } else {
      setLastErrandMergeResult({
        summaryBn: 'কোনো ডুপ্লিকেট ক্যাটাগরি পাওয়া যায়নি',
        summaryEn: 'No duplicate errand categories found',
        mergedCount: 0,
      });
      notify(
        isEn ? 'No duplicate errand categories found' : 'কোনো ডুপ্লিকেট ক্যাটাগরি পাওয়া যায়নি'
      );
    }
  };

  const handleUpdateErrandCategoryEmoji = (id: string, emoji: string) => {
    const cleanEmoji = emoji.trim();
    if (!cleanEmoji) return;
    let blockedLinked = false;
    updateData((prev) => {
      const base =
        prev.errandCategories && prev.errandCategories.length > 0
          ? prev.errandCategories
          : buildInitialErrandCategories(prev.customCategories);
      const target = base.find((c) => c.id === id);
      if (!target) return prev;
      if (isErrandCategoryLinkedToDaily(target)) {
        blockedLinked = true;
        return prev;
      }
      return {
        ...prev,
        errandCategories: base.map((c) => (c.id === id ? { ...c, emoji: cleanEmoji } : c)),
      };
    });
    if (blockedLinked) {
      notify(
        isEn
          ? 'Comes from daily categories — edit emoji there'
          : 'ডেইলি ক্যাটাগরি থেকে আসা, ওখান থেকে বদলান'
      );
    } else {
      notify(isEn ? 'Icon updated' : 'ইমোজি আপডেট হয়েছে');
    }
  };

  const handleUndoErrandTwoLevelMigration = () => {
    if (!preErrandTwoLevelBackupJson) return;
    try {
      const restored = JSON.parse(preErrandTwoLevelBackupJson) as HisabData;
      skipErrandTwoLevelAutoRef.current = true;
      setData(restored);
      setPreErrandTwoLevelBackupJson(null);
      notify(
        isEn
          ? 'Restored errands to previous categories'
          : 'কাজের ক্যাটাগরি আগের অবস্থায় ফিরিয়ে আনা হয়েছে'
      );
    } catch {
      notify(isEn ? 'Could not restore backup' : 'আগের অবস্থায় ফেরানো যায়নি');
    }
  };

  const handleUndoErrandCategoryMerge = () => {
    if (!preErrandMergeBackupJson) return;
    try {
      const restored = JSON.parse(preErrandMergeBackupJson) as HisabData;
      setData(restored);
      setPreErrandMergeBackupJson(null);
      setLastErrandMergeResult(null);
      clearInitialAutoErrandMergeInfo();
      notify(
        isEn
          ? 'Restored categories to previous state'
          : 'আগের অবস্থায় ফিরিয়ে আনা হয়েছে'
      );
    } catch {
      notify(isEn ? 'Could not restore backup' : 'আগের অবস্থায় ফেরানো যায়নি');
    }
  };

  const handleSaveTemplate = (
    tpl: Omit<ExpenseTemplate, 'id' | 'createdAt'>,
    editId?: string
  ) => {
    updateData((prev) => {
      const pair = resolveTwoLevelCategory(
        tpl.category,
        tpl.subCategory,
        prev.customCategories,
        prev.customParentCategories
      );
      const existing = editId
        ? (prev.expenseTemplates || []).find((t) => t.id === editId)
        : undefined;
      const saved: ExpenseTemplate = {
        ...tpl,
        category: pair.category,
        subCategory: pair.subCategory,
        id: editId || generateId(),
        createdAt: existing ? existing.createdAt : Date.now(),
      };
      return {
        ...prev,
        expenseTemplates: editId
          ? (prev.expenseTemplates || []).map((t) => (t.id === editId ? saved : t))
          : [...(prev.expenseTemplates || []), saved],
      };
    });
    notify(isEn ? 'Quick template saved' : 'দ্রুত বাটন সেভ হয়েছে');
  };

  const handleDeleteTemplate = (id: string) => {
    const cur = dataRef.current;
    const target = (cur.expenseTemplates || []).find((t) => t.id === id);
    if (!target) return;
    const disp = getTwoLevelCategoryDisplay(
      target.category,
      target.subCategory,
      lang,
      cur.customCategories,
      cur.customParentCategories,
      cur.categoryOverrides
    );
    const emoji = target.emoji || disp.emoji || '⚡';
    moveToTrash(
      'template',
      `টেমপ্লেট: ${target.name}`,
      `Template: ${target.name}`,
      {
        subKind: 'daily_template',
        emoji,
        amount: target.amount,
        expenseTemplates: [target],
      }
    );
  };

  const handleQuickUseTemplate = (tpl: ExpenseTemplate) => {
    const expId = generateId();
    const pair = resolveTwoLevelCategory(
      tpl.category,
      tpl.subCategory,
      dataRef.current.customCategories,
      dataRef.current.customParentCategories
    );
    const rawTplNote = tpl.note?.trim() || '';
    const safeNote =
      rawTplNote &&
      !isNoteSameAsCategoryName(
        rawTplNote,
        pair.category,
        pair.subCategory,
        dataRef.current.customCategories,
        dataRef.current.customParentCategories,
        dataRef.current.categoryOverrides
      )
        ? rawTplNote
        : '';
    const newExp: ExpenseEntry = {
      id: expId,
      amount: tpl.amount,
      category: pair.category,
      subCategory: pair.subCategory,
      account: tpl.account,
      date: getTodayISO(),
      note: safeNote,
      createdAt: Date.now(),
    };
    updateData((prev) => ({
      ...prev,
      expenses: [...prev.expenses, newExp],
      settings: {
        ...prev.settings,
        lastUsedAccount: tpl.account,
        onboardingDismissed: true,
      },
    }));
    notify(
      isEn ? `Added ${tpl.name}` : `${tpl.name} যোগ হয়েছে`,
      () => {
        updateData((prev) => ({
          ...prev,
          expenses: prev.expenses.filter((e) => e.id !== expId),
        }));
        notify(isEn ? 'Undone' : 'পূর্বাবস্থায় ফেরানো হয়েছে');
      }
    );
  };

  const handleSaveSavingsGoal = (
    goal: Omit<SavingsGoal, 'id' | 'createdAt'>,
    editId?: string
  ) => {
    updateData((prev) => {
      const existing = editId
        ? (prev.savingsGoals || []).find((g) => g.id === editId)
        : undefined;
      const saved: SavingsGoal = {
        ...goal,
        id: editId || generateId(),
        createdAt: existing ? existing.createdAt : Date.now(),
      };
      return {
        ...prev,
        savingsGoals: editId
          ? (prev.savingsGoals || []).map((g) => (g.id === editId ? saved : g))
          : [...(prev.savingsGoals || []), saved],
        settings: { ...prev.settings, onboardingDismissed: true },
      };
    });
    notify(isEn ? 'Savings goal saved' : 'সঞ্চয় লক্ষ্য সেভ হয়েছে');
  };

  const handleDeleteSavingsGoal = (goalId: string) => {
    const cur = dataRef.current;
    const target = (cur.savingsGoals || []).find((g) => g.id === goalId);
    if (!target) return;
    const linkedTxs = (cur.savingsTransactions || []).filter((t) => t.goalId === goalId);
    const savedTotal = linkedTxs.reduce(
      (sum, t) => sum + (t.type === 'deposit' ? t.amount : -t.amount),
      0
    );
    moveToTrash(
      'savings_goal',
      `সঞ্চয় লক্ষ্য: ${target.name}`,
      `Savings Goal: ${target.name}`,
      {
        emoji: '🐷',
        amount: savedTotal > 0 ? savedTotal : target.targetAmount,
        partyOrSubject: target.name,
        savingsGoals: [target],
        savingsTransactions: linkedTxs,
      }
    );
  };

  const handleAddSavingsTransaction = (
    tx: Omit<SavingsTransaction, 'id' | 'createdAt'>
  ) => {
    updateData((prev) => ({
      ...prev,
      savingsTransactions: [
        ...(prev.savingsTransactions || []),
        { ...tx, id: generateId(), createdAt: Date.now() },
      ],
      settings: {
        ...prev.settings,
        lastUsedAccount: isCashAccount(tx.account)
          ? tx.account
          : prev.settings.lastUsedAccount,
        onboardingDismissed: true,
      },
    }));
    if (!tx.goalId) {
      notify(
        tx.type === 'deposit'
          ? isEn
            ? 'Moved into Reserve'
            : 'রিজার্ভে জমা হয়েছে'
          : isEn
            ? 'Moved out of Reserve'
            : 'রিজার্ভ থেকে উত্তোলন হয়েছে'
      );
    } else {
      notify(
        tx.type === 'deposit'
          ? isEn
            ? 'Saved to goal in Reserve'
            : 'রিজার্ভের লক্ষ্যে জমা হয়েছে'
          : isEn
            ? 'Withdrawn from Reserve to account'
            : 'রিজার্ভ থেকে অ্যাকাউন্টে ফেরত নেওয়া হয়েছে'
      );
    }
  };

  const handleDeleteSavingsTransaction = (txId: string) => {
    const cur = dataRef.current;
    const target = (cur.savingsTransactions || []).find((t) => t.id === txId);
    if (!target) return;
    const goal = target.goalId
      ? (cur.savingsGoals || []).find((g) => g.id === target.goalId)
      : undefined;
    const goalName = goal?.name || (isEn ? 'General Reserve' : 'সাধারণ রিজার্ভ');
    const labelBn = !goal
      ? target.type === 'deposit'
        ? 'রিজার্ভে জমা'
        : 'রিজার্ভ থেকে উত্তোলন'
      : target.type === 'deposit'
        ? `রিজার্ভ জমা: ${goalName}`
        : `রিজার্ভ উত্তোলন: ${goalName}`;
    const labelEn = !goal
      ? target.type === 'deposit'
        ? 'Move into Reserve'
        : 'Move out of Reserve'
      : target.type === 'deposit'
        ? `Reserve Deposit: ${goalName}`
        : `Reserve Withdrawal: ${goalName}`;
    moveToTrash('savings_goal', labelBn, labelEn, {
      subKind: 'savings_tx',
      emoji: goal ? '💰' : '🛡️',
      amount: target.amount,
      partyOrSubject: goalName,
      savingsTransactions: [target],
    });
  };

  const handleSaveOpeningBalances = (
    balances: Record<CashAccountId, number>,
    openingReserve?: number
  ) => {
    updateData((prev) => ({
      ...prev,
      openingBalances: balances,
      ...(openingReserve !== undefined
        ? { openingReserve: Math.max(0, roundMoney(openingReserve)) }
        : {}),
      settings: { ...prev.settings, onboardingDismissed: true },
    }));
    notify(isEn ? 'Opening balances saved' : 'শুরুর ব্যালেন্স সংরক্ষিত হয়েছে');
  };

  const handleUpdateOpeningReserve = (amount: number) => {
    const clean = Math.max(0, roundMoney(amount));
    updateData((prev) => ({
      ...prev,
      openingReserve: clean,
      settings: { ...prev.settings, onboardingDismissed: true },
    }));
    notify(isEn ? 'Opening Reserve updated' : 'শুরুর রিজার্ভ আপডেট হয়েছে');
  };

  const handleAddTransfer = (transfer: Omit<TransferEntry, 'id' | 'createdAt'>) => {
    updateData((prev) => ({
      ...prev,
      transfers: [
        ...prev.transfers,
        { ...transfer, id: generateId(), createdAt: Date.now() },
      ],
      settings: { ...prev.settings, onboardingDismissed: true },
    }));
    notify(isEn ? 'Transfer completed' : 'ট্রান্সফার সম্পন্ন হয়েছে');
  };

  const handleDeleteTransfer = (id: string) => {
    const targetTransfer = dataRef.current.transfers.find((t) => t.id === id);
    if (!targetTransfer) return;
    const doDelete = () => {
      const target = dataRef.current.transfers.find((t) => t.id === id);
      if (!target) return;
      const fromBn = getAccountLabel(target.fromAccount, 'bn');
      const toBn = getAccountLabel(target.toAccount, 'bn');
      const fromEn = getAccountLabel(target.fromAccount, 'en');
      const toEn = getAccountLabel(target.toAccount, 'en');
      moveToTrash(
        'transfer',
        `ট্রান্সফার: ${fromBn} → ${toBn}`,
        `Transfer: ${fromEn} → ${toEn}`,
        {
          emoji: '🔁',
          amount: target.amount,
          partyOrSubject:
            target.note?.trim() ||
            `${isEn ? fromEn : fromBn} → ${isEn ? toEn : toBn}`,
          transfers: [target],
        }
      );
    };
    checkClosedMonthWarning(
      targetTransfer.date,
      isEn ? 'delete this transfer' : 'ট্রান্সফারটি মুছে ফেলতে',
      doDelete
    );
  };

  const handleUpdateMonthBudget = (
    monthKey: string,
    budget: number,
    categoryBudgets: Record<ExpenseCategory, number>,
    subCategoryBudgets?: Record<string, number>
  ) => {
    updateData((prev) => ({
      ...prev,
      months: {
        ...prev.months,
        [monthKey]: {
          budget,
          categoryBudgets,
          ...(subCategoryBudgets !== undefined
            ? { subCategoryBudgets }
            : prev.months[monthKey]?.subCategoryBudgets
              ? { subCategoryBudgets: prev.months[monthKey].subCategoryBudgets }
              : {}),
        },
      },
      settings: { ...prev.settings, onboardingDismissed: true },
    }));
    notify(isEn ? 'Budget saved' : 'বাজেট সংরক্ষিত হয়েছে');
  };

  const handleAddIncome = (entry: Omit<IncomeEntry, 'id' | 'createdAt'>) => {
    updateData((prev) => ({
      ...prev,
      incomes: [
        ...prev.incomes,
        { ...entry, id: generateId(), createdAt: Date.now() },
      ],
      settings: {
        ...prev.settings,
        lastUsedAccount: entry.account,
        onboardingDismissed: true,
      },
    }));
    notify(isEn ? 'Income added to account' : 'আয় অ্যাকাউন্টে যোগ হয়েছে');
  };

  const handleEditIncome = (
    id: string,
    updates: {
      amount: number;
      account: CashOrReserveAccountId;
      date: string;
      source: string;
      note: string;
    }
  ): boolean => {
    const cur = dataRef.current;
    const existing = cur.incomes.find((i) => i.id === id);
    if (!existing) return false;

    const linkInfo = getIncomeSystemLinkInfo(existing, cur);
    if (linkInfo.linked) {
      notify(isEn ? linkInfo.reasonEn : linkInfo.reasonBn);
      return false;
    }

    const roundedAmount = roundMoney(updates.amount);
    if (!Number.isFinite(roundedAmount) || roundedAmount <= 0 || !updates.date) {
      return false;
    }

    const nextMonthKey = getMonthKeyFromDate(updates.date);
    const applyUpdate = () => {
      updateData((prev) => ({
        ...prev,
        incomes: prev.incomes.map((inc) =>
          inc.id === id
            ? {
                ...inc,
                amount: roundedAmount,
                account: updates.account,
                date: updates.date,
                source: updates.source,
                note: updates.note,
                monthKey: nextMonthKey,
                updatedAt: Date.now(),
              }
            : inc
        ),
        settings: {
          ...prev.settings,
          lastUsedAccount: updates.account,
        },
      }));
      notify(isEn ? 'Income updated' : 'আয় আপডেট হয়েছে');
    };

    const runWithBalanceCheck = () => {
      const latest = dataRef.current;
      const curTarget = latest.incomes.find((i) => i.id === id);
      if (!curTarget) return;

      const beforeBal = computeAccountBalances(latest);
      const simulatedData: HisabData = {
        ...latest,
        incomes: latest.incomes.map((inc) =>
          inc.id === id
            ? {
                ...inc,
                amount: roundedAmount,
                account: updates.account,
                date: updates.date,
                source: updates.source,
                note: updates.note,
                monthKey: nextMonthKey,
              }
            : inc
        ),
      };
      const afterBal = computeAccountBalances(simulatedData);
      const oldAcc = curTarget.account;

      const issues: string[] = [];
      if (afterBal[oldAcc] < 0 && afterBal[oldAcc] < beforeBal[oldAcc]) {
        issues.push(
          isEn
            ? `${getAccountLabel(oldAcc, lang)} balance will drop to ${formatTaka(afterBal[oldAcc], { lang })}`
            : `${getAccountLabel(oldAcc, lang)} ব্যালেন্স কমে ${formatTaka(afterBal[oldAcc], { lang })} হবে`
        );
      } else {
        const minAcc = isCashAccount(oldAcc) ? (latest.settings.lowBalanceByAccount?.[oldAcc] || 0) : 0;
        if (minAcc > 0 && afterBal[oldAcc] < minAcc && beforeBal[oldAcc] >= minAcc) {
          issues.push(
            isEn
              ? `${getAccountLabel(oldAcc, lang)} (${formatTaka(afterBal[oldAcc], { lang })}) will fall below your low-balance alert (${formatTaka(minAcc, { lang })})`
              : `${getAccountLabel(oldAcc, lang)} (${formatTaka(afterBal[oldAcc], { lang })}) আপনার সতর্কতা সীমা (${formatTaka(minAcc, { lang })})-এর নিচে নেমে যাবে`
          );
        }
      }

      const beforeTotal = beforeBal.bkash + beforeBal.bank + beforeBal.cash;
      const afterTotal = afterBal.bkash + afterBal.bank + afterBal.cash;
      const minTotal = latest.settings.lowBalanceTotal || 0;
      if (minTotal > 0 && afterTotal < minTotal && beforeTotal >= minTotal) {
        issues.push(
          isEn
            ? `Total balance (${formatTaka(afterTotal, { lang })}) will fall below ${formatTaka(minTotal, { lang })}`
            : `মোট ব্যালেন্স (${formatTaka(afterTotal, { lang })}) আপনার সতর্কতা সীমা (${formatTaka(minTotal, { lang })})-এর নিচে নেমে যাবে`
        );
      }

      if (issues.length > 0) {
        setClosedMonthPrompt({
          isOpen: true,
          title: isEn ? 'Balance Warning' : 'ব্যালেন্স সতর্কতা',
          message: isEn
            ? `${issues.join('. ')}. Update this income anyway?`
            : `${issues.join('। ')}। তবুও কি আয়টি আপডেট করতে চান?`,
          confirmLabel: isEn ? 'Yes, Update' : 'হ্যাঁ, আপডেট করুন',
          onConfirm: () => {
            setClosedMonthPrompt(null);
            applyUpdate();
          },
        });
        return;
      }

      applyUpdate();
    };

    const oldMonthClosed = Boolean(cur.closedMonths?.[getMonthKeyFromDate(existing.date)]);
    const newMonthClosed = Boolean(cur.closedMonths?.[nextMonthKey]);
    if (oldMonthClosed || newMonthClosed) {
      checkClosedMonthWarning(
        oldMonthClosed ? existing.date : updates.date,
        isEn ? 'update this income' : 'আয়টি পরিবর্তন করতে',
        runWithBalanceCheck
      );
      return true;
    }

    runWithBalanceCheck();
    return true;
  };

  const handleDeleteIncome = (id: string) => {
    const targetIncome = dataRef.current.incomes.find((i) => i.id === id);
    if (!targetIncome) return;
    const doDelete = () => {
      const cur = dataRef.current;
      const target = cur.incomes.find((i) => i.id === id);
      if (!target) return;
      const linkedTxId = target.linkedDebtTxId;
      const directLinkedTx = cur.debtTransactions.find(
        (t) => t.id === linkedTxId || t.linkedIncomeId === id
      );
      const splitSiblings =
        directLinkedTx?.splitGroupId
          ? cur.debtTransactions.filter(
              (t) => t.splitGroupId === directLinkedTx.splitGroupId
            )
          : [];
      const linkedDebtTxs =
        splitSiblings.length >= 2
          ? splitSiblings
          : cur.debtTransactions.filter(
              (t) => t.id === linkedTxId || t.linkedIncomeId === id
            );
      const linkedDebtIds = new Set(linkedDebtTxs.map((t) => t.id));
      const linkedIncomeIds = new Set(
        linkedDebtTxs
          .map((t) => t.linkedIncomeId)
          .filter((v): v is string => Boolean(v))
      );
      const removedIncomes =
        splitSiblings.length >= 2
          ? cur.incomes.filter(
              (i) =>
                i.id === id ||
                linkedIncomeIds.has(i.id) ||
                (i.linkedDebtTxId && linkedDebtIds.has(i.linkedDebtTxId))
            )
          : [target];
      const totalAmt = roundMoney(removedIncomes.reduce((s, i) => s + i.amount, 0));
      const cleanNote = target.note?.trim();
      moveToTrash(
        'income',
        cleanNote ? `আয়: ${cleanNote}` : 'আয়',
        cleanNote ? `Income: ${cleanNote}` : 'Income',
        {
          emoji: '💰',
          amount: totalAmt,
          partyOrSubject:
            removedIncomes.length >= 2
              ? formatDebtSplitSummary(
                  summarizePartsByAccount(
                    removedIncomes.map((i) => ({ account: i.account, amount: i.amount }))
                  ),
                  lang
                )
              : getAccountLabel(target.account, lang),
          incomes: removedIncomes,
          debtTransactions: linkedDebtTxs,
        }
      );
    };
    checkClosedMonthWarning(
      targetIncome.date,
      isEn ? 'delete this income' : 'আয় মুছে ফেলতে',
      doDelete
    );
  };


  const resolveOrCreateFriend = (
    friends: Friend[],
    options?: {
      loanFriendId?: string;
      loanFriendName?: string;
      friendId?: string;
      friendName?: string;
      partyType?: PartyType;
    }
  ): { friendId: string; nextFriends: Friend[] } => {
    const idCandidate = options?.loanFriendId || options?.friendId;
    if (idCandidate) {
      const foundById = friends.find((f) => f.id === idCandidate);
      if (foundById) {
        if (options?.partyType === 'store' && foundById.partyType !== 'store') {
          return {
            friendId: foundById.id,
            nextFriends: friends.map((f) =>
              f.id === foundById.id ? { ...f, partyType: 'store' as const } : f
            ),
          };
        }
        return { friendId: idCandidate, nextFriends: friends };
      }
    }
    const rawName = (options?.loanFriendName || options?.friendName || '').trim();
    const fallbackName =
      rawName ||
      (options?.partyType === 'store'
        ? isEn
          ? 'Store'
          : 'দোকান'
        : isEn
          ? 'Friend'
          : 'বন্ধু');
    const existing = friends.find(
      (f) => f.name.trim().toLowerCase() === fallbackName.toLowerCase()
    );
    if (existing) {
      if (options?.partyType === 'store' && existing.partyType !== 'store') {
        return {
          friendId: existing.id,
          nextFriends: friends.map((f) =>
            f.id === existing.id ? { ...f, partyType: 'store' as const } : f
          ),
        };
      }
      return { friendId: existing.id, nextFriends: friends };
    }
    const created: Friend = {
      id: generateId(),
      name: fallbackName,
      partyType: options?.partyType,
      createdAt: Date.now(),
    };
    return { friendId: created.id, nextFriends: [...friends, created] };
  };

  const reconcileLoanExpenseTxAndSettlements = (
    rawTx: DebtTransaction,
    friends: Friend[],
    expenses: ExpenseEntry[]
  ): { updatedTx: DebtTransaction; nextExpenses: ExpenseEntry[] } => {
    const friendMap = new Map<string, Friend>(friends.map((f) => [f.id, f]));
    const creditKind = getCreditKind(rawTx, friendMap);
    const isStoreCredit = creditKind === 'store_credit';
    const friendName =
      friendMap.get(rawTx.friendId)?.name ||
      (isStoreCredit ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Friend' : 'বন্ধু');
    const pair = resolveTwoLevelCategory(
      rawTx.expenseCategory || 'others',
      rawTx.expenseSubCategory,
      dataRef.current.customCategories,
      dataRef.current.customParentCategories
    );
    const totalLoan = Math.max(0, Math.round(rawTx.amount * 100) / 100);
    const isSplitDebt = Boolean(rawTx.isSplitExpenseDebt);
    const expensePortion = isSplitDebt
      ? 0
      : getDebtTxExpensePortion({ ...rawTx, amount: totalLoan });
    const extraCashAmount = isSplitDebt
      ? 0
      : Math.max(0, Math.round((totalLoan - expensePortion) * 100) / 100);
    const rawCleanNote = (rawTx.note || '').trim();
    const cleanOrigNote =
      rawCleanNote &&
      !isNoteSameAsCategoryName(
        rawCleanNote,
        pair.category,
        pair.subCategory,
        dataRef.current.customCategories,
        dataRef.current.customParentCategories,
        dataRef.current.categoryOverrides
      )
        ? rawCleanNote
        : '';
    const settleNoteMeta = {
      kind: 'loan_settlement' as const,
      partyName: friendName,
      category: pair.category,
      subCategory: pair.subCategory,
      origNote: cleanOrigNote || undefined,
      isStoreCredit,
    };

    const sortedSettlements = [...(rawTx.settlements || [])].sort(
      (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt
    );

    let remainingLoanAllowance = totalLoan;
    let remainingExpensePortion = expensePortion;
    const nextExpenses = [...expenses];
    const activeLinkedExpenseIds = new Set<string>();
    const reconciledSettlements: typeof sortedSettlements = [];

    for (const st of sortedSettlements) {
      if (remainingLoanAllowance <= 0) break;
      const rawDisc = Math.max(0, roundMoney(Number(st.discountAmount) || 0));
      const disc = Math.min(remainingLoanAllowance, rawDisc);
      const expDisc = Math.min(remainingExpensePortion, disc);
      const afterDiscAllowance = Math.max(0, roundMoney(remainingLoanAllowance - disc));
      const amt = Math.min(
        afterDiscAllowance,
        Math.max(0, roundMoney(Number(st.amount) || 0))
      );

      if (amt <= 0 && disc <= 0) continue;

      remainingExpensePortion = Math.max(0, roundMoney(remainingExpensePortion - expDisc));
      remainingLoanAllowance = Math.max(0, roundMoney(remainingLoanAllowance - amt - disc));

      const expPaid = Math.min(amt, remainingExpensePortion);
      const roundedExpPaid = Math.round(expPaid * 100) / 100;
      const extraPaid = Math.max(0, Math.round((amt - roundedExpPaid) * 100) / 100);
      remainingExpensePortion = Math.max(
        0,
        Math.round((remainingExpensePortion - roundedExpPaid) * 100) / 100
      );

      const cleanDiscNote =
        disc > 0 && typeof st.discountNote === 'string' && st.discountNote.trim()
          ? st.discountNote.trim()
          : undefined;

      const existingIdx = nextExpenses.findIndex(
        (e) =>
          (st.linkedExpenseId && e.id === st.linkedExpenseId) ||
          e.linkedDebtSettlementId === st.id
      );

      if (roundedExpPaid > 0) {
        let linkedExpenseId: string;
        if (existingIdx >= 0) {
          linkedExpenseId = nextExpenses[existingIdx].id;
          nextExpenses[existingIdx] = {
            ...nextExpenses[existingIdx],
            amount: roundedExpPaid,
            category: pair.category,
            subCategory: pair.subCategory,
            account: st.account,
            date: st.date,
            note: cleanOrigNote,
            noteMeta: settleNoteMeta,
            linkedDebtTxId: rawTx.id,
            linkedDebtSettlementId: st.id,
            linkedBatchId: st.batchId,
            isStoreCreditPayment: isStoreCredit,
          };
        } else {
          linkedExpenseId = generateId();
          nextExpenses.push({
            id: linkedExpenseId,
            amount: roundedExpPaid,
            category: pair.category,
            subCategory: pair.subCategory,
            account: st.account,
            date: st.date,
            note: cleanOrigNote,
            noteMeta: settleNoteMeta,
            createdAt: st.createdAt,
            linkedDebtTxId: rawTx.id,
            linkedDebtSettlementId: st.id,
            linkedBatchId: st.batchId,
            isStoreCreditPayment: isStoreCredit,
          });
        }
        activeLinkedExpenseIds.add(linkedExpenseId);
        const nextSt: DebtSettlement = {
          ...st,
          amount: amt,
          linkedExpenseId,
          expensePortionPaid: roundedExpPaid,
          extraCashPortionPaid: extraPaid,
        };
        if (disc > 0) {
          nextSt.discountAmount = disc;
          if (cleanDiscNote) nextSt.discountNote = cleanDiscNote;
          else delete nextSt.discountNote;
        } else {
          delete nextSt.discountAmount;
          delete nextSt.discountNote;
        }
        reconciledSettlements.push(nextSt);
      } else {
        const nextSt: DebtSettlement = {
          ...st,
          amount: amt,
          linkedExpenseId: undefined,
          expensePortionPaid: 0,
          extraCashPortionPaid: extraPaid,
        };
        if (disc > 0) {
          nextSt.discountAmount = disc;
          if (cleanDiscNote) nextSt.discountNote = cleanDiscNote;
          else delete nextSt.discountNote;
        } else {
          delete nextSt.discountAmount;
          delete nextSt.discountNote;
        }
        reconciledSettlements.push(nextSt);
      }
    }

    // Remove any orphaned settlement expenses for this debtTx
    const cleanedExpenses = nextExpenses.filter((e) => {
      if (e.linkedDebtTxId !== rawTx.id) return true;
      return activeLinkedExpenseIds.has(e.id);
    });

    const settledTotal =
      Math.round(reconciledSettlements.reduce((s, st) => s + st.amount, 0) * 100) / 100;
    const discountTotal =
      Math.round(reconciledSettlements.reduce((s, st) => s + (st.discountAmount || 0), 0) * 100) / 100;
    const cancelledTotal = Math.max(
      0,
      Math.min(
        roundMoney(totalLoan - settledTotal - discountTotal),
        roundMoney(Number(rawTx.cancelledAmount) || 0)
      )
    );
    const remTotal = Math.max(
      0,
      Math.round((totalLoan - settledTotal - discountTotal - cancelledTotal) * 100) / 100
    );
    const latestDate =
      reconciledSettlements.length > 0
        ? reconciledSettlements[reconciledSettlements.length - 1].date
        : undefined;

    const updatedTx: DebtTransaction = {
      ...rawTx,
      type: 'took',
      creditKind,
      amount: totalLoan,
      isLoanExpense: true,
      isSplitExpenseDebt: isSplitDebt || undefined,
      linkedSplitExpenseId: isSplitDebt ? rawTx.linkedSplitExpenseId : undefined,
      expensePortion,
      extraCashAmount,
      extraCashAccount: isSplitDebt
        ? undefined
        : extraCashAmount > 0
          ? rawTx.extraCashAccount || 'cash'
          : undefined,
      expenseCategory: pair.category,
      expenseSubCategory: pair.subCategory,
      settlements: reconciledSettlements,
      settledDate:
        remTotal === 0 && reconciledSettlements.length > 0 ? latestDate : undefined,
    };

    return { updatedTx, nextExpenses: cleanedExpenses };
  };

  const syncLinkedPlansForIds = (
    estimatedItems: EstimatedExpenseItem[],
    upcomingItems: UpcomingItem[],
    expenses: ExpenseEntry[],
    debtTransactions: DebtTransaction[],
    fallbackAccount: CashOrReserveAccountId,
    changedExpIds: Set<string>,
    changedDebtIds: Set<string>
  ): {
    nextEstimated: EstimatedExpenseItem[];
    nextUpcoming: UpcomingItem[];
  } => {
    if (changedExpIds.size === 0 && changedDebtIds.size === 0) {
      return { nextEstimated: estimatedItems, nextUpcoming: upcomingItems };
    }
    const nextEstimated = estimatedItems.map((est) => {
      if (!est.completed) return est;
      const matchesExp =
        (est.linkedExpenseId && changedExpIds.has(est.linkedExpenseId)) ||
        Boolean(est.linkedEstimatedIds?.some((eid) => changedExpIds.has(eid)));
      const matchesDebt = Boolean(
        est.linkedDebtTxIds?.some((did) => changedDebtIds.has(did))
      );
      const hasLinkedFieldExp = expenses.some(
        (e) => e.linkedEstimatedId === est.id && changedExpIds.has(e.id)
      );
      const hasLinkedFieldDebt = debtTransactions.some(
        (t) => t.linkedEstimatedId === est.id && changedDebtIds.has(t.id)
      );
      if (!matchesExp && !matchesDebt && !hasLinkedFieldExp && !hasLinkedFieldDebt) {
        return est;
      }
      return recomputeEstimatedFromExpenses(est, expenses, debtTransactions);
    });

    const nextUpcoming = upcomingItems.map((up) => {
      if (!up.completed) return up;
      const matchesExp =
        (up.convertedExpenseId && changedExpIds.has(up.convertedExpenseId)) ||
        Boolean(up.linkedExpenseIds?.some((eid) => changedExpIds.has(eid)));
      const matchesDebt =
        (up.convertedDebtTxId && changedDebtIds.has(up.convertedDebtTxId)) ||
        Boolean(up.linkedDebtTxIds?.some((did) => changedDebtIds.has(did)));
      const hasLinkedFieldExp = expenses.some(
        (e) => e.linkedUpcomingId === up.id && changedExpIds.has(e.id)
      );
      const hasLinkedFieldDebt = debtTransactions.some(
        (t) => t.linkedUpcomingId === up.id && changedDebtIds.has(t.id)
      );
      if (!matchesExp && !matchesDebt && !hasLinkedFieldExp && !hasLinkedFieldDebt) {
        return up;
      }
      if (isUpcomingLinkedFromExisting(up)) {
        return recomputeUpcomingFromExpenses(
          up,
          expenses,
          debtTransactions,
          fallbackAccount
        );
      }
      const convExists =
        (up.convertedExpenseId &&
          expenses.some((e) => e.id === up.convertedExpenseId)) ||
        (up.convertedDebtTxId &&
          debtTransactions.some((t) => t.id === up.convertedDebtTxId)) ||
        expenses.some((e) => e.linkedUpcomingId === up.id);
      if (!convExists) {
        return resetUpcomingToPending(up);
      }
      return recomputeUpcomingFromExpenses(
        up,
        expenses,
        debtTransactions,
        fallbackAccount
      );
    });

    return { nextEstimated, nextUpcoming };
  };

  const handleSaveExpense = (
    entry: Omit<ExpenseEntry, 'id' | 'createdAt' | 'account'> & {
      account: ExpensePaymentSource;
      paymentSplit?: ExpensePaymentSplitItem[];
    },
    editId?: string,
    options?: {
      loanFriendId?: string;
      loanFriendName?: string;
      loanAmount?: number;
      extraCashAccount?: CashOrReserveAccountId;
      saveAsTemplate?: boolean;
      storeId?: string;
      storeName?: string;
      dueDate?: string;
      creditPaymentAccount?: CashOrReserveAccountId;
      creditImmediatePaidAmount?: number;
      learnWeight?: number;
    }
  ) => {
    const prevExpForSpelling = editId
      ? dataRef.current.expenses.find((e) => e.id === editId)
      : undefined;
    const isDebtEntryForSpelling =
      entry.account === 'credit' ||
      entry.account === 'loan' ||
      Boolean(
        prevExpForSpelling?.linkedDebtTxId ||
          prevExpForSpelling?.linkedDebtSettlementId ||
          prevExpForSpelling?.isStoreCreditPayment
      );

    let spellingFixNotice: string | null = null;
    const rawNoteBeforeFix = (entry.note || '').trim();
    if (
      rawNoteBeforeFix &&
      !isDebtEntryForSpelling &&
      options?.learnWeight === undefined
    ) {
      const spRes = correctNoteSpelling(rawNoteBeforeFix, {
        expenses: dataRef.current.expenses,
        customCategories: dataRef.current.customCategories,
        customParentCategories: dataRef.current.customParentCategories,
        categoryOverrides: dataRef.current.categoryOverrides,
        bazarCatalog: resolveBazarCatalog(dataRef.current.bazarCustomNodes, true),
        lastUsedAccount: dataRef.current.settings.lastUsedAccount,
        lang,
        friends: dataRef.current.friends,
      });
      if (spRes.changed && spRes.text) {
        entry = { ...entry, note: spRes.text };
        spellingFixNotice = isEn
          ? `Note spelling fixed: ${rawNoteBeforeFix} → ${spRes.text}`
          : `নোটের বানান ঠিক করা হয়েছে: ${rawNoteBeforeFix} → ${spRes.text}`;
      }
    }

    if (entry.paymentSplit && entry.paymentSplit.length > 0) {
      const roundedAmount = Math.round(entry.amount * 100) / 100;
      const partsSum = Math.round(
        entry.paymentSplit.reduce((s, p) => s + Math.round(p.amount * 100) / 100, 0) * 100
      ) / 100;
      if (!Number.isFinite(roundedAmount) || roundedAmount <= 0 || Math.abs(partsSum - roundedAmount) > 0.01) {
        throw new Error(
          isEn
            ? 'Split payment parts must add up to the total amount.'
            : 'ভাগ করা অংশগুলোর যোগফল মোট খরচের সমান হতে হবে।'
        );
      }
      for (const p of entry.paymentSplit) {
        const pAmt = Math.round(p.amount * 100) / 100;
        if (!Number.isFinite(pAmt) || pAmt <= 0) {
          throw new Error(
            isEn
              ? 'Every split payment part must be greater than zero.'
              : 'প্রতিটি ভাগের পরিমাণ শূন্যের বেশি হতে হবে।'
          );
        }
        if ((p.source === 'loan' || p.source === 'credit') && !p.partyId && !p.partyName?.trim()) {
          throw new Error(
            p.source === 'credit'
              ? isEn
                ? 'Store name is required for store credit part.'
                : 'বাকির অংশের জন্য দোকানের নাম প্রয়োজন।'
              : isEn
                ? 'Lender name is required for loan part.'
                : 'ঋণের অংশের জন্য ব্যক্তির নাম প্রয়োজন।'
          );
        }
      }
      updateData((prev) => {
        const now = Date.now();
        let nextFriends = [...prev.friends];
        const existingExp = editId ? prev.expenses.find((e) => e.id === editId) : undefined;
        const oldSplitDebtIds = new Set(
          (existingExp?.paymentSplit || [])
            .map((p) => p.debtTxId)
            .filter((v): v is string => Boolean(v))
        );
        const existingDebtMap = new Map(
          prev.debtTransactions
            .filter((tx) => oldSplitDebtIds.has(tx.id))
            .map((tx) => [tx.id, tx])
        );

        const expId = editId || generateId();
        const resolvedPair = resolveTwoLevelCategory(
          entry.category,
          entry.subCategory,
          prev.customCategories,
          prev.customParentCategories
        );
        const cleanEntryNote = entry.note.trim();

        let nextExpenses = editId
          ? prev.expenses.filter((e) => e.id !== editId)
          : [...prev.expenses];
        let nextDebtTxs = prev.debtTransactions.filter((tx) => !oldSplitDebtIds.has(tx.id));
        const processedParts: ExpensePaymentSplitItem[] = [];
        const createdOrUpdatedDebts: DebtTransaction[] = [];

        for (const part of entry.paymentSplit || []) {
          const partAmount = Math.round(part.amount * 100) / 100;
          if (part.source === 'loan' || part.source === 'credit') {
            const isStore = part.source === 'credit';
            const { friendId, nextFriends: updatedFriends } = resolveOrCreateFriend(nextFriends, {
              friendId: part.partyId,
              friendName: part.partyName,
              partyType: isStore ? 'store' : 'person',
            });
            nextFriends = updatedFriends;

            const existingDebt =
              part.debtTxId && existingDebtMap.has(part.debtTxId)
                ? existingDebtMap.get(part.debtTxId)
                : undefined;

            const baseDebtTx: DebtTransaction = {
              ...(existingDebt || {}),
              id: existingDebt?.id || generateId(),
              friendId,
              type: 'took',
              creditKind: isStore ? 'store_credit' : 'person_loan',
              amount: partAmount,
              expensePortion: 0,
              extraCashAmount: 0,
              extraCashAccount: undefined,
              account: prev.settings.lastUsedAccount || 'cash',
              date: entry.date,
              dueDate: part.dueDate?.trim() || undefined,
              note: cleanEntryNote,
              createdAt: existingDebt?.createdAt || now,
              isLoanExpense: true,
              isSplitExpenseDebt: true,
              linkedSplitExpenseId: expId,
              expenseCategory: resolvedPair.category,
              expenseSubCategory: resolvedPair.subCategory,
              settlements: existingDebt?.settlements || [],
            };

            const { updatedTx, nextExpenses: reconciledExp } =
              reconcileLoanExpenseTxAndSettlements(baseDebtTx, nextFriends, nextExpenses);
            nextExpenses = reconciledExp;
            createdOrUpdatedDebts.push(updatedTx);

            const resolvedFriendName =
              nextFriends.find((f) => f.id === friendId)?.name || part.partyName;
            processedParts.push({
              source: part.source,
              amount: partAmount,
              debtTxId: updatedTx.id,
              partyId: friendId,
              partyName: resolvedFriendName,
              dueDate: part.dueDate?.trim() || undefined,
            });
          } else {
            processedParts.push({
              source: part.source,
              amount: partAmount,
            });
          }
        }

        nextDebtTxs = [...nextDebtTxs, ...createdOrUpdatedDebts];

        const firstOwnAcc = processedParts.find((p) =>
          isCashOrReserveAccount(p.source)
        )?.source as CashOrReserveAccountId | undefined;
        const primaryAccount = firstOwnAcc || 'cash';

        const newExp: ExpenseEntry = {
          id: expId,
          amount: roundedAmount,
          category: resolvedPair.category,
          subCategory: resolvedPair.subCategory,
          account: primaryAccount,
          date: entry.date,
          note: cleanEntryNote,
          createdAt: existingExp ? existingExp.createdAt : now,
          paymentSplit: processedParts,
          linkedUpcomingId: existingExp?.linkedUpcomingId,
          linkedEstimatedId: existingExp?.linkedEstimatedId,
          linkedBazarTripId: existingExp?.linkedBazarTripId,
          isBazarWriteoff: existingExp?.isBazarWriteoff,
          isErrandWriteoff: existingExp?.isErrandWriteoff,
        };

        nextExpenses.push(newExp);

        let nextLoans = prev.loans || [];
        let nextRepayments = prev.loanRepayments || [];
        if (editId) {
          const autoCreatedLoan = nextLoans.find((l) => l.linkedExpenseId === editId);
          if (autoCreatedLoan) {
            nextLoans = nextLoans.filter((l) => l.id !== autoCreatedLoan.id);
            nextRepayments = nextRepayments.filter((r) => r.loanId !== autoCreatedLoan.id);
          }
        }

        const nextUpcoming = editId
          ? prev.upcoming.map((u) => {
              const isMatch =
                (existingExp?.linkedUpcomingId && u.id === existingExp.linkedUpcomingId) ||
                u.convertedExpenseId === editId ||
                Boolean(u.linkedExpenseIds?.includes(editId));
              if (!isMatch) return u;
              if (isUpcomingLinkedFromExisting(u)) {
                return recomputeUpcomingFromExpenses(
                  u,
                  nextExpenses,
                  nextDebtTxs,
                  prev.settings.lastUsedAccount || 'cash'
                );
              }
              return {
                ...u,
                paidAmount: roundedAmount,
                paidDate: entry.date,
                paidAccount: firstOwnAcc || u.paidAccount,
                category: resolvedPair.category,
                subCategory: resolvedPair.subCategory,
              };
            })
          : prev.upcoming;

        const nextEstimated = editId
          ? (prev.estimatedExpenses || []).map((est) => {
              const isMatch =
                (existingExp?.linkedEstimatedId && est.id === existingExp.linkedEstimatedId) ||
                est.linkedExpenseId === editId ||
                Boolean(est.linkedEstimatedIds?.includes(editId));
              if (!isMatch) return est;
              if (isEstimatedLinkedFromExisting(est)) {
                return recomputeEstimatedFromExpenses(est, nextExpenses, nextDebtTxs);
              }
              return {
                ...est,
                actualAmount: roundedAmount,
                paidDate: entry.date,
                paidAccount: firstOwnAcc || est.paidAccount,
                category: resolvedPair.category,
                subCategory: resolvedPair.subCategory,
              };
            })
          : prev.estimatedExpenses || [];

        return {
          ...prev,
          friends: nextFriends,
          debtTransactions: nextDebtTxs,
          expenses: nextExpenses,
          loans: nextLoans,
          loanRepayments: nextRepayments,
          upcoming: nextUpcoming,
          estimatedExpenses: nextEstimated,
          settings: {
            ...prev.settings,
            lastUsedAccount:
              firstOwnAcc && isCashAccount(firstOwnAcc)
                ? firstOwnAcc
                : prev.settings.lastUsedAccount,
            onboardingDismissed: true,
          },
        };
      });
      const splitPrevExp = editId
        ? dataRef.current.expenses.find((e) => e.id === editId)
        : undefined;
      const splitResolvedPair = resolveTwoLevelCategory(
        entry.category,
        entry.subCategory,
        dataRef.current.customCategories,
        dataRef.current.customParentCategories
      );
      const splitNoteClean = entry.note.trim();
      const splitEditChangedCat = Boolean(
        splitPrevExp &&
          (splitPrevExp.category !== splitResolvedPair.category ||
            (splitPrevExp.subCategory || 'general') !==
              splitResolvedPair.subCategory)
      );
      if (splitNoteClean && splitResolvedPair.category) {
        learnFromExpense(
          splitNoteClean,
          splitResolvedPair.category,
          splitResolvedPair.subCategory || 'general',
          options?.learnWeight ?? (splitEditChangedCat ? 3 : 1)
        );
      }
      notify(
        spellingFixNotice ||
          (editId
            ? isEn
              ? 'Split payment expense updated'
              : 'ভাগ করা পেমেন্টের খরচ আপডেট হয়েছে'
            : isEn
              ? 'Split payment expense saved'
              : 'ভাগ করা পেমেন্টের খরচ সংরক্ষিত হয়েছে')
      );
      return;
    }

    // Store credit purchase ("বাকিতে ক্রয়"): creates ONE DebtTransaction under that store.
    // Supports full credit (no immediate payment) or immediate/partial payment from an account.
    if (entry.account === 'credit') {
      const roundedAmount = Math.round(entry.amount * 100) / 100;
      const cleanDue = options?.dueDate?.trim() || undefined;
      const immediateAcc = options?.creditPaymentAccount;
      const rawImmediate = options?.creditImmediatePaidAmount ?? 0;
      const immediatePaid =
        immediateAcc && Number.isFinite(rawImmediate) && rawImmediate > 0
          ? Math.min(roundedAmount, Math.round(rawImmediate * 100) / 100)
          : 0;

      updateData((prev) => {
        const now = Date.now();
        const { friendId, nextFriends } = resolveOrCreateFriend(prev.friends, {
          friendId: options?.storeId,
          friendName: options?.storeName,
          partyType: 'store',
        });

        const pair = resolveTwoLevelCategory(
          entry.category,
          entry.subCategory,
          prev.customCategories,
          prev.customParentCategories
        );

        const baseStoreTx: DebtTransaction = {
          id: generateId(),
          friendId,
          type: 'took',
          creditKind: 'store_credit',
          amount: roundedAmount,
          expensePortion: roundedAmount,
          extraCashAmount: 0,
          account: immediateAcc || prev.settings.lastUsedAccount || 'cash',
          date: entry.date,
          dueDate: cleanDue,
          note: entry.note.trim(),
          createdAt: now,
          isLoanExpense: true,
          expenseCategory: pair.category,
          expenseSubCategory: pair.subCategory,
          settlements:
            immediateAcc && immediatePaid > 0
              ? [
                  {
                    id: generateId(),
                    amount: immediatePaid,
                    account: immediateAcc,
                    date: entry.date,
                    createdAt: now,
                  },
                ]
              : [],
        };

        const oldExp = editId ? prev.expenses.find((e) => e.id === editId) : undefined;
        const oldSplitDebtIds = new Set(
          (oldExp?.paymentSplit || [])
            .map((p) => p.debtTxId)
            .filter((v): v is string => Boolean(v))
        );
        const cleanedExpenses = editId
          ? prev.expenses.filter((e) => e.id !== editId)
          : prev.expenses;

        const { updatedTx: finalStoreTx, nextExpenses } =
          immediateAcc && immediatePaid > 0
            ? reconcileLoanExpenseTxAndSettlements(
                baseStoreTx,
                nextFriends,
                cleanedExpenses
              )
            : { updatedTx: baseStoreTx, nextExpenses: cleanedExpenses };

        const nextLoans = editId
          ? (prev.loans || []).filter((l) => l.linkedExpenseId !== editId)
          : prev.loans || [];
        const nextDebtTxs = [
          ...prev.debtTransactions.filter((t) => !oldSplitDebtIds.has(t.id)),
          finalStoreTx,
        ];
        const nextUpcoming = editId
          ? prev.upcoming.map((u) => {
              const isMatch =
                (oldExp?.linkedUpcomingId && u.id === oldExp.linkedUpcomingId) ||
                u.convertedExpenseId === editId ||
                Boolean(u.linkedExpenseIds?.includes(editId));
              if (!isMatch) return u;
              if (isUpcomingLinkedFromExisting(u)) {
                return recomputeUpcomingFromExpenses(
                  u,
                  nextExpenses,
                  nextDebtTxs,
                  prev.settings.lastUsedAccount || 'cash'
                );
              }
              return { ...u, convertedExpenseId: undefined, convertedDebtTxId: finalStoreTx.id };
            })
          : prev.upcoming;
        const nextEstimated = editId
          ? (prev.estimatedExpenses || []).map((est) => {
              const isMatch =
                est.id === oldExp?.linkedEstimatedId ||
                est.linkedExpenseId === editId ||
                Boolean(est.linkedEstimatedIds?.includes(editId));
              if (!isMatch) return est;
              if (isEstimatedLinkedFromExisting(est)) {
                return recomputeEstimatedFromExpenses(est, nextExpenses, nextDebtTxs);
              }
              return resetEstimatedToPending(est);
            })
          : prev.estimatedExpenses || [];

        return {
          ...prev,
          friends: nextFriends,
          debtTransactions: nextDebtTxs,
          expenses: nextExpenses,
          loans: nextLoans,
          upcoming: nextUpcoming,
          estimatedExpenses: nextEstimated,
          settings: {
            ...prev.settings,
            lastUsedAccount:
              immediateAcc && isCashAccount(immediateAcc)
                ? immediateAcc
                : prev.settings.lastUsedAccount,
            onboardingDismissed: true,
          },
        };
      });
      notify(
        immediatePaid > 0
          ? immediatePaid < roundedAmount
            ? isEn
              ? 'Immediate payment recorded & remainder saved as store credit'
              : 'আংশিক পরিশোধ হয়েছে এবং বাকিটা “বাকিতে ক্রয়” হিসেবে সংরক্ষিত হয়েছে'
            : isEn
              ? 'Full purchase paid & recorded'
              : 'সম্পূর্ণ টাকা পরিশোধসহ ক্রয় সংরক্ষিত হয়েছে'
          : isEn
            ? 'Saved as store credit under Debts'
            : '“বাকিতে ক্রয়” দেনা-পাওনায় সংরক্ষিত হয়েছে'
      );
      return;
    }
    // Loan-funded expense: does NOT create a normal ExpenseEntry.
    // Creates an 'I took' DebtTransaction tagged 'খরচের জন্য ধার' with expensePortion & extraCashAmount.
    if (entry.account === 'loan') {
      const roundedExpense = Math.round(entry.amount * 100) / 100;
      const roundedLoan = Math.max(
        roundedExpense,
        Math.round((options?.loanAmount ?? roundedExpense) * 100) / 100
      );
      const extraCash = Math.max(0, Math.round((roundedLoan - roundedExpense) * 100) / 100);

      updateData((prev) => {
        const now = Date.now();
        const { friendId, nextFriends } = resolveOrCreateFriend(prev.friends, options);
        const extraAcc: CashOrReserveAccountId | undefined =
          extraCash > 0
            ? options?.extraCashAccount || prev.settings.lastUsedAccount || 'cash'
            : undefined;

        const pair = resolveTwoLevelCategory(
          entry.category,
          entry.subCategory,
          prev.customCategories,
          prev.customParentCategories
        );

        const newDebtTx: DebtTransaction = {
          id: generateId(),
          friendId,
          type: 'took',
          creditKind: 'person_loan',
          amount: roundedLoan,
          expensePortion: roundedExpense,
          extraCashAmount: extraCash,
          extraCashAccount: extraAcc,
          account: extraAcc || prev.settings.lastUsedAccount || 'cash',
          date: entry.date,
          dueDate: options?.dueDate?.trim() || undefined,
          note: entry.note.trim(),
          createdAt: now,
          isLoanExpense: true,
          expenseCategory: pair.category,
          expenseSubCategory: pair.subCategory,
          settlements: [],
        };

        // If user edited an existing expense and switched its payment source to Loan, remove the old expense entry and any old auto-loan or split-debt links
        const oldExp = editId ? prev.expenses.find((e) => e.id === editId) : undefined;
        const oldSplitDebtIds = new Set(
          (oldExp?.paymentSplit || [])
            .map((p) => p.debtTxId)
            .filter((v): v is string => Boolean(v))
        );
        const nextExpenses = editId
          ? prev.expenses.filter((e) => e.id !== editId)
          : prev.expenses;
        const nextLoans = editId
          ? (prev.loans || []).filter((l) => l.linkedExpenseId !== editId)
          : prev.loans || [];
        const nextDebtTxs = [
          ...prev.debtTransactions.filter((t) => !oldSplitDebtIds.has(t.id)),
          newDebtTx,
        ];
        const nextUpcoming = editId
          ? prev.upcoming.map((u) => {
              const isMatch =
                (oldExp?.linkedUpcomingId && u.id === oldExp.linkedUpcomingId) ||
                u.convertedExpenseId === editId ||
                Boolean(u.linkedExpenseIds?.includes(editId));
              if (!isMatch) return u;
              if (isUpcomingLinkedFromExisting(u)) {
                return recomputeUpcomingFromExpenses(
                  u,
                  nextExpenses,
                  nextDebtTxs,
                  prev.settings.lastUsedAccount || 'cash'
                );
              }
              return { ...u, convertedExpenseId: undefined, convertedDebtTxId: newDebtTx.id };
            })
          : prev.upcoming;
        const nextEstimated = editId
          ? (prev.estimatedExpenses || []).map((est) => {
              const isMatch =
                est.id === oldExp?.linkedEstimatedId ||
                est.linkedExpenseId === editId ||
                Boolean(est.linkedEstimatedIds?.includes(editId));
              if (!isMatch) return est;
              if (isEstimatedLinkedFromExisting(est)) {
                return recomputeEstimatedFromExpenses(est, nextExpenses, nextDebtTxs);
              }
              return resetEstimatedToPending(est);
            })
          : prev.estimatedExpenses || [];

        return {
          ...prev,
          friends: nextFriends,
          debtTransactions: nextDebtTxs,
          expenses: nextExpenses,
          loans: nextLoans,
          upcoming: nextUpcoming,
          estimatedExpenses: nextEstimated,
          settings: {
            ...prev.settings,
            onboardingDismissed: true,
          },
        };
      });
      notify(
        extraCash > 0
          ? isEn
            ? 'Saved as loan expense & extra cash added to account'
            : 'ঋণে করা খরচ সংরক্ষিত এবং অতিরিক্ত নগদ অ্যাকাউন্টে যোগ হয়েছে'
          : isEn
            ? 'Saved as borrowed expense'
            : '“ঋণে করা খরচ” হিসেবে সংরক্ষিত হয়েছে'
      );
      return;
    }

    const prevExpForLearn = editId
      ? dataRef.current.expenses.find((e) => e.id === editId)
      : undefined;
    const resolvedPairForLearn = resolveTwoLevelCategory(
      entry.category,
      entry.subCategory,
      dataRef.current.customCategories,
      dataRef.current.customParentCategories
    );
    const cleanNoteForLearn = entry.note.trim();
    const isDebtLinkedForLearn = Boolean(
      prevExpForLearn?.linkedDebtTxId ||
        prevExpForLearn?.linkedDebtSettlementId ||
        prevExpForLearn?.isStoreCreditPayment
    );
    const editChangedCatForLearn = Boolean(
      prevExpForLearn &&
        (prevExpForLearn.category !== resolvedPairForLearn.category ||
          (prevExpForLearn.subCategory || 'general') !==
            resolvedPairForLearn.subCategory)
    );

    updateData((prev) => {
      const now = Date.now();
      const expId = editId || generateId();
      const cashAccount = entry.account as CashOrReserveAccountId;
      const existingExp = editId ? prev.expenses.find((e) => e.id === editId) : undefined;
      const oldSplitDebtIds = new Set(
        (existingExp?.paymentSplit || [])
          .map((p) => p.debtTxId)
          .filter((v): v is string => Boolean(v))
      );
      let nextLoans = [...(prev.loans || [])];
      let nextRepayments = [...(prev.loanRepayments || [])];
      let nextDebtTxs =
        oldSplitDebtIds.size > 0
          ? prev.debtTransactions.filter((t) => !oldSplitDebtIds.has(t.id))
          : [...prev.debtTransactions];
      let nextUpcoming = [...prev.upcoming];
      let nextEstimated = [...(prev.estimatedExpenses || [])];
      const resolvedPair = resolveTwoLevelCategory(
        entry.category,
        entry.subCategory,
        prev.customCategories,
        prev.customParentCategories
      );
      const cleanEntryNote = entry.note.trim();
      let nextExpenses = editId
        ? prev.expenses.map((e) =>
            e.id === editId
              ? {
                  ...entry,
                  category: resolvedPair.category,
                  subCategory: resolvedPair.subCategory,
                  note: cleanEntryNote,
                  account: cashAccount,
                  paymentSplit: undefined,
                  id: expId,
                  createdAt: existingExp ? existingExp.createdAt : now,
                  linkedDebtTxId: existingExp?.linkedDebtTxId,
                  linkedDebtSettlementId: existingExp?.linkedDebtSettlementId,
                  linkedBatchId: existingExp?.linkedBatchId,
                  isStoreCreditPayment: existingExp?.isStoreCreditPayment,
                  linkedLoanRepaymentId: existingExp?.linkedLoanRepaymentId,
                  linkedLoanId: existingExp?.linkedLoanRepaymentId
                    ? existingExp.linkedLoanId
                    : undefined,
                  linkedUpcomingId: existingExp?.linkedUpcomingId,
                  linkedEstimatedId: existingExp?.linkedEstimatedId,
                  linkedBazarTripId: existingExp?.linkedBazarTripId,
                  isBazarWriteoff: existingExp?.isBazarWriteoff,
                }
              : e
          )
        : [
            ...prev.expenses,
            {
              ...entry,
              paymentSplit: undefined,
              category: resolvedPair.category,
              subCategory: resolvedPair.subCategory,
              note: cleanEntryNote,
              account: cashAccount,
              id: expId,
              createdAt: now,
            },
          ];
      if (editId) {
        nextUpcoming = nextUpcoming.map((u) => {
          const isMatch =
            (existingExp?.linkedUpcomingId && u.id === existingExp.linkedUpcomingId) ||
            u.convertedExpenseId === editId ||
            Boolean(u.linkedExpenseIds?.includes(editId));
          if (!isMatch) return u;
          if (isUpcomingLinkedFromExisting(u)) {
            return recomputeUpcomingFromExpenses(
              u,
              nextExpenses,
              nextDebtTxs,
              prev.settings.lastUsedAccount || 'cash'
            );
          }
          return {
            ...u,
            paidAmount: entry.amount,
            paidDate: entry.date,
            paidAccount: cashAccount,
            category: resolvedPair.category,
            subCategory: resolvedPair.subCategory,
          };
        });
        nextEstimated = nextEstimated.map((est) => {
          const isMatch =
            (existingExp?.linkedEstimatedId && est.id === existingExp.linkedEstimatedId) ||
            est.linkedExpenseId === editId ||
            Boolean(est.linkedEstimatedIds?.includes(editId));
          if (!isMatch) return est;
          if (isEstimatedLinkedFromExisting(est)) {
            return recomputeEstimatedFromExpenses(est, nextExpenses, nextDebtTxs);
          }
          return {
            ...est,
            actualAmount: entry.amount,
            paidDate: entry.date,
            paidAccount: cashAccount,
            category: resolvedPair.category,
            subCategory: resolvedPair.subCategory,
          };
        });
      }
      let linkedLoanId = existingExp?.linkedLoanId;

      if (editId) {
        const autoCreatedLoan = nextLoans.find((l) => l.linkedExpenseId === editId);
        if (autoCreatedLoan) {
          nextLoans = nextLoans.filter((l) => l.id !== autoCreatedLoan.id);
          nextRepayments = nextRepayments.filter((r) => r.loanId !== autoCreatedLoan.id);
        }
        if (!existingExp?.linkedLoanRepaymentId) {
          linkedLoanId = undefined;
        }
      }

      // Sync if editing a linked loan repayment expense
      if (editId && existingExp?.linkedLoanRepaymentId) {
        nextRepayments = nextRepayments.map((r) =>
          r.id === existingExp.linkedLoanRepaymentId
            ? {
                ...r,
                amount: entry.amount,
                fromAccount: cashAccount,
                date: entry.date,
              }
            : r
        );
      }

      // Sync if editing a linked debt settlement expense
      if (editId && existingExp?.linkedDebtSettlementId && existingExp.linkedDebtTxId) {
        const settleId = existingExp.linkedDebtSettlementId;
        const targetTx = nextDebtTxs.find((t) => t.id === existingExp.linkedDebtTxId);
        if (targetTx) {
          const oldSt = (targetTx.settlements || []).find((st) => st.id === settleId);
          const deltaExp = Math.round((entry.amount - existingExp.amount) * 100) / 100;
          const updatedSettlements = (targetTx.settlements || []).map((st) => {
            if (st.id !== settleId) return st;
            const nextStAmount = Math.max(
              0.01,
              Math.min(targetTx.amount, Math.round((st.amount + deltaExp) * 100) / 100)
            );
            return {
              ...st,
              amount: nextStAmount,
              account: cashAccount,
              date: entry.date,
            };
          });
          const nextExpPortion =
            oldSt && (oldSt.extraCashPortionPaid || 0) > 0 && deltaExp !== 0
              ? Math.max(
                  0,
                  Math.min(
                    targetTx.amount,
                    Math.round((getDebtTxExpensePortion(targetTx) + deltaExp) * 100) / 100
                  )
                )
              : targetTx.expensePortion;
          const { updatedTx, nextExpenses: reconciledExp } =
            reconcileLoanExpenseTxAndSettlements(
              {
                ...targetTx,
                expensePortion: nextExpPortion,
                settlements: updatedSettlements,
              },
              prev.friends,
              nextExpenses
            );
          nextDebtTxs = nextDebtTxs.map((t) => (t.id === targetTx.id ? updatedTx : t));
          nextExpenses = reconciledExp;
          const extraExpIds = new Set<string>([expId]);
          for (const st of targetTx.settlements || []) {
            if (st.linkedExpenseId) extraExpIds.add(st.linkedExpenseId);
          }
          const synced = syncLinkedPlansForIds(
            nextEstimated,
            nextUpcoming,
            nextExpenses,
            nextDebtTxs,
            prev.settings.lastUsedAccount || 'cash',
            extraExpIds,
            new Set([targetTx.id])
          );
          nextEstimated = synced.nextEstimated;
          nextUpcoming = synced.nextUpcoming;
        }
      } else if (editId && existingExp?.linkedDebtTxId) {
        nextDebtTxs = nextDebtTxs.map((t) =>
          t.id === existingExp.linkedDebtTxId
            ? {
                ...t,
                amount: entry.amount,
                account: cashAccount,
                date: entry.date,
              }
            : t
        );
      }

      if (editId && linkedLoanId && existingExp?.linkedLoanRepaymentId) {
        nextExpenses = nextExpenses.map((e) =>
          e.id === expId ? { ...e, linkedLoanId } : e
        );
      }

      let nextTemplates = prev.expenseTemplates || [];
      if (
        !editId &&
        options?.saveAsTemplate &&
        isCashAccount(entry.account)
      ) {
        const disp = getTwoLevelCategoryDisplay(
          resolvedPair.category,
          resolvedPair.subCategory,
          lang,
          prev.customCategories,
          prev.customParentCategories,
          prev.categoryOverrides
        );
        const tplName = cleanEntryNote || disp.primaryLabel;
        nextTemplates = [
          ...nextTemplates,
          {
            id: generateId(),
            name: tplName,
            amount: entry.amount,
            category: resolvedPair.category,
            subCategory: resolvedPair.subCategory,
            note: cleanEntryNote || undefined,
            account: entry.account,
            createdAt: now,
          },
        ];
      }

      return {
        ...prev,
        loans: nextLoans,
        loanRepayments: nextRepayments,
        expenses: nextExpenses,
        debtTransactions: nextDebtTxs,
        upcoming: nextUpcoming,
        estimatedExpenses: nextEstimated,
        expenseTemplates: nextTemplates,
        settings: {
          ...prev.settings,
          lastUsedAccount: isCashAccount(cashAccount)
            ? cashAccount
            : prev.settings.lastUsedAccount,
          onboardingDismissed: true,
        },
      };
    });
    if (
      cleanNoteForLearn &&
      resolvedPairForLearn.category &&
      !isDebtLinkedForLearn
    ) {
      learnFromExpense(
        cleanNoteForLearn,
        resolvedPairForLearn.category,
        resolvedPairForLearn.subCategory || 'general',
        options?.learnWeight ?? (editChangedCatForLearn ? 3 : 1)
      );
    }
    notify(
      spellingFixNotice ||
        (editId
          ? isEn
            ? 'Expense updated'
            : 'খরচ আপডেট হয়েছে'
          : isEn
            ? 'Expense added'
            : 'খরচ যোগ হয়েছে')
    );
  };

  const handleDeleteExpense = (id: string) => {
    const deletedExpNow = dataRef.current.expenses.find((e) => e.id === id);
    if (!deletedExpNow) return;

    const performDelete = () => {
      const cur = dataRef.current;
      const targetExp = cur.expenses.find((e) => e.id === id);
      if (!targetExp) return;

      const linkedTxId = targetExp.linkedDebtTxId;
      const linkedSettlementId = targetExp.linkedDebtSettlementId;
      const linkedRepayId = targetExp.linkedLoanRepaymentId;
      const linkedUpcomingId = targetExp.linkedUpcomingId;
      const linkedEstimatedId = targetExp.linkedEstimatedId;

      const dispBn = getTwoLevelCategoryDisplay(
        targetExp.category,
        targetExp.subCategory,
        'bn',
        cur.customCategories,
        cur.customParentCategories,
        cur.categoryOverrides
      );
      const dispEn = getTwoLevelCategoryDisplay(
        targetExp.category,
        targetExp.subCategory,
        'en',
        cur.customCategories,
        cur.customParentCategories,
        cur.categoryOverrides
      );
      const emoji =
        getTwoLevelCategoryEmoji(
          targetExp.category,
          targetExp.subCategory,
          cur.customCategories,
          cur.customParentCategories,
          cur.categoryOverrides
        ) || '💸';
      const noteClean = targetExp.note?.trim();
      const labelBn = noteClean ? `খরচ: ${noteClean}` : `খরচ: ${dispBn.primaryLabel}`;
      const labelEn = noteClean ? `Expense: ${noteClean}` : `Expense: ${dispEn.primaryLabel}`;
      const partyOrSubject = noteClean
        ? isEn
          ? dispEn.primaryLabel
          : dispBn.primaryLabel
        : getAccountLabel(targetExp.account, lang);

      let removedExpenses: ExpenseEntry[] = [targetExp];
      let removedDebtTxs: DebtTransaction[] = [];
      let removedLoans: LoanEntry[] = [];
      let removedRepayments: LoanRepayment[] = [];
      let modifiedBeforeDebt: DebtTransaction[] | undefined;

      // Determine whether this expense is part of a split-payment batch or plain debt splitGroupId
      const targetBatchId = linkedSettlementId ? targetExp.linkedBatchId : undefined;
      const batchMembers = targetBatchId
        ? cur.debtTransactions.flatMap((tx) =>
            (tx.settlements || [])
              .filter((s) => s.batchId === targetBatchId)
              .map((s) => ({ tx, s }))
          )
        : [];
      const isAtomicSplitBatch =
        Boolean(targetBatchId) &&
        (new Set(batchMembers.map((m) => m.s.account)).size >= 2 ||
          batchMembers.some(
            (m) => batchMembers.filter((o) => o.tx.id === m.tx.id).length >= 2
          ));

      if (isAtomicSplitBatch && targetBatchId) {
        const affectedTxIds = new Set(batchMembers.map((m) => m.tx.id));
        modifiedBeforeDebt = cur.debtTransactions.filter((tx) => affectedTxIds.has(tx.id));
        const batchExpIds = new Set(
          batchMembers
            .map((m) => m.s.linkedExpenseId)
            .filter((v): v is string => Boolean(v))
        );
        batchExpIds.add(id);
        let workingExp = cur.expenses.filter(
          (e) => !batchExpIds.has(e.id) && e.linkedBatchId !== targetBatchId
        );
        for (const tx of modifiedBeforeDebt) {
          const remainingSettlements = (tx.settlements || []).filter(
            (st) => st.batchId !== targetBatchId
          );
          const { nextExpenses: reconciledExp } = reconcileLoanExpenseTxAndSettlements(
            { ...tx, settlements: remainingSettlements },
            cur.friends,
            workingExp
          );
          workingExp = reconciledExp;
        }
        const keptIds = new Set(workingExp.map((e) => e.id));
        removedExpenses = cur.expenses.filter((e) => !keptIds.has(e.id));
      } else if (linkedSettlementId && linkedTxId) {
        const targetTx = cur.debtTransactions.find((tx) => tx.id === linkedTxId);
        if (targetTx) {
          modifiedBeforeDebt = [targetTx];
          const remainingSettlements = (targetTx.settlements || []).filter(
            (st) => st.id !== linkedSettlementId && st.linkedExpenseId !== id
          );
          const { nextExpenses: reconciledExp } = reconcileLoanExpenseTxAndSettlements(
            { ...targetTx, settlements: remainingSettlements },
            cur.friends,
            cur.expenses.filter((e) => e.id !== id)
          );
          const keptIds = new Set(reconciledExp.map((e) => e.id));
          removedExpenses = cur.expenses.filter((e) => !keptIds.has(e.id));
        }
      } else if (targetExp.isBazarWriteoff && linkedTxId) {
        const targetTx = cur.debtTransactions.find((tx) => tx.id === linkedTxId);
        if (targetTx) {
          modifiedBeforeDebt = [targetTx];
        }
      } else {
        const directDebtTx = cur.debtTransactions.find(
          (t) => t.id === linkedTxId || t.linkedExpenseId === id
        );
        const splitDebtGroup =
          directDebtTx?.splitGroupId
            ? cur.debtTransactions.filter(
                (t) => t.splitGroupId === directDebtTx.splitGroupId
              )
            : [];

        if (splitDebtGroup.length >= 2) {
          const groupTxIds = new Set(splitDebtGroup.map((t) => t.id));
          const groupExpIds = new Set(
            splitDebtGroup
              .map((t) => t.linkedExpenseId)
              .filter((v): v is string => Boolean(v))
          );
          removedDebtTxs = splitDebtGroup;
          removedExpenses = cur.expenses.filter(
            (e) =>
              e.id === id ||
              groupExpIds.has(e.id) ||
              (e.linkedDebtTxId && groupTxIds.has(e.linkedDebtTxId))
          );
        } else {
          const autoLoans = (cur.loans || []).filter((l) => l.linkedExpenseId === id);
          const autoLoanIds = new Set(autoLoans.map((l) => l.id));
          const splitDebtIds = new Set(
            (targetExp.paymentSplit || [])
              .map((p) => p.debtTxId)
              .filter((v): v is string => Boolean(v))
          );
          removedLoans = autoLoans;
          removedDebtTxs = cur.debtTransactions.filter(
            (t) =>
              t.id === linkedTxId ||
              splitDebtIds.has(t.id) ||
              t.linkedExpenseId === id ||
              t.linkedSplitExpenseId === id
          );
          removedRepayments = (cur.loanRepayments || []).filter(
            (r) =>
              r.id === linkedRepayId ||
              r.linkedExpenseId === id ||
              autoLoanIds.has(r.loanId)
          );
        }
      }

      const trashAmount = roundMoney(removedExpenses.reduce((s, e) => s + e.amount, 0));
      const allRemovedExpIds = new Set(removedExpenses.map((e) => e.id));
      allRemovedExpIds.add(id);
      const allRemovedDebtIds = new Set(removedDebtTxs.map((t) => t.id));
      const affectedUpcoming = cur.upcoming.filter(
        (u) =>
          u.id === linkedUpcomingId ||
          (u.convertedExpenseId && allRemovedExpIds.has(u.convertedExpenseId)) ||
          (u.convertedDebtTxId && allRemovedDebtIds.has(u.convertedDebtTxId)) ||
          Boolean(u.linkedExpenseIds?.some((eid) => allRemovedExpIds.has(eid))) ||
          Boolean(u.linkedDebtTxIds?.some((did) => allRemovedDebtIds.has(did))) ||
          removedExpenses.some((e) => e.linkedUpcomingId === u.id) ||
          removedDebtTxs.some((t) => t.linkedUpcomingId === u.id)
      );
      const affectedEstimated = (cur.estimatedExpenses || []).filter(
        (est) =>
          est.id === linkedEstimatedId ||
          (est.linkedExpenseId && allRemovedExpIds.has(est.linkedExpenseId)) ||
          Boolean(est.linkedEstimatedIds?.some((eid) => allRemovedExpIds.has(eid))) ||
          Boolean(est.linkedDebtTxIds?.some((did) => allRemovedDebtIds.has(did))) ||
          removedExpenses.some((e) => e.linkedEstimatedId === est.id) ||
          removedDebtTxs.some((t) => t.linkedEstimatedId === est.id)
      );

      moveToTrash(
        'expense',
        labelBn,
        labelEn,
        {
          emoji,
          amount: trashAmount,
          partyOrSubject,
          expenses: removedExpenses,
          debtTransactions: removedDebtTxs,
          loans: removedLoans,
          loanRepayments: removedRepayments,
          modifiedBefore:
            modifiedBeforeDebt || affectedUpcoming.length > 0 || affectedEstimated.length > 0
              ? {
                  ...(modifiedBeforeDebt ? { debtTransactions: modifiedBeforeDebt } : {}),
                  ...(affectedUpcoming.length > 0 ? { upcoming: affectedUpcoming } : {}),
                  ...(affectedEstimated.length > 0
                    ? { estimatedExpenses: affectedEstimated }
                    : {}),
                }
              : undefined,
        },
        (filtered) => {
          let nextExpenses = filtered.expenses;
          let nextDebtTxs = filtered.debtTransactions;

          if (isAtomicSplitBatch && targetBatchId) {
            nextExpenses = nextExpenses.filter((e) => e.linkedBatchId !== targetBatchId);
            nextDebtTxs = filtered.debtTransactions.map((tx) => {
              const hasBatch = (tx.settlements || []).some(
                (st) => st.batchId === targetBatchId
              );
              if (!hasBatch) return tx;
              const remainingSettlements = (tx.settlements || []).filter(
                (st) => st.batchId !== targetBatchId
              );
              const { updatedTx, nextExpenses: reconciledExp } =
                reconcileLoanExpenseTxAndSettlements(
                  { ...tx, settlements: remainingSettlements },
                  filtered.friends,
                  nextExpenses
                );
              nextExpenses = reconciledExp;
              return updatedTx;
            });
          } else if (linkedSettlementId && linkedTxId) {
            const targetTx = filtered.debtTransactions.find((tx) => tx.id === linkedTxId);
            if (targetTx) {
              const remainingSettlements = (targetTx.settlements || []).filter(
                (st) => st.id !== linkedSettlementId && st.linkedExpenseId !== id
              );
              const { updatedTx, nextExpenses: reconciledExp } =
                reconcileLoanExpenseTxAndSettlements(
                  { ...targetTx, settlements: remainingSettlements },
                  filtered.friends,
                  nextExpenses
                );
              nextDebtTxs = filtered.debtTransactions.map((tx) =>
                tx.id === linkedTxId ? updatedTx : tx
              );
              nextExpenses = reconciledExp;
            }
          } else if (targetExp.isBazarWriteoff && linkedTxId) {
            const targetTx = filtered.debtTransactions.find((tx) => tx.id === linkedTxId);
            if (targetTx) {
              const nextResolutions = (targetTx.bazarResolutions || []).filter(
                (r) => !(r.kind === 'writeoff' && r.linkedExpenseId === id)
              );
              nextDebtTxs = filtered.debtTransactions.map((tx) =>
                tx.id === linkedTxId ? { ...tx, bazarResolutions: nextResolutions } : tx
              );
            }
          }

          const { nextEstimated, nextUpcoming } = syncLinkedPlansForIds(
            filtered.estimatedExpenses || [],
            filtered.upcoming,
            nextExpenses,
            nextDebtTxs,
            filtered.settings.lastUsedAccount || 'cash',
            allRemovedExpIds,
            allRemovedDebtIds
          );

          return {
            ...filtered,
            expenses: nextExpenses,
            debtTransactions: nextDebtTxs,
            upcoming: nextUpcoming,
            estimatedExpenses: nextEstimated,
          };
        }
      );
    };

    checkClosedMonthWarning(
      deletedExpNow.date,
      isEn ? 'delete this expense' : 'খরচটি মুছে ফেলতে',
      performDelete
    );
  };


  const handleSaveUpcoming = (
    item: Omit<UpcomingItem, 'id' | 'createdAt' | 'completed'>,
    editId?: string,
    paidUpdates?: {
      paidAmount?: number;
      paidDate?: string;
      paidAccount?: CashOrReserveAccountId;
    }
  ) => {
    updateData((prev) => {
      const now = Date.now();
      const existing = editId ? prev.upcoming.find((u) => u.id === editId) : undefined;
      const pair = resolveTwoLevelCategory(
        item.category,
        item.subCategory,
        prev.customCategories,
        prev.customParentCategories
      );
      const nextTemplates = [...prev.recurringTemplates];
      if (item.isMonthlyRecurring) {
        const exists = nextTemplates.some(
          (t) => t.name.trim().toLowerCase() === item.name.trim().toLowerCase()
        );
        if (!exists) {
          nextTemplates.push({
            id: generateId(),
            name: item.name,
            amount: item.amount,
            dayOfMonth: Number(item.expectedDate.slice(8, 10)) || 1,
            category: pair.category,
            subCategory: pair.subCategory,
          });
        }
      }

      if (editId && existing) {
        const wasExistingLinked = isUpcomingLinkedFromExisting(existing);
        const updatedPaidAmt =
          existing.completed && paidUpdates?.paidAmount !== undefined
            ? Math.round(paidUpdates.paidAmount * 100) / 100
            : existing.paidAmount;
        const updatedPaidDate =
          existing.completed && paidUpdates?.paidDate
            ? paidUpdates.paidDate
            : existing.paidDate;
        const updatedPaidAcc =
          existing.completed && paidUpdates?.paidAccount
            ? paidUpdates.paidAccount
            : existing.paidAccount;

        const updatedItem: UpcomingItem = {
          ...existing,
          ...item,
          category: pair.category,
          subCategory: pair.subCategory,
          id: editId,
          completed: existing.completed,
          createdAt: existing.createdAt,
          paidAmount: wasExistingLinked ? existing.paidAmount : updatedPaidAmt,
          paidDate: wasExistingLinked ? existing.paidDate : updatedPaidDate,
          paidAccount: wasExistingLinked ? existing.paidAccount : updatedPaidAcc,
        };

        const noteText = updatedItem.note?.trim()
          ? `${updatedItem.name} (${updatedItem.note.trim()})`
          : updatedItem.name;

        const nextExpenses =
          existing.completed && !wasExistingLinked
            ? prev.expenses.map((e) =>
                e.id === existing.convertedExpenseId || e.linkedUpcomingId === editId
                  ? {
                      ...e,
                      amount: updatedPaidAmt ?? updatedItem.amount,
                      category: updatedItem.category,
                      subCategory: updatedItem.subCategory,
                      account: updatedPaidAcc || e.account,
                      date: updatedPaidDate || e.date,
                      note: noteText,
                    }
                  : e
              )
            : prev.expenses;

        return {
          ...prev,
          upcoming: prev.upcoming.map((u) => (u.id === editId ? updatedItem : u)),
          expenses: nextExpenses,
          recurringTemplates: nextTemplates,
        };
      }

      const newItem: UpcomingItem = {
        ...item,
        category: pair.category,
        subCategory: pair.subCategory,
        id: generateId(),
        completed: false,
        createdAt: now,
      };
      return {
        ...prev,
        upcoming: [...prev.upcoming, newItem],
        recurringTemplates: nextTemplates,
        settings: { ...prev.settings, onboardingDismissed: true },
      };
    });
    notify(
      editId
        ? isEn
          ? 'Upcoming expense updated'
          : 'আপকামিং খরচ আপডেট হয়েছে'
        : isEn
          ? 'Upcoming expense added'
          : 'আপকামিং খরচ যোগ হয়েছে'
    );
  };

  const handleToggleUpcomingComplete = (
    id: string,
    params?: {
      mode?: 'new' | 'existing';
      account?: CashOrReserveAccountId;
      amount?: number;
      date?: string;
      linkedExpenseIds?: string[];
      linkedDebtTxIds?: string[];
    }
  ): boolean => {
    const cur = dataRef.current;
    const currentTarget = cur.upcoming.find((u) => u.id === id);
    if (!currentTarget) return false;
    const today = getTodayISO();
    const wasCompleted = currentTarget.completed;

    if (!wasCompleted) {
      if (params?.mode === 'existing') {
        const wantedExpIds = new Set(params.linkedExpenseIds || []);
        const wantedDebtIds = new Set(params.linkedDebtTxIds || []);
        const curExpenseIds = new Set(cur.expenses.map((e) => e.id));
        const curEstimated = cur.estimatedExpenses || [];
        const eligibleSelectedDebts = cur.debtTransactions
          .filter(
            (tx) =>
              wantedDebtIds.has(tx.id) &&
              isDebtTxEligibleForUpcomingLink(
                tx,
                curExpenseIds,
                cur.upcoming,
                curEstimated,
                currentTarget.id,
                cur.expenses
              )
          )
          .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
        const finalDebtIdSet = new Set(eligibleSelectedDebts.map((d) => d.id));
        const eligibleSelectedExpenses = cur.expenses
          .filter(
            (exp) =>
              wantedExpIds.has(exp.id) &&
              isExpenseEligibleForUpcomingLink(exp, currentTarget.id, {
                debtTransactions: cur.debtTransactions,
                estimatedItems: curEstimated,
                upcomingItems: cur.upcoming,
                selectedDebtTxIds: finalDebtIdSet,
              })
          )
          .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

        const linkedCount =
          eligibleSelectedExpenses.length + eligibleSelectedDebts.length;
        if (linkedCount === 0) return false;

        let linkMsg = '';
        updateData((prev) => {
          const target = prev.upcoming.find((u) => u.id === id);
          if (!target || target.completed) return prev;

          const prevExpenseIds = new Set(prev.expenses.map((e) => e.id));
          const prevEstimated = prev.estimatedExpenses || [];
          const selectedDebts = prev.debtTransactions
            .filter(
              (tx) =>
                wantedDebtIds.has(tx.id) &&
                isDebtTxEligibleForUpcomingLink(
                  tx,
                  prevExpenseIds,
                  prev.upcoming,
                  prevEstimated,
                  target.id,
                  prev.expenses
                )
            )
            .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
          const matchedDebtIdSet = new Set(selectedDebts.map((d) => d.id));
          const selectedExpenses = prev.expenses
            .filter(
              (exp) =>
                wantedExpIds.has(exp.id) &&
                isExpenseEligibleForUpcomingLink(exp, target.id, {
                  debtTransactions: prev.debtTransactions,
                  estimatedItems: prevEstimated,
                  upcomingItems: prev.upcoming,
                  selectedDebtTxIds: matchedDebtIdSet,
                })
            )
            .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

          if (selectedExpenses.length + selectedDebts.length === 0) return prev;

          const matchedExpIdSet = new Set(selectedExpenses.map((e) => e.id));
          const linkedExpIds = selectedExpenses.map((e) => e.id);
          const linkedDebtIds = selectedDebts.map((d) => d.id);
          const paidAmt = roundMoney(
            selectedExpenses.reduce((sum, e) => sum + e.amount, 0) +
              selectedDebts.reduce((sum, d) => sum + getDebtTxExpensePortion(d), 0)
          );
          const allDates = [
            ...selectedExpenses.map((e) => e.date),
            ...selectedDebts.map((d) => d.date),
          ].sort((a, b) => a.localeCompare(b));
          const latestDate = allDates[allDates.length - 1] || today;
          const paidAcc = pickLargestExpenseAccount(
            selectedExpenses,
            prev.settings.lastUsedAccount || 'cash'
          );

          const upPair = resolveTwoLevelCategory(
            target.category,
            target.subCategory,
            prev.customCategories,
            prev.customParentCategories
          );

          let nextRecurringId = target.nextRecurringItemId;
          let nextMonthNewItem: UpcomingItem | null = null;
          if (target.isMonthlyRecurring) {
            const nextMonth = getNextMonthKey(target.monthKey);
            const alreadyExists = prev.upcoming.some(
              (u) =>
                u.id === target.nextRecurringItemId ||
                (u.monthKey === nextMonth &&
                  u.name.trim().toLowerCase() === target.name.trim().toLowerCase())
            );
            if (!alreadyExists) {
              const rawDay = Number(target.expectedDate.slice(8, 10)) || 1;
              const maxDay = getDaysInMonth(nextMonth);
              const clampedDay = String(Math.min(maxDay, Math.max(1, rawDay))).padStart(
                2,
                '0'
              );
              nextRecurringId = generateId();
              nextMonthNewItem = {
                id: nextRecurringId,
                name: target.name,
                amount: target.amount,
                expectedDate: `${nextMonth}-${clampedDay}`,
                category: upPair.category,
                subCategory: upPair.subCategory,
                note: target.note || '',
                isMonthlyRecurring: true,
                monthKey: nextMonth,
                completed: false,
                createdAt: Date.now() + 1,
              };
            }
          }

          linkMsg = nextMonthNewItem
            ? isEn
              ? `Linked ${selectedExpenses.length + selectedDebts.length} item(s) to ${target.name} & added for next month`
              : `${target.name}-এর সাথে ${formatDigits(selectedExpenses.length + selectedDebts.length, lang)}টি খরচ যুক্ত হয়েছে এবং পরের মাসের বিল তৈরি হয়েছে`
            : isEn
              ? `Linked ${selectedExpenses.length + selectedDebts.length} item(s) to ${target.name}`
              : `${target.name}-এর সাথে ${formatDigits(selectedExpenses.length + selectedDebts.length, lang)}টি খরচ যুক্ত হয়েছে`;

          const updatedUpcoming = prev.upcoming.map((u) =>
            u.id === id
              ? {
                  ...u,
                  completed: true,
                  paidDate: latestDate,
                  paidAmount: paidAmt,
                  paidAccount: paidAcc,
                  convertedExpenseId: linkedExpIds[0],
                  convertedDebtTxId: undefined,
                  linkedExpenseIds: linkedExpIds.length > 0 ? linkedExpIds : undefined,
                  linkedDebtTxIds: linkedDebtIds.length > 0 ? linkedDebtIds : undefined,
                  completionMode: 'linked' as const,
                  nextRecurringItemId: nextRecurringId,
                }
              : u
          );
          if (nextMonthNewItem) {
            updatedUpcoming.push(nextMonthNewItem);
          }

          return {
            ...prev,
            expenses: prev.expenses.map((exp) =>
              matchedExpIdSet.has(exp.id) ? { ...exp, linkedUpcomingId: target.id } : exp
            ),
            debtTransactions: prev.debtTransactions.map((tx) =>
              matchedDebtIdSet.has(tx.id) ? { ...tx, linkedUpcomingId: target.id } : tx
            ),
            upcoming: updatedUpcoming,
          };
        });

        notify(
          linkMsg ||
            (isEn
              ? `Linked ${linkedCount} item(s) to ${currentTarget.name}`
              : `${currentTarget.name}-এর সাথে ${formatDigits(linkedCount, lang)}টি খরচ যুক্ত হয়েছে`),
          () => handleToggleUpcomingComplete(id)
        );
        return true;
      }

      const checkAmt = roundMoney(params?.amount ?? currentTarget.amount);
      const checkDate = params?.date || today;
      if (!Number.isFinite(checkAmt) || checkAmt <= 0 || !checkDate) return false;

      let msg = '';
      let changed = false;
      updateData((prev) => {
        const target = prev.upcoming.find((u) => u.id === id);
        if (!target || target.completed) return prev;
        changed = true;

        const usedAcc: CashOrReserveAccountId =
          params?.account || prev.settings.lastUsedAccount || 'cash';
        const paidAmt = Math.round((params?.amount ?? target.amount) * 100) / 100;
        const paidDate = params?.date || today;
        const now = Date.now();
        const expenseId = generateId();
        const expenseNote = target.note?.trim()
          ? `${target.name} (${target.note.trim()})`
          : target.name;

        const upPair = resolveTwoLevelCategory(
          target.category,
          target.subCategory,
          prev.customCategories,
          prev.customParentCategories
        );
        const newExpense: ExpenseEntry = {
          id: expenseId,
          amount: paidAmt,
          category: upPair.category,
          subCategory: upPair.subCategory,
          account: usedAcc,
          date: paidDate,
          note: expenseNote,
          createdAt: now,
          linkedUpcomingId: target.id,
        };

        let nextRecurringId = target.nextRecurringItemId;
        let nextMonthNewItem: UpcomingItem | null = null;
        if (target.isMonthlyRecurring) {
          const nextMonth = getNextMonthKey(target.monthKey);
          const alreadyExists = prev.upcoming.some(
            (u) =>
              u.id === target.nextRecurringItemId ||
              (u.monthKey === nextMonth &&
                u.name.trim().toLowerCase() === target.name.trim().toLowerCase())
          );
          if (!alreadyExists) {
            const rawDay = Number(target.expectedDate.slice(8, 10)) || 1;
            const maxDay = getDaysInMonth(nextMonth);
            const clampedDay = String(Math.min(maxDay, Math.max(1, rawDay))).padStart(2, '0');
            nextRecurringId = generateId();
            nextMonthNewItem = {
              id: nextRecurringId,
              name: target.name,
              amount: target.amount,
              expectedDate: `${nextMonth}-${clampedDay}`,
              category: upPair.category,
              subCategory: upPair.subCategory,
              note: target.note || '',
              isMonthlyRecurring: true,
              monthKey: nextMonth,
              completed: false,
              createdAt: now + 1,
            };
          }
        }

        msg = nextMonthNewItem
          ? isEn
            ? `${target.name} marked paid & added for next month`
            : `${target.name} দৈনিক খরচে যুক্ত হয়েছে এবং পরের মাসের আইটেম তৈরি হয়েছে`
          : isEn
            ? `${target.name} added to daily expenses`
            : `${target.name} দৈনিক খরচে যুক্ত হয়েছে`;

        const updatedUpcoming = prev.upcoming.map((u) =>
          u.id === id
            ? {
                ...u,
                completed: true,
                paidDate,
                paidAmount: paidAmt,
                paidAccount: usedAcc,
                convertedExpenseId: expenseId,
                linkedExpenseIds: undefined,
                linkedDebtTxIds: undefined,
                completionMode: 'created' as const,
                nextRecurringItemId: nextRecurringId,
              }
            : u
        );
        if (nextMonthNewItem) {
          updatedUpcoming.push(nextMonthNewItem);
        }

        return {
          ...prev,
          expenses: [...prev.expenses, newExpense],
          upcoming: updatedUpcoming,
          settings: {
            ...prev.settings,
            lastUsedAccount: isCashAccount(usedAcc)
              ? usedAcc
              : prev.settings.lastUsedAccount,
          },
        };
      });
      if (!changed) return false;
      notify(
        msg ||
          (isEn
            ? `${currentTarget.name} added to daily expenses`
            : `${currentTarget.name} দৈনিক খরচে যুক্ত হয়েছে`),
        () => handleToggleUpcomingComplete(id)
      );
      return true;
    }

    // Unticking a completed Fixed Bill (UpcomingItem)
    const mode = getUpcomingCompletionMode(currentTarget);
    const snapshotItem: UpcomingItem = {
      ...currentTarget,
      linkedExpenseIds: currentTarget.linkedExpenseIds
        ? [...currentTarget.linkedExpenseIds]
        : undefined,
      linkedDebtTxIds: currentTarget.linkedDebtTxIds
        ? [...currentTarget.linkedDebtTxIds]
        : undefined,
    };
    const initialLinkedIdsSet = new Set(getUpcomingLinkedExpenseIds(currentTarget));
    const linkedExpenseIdsSnapshot = Array.from(
      new Set([
        ...initialLinkedIdsSet,
        ...cur.expenses.filter((e) => e.linkedUpcomingId === id).map((e) => e.id),
      ])
    );
    const initialLinkedDebtIdsSet = new Set(getUpcomingLinkedDebtIds(currentTarget));
    const linkedDebtIdsSnapshot = Array.from(
      new Set([
        ...initialLinkedDebtIdsSet,
        ...cur.debtTransactions.filter((t) => t.linkedUpcomingId === id).map((t) => t.id),
      ])
    );
    const autoNextSnapshot = currentTarget.nextRecurringItemId
      ? cur.upcoming.find(
          (u) => u.id === currentTarget.nextRecurringItemId && !u.completed
        )
      : undefined;

    let changed = false;
    updateData((prev) => {
      const target = prev.upcoming.find((u) => u.id === id);
      if (!target || !target.completed) return prev;
      changed = true;

      const liveMode = getUpcomingCompletionMode(target);
      const liveLinkedIdsSet = new Set(getUpcomingLinkedExpenseIds(target));
      const liveLinkedDebtIdsSet = new Set(getUpcomingLinkedDebtIds(target));
      const autoNextId = target.nextRecurringItemId;

      if (liveMode === 'linked') {
        // SAFETY GUARD: Fixed Bills completed in 'linked' ("Already recorded") mode are strictly UNLINK-ONLY.
        // We only clear `linkedUpcomingId` on linked ExpenseEntry and DebtTransaction records and reset the bill.
        const nextState: HisabData = {
          ...prev,
          expenses: prev.expenses.map((e) =>
            e.linkedUpcomingId === id || liveLinkedIdsSet.has(e.id)
              ? { ...e, linkedUpcomingId: undefined }
              : e
          ),
          debtTransactions: prev.debtTransactions.map((t) =>
            t.linkedUpcomingId === id || liveLinkedDebtIdsSet.has(t.id)
              ? { ...t, linkedUpcomingId: undefined }
              : t
          ),
          upcoming: prev.upcoming
            .filter((u) => !(autoNextId && u.id === autoNextId && !u.completed))
            .map((u) => (u.id === id ? resetUpcomingToPending(u, true) : u)),
        };
        assertLinkedModeUnchangedInDev('untick', prev, nextState, computeAccountBalances);
        return nextState;
      }

      // SAFETY GUARD: Only delete linked created expense/debt for 'created' mode
      const convId = target.convertedExpenseId;
      const convDebtId = target.convertedDebtTxId;
      return {
        ...prev,
        loans: convId
          ? (prev.loans || []).filter((l) => l.linkedExpenseId !== convId)
          : prev.loans || [],
        expenses: prev.expenses.filter(
          (e) =>
            e.linkedUpcomingId !== id &&
            (!convId || e.id !== convId) &&
            (!convDebtId || e.linkedDebtTxId !== convDebtId)
        ),
        debtTransactions: convDebtId
          ? prev.debtTransactions.filter((t) => t.id !== convDebtId)
          : prev.debtTransactions,
        upcoming: prev.upcoming
          .filter((u) => !(autoNextId && u.id === autoNextId && !u.completed))
          .map((u) => (u.id === id ? resetUpcomingToPending(u, true) : u)),
      };
    });
    if (!changed) return false;

    if (mode === 'linked') {
      const undoUntickLinked = () => {
        const snapExpIdSet = new Set(linkedExpenseIdsSnapshot);
        const snapDebtIdSet = new Set(linkedDebtIdsSnapshot);
        updateData((prev) => {
          if (!prev.upcoming.some((u) => u.id === id)) return prev;
          const prevEst = prev.estimatedExpenses || [];
          const nextExpIds = new Set(prev.expenses.map((e) => e.id));
          const eligibleDebtSet = new Set(
            prev.debtTransactions
              .filter(
                (tx) =>
                  snapDebtIdSet.has(tx.id) &&
                  isDebtTxEligibleForUpcomingLink(
                    tx,
                    nextExpIds,
                    prev.upcoming,
                    prevEst,
                    id,
                    prev.expenses
                  )
              )
              .map((tx) => tx.id)
          );
          const nextExpenses = prev.expenses.map((exp) =>
            snapExpIdSet.has(exp.id) &&
            isExpenseEligibleForUpcomingLink(exp, id, {
              debtTransactions: prev.debtTransactions,
              estimatedItems: prevEst,
              upcomingItems: prev.upcoming,
              selectedDebtTxIds: eligibleDebtSet,
            })
              ? { ...exp, linkedUpcomingId: id }
              : exp
          );
          const nextDebtTxs = prev.debtTransactions.map((tx) =>
            eligibleDebtSet.has(tx.id) ? { ...tx, linkedUpcomingId: id } : tx
          );
          let nextUpcoming = prev.upcoming.map((u) =>
            u.id === id
              ? recomputeUpcomingFromExpenses(
                  snapshotItem,
                  nextExpenses,
                  nextDebtTxs,
                  prev.settings.lastUsedAccount || 'cash'
                )
              : u
          );
          if (
            autoNextSnapshot &&
            !nextUpcoming.some((u) => u.id === autoNextSnapshot.id)
          ) {
            nextUpcoming = [...nextUpcoming, autoNextSnapshot];
          }
          return {
            ...prev,
            expenses: nextExpenses,
            debtTransactions: nextDebtTxs,
            upcoming: nextUpcoming,
          };
        });
        notify(isEn ? 'Re-linked to fixed bill' : 'বিলের সাথে পুনরায় যুক্ত হয়েছে');
      };

      notify(
        isEn
          ? 'Marked as unpaid and expenses unlinked'
          : 'অপরিশোধিত অবস্থায় ফেরানো হয়েছে এবং খরচের সংযোগ খোলা হয়েছে',
        undoUntickLinked
      );
      return true;
    }

    notify(
      isEn
        ? 'Marked as unpaid and balance restored'
        : 'অপরিশোধিত অবস্থায় ফেরানো হয়েছে এবং ব্যালেন্স পুনরুদ্ধার হয়েছে'
    );
    return true;
  };

  const handleSaveLoan = (
    loanData: Omit<LoanEntry, 'id' | 'createdAt'>,
    editId?: string
  ) => {
    updateData((prev) => {
      const now = Date.now();
      const loanId = editId || generateId();
      const existingLoan = editId ? (prev.loans || []).find((l) => l.id === editId) : undefined;
      const savedLoan: LoanEntry = {
        ...loanData,
        id: loanId,
        createdAt: existingLoan ? existingLoan.createdAt : now,
      };
      const nextLoans = editId
        ? (prev.loans || []).map((l) => (l.id === editId ? savedLoan : l))
        : [...(prev.loans || []), savedLoan];

      const nextExpenses = existingLoan?.linkedExpenseId
        ? prev.expenses.map((e) =>
            e.id === existingLoan.linkedExpenseId
              ? {
                  ...e,
                  amount: savedLoan.amount,
                  date: savedLoan.date,
                  note: savedLoan.note || savedLoan.lenderName,
                }
              : e
          )
        : prev.expenses;

      return {
        ...prev,
        loans: nextLoans,
        expenses: nextExpenses,
        settings: {
          ...prev.settings,
          lastUsedAccount: loanData.receivedAccount || prev.settings.lastUsedAccount,
          onboardingDismissed: true,
        },
      };
    });
    notify(
      editId
        ? isEn
          ? 'Loan updated'
          : 'ঋণের তথ্য আপডেট হয়েছে'
        : isEn
          ? 'Loan recorded'
          : 'ঋণ সংরক্ষিত হয়েছে'
    );
  };

  const handleDeleteLoan = (loanId: string) => {
    const cur = dataRef.current;
    const targetLoan = (cur.loans || []).find((l) => l.id === loanId);
    if (!targetLoan) return;
    const removedRepayments = (cur.loanRepayments || []).filter(
      (r) => r.loanId === loanId
    );
    const repIds = new Set(removedRepayments.map((r) => r.id));
    const removedExpenses = cur.expenses.filter(
      (e) =>
        e.id === targetLoan.linkedExpenseId ||
        e.linkedLoanId === loanId ||
        Boolean(e.linkedLoanRepaymentId && repIds.has(e.linkedLoanRepaymentId))
    );
    const removedExpIds = new Set(removedExpenses.map((e) => e.id));
    const affectedUpcoming = cur.upcoming.filter(
      (u) =>
        (u.convertedExpenseId && removedExpIds.has(u.convertedExpenseId)) ||
        Boolean(u.linkedExpenseIds?.some((eid) => removedExpIds.has(eid))) ||
        removedExpenses.some((e) => e.linkedUpcomingId === u.id)
    );
    const affectedEstimated = (cur.estimatedExpenses || []).filter(
      (est) =>
        (est.linkedExpenseId && removedExpIds.has(est.linkedExpenseId)) ||
        Boolean(est.linkedEstimatedIds?.some((eid) => removedExpIds.has(eid))) ||
        removedExpenses.some((e) => e.linkedEstimatedId === est.id)
    );
    moveToTrash(
      'loan',
      `ঋণ: ${targetLoan.lenderName}`,
      `Loan: ${targetLoan.lenderName}`,
      {
        emoji: '🏦',
        amount: targetLoan.amount,
        partyOrSubject: targetLoan.lenderName,
        loans: [targetLoan],
        loanRepayments: removedRepayments,
        expenses: removedExpenses,
        modifiedBefore:
          affectedUpcoming.length > 0 || affectedEstimated.length > 0
            ? {
                ...(affectedUpcoming.length > 0 ? { upcoming: affectedUpcoming } : {}),
                ...(affectedEstimated.length > 0
                  ? { estimatedExpenses: affectedEstimated }
                  : {}),
              }
            : undefined,
      },
      removedExpIds.size > 0
        ? (filtered) => {
            const { nextEstimated, nextUpcoming } = syncLinkedPlansForIds(
              filtered.estimatedExpenses || [],
              filtered.upcoming,
              filtered.expenses,
              filtered.debtTransactions,
              filtered.settings.lastUsedAccount || 'cash',
              removedExpIds,
              new Set()
            );
            return {
              ...filtered,
              upcoming: nextUpcoming,
              estimatedExpenses: nextEstimated,
            };
          }
        : undefined
    );
  };

  const handleSaveLoanRepayment = (
    repaymentData: Omit<LoanRepayment, 'id' | 'createdAt' | 'linkedExpenseId'>,
    editId?: string
  ) => {
    const cleanAmt = Math.max(0, roundMoney(Number(repaymentData.amount) || 0));
    const rawDisc = Math.max(0, roundMoney(Number(repaymentData.discountAmount) || 0));
    const cleanDiscNote =
      rawDisc > 0 &&
      typeof repaymentData.discountNote === 'string' &&
      repaymentData.discountNote.trim()
        ? repaymentData.discountNote.trim()
        : undefined;
    if (cleanAmt <= 0 && rawDisc <= 0) return;

    updateData((prev) => {
      const now = Date.now();
      const repId = editId || generateId();
      const oldRep = editId
        ? (prev.loanRepayments || []).find((r) => r.id === editId)
        : undefined;
      const loan = (prev.loans || []).find((l) => l.id === repaymentData.loanId);
      const lender = loan?.lenderName || (isEn ? 'Loan' : 'ঋণ');
      const expenseNote = repaymentData.note.trim()
        ? `${lender} (${repaymentData.note.trim()})`
        : lender;

      const extraLoanExpensesSum = loan
        ? prev.expenses
            .filter(
              (e) =>
                e.account === 'loan' &&
                (e.linkedLoanId === loan.id || e.id === loan.linkedExpenseId) &&
                e.id !== loan.linkedExpenseId
            )
            .reduce((s, e) => s + e.amount, 0)
        : 0;
      const totalBorrowed = loan ? roundMoney(loan.amount + extraLoanExpensesSum) : 0;
      const otherCleared = (prev.loanRepayments || [])
        .filter((r) => r.loanId === repaymentData.loanId && r.id !== editId)
        .reduce((s, r) => s + r.amount + (r.discountAmount || 0), 0);
      const maxAllowed = loan
        ? Math.max(0, roundMoney(totalBorrowed - otherCleared))
        : roundMoney(cleanAmt + rawDisc);

      const actualDisc = Math.min(maxAllowed, rawDisc);
      const actualAmt = Math.min(Math.max(0, roundMoney(maxAllowed - actualDisc)), cleanAmt);
      if (actualAmt <= 0 && actualDisc <= 0) return prev;

      let nextExpenses = [...prev.expenses];
      let linkedExpenseId: string | undefined;

      if (actualAmt > 0) {
        const existingExpId = oldRep?.linkedExpenseId;
        if (existingExpId && nextExpenses.some((e) => e.id === existingExpId)) {
          linkedExpenseId = existingExpId;
          nextExpenses = nextExpenses.map((e) =>
            e.id === existingExpId
              ? {
                  ...e,
                  amount: actualAmt,
                  category: 'system',
                  subCategory: 'loan_repayment',
                  account: repaymentData.fromAccount,
                  date: repaymentData.date,
                  note: expenseNote,
                  linkedLoanId: repaymentData.loanId,
                  linkedLoanRepaymentId: repId,
                }
              : e
          );
        } else {
          linkedExpenseId = generateId();
          nextExpenses.push({
            id: linkedExpenseId,
            amount: actualAmt,
            category: 'system',
            subCategory: 'loan_repayment',
            account: repaymentData.fromAccount,
            date: repaymentData.date,
            note: expenseNote,
            createdAt: now,
            linkedLoanId: repaymentData.loanId,
            linkedLoanRepaymentId: repId,
          });
        }
      } else {
        nextExpenses = nextExpenses.filter(
          (e) => e.id !== oldRep?.linkedExpenseId && e.linkedLoanRepaymentId !== repId
        );
        linkedExpenseId = undefined;
      }

      const savedRep: LoanRepayment = {
        loanId: repaymentData.loanId,
        amount: actualAmt,
        ...(actualDisc > 0
          ? {
              discountAmount: actualDisc,
              ...(cleanDiscNote ? { discountNote: cleanDiscNote } : {}),
            }
          : {}),
        fromAccount: repaymentData.fromAccount,
        date: repaymentData.date,
        note: repaymentData.note,
        id: repId,
        ...(linkedExpenseId ? { linkedExpenseId } : {}),
        createdAt: oldRep ? oldRep.createdAt : now,
      };

      const nextReps = editId
        ? (prev.loanRepayments || []).map((r) => (r.id === editId ? savedRep : r))
        : [...(prev.loanRepayments || []), savedRep];

      const touchedExpIds = new Set<string>();
      if (oldRep?.linkedExpenseId) touchedExpIds.add(oldRep.linkedExpenseId);
      if (linkedExpenseId) touchedExpIds.add(linkedExpenseId);
      const synced = syncLinkedPlansForIds(
        prev.estimatedExpenses || [],
        prev.upcoming,
        nextExpenses,
        prev.debtTransactions,
        prev.settings.lastUsedAccount || 'cash',
        touchedExpIds,
        new Set()
      );

      return {
        ...prev,
        loanRepayments: nextReps,
        expenses: nextExpenses,
        estimatedExpenses: synced.nextEstimated,
        upcoming: synced.nextUpcoming,
        settings: {
          ...prev.settings,
          lastUsedAccount:
            actualAmt > 0 && isCashAccount(repaymentData.fromAccount)
              ? repaymentData.fromAccount
              : prev.settings.lastUsedAccount,
        },
      };
    });
    notify(
      editId
        ? isEn
          ? 'Repayment updated'
          : 'ঋণ পরিশোধ আপডেট হয়েছে'
        : cleanAmt === 0 && rawDisc > 0
          ? isEn
            ? `Discount ${formatTaka(rawDisc, { lang })} recorded`
            : `ছাড় ${formatTaka(rawDisc, { lang })} সংরক্ষিত হয়েছে`
          : isEn
            ? 'Loan repayment recorded'
            : 'ঋণ পরিশোধ সংরক্ষিত হয়েছে'
    );
  };

  const handleDeleteLoanRepayment = (repaymentId: string) => {
    const cur = dataRef.current;
    const targetRep = (cur.loanRepayments || []).find((r) => r.id === repaymentId);
    if (!targetRep) return;
    const loan = (cur.loans || []).find((l) => l.id === targetRep.loanId);
    const lenderName = loan?.lenderName || (isEn ? 'Loan' : 'ঋণ');
    const removedExpenses = cur.expenses.filter(
      (e) => e.id === targetRep.linkedExpenseId || e.linkedLoanRepaymentId === repaymentId
    );
    const removedExpIds = new Set(removedExpenses.map((e) => e.id));
    const affectedUpcoming = cur.upcoming.filter(
      (u) =>
        (u.convertedExpenseId && removedExpIds.has(u.convertedExpenseId)) ||
        Boolean(u.linkedExpenseIds?.some((eid) => removedExpIds.has(eid))) ||
        removedExpenses.some((e) => e.linkedUpcomingId === u.id)
    );
    const affectedEstimated = (cur.estimatedExpenses || []).filter(
      (est) =>
        (est.linkedExpenseId && removedExpIds.has(est.linkedExpenseId)) ||
        Boolean(est.linkedEstimatedIds?.some((eid) => removedExpIds.has(eid))) ||
        removedExpenses.some((e) => e.linkedEstimatedId === est.id)
    );
    moveToTrash(
      'loan',
      `ঋণ পরিশোধ: ${lenderName}`,
      `Loan Repayment: ${lenderName}`,
      {
        subKind: 'loan_repayment',
        emoji: '💸',
        amount: targetRep.amount,
        partyOrSubject: lenderName,
        loanRepayments: [targetRep],
        expenses: removedExpenses,
        modifiedBefore:
          affectedUpcoming.length > 0 || affectedEstimated.length > 0
            ? {
                ...(affectedUpcoming.length > 0 ? { upcoming: affectedUpcoming } : {}),
                ...(affectedEstimated.length > 0
                  ? { estimatedExpenses: affectedEstimated }
                  : {}),
              }
            : undefined,
      },
      removedExpIds.size > 0
        ? (filtered) => {
            const { nextEstimated, nextUpcoming } = syncLinkedPlansForIds(
              filtered.estimatedExpenses || [],
              filtered.upcoming,
              filtered.expenses,
              filtered.debtTransactions,
              filtered.settings.lastUsedAccount || 'cash',
              removedExpIds,
              new Set()
            );
            return {
              ...filtered,
              upcoming: nextUpcoming,
              estimatedExpenses: nextEstimated,
            };
          }
        : undefined
    );
  };

  const handleDeleteUpcoming = (id: string) => {
    const cur = dataRef.current;
    const target = cur.upcoming.find((u) => u.id === id);
    if (!target) return;
    const mode = getUpcomingCompletionMode(target);
    const isLinkedMode = target.completed && mode === 'linked';
    const linkedIdsSet = new Set(getUpcomingLinkedExpenseIds(target));
    const linkedDebtIdsSet = new Set(getUpcomingLinkedDebtIds(target));
    const convId = target.convertedExpenseId;
    const convDebtId = target.convertedDebtTxId;

    // SAFETY GUARD: Deleting a Fixed Bill completed in 'linked' ("Already recorded") mode is UNLINK-ONLY.
    const removedExpenses =
      target.completed && mode === 'created'
        ? cur.expenses.filter(
            (e) =>
              e.linkedUpcomingId === id ||
              (convId && e.id === convId) ||
              (convDebtId && e.linkedDebtTxId === convDebtId)
          )
        : [];
    const removedDebtTxs =
      target.completed && mode === 'created' && convDebtId
        ? cur.debtTransactions.filter((t) => t.id === convDebtId)
        : [];
    const removedLoans =
      target.completed && mode === 'created' && convId
        ? (cur.loans || []).filter((l) => l.linkedExpenseId === convId)
        : [];
    const emoji =
      getTwoLevelCategoryEmoji(
        target.category,
        target.subCategory,
        cur.customCategories,
        cur.customParentCategories,
        cur.categoryOverrides
      ) || '📅';

    moveToTrash(
      'upcoming',
      `আপকামিং: ${target.name}`,
      `Upcoming: ${target.name}`,
      {
        emoji,
        amount: target.paidAmount ?? target.amount,
        partyOrSubject: target.completed ? (isEn ? 'Paid' : 'পরিশোধিত') : undefined,
        upcoming: [target],
        expenses: removedExpenses,
        debtTransactions: removedDebtTxs,
        loans: removedLoans,
      },
      isLinkedMode
        ? (filtered, prev) => {
            // SAFETY GUARD: UNLINK-ONLY for 'linked' mode — preserve every ExpenseEntry & DebtTransaction.
            const nextState: HisabData = {
              ...filtered,
              expenses: filtered.expenses.map((e) =>
                e.linkedUpcomingId === id || linkedIdsSet.has(e.id)
                  ? { ...e, linkedUpcomingId: undefined }
                  : e
              ),
              debtTransactions: filtered.debtTransactions.map((t) =>
                t.linkedUpcomingId === id || linkedDebtIdsSet.has(t.id)
                  ? { ...t, linkedUpcomingId: undefined }
                  : t
              ),
            };
            assertLinkedModeUnchangedInDev('delete', prev, nextState, computeAccountBalances);
            return nextState;
          }
        : undefined,
      isLinkedMode
        ? isEn
          ? `"${target.name}" deleted and expenses unlinked`
          : `“${target.name}” মুছে ফেলা হয়েছে এবং খরচের সংযোগ খোলা হয়েছে`
        : undefined
    );
  };

  const handleDeleteRecurringTemplate = (id: string) => {
    const cur = dataRef.current;
    const target = cur.recurringTemplates.find((t) => t.id === id);
    if (!target) return;
    const emoji =
      getTwoLevelCategoryEmoji(
        target.category,
        target.subCategory,
        cur.customCategories,
        cur.customParentCategories,
        cur.categoryOverrides
      ) || '🔄';
    moveToTrash(
      'template',
      `মাসিক রিকারিং: ${target.name}`,
      `Recurring: ${target.name}`,
      {
        subKind: 'recurring_template',
        emoji,
        amount: target.amount,
        recurringTemplates: [target],
      }
    );
  };

  // =========================================================================
  // ESTIMATED UPCOMING EXPENSES ("সম্ভাব্য খরচ") HANDLERS
  // =========================================================================
  const handleSaveEstimatedExpense = (
    item: Omit<EstimatedExpenseItem, 'id' | 'createdAt' | 'completed'>,
    editId?: string,
    paidUpdates?: {
      actualAmount?: number;
      paidDate?: string;
      paidAccount?: CashOrReserveAccountId;
    }
  ) => {
    updateData((prev) => {
      const now = Date.now();
      const list = prev.estimatedExpenses || [];
      const existing = editId ? list.find((e) => e.id === editId) : undefined;

      const estPair = resolveTwoLevelCategory(
        item.category,
        item.subCategory,
        prev.customCategories,
        prev.customParentCategories
      );

      if (editId && existing) {
        const updatedActualAmt =
          existing.completed && paidUpdates?.actualAmount !== undefined
            ? Math.round(paidUpdates.actualAmount * 100) / 100
            : existing.actualAmount;
        const updatedPaidDate =
          existing.completed && paidUpdates?.paidDate
            ? paidUpdates.paidDate
            : existing.paidDate;
        const updatedPaidAcc =
          existing.completed && paidUpdates?.paidAccount
            ? paidUpdates.paidAccount
            : existing.paidAccount;

        const wasExistingLinked = isEstimatedLinkedFromExisting(existing);
        const updatedItem: EstimatedExpenseItem = {
          ...existing,
          ...item,
          category: estPair.category,
          subCategory: estPair.subCategory,
          id: editId,
          completed: existing.completed,
          createdAt: existing.createdAt,
          actualAmount: wasExistingLinked ? existing.actualAmount : updatedActualAmt,
          paidDate: wasExistingLinked ? existing.paidDate : updatedPaidDate,
          paidAccount: wasExistingLinked ? existing.paidAccount : updatedPaidAcc,
        };

        const noteText = updatedItem.note?.trim()
          ? `${updatedItem.name} (${updatedItem.note.trim()})`
          : updatedItem.name;

        const nextExpenses =
          existing.completed && !wasExistingLinked
            ? prev.expenses.map((e) =>
                e.id === existing.linkedExpenseId || e.linkedEstimatedId === editId
                  ? {
                      ...e,
                      amount: updatedActualAmt ?? updatedItem.estimatedAmount,
                      category: updatedItem.category,
                      subCategory: updatedItem.subCategory,
                      account: updatedPaidAcc || e.account,
                      date: updatedPaidDate || e.date,
                      note: noteText,
                    }
                  : e
              )
            : prev.expenses;

        return {
          ...prev,
          estimatedExpenses: list.map((e) => (e.id === editId ? updatedItem : e)),
          expenses: nextExpenses,
        };
      }

      const newItem: EstimatedExpenseItem = {
        ...item,
        category: estPair.category,
        subCategory: estPair.subCategory,
        id: generateId(),
        completed: false,
        createdAt: now,
      };
      return {
        ...prev,
        estimatedExpenses: [...list, newItem],
        settings: { ...prev.settings, onboardingDismissed: true },
      };
    });
    notify(
      editId
        ? isEn
          ? 'Estimated expense updated'
          : 'সম্ভাব্য খরচ আপডেট হয়েছে'
        : isEn
          ? 'Estimated expense added'
          : 'সম্ভাব্য খরচ যোগ হয়েছে'
    );
  };

  const handleToggleEstimatedComplete = (
    id: string,
    params?: {
      mode?: 'new' | 'existing';
      account?: CashOrReserveAccountId;
      actualAmount?: number;
      date?: string;
      linkedExpenseIds?: string[];
      linkedDebtTxIds?: string[];
    }
  ): boolean => {
    const cur = dataRef.current;
    const currentTarget = (cur.estimatedExpenses || []).find((e) => e.id === id);
    if (!currentTarget) return false;
    const today = getTodayISO();
    const wasCompleted = currentTarget.completed;

    if (!wasCompleted) {
      if (params?.mode === 'existing') {
        const wantedExpIds = new Set(params.linkedExpenseIds || []);
        const wantedDebtIds = new Set(params.linkedDebtTxIds || []);
        const curExpenseIds = new Set(cur.expenses.map((e) => e.id));
        const curEstimated = cur.estimatedExpenses || [];
        const curUpcoming = cur.upcoming || [];
        const eligibleSelectedDebts = cur.debtTransactions
          .filter(
            (tx) =>
              wantedDebtIds.has(tx.id) &&
              isDebtTxEligibleForEstimatedLink(
                tx,
                curExpenseIds,
                curEstimated,
                currentTarget.id,
                curUpcoming,
                cur.expenses
              )
          )
          .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
        const finalDebtIdSet = new Set(eligibleSelectedDebts.map((d) => d.id));
        const eligibleSelectedExpenses = cur.expenses
          .filter(
            (exp) =>
              wantedExpIds.has(exp.id) &&
              isExpenseEligibleForEstimatedLink(exp, currentTarget.id, {
                debtTransactions: cur.debtTransactions,
                estimatedItems: curEstimated,
                upcomingItems: curUpcoming,
                selectedDebtTxIds: finalDebtIdSet,
              })
          )
          .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

        const linkedCount =
          eligibleSelectedExpenses.length + eligibleSelectedDebts.length;
        if (linkedCount === 0) return false;

        updateData((prev) => {
          const list = prev.estimatedExpenses || [];
          const target = list.find((e) => e.id === id);
          if (!target || target.completed) return prev;

          const prevExpenseIds = new Set(prev.expenses.map((e) => e.id));
          const prevUpcoming = prev.upcoming || [];
          const selectedDebts = prev.debtTransactions
            .filter(
              (tx) =>
                wantedDebtIds.has(tx.id) &&
                isDebtTxEligibleForEstimatedLink(
                  tx,
                  prevExpenseIds,
                  list,
                  target.id,
                  prevUpcoming,
                  prev.expenses
                )
            )
            .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
          const matchedDebtIdSet = new Set(selectedDebts.map((d) => d.id));
          const selectedExpenses = prev.expenses
            .filter(
              (exp) =>
                wantedExpIds.has(exp.id) &&
                isExpenseEligibleForEstimatedLink(exp, target.id, {
                  debtTransactions: prev.debtTransactions,
                  estimatedItems: list,
                  upcomingItems: prevUpcoming,
                  selectedDebtTxIds: matchedDebtIdSet,
                })
            )
            .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

          if (selectedExpenses.length + selectedDebts.length === 0) return prev;

          const matchedExpIdSet = new Set(selectedExpenses.map((e) => e.id));
          const linkedExpIds = selectedExpenses.map((e) => e.id);
          const linkedDebtIds = selectedDebts.map((d) => d.id);
          const actualAmt = roundMoney(
            selectedExpenses.reduce((sum, e) => sum + e.amount, 0) +
              selectedDebts.reduce((sum, d) => sum + getDebtTxExpensePortion(d), 0)
          );
          const allDates = [
            ...selectedExpenses.map((e) => e.date),
            ...selectedDebts.map((d) => d.date),
          ].sort((a, b) => a.localeCompare(b));
          const latestDate = allDates[allDates.length - 1] || today;
          let firstCashAcc: CashOrReserveAccountId | undefined;
          if (selectedExpenses.length > 0) {
            const firstRawAcc = selectedExpenses[0].account;
            firstCashAcc = isCashOrReserveAccount(firstRawAcc)
              ? firstRawAcc
              : prev.settings.lastUsedAccount || 'cash';
          }

          return {
            ...prev,
            expenses: prev.expenses.map((exp) =>
              matchedExpIdSet.has(exp.id) ? { ...exp, linkedEstimatedId: target.id } : exp
            ),
            debtTransactions: prev.debtTransactions.map((tx) =>
              matchedDebtIdSet.has(tx.id) ? { ...tx, linkedEstimatedId: target.id } : tx
            ),
            estimatedExpenses: list.map((e) =>
              e.id === id
                ? {
                    ...e,
                    completed: true,
                    actualAmount: actualAmt,
                    paidDate: latestDate,
                    paidAccount: firstCashAcc,
                    linkedExpenseId: linkedExpIds[0],
                    linkedEstimatedIds: linkedExpIds.length > 0 ? linkedExpIds : undefined,
                    linkedDebtTxIds: linkedDebtIds.length > 0 ? linkedDebtIds : undefined,
                    linkedFromExisting: true,
                    completionMode: 'linked',
                  }
                : e
            ),
          };
        });

        notify(
          isEn
            ? `Linked ${linkedCount} item(s) to ${currentTarget.name}`
            : `${currentTarget.name}-এর সাথে ${formatDigits(linkedCount, lang)}টি খরচ যুক্ত হয়েছে`,
          () => handleToggleEstimatedComplete(id)
        );
        return true;
      }

      const checkAmt = roundMoney(params?.actualAmount ?? currentTarget.estimatedAmount);
      const checkDate = params?.date || today;
      if (!Number.isFinite(checkAmt) || checkAmt <= 0 || !checkDate) return false;

      updateData((prev) => {
        const list = prev.estimatedExpenses || [];
        const target = list.find((e) => e.id === id);
        if (!target || target.completed) return prev;

        const usedAcc: CashOrReserveAccountId =
          params?.account || prev.settings.lastUsedAccount || 'cash';
        const actualAmt =
          Math.round((params?.actualAmount ?? target.estimatedAmount) * 100) / 100;
        const paidDate = params?.date || today;
        const now = Date.now();
        const expenseId = generateId();
        const expenseNote = target.note?.trim()
          ? `${target.name} (${target.note.trim()})`
          : target.name;

        const estPair = resolveTwoLevelCategory(
          target.category,
          target.subCategory,
          prev.customCategories,
          prev.customParentCategories
        );
        const newExpense: ExpenseEntry = {
          id: expenseId,
          amount: actualAmt,
          category: estPair.category,
          subCategory: estPair.subCategory,
          account: usedAcc,
          date: paidDate,
          note: expenseNote,
          createdAt: now,
          linkedEstimatedId: target.id,
        };

        return {
          ...prev,
          expenses: [...prev.expenses, newExpense],
          estimatedExpenses: list.map((e) =>
            e.id === id
              ? {
                  ...e,
                  completed: true,
                  actualAmount: actualAmt,
                  paidDate,
                  paidAccount: usedAcc,
                  linkedExpenseId: expenseId,
                  linkedEstimatedIds: undefined,
                  linkedDebtTxIds: undefined,
                  linkedFromExisting: undefined,
                  completionMode: 'created',
                }
              : e
          ),
          settings: {
            ...prev.settings,
            lastUsedAccount: isCashAccount(usedAcc)
              ? usedAcc
              : prev.settings.lastUsedAccount,
          },
        };
      });

      notify(
        isEn
          ? `${currentTarget.name} saved to daily expenses`
          : `${currentTarget.name} দৈনিক খরচে যুক্ত হয়েছে`,
        () => handleToggleEstimatedComplete(id)
      );
      return true;
    }

    // Unticking a completed estimated item
    const mode = getEstimatedCompletionMode(currentTarget);
    const snapshotItem: EstimatedExpenseItem = {
      ...currentTarget,
      linkedEstimatedIds: currentTarget.linkedEstimatedIds
        ? [...currentTarget.linkedEstimatedIds]
        : undefined,
      linkedDebtTxIds: currentTarget.linkedDebtTxIds
        ? [...currentTarget.linkedDebtTxIds]
        : undefined,
    };
    const initialLinkedIdsSet = new Set(getEstimatedLinkedExpenseIds(currentTarget));
    const linkedExpenseIdsSnapshot = Array.from(
      new Set([
        ...initialLinkedIdsSet,
        ...cur.expenses
          .filter((e) => e.linkedEstimatedId === id)
          .map((e) => e.id),
      ])
    );
    const initialLinkedDebtIdsSet = new Set(getEstimatedLinkedDebtIds(currentTarget));
    const linkedDebtIdsSnapshot = Array.from(
      new Set([
        ...initialLinkedDebtIdsSet,
        ...cur.debtTransactions
          .filter((t) => t.linkedEstimatedId === id)
          .map((t) => t.id),
      ])
    );
    const removedExpensesSnapshot =
      mode === 'created'
        ? cur.expenses.filter(
            (e) =>
              e.linkedEstimatedId === id ||
              (currentTarget.linkedExpenseId && e.id === currentTarget.linkedExpenseId)
          )
        : [];

    updateData((prev) => {
      const list = prev.estimatedExpenses || [];
      const target = list.find((e) => e.id === id);
      if (!target || !target.completed) return prev;

      const liveMode = getEstimatedCompletionMode(target);
      const liveLinkedIdsSet = new Set(getEstimatedLinkedExpenseIds(target));
      const liveLinkedDebtIdsSet = new Set(getEstimatedLinkedDebtIds(target));

      if (liveMode === 'linked') {
        // SAFETY GUARD: Items completed in 'linked' ("Already recorded") mode are strictly UNLINK-ONLY.
        // We only clear `linkedEstimatedId` on linked ExpenseEntry and DebtTransaction records and reset the estimated item.
        // The "delete linked expense" path below MUST NEVER run for 'linked' mode.
        const nextState: HisabData = {
          ...prev,
          expenses: prev.expenses.map((e) =>
            e.linkedEstimatedId === id || liveLinkedIdsSet.has(e.id)
              ? { ...e, linkedEstimatedId: undefined }
              : e
          ),
          debtTransactions: prev.debtTransactions.map((t) =>
            t.linkedEstimatedId === id || liveLinkedDebtIdsSet.has(t.id)
              ? { ...t, linkedEstimatedId: undefined }
              : t
          ),
          estimatedExpenses: list.map((e) =>
            e.id === id ? resetEstimatedToPending(e) : e
          ),
        };
        assertLinkedModeUnchangedInDev('untick', prev, nextState, computeAccountBalances);
        return nextState;
      }

      // SAFETY GUARD: The "delete linked expense" path is ONLY reachable when completionMode === 'created'
      // ("Record new expense" mode, or legacy completed items treated as 'created').
      if (liveMode !== 'created') return prev;

      const convId = target.linkedExpenseId;
      return {
        ...prev,
        expenses: prev.expenses.filter(
          (e) => e.linkedEstimatedId !== id && (!convId || e.id !== convId)
        ),
        estimatedExpenses: list.map((e) =>
          e.id === id ? resetEstimatedToPending(e) : e
        ),
      };
    });

    if (mode === 'linked') {
      const undoUntickLinked = () => {
        const snapExpIdSet = new Set(linkedExpenseIdsSnapshot);
        const snapDebtIdSet = new Set(linkedDebtIdsSnapshot);
        updateData((prev) => {
          const estList = prev.estimatedExpenses || [];
          const prevUpcoming = prev.upcoming || [];
          const exists = estList.some((e) => e.id === id);
          if (!exists) return prev;
          const prevExpIds = new Set(prev.expenses.map((e) => e.id));
          const eligibleDebtSet = new Set(
            prev.debtTransactions
              .filter(
                (tx) =>
                  snapDebtIdSet.has(tx.id) &&
                  isDebtTxEligibleForEstimatedLink(
                    tx,
                    prevExpIds,
                    estList,
                    id,
                    prevUpcoming,
                    prev.expenses
                  )
              )
              .map((tx) => tx.id)
          );
          const nextExpenses = prev.expenses.map((exp) =>
            snapExpIdSet.has(exp.id) &&
            isExpenseEligibleForEstimatedLink(exp, id, {
              debtTransactions: prev.debtTransactions,
              estimatedItems: estList,
              upcomingItems: prevUpcoming,
              selectedDebtTxIds: eligibleDebtSet,
            })
              ? { ...exp, linkedEstimatedId: id }
              : exp
          );
          const nextDebtTxs = prev.debtTransactions.map((tx) =>
            eligibleDebtSet.has(tx.id) ? { ...tx, linkedEstimatedId: id } : tx
          );
          return {
            ...prev,
            expenses: nextExpenses,
            debtTransactions: nextDebtTxs,
            estimatedExpenses: estList.map((e) =>
              e.id === id
                ? recomputeEstimatedFromExpenses(snapshotItem, nextExpenses, nextDebtTxs)
                : e
            ),
          };
        });
        notify(isEn ? 'Re-linked to estimated item' : 'খরচের সংযোগ পুনরায় যুক্ত হয়েছে');
      };

      notify(
        isEn
          ? 'Marked as unspent and expenses unlinked'
          : 'অপরিশোধিত অবস্থায় ফেরানো হয়েছে এবং খরচের সংযোগ খোলা হয়েছে',
        undoUntickLinked
      );
      return true;
    }

    const undoUntickCreated = () => {
      updateData((prev) => {
        const exists = (prev.estimatedExpenses || []).some((e) => e.id === id);
        if (!exists) return prev;
        const existingExpIds = new Set(prev.expenses.map((e) => e.id));
        const toRestore = removedExpensesSnapshot.filter(
          (e) => !existingExpIds.has(e.id)
        );
        return {
          ...prev,
          expenses: [...prev.expenses, ...toRestore],
          estimatedExpenses: (prev.estimatedExpenses || []).map((e) =>
            e.id === id ? snapshotItem : e
          ),
        };
      });
      notify(isEn ? 'Restored as paid' : 'পরিশোধিত অবস্থায় ফেরানো হয়েছে');
    };

    notify(
      isEn
        ? 'Marked as unspent and balance restored'
        : 'অপরিশোধিত অবস্থায় ফেরানো হয়েছে এবং ব্যালেন্স পুনরুদ্ধার হয়েছে',
      undoUntickCreated
    );
    return true;
  };

  const handleDeleteEstimatedExpense = (id: string) => {
    const cur = dataRef.current;
    const target = (cur.estimatedExpenses || []).find((e) => e.id === id);
    if (!target) return;
    const mode = getEstimatedCompletionMode(target);
    const isLinkedMode = target.completed && mode === 'linked';
    const linkedIdsSet = new Set(getEstimatedLinkedExpenseIds(target));
    const linkedDebtIdsSet = new Set(getEstimatedLinkedDebtIds(target));

    // SAFETY GUARD: The "delete linked expense" path is ONLY reachable for items completed in
    // 'created' ("Record new expense") mode (or legacy items without completionMode, treated as 'created').
    // Deleting an item completed in 'linked' ("Already recorded") mode is UNLINK-ONLY and MUST NEVER delete any ExpenseEntry or DebtTransaction.
    const removedExpenses =
      target.completed && mode === 'created'
        ? cur.expenses.filter(
            (e) => e.linkedEstimatedId === id || linkedIdsSet.has(e.id)
          )
        : [];
    const emoji =
      getTwoLevelCategoryEmoji(
        target.category,
        target.subCategory,
        cur.customCategories,
        cur.customParentCategories,
        cur.categoryOverrides
      ) || '📝';
    moveToTrash(
      'estimated',
      `সম্ভাব্য খরচ: ${target.name}`,
      `Estimated: ${target.name}`,
      {
        emoji,
        amount: target.actualAmount ?? target.estimatedAmount,
        partyOrSubject: target.completed ? (isEn ? 'Paid' : 'পরিশোধিত') : undefined,
        estimatedExpenses: [target],
        expenses: removedExpenses,
      },
      isLinkedMode
        ? (filtered, prev) => {
            // SAFETY GUARD: UNLINK-ONLY for 'linked' mode — clear linkedEstimatedId while preserving every ExpenseEntry & DebtTransaction.
            const nextState: HisabData = {
              ...filtered,
              expenses: filtered.expenses.map((e) =>
                e.linkedEstimatedId === id || linkedIdsSet.has(e.id)
                  ? { ...e, linkedEstimatedId: undefined }
                  : e
              ),
              debtTransactions: filtered.debtTransactions.map((t) =>
                t.linkedEstimatedId === id || linkedDebtIdsSet.has(t.id)
                  ? { ...t, linkedEstimatedId: undefined }
                  : t
              ),
            };
            assertLinkedModeUnchangedInDev('delete', prev, nextState, computeAccountBalances);
            return nextState;
          }
        : undefined,
      isLinkedMode
        ? isEn
          ? `"${target.name}" deleted and expenses unlinked`
          : `“${target.name}” মুছে ফেলা হয়েছে এবং খরচের সংযোগ খোলা হয়েছে`
        : undefined
    );
  };

  const handleMoveEstimatedToNextMonth = (ids: string[], targetMonthKey: string) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    updateData((prev) => ({
      ...prev,
      estimatedExpenses: (prev.estimatedExpenses || []).map((e) =>
        idSet.has(e.id) && !e.completed ? { ...e, monthKey: targetMonthKey } : e
      ),
    }));
    notify(
      isEn
        ? `Moved ${ids.length} item(s) to ${targetMonthKey}`
        : `${ids.length}টি খরচ পরের মাসে নেওয়া হয়েছে`
    );
  };

  const handleCopyEstimatedFromMonth = (sourceMonthKey: string, targetMonthKey: string) => {
    let addedCount = 0;
    updateData((prev) => {
      const list = prev.estimatedExpenses || [];
      const sourceItems = list.filter((e) => e.monthKey === sourceMonthKey);
      if (sourceItems.length === 0) return prev;
      const existingSig = new Set(
        list
          .filter((e) => e.monthKey === targetMonthKey)
          .map((e) => {
            const p = resolveTwoLevelCategory(
              e.category,
              e.subCategory,
              prev.customCategories,
              prev.customParentCategories
            );
            return `${e.name.trim().toLowerCase()}::${p.category}::${p.subCategory}`;
          })
      );
      const now = Date.now();
      const newItems: EstimatedExpenseItem[] = [];
      sourceItems.forEach((src, idx) => {
        const p = resolveTwoLevelCategory(
          src.category,
          src.subCategory,
          prev.customCategories,
          prev.customParentCategories
        );
        const sig = `${src.name.trim().toLowerCase()}::${p.category}::${p.subCategory}`;
        if (existingSig.has(sig)) return;
        existingSig.add(sig);
        newItems.push({
          id: generateId(),
          name: src.name,
          category: p.category,
          subCategory: p.subCategory,
          estimatedAmount: src.estimatedAmount,
          note: src.note || '',
          monthKey: targetMonthKey,
          completed: false,
          createdAt: now + idx,
        });
      });
      addedCount = newItems.length;
      if (addedCount === 0) return prev;
      return {
        ...prev,
        estimatedExpenses: [...list, ...newItems],
      };
    });
    if (addedCount > 0) {
      notify(
        isEn
          ? `Copied ${addedCount} estimated item(s)`
          : `আগের মাস থেকে ${addedCount}টি সম্ভাব্য খরচ কপি হয়েছে`
      );
    } else {
      notify(
        isEn
          ? 'No new items to copy from previous month'
          : 'আগের মাসের নতুন কোনো আইটেম কপি করার নেই'
      );
    }
  };

  const handleAddBazarItem = (
    item: Omit<BazarListItem, 'id' | 'order' | 'bought' | 'createdAt'>
  ) => {
    const newId = generateId();
    updateData((prev) => {
      const maxOrder = (prev.bazarList || []).reduce(
        (m, i) => Math.max(m, i.order),
        0
      );
      const created: BazarListItem = {
        ...item,
        id: newId,
        order: maxOrder + 1,
        bought: false,
        createdAt: Date.now(),
      };
      return {
        ...prev,
        bazarList: [...(prev.bazarList || []), created],
        settings: { ...prev.settings, onboardingDismissed: true },
      };
    });
    learnBazarItem(item.nameBn || item.name, item, 1);
    if (item.nameEn) {
      learnBazarItem(item.nameEn, item, 1);
    }
    if (item.catalogId && item.name) {
      const canonical = item.nameEn || item.nameBn || item.name;
      if (item.name.trim().toLowerCase() !== canonical.trim().toLowerCase()) {
        learnBazarAlias(item.name, canonical);
      }
    }
    notify(
      isEn ? `Added ${item.name} to list` : `${item.name} বাজারের লিস্টে যোগ হয়েছে`
    );
  };

  const handleUpdateBazarItem = (
    id: string,
    updates: Omit<BazarListItem, 'id' | 'order' | 'bought' | 'createdAt'>
  ) => {
    updateData((prev) => ({
      ...prev,
      bazarList: (prev.bazarList || []).map((it) =>
        it.id === id ? { ...it, ...updates } : it
      ),
    }));
    notify(isEn ? 'Item updated' : 'আইটেম আপডেট হয়েছে');
  };

  const handleMoveBazarItemShop = (id: string, targetShopName?: string) => {
    const cleanShop = targetShopName?.trim() || undefined;
    updateData((prev) => {
      const target = (prev.bazarList || []).find((i) => i.id === id);
      if (!target) return prev;
      const itemKey = makeBazarItemKey(target);
      const prevMeta = prev.bazarItemMeta?.[itemKey] || {};
      return {
        ...prev,
        bazarList: (prev.bazarList || []).map((it) =>
          it.id === id ? { ...it, shopName: cleanShop } : it
        ),
        bazarItemMeta: cleanShop
          ? {
              ...prev.bazarItemMeta,
              [itemKey]: {
                ...prevMeta,
                lastShop: cleanShop,
              },
            }
          : prev.bazarItemMeta,
      };
    });
    notify(
      cleanShop
        ? isEn
          ? `Moved to ${cleanShop}`
          : `${cleanShop}-এ সরানো হয়েছে`
        : isEn
          ? 'Moved to Other Shops'
          : 'অন্যান্য দোকানে সরানো হয়েছে'
    );
  };

  const handleGroupPayBazarShop = (payload: {
    shopName?: string;
    totalPaid: number;
    account?: CashOrReserveAccountId;
    entries: {
      itemId: string;
      actualQty: number;
      actualUnit: BazarUnit;
      actualTotalPrice: number;
      pricePerUnit: number;
      cylinderSize?: string;
      deliveryCharge?: number;
    }[];
  }) => {
    const today = getTodayISO();
    const now = Date.now();
    const cleanShop = payload.shopName?.trim() || undefined;
    updateData((prev) => {
      const entryMap = new Map(payload.entries.map((e) => [e.itemId, e]));
      const nextList = (prev.bazarList || []).map((it) => {
        const entry = entryMap.get(it.id);
        if (!entry) return it;
        return {
          ...it,
          bought: true,
          actualQty: entry.actualQty,
          actualUnit: entry.actualUnit,
          actualTotalPrice: entry.actualTotalPrice,
          pricePerUnit: entry.pricePerUnit,
          cylinderSize: entry.cylinderSize !== undefined ? entry.cylinderSize : it.cylinderSize,
          deliveryCharge: entry.deliveryCharge !== undefined ? entry.deliveryCharge : it.deliveryCharge,
          shopName: cleanShop !== undefined ? cleanShop : it.shopName,
          isGroupPayment: true,
          boughtAt: it.boughtAt || now,
        };
      });

      const nextLog = [...(prev.bazarPurchaseLog || [])];
      const nextMeta = { ...(prev.bazarItemMeta || {}) };

      for (const entry of payload.entries) {
        const target = (prev.bazarList || []).find((i) => i.id === entry.itemId);
        if (!target) continue;
        const wasAlreadyBought = target.bought;
        const itemKey = makeBazarItemKey(target);
        const itemShop = cleanShop !== undefined ? cleanShop : target.shopName;

        const existingLogIdx = nextLog.findIndex(
          (r) => r.tripId === 'active' && r.listItemId === target.id
        );
        const newRecord: BazarPurchaseRecord = {
          id: existingLogIdx >= 0 ? nextLog[existingLogIdx].id : generateId(),
          itemKey,
          catalogId: target.catalogId,
          l1Id: target.l1Id,
          l2Id: target.l2Id,
          name: target.name,
          nameBn: target.nameBn,
          nameEn: target.nameEn,
          varietyNote: target.varietyNote,
          cylinderSize: entry.cylinderSize !== undefined ? entry.cylinderSize : target.cylinderSize,
          deliveryCharge: entry.deliveryCharge !== undefined ? entry.deliveryCharge : target.deliveryCharge,
          date: today,
          quantity: entry.actualQty,
          unit: entry.actualUnit,
          totalPrice: entry.actualTotalPrice,
          pricePerUnit: entry.pricePerUnit,
          shopName: itemShop,
          isGroupPayment: true,
          tripId: 'active',
          listItemId: target.id,
          createdAt: existingLogIdx >= 0 ? nextLog[existingLogIdx].createdAt : now,
        };
        if (existingLogIdx >= 0) {
          nextLog[existingLogIdx] = newRecord;
        } else {
          nextLog.push(newRecord);
        }

        const prevItemMeta = nextMeta[itemKey] || {};
        nextMeta[itemKey] = {
          ...prevItemMeta,
          lastQty: entry.actualQty,
          lastUnit: entry.actualUnit,
          lastPrice: entry.actualTotalPrice,
          lastPricePerUnit: entry.pricePerUnit,
          lastShop: itemShop || prevItemMeta.lastShop,
          lastBoughtAt: now,
          buyCount: wasAlreadyBought
            ? prevItemMeta.buyCount || 1
            : (prevItemMeta.buyCount || 0) + 1,
        };
      }

      return {
        ...prev,
        bazarList: nextList,
        bazarPurchaseLog: nextLog,
        bazarItemMeta: nextMeta,
        settings:
          payload.account && isCashAccount(payload.account)
            ? { ...prev.settings, lastUsedAccount: payload.account }
            : prev.settings,
      };
    });
    notify(
      isEn
        ? `Group paid ${payload.entries.length} items`
        : `${cleanShop ? `${cleanShop}: ` : ''}গ্রুপ পেমেন্ট সম্পন্ন হয়েছে`
    );
  };

  const handleDeleteBazarItem = (id: string) => {
    const deleted = (data.bazarList || []).find((i) => i.id === id);
    updateData((prev) => ({
      ...prev,
      bazarList: (prev.bazarList || []).filter((i) => i.id !== id),
      bazarPurchaseLog: (prev.bazarPurchaseLog || []).filter(
        (r) => !(r.tripId === 'active' && r.listItemId === id)
      ),
    }));
    if (deleted) {
      notify(
        isEn ? `Removed ${deleted.name}` : `${deleted.name} মুছে ফেলা হয়েছে`,
        () => {
          updateData((prev) => ({
            ...prev,
            bazarList: prev.bazarList.some((i) => i.id === deleted.id)
              ? prev.bazarList
              : [...prev.bazarList, deleted],
          }));
          notify(isEn ? 'Restored to list' : 'ফিরিয়ে আনা হয়েছে');
        }
      );
    }
  };

  const handleMarkBazarItemBought = (payload: {
    itemId: string;
    actualQty: number;
    actualUnit: BazarUnit;
    actualTotalPrice: number;
    pricePerUnit: number;
    shopName?: string;
    cylinderSize?: string;
    deliveryCharge?: number;
  }) => {
    const today = getTodayISO();
    const now = Date.now();
    updateData((prev) => {
      const target = (prev.bazarList || []).find((i) => i.id === payload.itemId);
      if (!target) return prev;
      const wasAlreadyBought = target.bought;
      const itemKey = makeBazarItemKey(target);

      const updatedList = (prev.bazarList || []).map((it) =>
        it.id === target.id
          ? {
              ...it,
              bought: true,
              actualQty: payload.actualQty,
              actualUnit: payload.actualUnit,
              actualTotalPrice: payload.actualTotalPrice,
              pricePerUnit: payload.pricePerUnit,
              shopName: payload.shopName,
              cylinderSize:
                payload.cylinderSize !== undefined ? payload.cylinderSize : it.cylinderSize,
              deliveryCharge:
                payload.deliveryCharge !== undefined ? payload.deliveryCharge : it.deliveryCharge,
              isGroupPayment: false,
              boughtAt: it.boughtAt || now,
            }
          : it
      );

      const existingLogIdx = (prev.bazarPurchaseLog || []).findIndex(
        (r) => r.tripId === 'active' && r.listItemId === target.id
      );
      const newRecord: BazarPurchaseRecord = {
        id:
          existingLogIdx >= 0
            ? prev.bazarPurchaseLog[existingLogIdx].id
            : generateId(),
        itemKey,
        catalogId: target.catalogId,
        l1Id: target.l1Id,
        l2Id: target.l2Id,
        name: target.name,
        nameBn: target.nameBn,
        nameEn: target.nameEn,
        varietyNote: target.varietyNote,
        cylinderSize:
          payload.cylinderSize !== undefined ? payload.cylinderSize : target.cylinderSize,
        deliveryCharge:
          payload.deliveryCharge !== undefined ? payload.deliveryCharge : target.deliveryCharge,
        date: today,
        quantity: payload.actualQty,
        unit: payload.actualUnit,
        totalPrice: payload.actualTotalPrice,
        pricePerUnit: payload.pricePerUnit,
        shopName: payload.shopName,
        isGroupPayment: false,
        tripId: 'active',
        listItemId: target.id,
        createdAt:
          existingLogIdx >= 0 ? prev.bazarPurchaseLog[existingLogIdx].createdAt : now,
      };

      const nextLog =
        existingLogIdx >= 0
          ? prev.bazarPurchaseLog.map((r, idx) =>
              idx === existingLogIdx ? newRecord : r
            )
          : [...(prev.bazarPurchaseLog || []), newRecord];

      const prevMeta = prev.bazarItemMeta?.[itemKey] || {};
      const nextMeta = {
        ...prev.bazarItemMeta,
        [itemKey]: {
          ...prevMeta,
          lastQty: payload.actualQty,
          lastUnit: payload.actualUnit,
          lastPrice: payload.actualTotalPrice,
          lastPricePerUnit: payload.pricePerUnit,
          lastShop: payload.shopName || prevMeta.lastShop,
          lastBoughtAt: now,
          buyCount: wasAlreadyBought
            ? prevMeta.buyCount || 1
            : (prevMeta.buyCount || 0) + 1,
        },
      };

      return {
        ...prev,
        bazarList: updatedList,
        bazarPurchaseLog: nextLog,
        bazarItemMeta: nextMeta,
      };
    });
  };

  const handleUnmarkBazarItemBought = (itemId: string) => {
    updateData((prev) => ({
      ...prev,
      bazarList: (prev.bazarList || []).map((it) =>
        it.id === itemId
          ? {
              ...it,
              bought: false,
              actualQty: undefined,
              actualUnit: undefined,
              actualTotalPrice: undefined,
              pricePerUnit: undefined,
              isGroupPayment: undefined,
              boughtAt: undefined,
            }
          : it
      ),
      bazarPurchaseLog: (prev.bazarPurchaseLog || []).filter(
        (r) => !(r.tripId === 'active' && r.listItemId === itemId)
      ),
    }));
  };

  const handleToggleBazarFavorite = (itemKey: string) => {
    updateData((prev) => {
      const existing = prev.bazarItemMeta?.[itemKey] || {};
      return {
        ...prev,
        bazarItemMeta: {
          ...prev.bazarItemMeta,
          [itemKey]: {
            ...existing,
            favorite: !existing.favorite,
          },
        },
      };
    });
  };

  const handleSaveBazarBudget = (
    tripBudget: BazarTripBudget,
    monthKey: string,
    monthlyBudget: number
  ) => {
    updateData((prev) => ({
      ...prev,
      bazarBudget: tripBudget,
      bazarMonthlyBudgets: {
        ...(prev.bazarMonthlyBudgets || {}),
        [monthKey]: monthlyBudget,
      },
    }));
    notify(isEn ? 'Bazar budget saved' : 'বাজারের বাজেট সেভ হয়েছে');
  };

  const handleSaveErrandBudget = (
    tripBudget: ErrandTripBudget,
    monthKey: string,
    monthlyBudget: number
  ) => {
    updateData((prev) => ({
      ...prev,
      errandBudget: tripBudget,
      errandMonthlyBudgets: {
        ...(prev.errandMonthlyBudgets || {}),
        [monthKey]: monthlyBudget,
      },
    }));
    notify(isEn ? 'Errand budget saved' : 'কাজের বাজেট সেভ হয়েছে');
  };

  const handleFinishBazarTrip = (params: {
    account: CashOrReserveAccountId;
    date: string;
    recordMode: 'single' | 'per_category';
    leftoverAction?: BazarLeftoverAction;
    leftoverReturnedAmount?: number;
    leftoverKeptAmount?: number;
    returnAccount?: CashOrReserveAccountId;
    extraPaidAccount?: CashOrReserveAccountId;
  }) => {
    type FinishKind = 'own' | 'home_exact' | 'home_leftover' | 'home_extra';
    let finishKind: FinishKind = 'own';
    updateData((prev) => {
      const bought = (prev.bazarList || []).filter((i) => i.bought);
      if (bought.length === 0) return prev;
      const remaining = (prev.bazarList || []).filter((i) => !i.bought);
      const catalog = resolveBazarCatalog(prev.bazarCustomNodes, true);
      const now = Date.now();
      const tripId = generateId();
      const totalSpent =
        Math.round(
          bought.reduce((s, i) => s + (i.actualTotalPrice || 0), 0) * 100
        ) / 100;

      const budgetObj = prev.bazarBudget || {
        tripBudget: 0,
        sourceType: 'home_budget' as const,
        fromWhom: isEn ? 'Home' : 'বাড়ি',
        account: params.account,
        note: '',
        categoryBudgets: {},
      };
      const sourceType =
        budgetObj.sourceType === 'own_money' ? 'own_money' : 'home_budget';
      const fromWhom = budgetObj.fromWhom?.trim() || (isEn ? 'Home' : 'বাড়ি');
      const tripBudget = budgetObj.tripBudget || 0;

      const topNames = bought
        .slice(0, 3)
        .map((b) => (isEn ? b.nameEn || b.name : b.nameBn || b.name))
        .join(', ');
      const moreText =
        bought.length > 3
          ? isEn
            ? ` +${bought.length - 3}`
            : ` +${bought.length - 3}টি`
          : '';

      const createdExpenses: ExpenseEntry[] = [];
      let createdIncome: IncomeEntry | null = null;
      let createdDebtTx: DebtTransaction | null = null;
      let nextFriends = [...prev.friends];

      let leftoverAction: BazarLeftoverAction | undefined;
      let leftoverReturnedAmount: number | undefined;
      let leftoverKeptAmount: number | undefined;
      let returnAccount: CashOrReserveAccountId | undefined;
      let extraAmount: number | undefined;
      let extraPaidAccount: CashOrReserveAccountId | undefined;

      if (sourceType === 'home_budget' && tripBudget > 0) {
        const diff = Math.round((tripBudget - totalSpent) * 100) / 100;
        if (diff > 0) {
          finishKind = 'home_leftover';
          const action: BazarLeftoverAction = params.leftoverAction || 'returned_home';
          leftoverAction = action;
          let retAmt = 0;
          let keptAmt = 0;
          if (action === 'added_to_balance') {
            keptAmt = diff;
          } else if (action === 'split') {
            retAmt = Math.min(
              diff,
              Math.max(0, Math.round((params.leftoverReturnedAmount || 0) * 100) / 100)
            );
            keptAmt = Math.max(0, Math.round((diff - retAmt) * 100) / 100);
          } else {
            retAmt = diff;
          }
          leftoverReturnedAmount = retAmt;
          leftoverKeptAmount = keptAmt;
          if (keptAmt > 0) {
            const targetAcc: CashOrReserveAccountId =
              params.returnAccount ||
              params.account ||
              'cash';
            returnAccount = targetAcc;
            createdIncome = {
              id: generateId(),
              amount: keptAmt,
              account: targetAcc,
              date: params.date,
              note: isEn
                ? `${fromWhom} — Bazar leftover`
                : `${fromWhom} থেকে (বাজারের বেঁচে যাওয়া)`,
              source: 'bazar_leftover',
              monthKey: getMonthKeyFromDate(params.date),
              createdAt: now + 10,
              linkedBazarTripId: tripId,
            };
          }
        } else if (diff < 0) {
          finishKind = 'home_extra';
          const extra = Math.abs(diff);
          extraAmount = extra;
          extraPaidAccount = params.extraPaidAccount || params.account;

          let targetFriend = nextFriends.find(
            (f) => f.name.trim().toLowerCase() === fromWhom.toLowerCase()
          );
          if (!targetFriend) {
            targetFriend = {
              id: generateId(),
              name: fromWhom,
              createdAt: now,
            };
            nextFriends = [...nextFriends, targetFriend];
          }

          createdDebtTx = {
            id: generateId(),
            friendId: targetFriend.id,
            type: 'gave',
            amount: extra,
            account: extraPaidAccount,
            date: params.date,
            note: `${isEn ? 'Extra Bazar spending' : 'বাজারের বাড়তি খরচ'} (${topNames}${moreText})`,
            createdAt: now + 15,
            isBazarExtra: true,
            linkedBazarTripId: tripId,
            bazarResolutions: [],
          };
        } else {
          finishKind = 'home_exact';
        }
      } else {
        finishKind = 'own';
        if (params.recordMode === 'single') {
          if (totalSpent > 0) {
            createdExpenses.push({
              id: generateId(),
              amount: totalSpent,
              category: 'food',
              subCategory: 'groceries',
              account: params.account,
              date: params.date,
              note: budgetObj.note?.trim()
                ? `${budgetObj.note.trim()} (${topNames}${moreText})`
                : `${isEn ? 'Bazar' : 'বাজার'} (${topNames}${moreText})`,
              createdAt: now,
              linkedBazarTripId: tripId,
            });
          }
        } else {
          const byGroup = new Map<string, { l1Id: string; l2Id?: string; items: BazarListItem[] }>();
          for (const it of bought) {
            const groupKey = it.l2Id === 'svc_gas_fuel' ? 'svc_gas_fuel' : it.l1Id;
            const existing = byGroup.get(groupKey);
            if (existing) {
              existing.items.push(it);
            } else {
              byGroup.set(groupKey, {
                l1Id: it.l1Id,
                l2Id: it.l2Id === 'svc_gas_fuel' ? 'svc_gas_fuel' : undefined,
                items: [it],
              });
            }
          }
          let idx = 0;
          for (const grp of byGroup.values()) {
            const catSum =
              Math.round(
                grp.items.reduce((s, i) => s + (i.actualTotalPrice || 0), 0) * 100
              ) / 100;
            if (catSum <= 0) continue;
            const groupLabel =
              grp.l2Id === 'svc_gas_fuel'
                ? getBazarNodeName(catalog.l2Map.get('svc_gas_fuel'), lang, isEn ? 'Gas & Fuel' : 'গ্যাস ও জ্বালানি')
                : getBazarNodeName(catalog.l1Map.get(grp.l1Id), lang, grp.l1Id);
            const namesPreview = grp.items
              .slice(0, 3)
              .map((b) => (isEn ? b.nameEn || b.name : b.nameBn || b.name))
              .join(', ');
            const mappedPair = mapBazarL1ToTwoLevelCategory(grp.l1Id, grp.l2Id);
            createdExpenses.push({
              id: generateId(),
              amount: catSum,
              category: mappedPair.category,
              subCategory: mappedPair.subCategory,
              account: params.account,
              date: params.date,
              note: `${groupLabel} (${namesPreview}${grp.items.length > 3 ? '…' : ''})`,
              createdAt: now + idx,
              linkedBazarTripId: tripId,
            });
            idx++;
          }
        }
      }

      const boughtItemIds = new Set(bought.map((b) => b.id));
      const nextLogs = (prev.bazarPurchaseLog || []).map((rec) =>
        rec.tripId === 'active' && rec.listItemId && boughtItemIds.has(rec.listItemId)
          ? { ...rec, tripId, date: params.date }
          : rec
      );

      const newTrip: BazarFinishedTrip = {
        id: tripId,
        date: params.date,
        account:
          sourceType === 'own_money' || tripBudget <= 0
            ? params.account
            : extraPaidAccount || returnAccount || params.account,
        recordMode: params.recordMode,
        totalSpent,
        budget: tripBudget,
        note: budgetObj.note?.trim() || undefined,
        sourceType,
        fromWhom,
        leftoverAction,
        leftoverReturnedAmount,
        leftoverKeptAmount,
        returnAccount,
        extraAmount,
        extraPaidAccount,
        items: bought,
        linkedExpenseIds: createdExpenses.map((e) => e.id),
        linkedIncomeId: createdIncome?.id,
        linkedDebtTxId: createdDebtTx?.id,
        createdAt: now,
      };

      const usedAccRaw =
        sourceType === 'own_money' || tripBudget <= 0
          ? params.account
          : extraPaidAccount || returnAccount || prev.settings.lastUsedAccount;
      const usedAcc = isCashAccount(usedAccRaw)
        ? usedAccRaw
        : prev.settings.lastUsedAccount;

      return {
        ...prev,
        friends: nextFriends,
        bazarList: remaining,
        bazarBudget: {
          ...budgetObj,
          tripBudget: 0,
          note: '',
        },
        bazarHistory: [...(prev.bazarHistory || []), newTrip],
        bazarPurchaseLog: nextLogs,
        expenses: [...prev.expenses, ...createdExpenses],
        incomes: createdIncome ? [...prev.incomes, createdIncome] : prev.incomes,
        debtTransactions: createdDebtTx
          ? [...prev.debtTransactions, createdDebtTx]
          : prev.debtTransactions,
        settings: {
          ...prev.settings,
          lastUsedAccount: usedAcc,
          onboardingDismissed: true,
        },
      };
    });

    const resolvedKind = finishKind as FinishKind;
    if (resolvedKind === 'home_extra') {
      notify(
        isEn
          ? 'Bazar finished & extra paid recorded as receivable'
          : 'বাজার শেষ! বাড়তি খরচ পাওনা হিসেবে যুক্ত হয়েছে'
      );
    } else if (resolvedKind === 'home_leftover') {
      notify(
        isEn
          ? 'Bazar finished & leftover settled'
          : 'বাজার শেষ! বেঁচে যাওয়া টাকার হিসাব সেভ হয়েছে'
      );
    } else if (resolvedKind === 'home_exact') {
      notify(isEn ? 'Bazar trip closed cleanly' : 'বাজার শেষ! হিসাব সমান সমান মিলেছে');
    } else {
      notify(
        isEn
          ? 'Bazar trip saved to Daily Expenses'
          : 'বাজার শেষ! খরচ দৈনিক খরচে সেভ হয়েছে'
      );
    }
  };

  const handleDeleteFinishedBazarTrip = (tripId: string) => {
    const cur = dataRef.current;
    const target = (cur.bazarHistory || []).find((t) => t.id === tripId);
    if (!target) return;
    const linkedExpSet = new Set(target.linkedExpenseIds || []);
    const linkedDebt = target.linkedDebtTxId
      ? cur.debtTransactions.find((d) => d.id === target.linkedDebtTxId)
      : undefined;
    for (const res of linkedDebt?.bazarResolutions || []) {
      if (res.linkedExpenseId) linkedExpSet.add(res.linkedExpenseId);
    }
    for (const st of linkedDebt?.settlements || []) {
      if (st.linkedExpenseId) linkedExpSet.add(st.linkedExpenseId);
    }
    const removedExpenses = cur.expenses.filter(
      (e) =>
        e.linkedBazarTripId === tripId ||
        linkedExpSet.has(e.id) ||
        (target.linkedDebtTxId && e.linkedDebtTxId === target.linkedDebtTxId)
    );
    const removedIncomes = cur.incomes.filter(
      (i) => i.id === target.linkedIncomeId || i.linkedBazarTripId === tripId
    );
    const removedDebtTxs = cur.debtTransactions.filter(
      (d) => d.id === target.linkedDebtTxId || d.linkedBazarTripId === tripId
    );
    const removedTransfers = target.linkedTransferId
      ? cur.transfers.filter((tr) => tr.id === target.linkedTransferId)
      : [];
    const removedLogs = (cur.bazarPurchaseLog || []).filter((r) => r.tripId === tripId);
    const titleBn = target.note?.trim() || target.fromWhom || 'বাজারের হিসাব';
    const titleEn = target.note?.trim() || target.fromWhom || 'Bazar Trip';
    moveToTrash('bazar_trip', `বাজার: ${titleBn}`, `Bazar: ${titleEn}`, {
      emoji: '🛒',
      amount: target.totalSpent,
      partyOrSubject: target.fromWhom || undefined,
      bazarHistory: [target],
      bazarPurchaseLog: removedLogs,
      expenses: removedExpenses,
      incomes: removedIncomes,
      debtTransactions: removedDebtTxs,
      transfers: removedTransfers,
    });
  };

  const handleSaveBazarTemplate = (name: string) => {
    updateData((prev) => {
      const items = (prev.bazarList || []).map((i) => ({
        catalogId: i.catalogId,
        l1Id: i.l1Id,
        l2Id: i.l2Id,
        name: i.name,
        nameBn: i.nameBn,
        nameEn: i.nameEn,
        varietyNote: i.varietyNote,
        cylinderSize: i.cylinderSize,
        plannedQty: i.plannedQty,
        unit: i.unit,
        estimatedPrice: i.estimatedPrice,
        shopName: i.shopName,
        note: i.note,
      }));
      const tpl: BazarSavedTemplate = {
        id: generateId(),
        name,
        budget:
          prev.bazarBudget?.tripBudget > 0 ? prev.bazarBudget.tripBudget : undefined,
        items,
        createdAt: Date.now(),
      };
      return {
        ...prev,
        bazarTemplates: [...(prev.bazarTemplates || []), tpl],
      };
    });
    notify(isEn ? 'Bazar template saved' : 'বাজার টেমপ্লেট সেভ হয়েছে');
  };

  const handleLoadBazarTemplate = (tpl: BazarSavedTemplate) => {
    updateData((prev) => {
      const existingMax = (prev.bazarList || []).reduce(
        (m, i) => Math.max(m, i.order),
        0
      );
      const existingKeys = new Set(
        (prev.bazarList || []).map((i) => makeBazarItemKey(i))
      );
      const toAdd: BazarListItem[] = [];
      tpl.items.forEach((it, idx) => {
        const key = makeBazarItemKey(it);
        if (!existingKeys.has(key)) {
          toAdd.push({
            ...it,
            id: generateId(),
            order: existingMax + idx + 1,
            bought: false,
            createdAt: Date.now() + idx,
          });
        }
      });
      return {
        ...prev,
        bazarList: [...(prev.bazarList || []), ...toAdd],
        bazarBudget:
          tpl.budget && tpl.budget > 0 && prev.bazarBudget.tripBudget === 0
            ? { ...prev.bazarBudget, tripBudget: tpl.budget }
            : prev.bazarBudget,
      };
    });
    notify(isEn ? `Loaded "${tpl.name}"` : `"${tpl.name}" লিস্টে যোগ হয়েছে`);
  };

  const handleDeleteBazarTemplate = (id: string) => {
    const target = (dataRef.current.bazarTemplates || []).find((t) => t.id === id);
    if (!target) return;
    moveToTrash(
      'template',
      `বাজার টেমপ্লেট: ${target.name}`,
      `Bazar Template: ${target.name}`,
      {
        subKind: 'bazar_template',
        emoji: '🛒',
        amount: target.budget,
        bazarTemplates: [target],
      }
    );
  };

  const handleSaveBazarCustomNode = (input: {
    level: 1 | 2 | 3;
    l1Id?: string;
    l2Id?: string;
    nameBn: string;
    nameEn: string;
    defaultUnit?: BazarUnit;
    isService?: boolean;
  }): { id: string; l1Id?: string; l2Id?: string } => {
    const id = `bazar_c_${generateId()}`;
    updateData((prev) => {
      const nodes = prev.bazarCustomNodes || {
        customL1: [],
        customL2: [],
        customL3: [],
        renamedNodes: {},
        hiddenNodeIds: [],
      };
      if (input.level === 1) {
        const nextL1: BazarCatalogLevel1 = {
          id,
          nameBn: input.nameBn,
          nameEn: input.nameEn,
          order: 50 + nodes.customL1.length,
        };
        return {
          ...prev,
          bazarCustomNodes: {
            ...nodes,
            customL1: [...nodes.customL1, nextL1],
          },
        };
      }
      if (input.level === 2) {
        const nextL2: BazarCatalogLevel2 = {
          id,
          l1Id: input.l1Id || 'others',
          nameBn: input.nameBn,
          nameEn: input.nameEn,
        };
        return {
          ...prev,
          bazarCustomNodes: {
            ...nodes,
            customL2: [...nodes.customL2, nextL2],
          },
        };
      }
      const nextL3: BazarCatalogLevel3 = {
        id,
        l1Id: input.l1Id || 'others',
        l2Id: input.l2Id || 'other_general',
        nameBn: input.nameBn,
        nameEn: input.nameEn,
        defaultUnit: input.defaultUnit || 'pcs',
        isService: input.isService,
      };
      return {
        ...prev,
        bazarCustomNodes: {
          ...nodes,
          customL3: [...nodes.customL3, nextL3],
        },
      };
    });
    return { id, l1Id: input.l1Id, l2Id: input.l2Id };
  };

  const handleRenameBazarNode = (nodeId: string, nameBn: string, nameEn: string) => {
    updateData((prev) => {
      const nodes = prev.bazarCustomNodes || {
        customL1: [],
        customL2: [],
        customL3: [],
        renamedNodes: {},
        hiddenNodeIds: [],
      };
      return {
        ...prev,
        bazarCustomNodes: {
          ...nodes,
          renamedNodes: {
            ...(nodes.renamedNodes || {}),
            [nodeId]: { nameBn, nameEn },
          },
        },
      };
    });
  };

  const handleToggleHideBazarNode = (nodeId: string) => {
    updateData((prev) => {
      const nodes = prev.bazarCustomNodes || {
        customL1: [],
        customL2: [],
        customL3: [],
        renamedNodes: {},
        hiddenNodeIds: [],
      };
      const hidden = nodes.hiddenNodeIds || [];
      const exists = hidden.includes(nodeId);
      return {
        ...prev,
        bazarCustomNodes: {
          ...nodes,
          hiddenNodeIds: exists
            ? hidden.filter((x) => x !== nodeId)
            : [...hidden, nodeId],
        },
      };
    });
  };

  // =========================================================================
  // FAMILY ERRANDS (কাজ) & TRASH HANDLERS
  // =========================================================================
  const handleCreateErrand = (payload: {
    title: string;
    categoryId: string;
    subCategoryId?: string;
    fromWhom: string;
    budgetReceived: number;
    date: string;
    note?: string;
    saveAsTemplate?: boolean;
  }) => {
    const now = Date.now();
    const resolvedPair = resolveErrandTwoLevelCategory(
      payload.categoryId,
      payload.subCategoryId,
      dataRef.current.errandCategories,
      dataRef.current.customCategories,
      dataRef.current.customParentCategories
    );
    const newErrand: FamilyErrand = {
      id: generateId(),
      title: payload.title.trim(),
      categoryId: resolvedPair.category,
      subCategoryId: resolvedPair.subCategory,
      fromWhom: payload.fromWhom.trim() || (isEn ? 'Home' : 'বাড়ি'),
      date: payload.date,
      budgetReceived: roundMoney(payload.budgetReceived),
      extraCashHistory: [],
      lines: [],
      status: 'active',
      note: payload.note?.trim() || undefined,
      createdAt: now,
    };

    updateData((prev) => {
      let nextTemplates = prev.errandTemplates || STARTER_ERRAND_TEMPLATES;
      if (payload.saveAsTemplate) {
        const errCat = (prev.errandCategories || []).find(
          (c) => c.id === payload.categoryId || c.id === resolvedPair.subCategory
        );
        nextTemplates = [
          ...nextTemplates,
          {
            id: generateId(),
            titleBn: payload.title.trim(),
            titleEn: payload.title.trim(),
            categoryId: resolvedPair.category,
            subCategoryId: resolvedPair.subCategory,
            emoji: errCat?.emoji || '📋',
            defaultBudget: roundMoney(payload.budgetReceived),
            defaultFromWhom: payload.fromWhom.trim() || undefined,
            createdAt: now,
          },
        ];
      }
      return {
        ...prev,
        errands: [...(prev.errands || []), newErrand],
        errandTemplates: nextTemplates,
        settings: { ...prev.settings, onboardingDismissed: true },
      };
    });
    notify(isEn ? `Created "${newErrand.title}"` : `"${newErrand.title}" কাজ শুরু হয়েছে`);
  };

  const handleUpdateErrand = (
    errandId: string,
    payload: {
      title: string;
      categoryId: string;
      subCategoryId?: string;
      fromWhom: string;
      budgetReceived: number;
      date: string;
      note?: string;
    }
  ) => {
    updateData((prev) => {
      const resolvedPair = resolveErrandTwoLevelCategory(
        payload.categoryId,
        payload.subCategoryId,
        prev.errandCategories,
        prev.customCategories,
        prev.customParentCategories
      );
      return {
        ...prev,
        errands: (prev.errands || []).map((e) =>
          e.id === errandId
            ? {
                ...e,
                title: payload.title.trim(),
                categoryId: resolvedPair.category,
                subCategoryId: resolvedPair.subCategory,
                fromWhom: payload.fromWhom.trim() || e.fromWhom,
                budgetReceived: roundMoney(payload.budgetReceived),
                date: payload.date,
                note: payload.note?.trim() || undefined,
              }
            : e
        ),
      };
    });
    notify(isEn ? 'Errand updated' : 'কাজের তথ্য আপডেট হয়েছে');
  };

  const handleDeleteErrand = (errandId: string) => {
    const cur = dataRef.current;
    const target = (cur.errands || []).find((e) => e.id === errandId);
    if (!target) return;
    const linkedExpenses = cur.expenses.filter(
      (exp) =>
        exp.linkedErrandId === errandId ||
        exp.id === target.linkedWriteoffExpenseId ||
        target.lines.some((l) => l.linkedExpenseId === exp.id)
    );
    const linkedIncomes = cur.incomes.filter(
      (inc) => inc.linkedErrandId === errandId || inc.id === target.linkedIncomeId
    );
    const linkedDebts = cur.debtTransactions.filter(
      (tx) => tx.linkedErrandId === errandId || tx.id === target.linkedDebtTxId
    );
    const spentTotal = target.lines.reduce((s, l) => s + l.amount, 0);
    moveToTrash('errand', `কাজ: ${target.title}`, `Errand: ${target.title}`, {
      emoji: '🧾',
      amount: spentTotal || target.budgetReceived,
      partyOrSubject: target.fromWhom || undefined,
      debtTransactions: linkedDebts,
      expenses: linkedExpenses,
      incomes: linkedIncomes,
      errands: [target],
    });
  };

  const handleAddErrandExtraCash = (
    errandId: string,
    amount: number,
    date: string,
    note?: string
  ) => {
    const cleanAmt = roundMoney(amount);
    if (cleanAmt <= 0) return;
    updateData((prev) => ({
      ...prev,
      errands: (prev.errands || []).map((e) =>
        e.id === errandId
          ? {
              ...e,
              extraCashHistory: [
                ...(e.extraCashHistory || []),
                {
                  id: generateId(),
                  amount: cleanAmt,
                  date,
                  note: note?.trim() || undefined,
                  createdAt: Date.now(),
                },
              ],
            }
          : e
      ),
    }));
    notify(isEn ? 'Extra home cash added' : 'বাড়তি পাওয়া টাকা যোগ হয়েছে');
  };

  const handleSaveErrandSpendingLine = (
    errandId: string,
    line: {
      title: string;
      amount: number;
      categoryId: string;
      subCategoryId?: string;
      date: string;
      paidFrom: 'home_budget' | 'own_money';
      ownAccount?: CashAccountId;
      receiptPhotoDataUrl?: string;
      note?: string;
    },
    editLineId?: string
  ) => {
    updateData((prev) => {
      const errand = (prev.errands || []).find((e) => e.id === errandId);
      if (!errand) return prev;
      const now = Date.now();
      const lineId = editLineId || generateId();
      const oldLine = editLineId ? errand.lines.find((l) => l.id === editLineId) : undefined;
      const errPair = resolveErrandTwoLevelCategory(
        line.categoryId,
        line.subCategoryId,
        prev.errandCategories,
        prev.customCategories,
        prev.customParentCategories
      );

      let nextExpenses = [...prev.expenses];
      let linkedExpenseId: string | undefined;

      if (line.paidFrom === 'own_money') {
        const usedAccount = line.ownAccount || prev.settings.lastUsedAccount || 'cash';
        const existingExpId = oldLine?.linkedExpenseId;
        const expNote = `${errand.title} — ${line.title.trim()}`;
        if (existingExpId && nextExpenses.some((e) => e.id === existingExpId)) {
          linkedExpenseId = existingExpId;
          nextExpenses = nextExpenses.map((e) =>
            e.id === existingExpId
              ? {
                  ...e,
                  amount: roundMoney(line.amount),
                  category: errPair.category,
                  subCategory: errPair.subCategory,
                  account: usedAccount,
                  date: line.date,
                  note: expNote,
                  linkedErrandId: errandId,
                  linkedErrandLineId: lineId,
                  noteMeta: {
                    kind: 'errand_own_expense',
                    errandTitle: errand.title,
                    itemTitle: line.title.trim(),
                  },
                }
              : e
          );
        } else {
          linkedExpenseId = generateId();
          nextExpenses.push({
            id: linkedExpenseId,
            amount: roundMoney(line.amount),
            category: errPair.category,
            subCategory: errPair.subCategory,
            account: usedAccount,
            date: line.date,
            note: expNote,
            createdAt: now,
            linkedErrandId: errandId,
            linkedErrandLineId: lineId,
            noteMeta: {
              kind: 'errand_own_expense',
              errandTitle: errand.title,
              itemTitle: line.title.trim(),
            },
          });
        }
      } else if (oldLine?.linkedExpenseId) {
        nextExpenses = nextExpenses.filter(
          (e) => e.id !== oldLine.linkedExpenseId && e.linkedErrandLineId !== lineId
        );
      }

      const savedLine = {
        id: lineId,
        title: line.title.trim(),
        amount: roundMoney(line.amount),
        categoryId: errPair.category,
        subCategoryId: errPair.subCategory,
        date: line.date,
        paidFrom: line.paidFrom,
        ownAccount: line.paidFrom === 'own_money' ? line.ownAccount || 'cash' : undefined,
        linkedExpenseId,
        receiptPhotoDataUrl: line.receiptPhotoDataUrl,
        note: line.note?.trim() || undefined,
        createdAt: oldLine ? oldLine.createdAt : now,
      };

      const nextLines = editLineId
        ? errand.lines.map((l) => (l.id === editLineId ? savedLine : l))
        : [...errand.lines, savedLine];

      return {
        ...prev,
        errands: (prev.errands || []).map((e) =>
          e.id === errandId ? { ...e, lines: nextLines } : e
        ),
        expenses: nextExpenses,
        settings:
          line.paidFrom === 'own_money' && line.ownAccount
            ? { ...prev.settings, lastUsedAccount: line.ownAccount }
            : prev.settings,
      };
    });
    notify(
      editLineId
        ? isEn
          ? 'Spending item updated'
          : 'খরচের আইটেম আপডেট হয়েছে'
        : isEn
          ? 'Spending item added'
          : 'খরচের আইটেম যোগ হয়েছে'
    );
  };

  const handleDeleteErrandSpendingLine = (errandId: string, lineId: string) => {
    updateData((prev) => {
      const errand = (prev.errands || []).find((e) => e.id === errandId);
      if (!errand) return prev;
      const targetLine = errand.lines.find((l) => l.id === lineId);
      return {
        ...prev,
        errands: (prev.errands || []).map((e) =>
          e.id === errandId
            ? { ...e, lines: e.lines.filter((l) => l.id !== lineId) }
            : e
        ),
        expenses: prev.expenses.filter(
          (e) => e.id !== targetLine?.linkedExpenseId && e.linkedErrandLineId !== lineId
        ),
      };
    });
    notify(isEn ? 'Spending item removed' : 'খরচের আইটেম মুছে ফেলা হয়েছে');
  };

  const handleFinishErrand = (
    errandId: string,
    params: {
      date: string;
      leftoverAction?: ErrandLeftoverAction;
      leftoverReturnedAmount?: number;
      leftoverKeptAmount?: number;
      returnAccount?: CashOrReserveAccountId;
      extraResolution?: 'receivable' | 'writeoff';
      extraPaidAccount?: CashAccountId;
    }
  ) => {
    updateData((prev) => {
      const errand = (prev.errands || []).find((e) => e.id === errandId);
      if (!errand || errand.status === 'completed') return prev;
      const now = Date.now();
      const totalHomeCash = roundMoney(
        (errand.budgetReceived || 0) +
          (errand.extraCashHistory || []).reduce((s, x) => s + x.amount, 0)
      );
      const homeSpent = roundMoney(
        (errand.lines || [])
          .filter((l) => l.paidFrom === 'home_budget')
          .reduce((s, l) => s + l.amount, 0)
      );
      const diff = roundMoney(totalHomeCash - homeSpent);
      const fromWhom = errand.fromWhom?.trim() || (isEn ? 'Home' : 'বাড়ি');
      const errPair = resolveErrandTwoLevelCategory(
        errand.categoryId,
        errand.subCategoryId,
        prev.errandCategories,
        prev.customCategories,
        prev.customParentCategories
      );

      let leftoverAction: ErrandLeftoverAction | undefined;
      let leftoverReturnedAmount: number | undefined;
      let leftoverKeptAmount: number | undefined;
      let returnAccount: CashOrReserveAccountId | undefined;
      let linkedIncomeId: string | undefined;
      let extraPaidByOwn: number | undefined;
      let extraPaidAccount: CashAccountId | undefined;
      let extraResolution: 'receivable' | 'writeoff' | undefined;
      let linkedDebtTxId: string | undefined;
      let linkedWriteoffExpenseId: string | undefined;

      let nextFriends = [...prev.friends];
      const nextExpenses = [...prev.expenses];
      const nextIncomes = [...prev.incomes];
      const nextDebtTxs = [...prev.debtTransactions];

      if (diff > 0) {
        const action: ErrandLeftoverAction = params.leftoverAction || 'returned_home';
        leftoverAction = action;
        let retAmt = 0;
        let keptAmt = 0;
        if (action === 'kept_own_balance') {
          keptAmt = diff;
        } else if (action === 'split') {
          retAmt = Math.min(diff, Math.max(0, roundMoney(params.leftoverReturnedAmount || 0)));
          keptAmt = Math.max(0, roundMoney(diff - retAmt));
        } else {
          retAmt = diff;
        }
        leftoverReturnedAmount = retAmt;
        leftoverKeptAmount = keptAmt;
        if (keptAmt > 0) {
          const targetAcc = params.returnAccount || prev.settings.lastUsedAccount || 'cash';
          returnAccount = targetAcc;
          linkedIncomeId = generateId();
          nextIncomes.push({
            id: linkedIncomeId,
            amount: keptAmt,
            account: targetAcc,
            date: params.date,
            note: isEn
              ? `${fromWhom} — ${errand.title} leftover`
              : `${fromWhom} থেকে (${errand.title} বেঁচে যাওয়া)`,
            source: 'errand_leftover',
            monthKey: getMonthKeyFromDate(params.date),
            createdAt: now,
            linkedErrandId: errand.id,
            noteMeta: {
              kind: 'errand_leftover_income',
              fromWhom,
              errandTitle: errand.title,
            },
          });
        }
      } else if (diff < 0) {
        const extra = Math.abs(diff);
        const defCash: CashAccountId = isCashAccount(prev.settings.lastUsedAccount) ? prev.settings.lastUsedAccount : 'cash';
        extraPaidByOwn = extra;
        extraPaidAccount = params.extraPaidAccount || defCash;
        extraResolution = params.extraResolution || 'receivable';

        if (extraResolution === 'writeoff') {
          linkedWriteoffExpenseId = generateId();
          nextExpenses.push({
            id: linkedWriteoffExpenseId,
            amount: extra,
            category: errPair.category,
            subCategory: errPair.subCategory,
            account: extraPaidAccount,
            date: params.date,
            note: `${fromWhom} — ${errand.title}`,
            createdAt: now,
            linkedErrandId: errand.id,
            isErrandWriteoff: false,
            noteMeta: {
              kind: 'errand_writeoff',
              partyName: fromWhom,
              errandTitle: errand.title,
            },
          });
        } else {
          let targetFriend = nextFriends.find(
            (f) => f.name.trim().toLowerCase() === fromWhom.toLowerCase()
          );
          if (!targetFriend) {
            targetFriend = {
              id: generateId(),
              name: fromWhom,
              createdAt: now,
            };
            nextFriends = [...nextFriends, targetFriend];
          }
          linkedDebtTxId = generateId();
          nextDebtTxs.push({
            id: linkedDebtTxId,
            friendId: targetFriend.id,
            type: 'gave',
            amount: extra,
            account: extraPaidAccount,
            date: params.date,
            note: `${isEn ? 'Extra Family Errand' : 'ফ্যামিলি কাজের বাড়তি খরচ'}: ${errand.title}`,
            createdAt: now,
            isBazarExtra: true,
            isErrandExtra: true,
            linkedErrandId: errand.id,
            bazarResolutions: [],
            noteMeta: {
              kind: 'errand_extra',
              partyName: fromWhom,
              errandTitle: errand.title,
            },
          });
        }
      }

      const updatedErrand: FamilyErrand = {
        ...errand,
        status: 'completed',
        completedAt: now,
        completedDate: params.date,
        leftoverAction,
        leftoverReturnedAmount,
        leftoverKeptAmount,
        returnAccount,
        linkedIncomeId,
        extraPaidByOwn,
        extraPaidAccount,
        extraResolution,
        linkedDebtTxId,
        linkedWriteoffExpenseId,
      };

      return {
        ...prev,
        friends: nextFriends,
        errands: (prev.errands || []).map((e) => (e.id === errandId ? updatedErrand : e)),
        expenses: nextExpenses,
        incomes: nextIncomes,
        debtTransactions: nextDebtTxs,
        settings: extraPaidAccount || returnAccount
          ? { ...prev.settings, lastUsedAccount: extraPaidAccount || returnAccount! }
          : prev.settings,
      };
    });
    notify(isEn ? 'Errand finished & settled' : 'কাজ সম্পন্ন হয়েছে এবং হিসাব সেভ হয়েছে');
  };

  const handleReopenErrand = (errandId: string) => {
    updateData((prev) => {
      const errand = (prev.errands || []).find((e) => e.id === errandId);
      if (!errand) return prev;
      const linkedDebt = errand.linkedDebtTxId
        ? prev.debtTransactions.find((t) => t.id === errand.linkedDebtTxId)
        : undefined;
      const resolutionExpIds = new Set(
        (linkedDebt?.bazarResolutions || [])
          .map((r) => r.linkedExpenseId)
          .filter((v): v is string => Boolean(v))
      );

      return {
        ...prev,
        errands: (prev.errands || []).map((e) =>
          e.id === errandId
            ? {
                ...e,
                status: 'active',
                completedAt: undefined,
                completedDate: undefined,
                leftoverAction: undefined,
                leftoverReturnedAmount: undefined,
                leftoverKeptAmount: undefined,
                returnAccount: undefined,
                linkedIncomeId: undefined,
                extraPaidByOwn: undefined,
                extraPaidAccount: undefined,
                extraResolution: undefined,
                linkedDebtTxId: undefined,
                linkedWriteoffExpenseId: undefined,
              }
            : e
        ),
        incomes: errand.linkedIncomeId
          ? prev.incomes.filter((i) => i.id !== errand.linkedIncomeId)
          : prev.incomes,
        debtTransactions: errand.linkedDebtTxId
          ? prev.debtTransactions.filter((t) => t.id !== errand.linkedDebtTxId)
          : prev.debtTransactions,
        expenses: prev.expenses.filter(
          (exp) =>
            exp.id !== errand.linkedWriteoffExpenseId &&
            !resolutionExpIds.has(exp.id) &&
            (!errand.linkedDebtTxId || exp.linkedDebtTxId !== errand.linkedDebtTxId)
        ),
      };
    });
    notify(isEn ? 'Errand reopened' : 'কাজ পুনরায় চালু হয়েছে');
  };

  const handleDeleteErrandTemplate = (templateId: string) => {
    const target = (dataRef.current.errandTemplates || []).find(
      (t) => t.id === templateId
    );
    if (!target) return;
    moveToTrash(
      'template',
      `কাজের টেমপ্লেট: ${target.titleBn}`,
      `Errand Template: ${target.titleEn}`,
      {
        subKind: 'errand_template',
        emoji: target.emoji || '📋',
        errandTemplates: [target],
      }
    );
  };

  const handleRestoreTrash = (trashId: string, mode: 'ask' | 'partial' = 'ask') => {
    const cur = dataRef.current;
    const entryNow = (cur.trash || []).find((t) => t.id === trashId);
    if (!entryNow) return;

    const analysisNow = analyzeTrashRestore(entryNow, cur);
    if (mode === 'ask' && analysisNow.hasConflict) {
      setPendingTrashConflict({ entry: entryNow, analysis: analysisNow });
      return;
    }

    updateData((prev) => {
      const entry = (prev.trash || []).find((t) => t.id === trashId);
      if (!entry) return prev;

      const analysis = analyzeTrashRestore(entry, prev);

      const sanitizedExpenses = analysis.validExpenses.map((exp) => {
        const stripDebt = analysis.stripExpenseDebtLinks.has(exp.id);
        const stripUp = analysis.stripExpenseUpcomingLinks.has(exp.id);
        const stripEst = analysis.stripExpenseEstimatedLinks.has(exp.id);
        const stripLoan = analysis.stripExpenseLoanLinks.has(exp.id);
        if (!stripDebt && !stripUp && !stripEst && !stripLoan) return exp;
        return {
          ...exp,
          ...(stripDebt
            ? {
                linkedDebtTxId: undefined,
                linkedDebtSettlementId: undefined,
                linkedBatchId: undefined,
                isStoreCreditPayment: undefined,
                isBazarWriteoff: undefined,
              }
            : {}),
          ...(stripUp ? { linkedUpcomingId: undefined } : {}),
          ...(stripEst ? { linkedEstimatedId: undefined } : {}),
          ...(stripLoan
            ? { linkedLoanId: undefined, linkedLoanRepaymentId: undefined }
            : {}),
        };
      });

      const nextFriends = [...prev.friends, ...analysis.validFriends];
      let nextExpenses = [...prev.expenses, ...sanitizedExpenses];
      const nextIncomes = [...prev.incomes, ...analysis.validIncomes];
      const nextTransfers = [...prev.transfers, ...analysis.validTransfers];
      let nextUpcoming = [...prev.upcoming, ...analysis.validUpcoming];
      let nextEstimated = [
        ...(prev.estimatedExpenses || []),
        ...analysis.validEstimated,
      ];
      const sanitizedDebtTxs = analysis.validDebtTransactions.map((dt) => {
        const stripEst = analysis.stripDebtEstimatedLinks.has(dt.id);
        const stripUp = analysis.stripDebtUpcomingLinks.has(dt.id);
        if (!stripEst && !stripUp) return dt;
        return {
          ...dt,
          ...(stripEst ? { linkedEstimatedId: undefined } : {}),
          ...(stripUp ? { linkedUpcomingId: undefined } : {}),
        };
      });
      let nextDebtTxs = [...prev.debtTransactions, ...sanitizedDebtTxs];

      // If a restored estimated item was completed in "already recorded" mode, re-attach unlinked expenses & loan/credit records that still exist
      for (const restoredEst of analysis.validEstimated) {
        if (!restoredEst.completed || !isEstimatedLinkedFromExisting(restoredEst)) continue;
        const origExpIds = new Set(getEstimatedLinkedExpenseIds(restoredEst));
        const origDebtIds = new Set(getEstimatedLinkedDebtIds(restoredEst));
        const curExpIds = new Set(nextExpenses.map((e) => e.id));
        const eligibleDebtIdSet = new Set(
          nextDebtTxs
            .filter(
              (dt) =>
                origDebtIds.has(dt.id) &&
                !dt.linkedEstimatedId &&
                isDebtTxEligibleForEstimatedLink(
                  dt,
                  curExpIds,
                  nextEstimated,
                  restoredEst.id,
                  nextUpcoming,
                  nextExpenses
                )
            )
            .map((dt) => dt.id)
        );
        nextExpenses = nextExpenses.map((e) =>
          origExpIds.has(e.id) &&
          !e.linkedEstimatedId &&
          isExpenseEligibleForEstimatedLink(e, restoredEst.id, {
            debtTransactions: nextDebtTxs,
            estimatedItems: nextEstimated,
            upcomingItems: nextUpcoming,
            selectedDebtTxIds: eligibleDebtIdSet,
          })
            ? { ...e, linkedEstimatedId: restoredEst.id }
            : e
        );
        nextDebtTxs = nextDebtTxs.map((dt) =>
          eligibleDebtIdSet.has(dt.id) ? { ...dt, linkedEstimatedId: restoredEst.id } : dt
        );
        nextEstimated = nextEstimated.map((e) =>
          e.id === restoredEst.id
            ? recomputeEstimatedFromExpenses(e, nextExpenses, nextDebtTxs)
            : e
        );
      }

      // If a restored fixed bill was completed in "already recorded" mode, re-attach unlinked expenses & loan/credit records that still exist
      for (const restoredUp of analysis.validUpcoming) {
        if (!restoredUp.completed || !isUpcomingLinkedFromExisting(restoredUp)) continue;
        const origExpIds = new Set(getUpcomingLinkedExpenseIds(restoredUp));
        const origDebtIds = new Set(getUpcomingLinkedDebtIds(restoredUp));
        const curExpIds = new Set(nextExpenses.map((e) => e.id));
        const eligibleDebtIdSet = new Set(
          nextDebtTxs
            .filter(
              (dt) =>
                origDebtIds.has(dt.id) &&
                !dt.linkedUpcomingId &&
                isDebtTxEligibleForUpcomingLink(
                  dt,
                  curExpIds,
                  nextUpcoming,
                  nextEstimated,
                  restoredUp.id,
                  nextExpenses
                )
            )
            .map((dt) => dt.id)
        );
        nextExpenses = nextExpenses.map((e) =>
          origExpIds.has(e.id) &&
          !e.linkedUpcomingId &&
          isExpenseEligibleForUpcomingLink(e, restoredUp.id, {
            debtTransactions: nextDebtTxs,
            estimatedItems: nextEstimated,
            upcomingItems: nextUpcoming,
            selectedDebtTxIds: eligibleDebtIdSet,
          })
            ? { ...e, linkedUpcomingId: restoredUp.id }
            : e
        );
        nextDebtTxs = nextDebtTxs.map((dt) =>
          eligibleDebtIdSet.has(dt.id) ? { ...dt, linkedUpcomingId: restoredUp.id } : dt
        );
        nextUpcoming = nextUpcoming.map((u) =>
          u.id === restoredUp.id
            ? recomputeUpcomingFromExpenses(
                u,
                nextExpenses,
                nextDebtTxs,
                prev.settings.lastUsedAccount || 'cash'
              )
            : u
        );
      }
      const nextBazarHistory = [
        ...(prev.bazarHistory || []),
        ...analysis.validBazarHistory,
      ];
      const nextBazarLog = [
        ...(prev.bazarPurchaseLog || []),
        ...analysis.validBazarPurchaseLog,
      ];
      const nextExpenseTemplates = [
        ...(prev.expenseTemplates || []),
        ...analysis.validExpenseTemplates,
      ];
      const nextBazarTemplates = [
        ...(prev.bazarTemplates || []),
        ...analysis.validBazarTemplates,
      ];
      const nextErrandTemplates = [
        ...(prev.errandTemplates || []),
        ...analysis.validErrandTemplates,
      ];
      const nextRecurringTemplates = [
        ...prev.recurringTemplates,
        ...analysis.validRecurringTemplates,
      ];
      const nextSavingsGoals = [
        ...(prev.savingsGoals || []),
        ...analysis.validSavingsGoals,
      ];
      const nextSavingsTransactions = [
        ...(prev.savingsTransactions || []),
        ...analysis.validSavingsTransactions,
      ];
      const nextLoans = [...(prev.loans || []), ...analysis.validLoans];
      const nextLoanRepayments = [
        ...(prev.loanRepayments || []),
        ...analysis.validLoanRepayments,
      ];
      const nextErrands = [...(prev.errands || []), ...analysis.validErrands];

      const nextExpenseIdSet = new Set(nextExpenses.map((e) => e.id));
      const nextDebtIdSet = new Set(nextDebtTxs.map((d) => d.id));

      // Apply modifiedBefore snapshots (upcoming & estimated & split expenses & reconciled debt settlements)
      if (analysis.applicableModifiedUpcomingIds.size > 0 && entry.modifiedBefore?.upcoming) {
        const snapMap = new Map(entry.modifiedBefore.upcoming.map((u) => [u.id, u]));
        nextUpcoming = nextUpcoming.map((u) => {
          if (!analysis.applicableModifiedUpcomingIds.has(u.id)) return u;
          const snap = snapMap.get(u.id);
          if (!snap) return u;
          if (isUpcomingLinkedFromExisting(snap) || isUpcomingLinkedFromExisting(u)) {
            return recomputeUpcomingFromExpenses(
              u.completed ? u : snap,
              nextExpenses,
              nextDebtTxs,
              prev.settings.lastUsedAccount || 'cash'
            );
          }
          const hasConvExp =
            !snap.convertedExpenseId || nextExpenseIdSet.has(snap.convertedExpenseId);
          const hasConvDebt =
            !snap.convertedDebtTxId || nextDebtIdSet.has(snap.convertedDebtTxId);
          if (!hasConvExp || !hasConvDebt) return u;
          return snap;
        });
      }

      if (
        analysis.applicableModifiedEstimatedIds.size > 0 &&
        entry.modifiedBefore?.estimatedExpenses
      ) {
        const snapMap = new Map(
          entry.modifiedBefore.estimatedExpenses.map((e) => [e.id, e])
        );
        nextEstimated = nextEstimated.map((e) => {
          if (!analysis.applicableModifiedEstimatedIds.has(e.id)) return e;
          const snap = snapMap.get(e.id);
          if (!snap) return e;
          if (isEstimatedLinkedFromExisting(snap) || isEstimatedLinkedFromExisting(e)) {
            return recomputeEstimatedFromExpenses(
              e.completed ? e : snap,
              nextExpenses,
              nextDebtTxs
            );
          }
          const hasLinkedExp =
            !snap.linkedExpenseId || nextExpenseIdSet.has(snap.linkedExpenseId);
          return hasLinkedExp ? snap : e;
        });
      }

      if (
        analysis.applicableModifiedSplitExpenseIds.size > 0 &&
        entry.modifiedBefore?.expenses
      ) {
        const snapMap = new Map(entry.modifiedBefore.expenses.map((e) => [e.id, e]));
        nextExpenses = nextExpenses.map((e) => {
          if (!analysis.applicableModifiedSplitExpenseIds.has(e.id)) return e;
          const snap = snapMap.get(e.id);
          if (!snap?.paymentSplit) return e;
          return {
            ...e,
            paymentSplit: snap.paymentSplit.map((p) =>
              p.debtTxId && nextDebtIdSet.has(p.debtTxId) ? p : { ...p, debtTxId: undefined }
            ),
          };
        });
      }

      if (
        analysis.applicableModifiedDebtIds.size > 0 &&
        entry.modifiedBefore?.debtTransactions
      ) {
        for (const snap of entry.modifiedBefore.debtTransactions) {
          if (!analysis.applicableModifiedDebtIds.has(snap.id)) continue;
          const currentTx = nextDebtTxs.find((t) => t.id === snap.id);
          if (!currentTx) continue;

          const existingStIds = new Set((currentTx.settlements || []).map((s) => s.id));
          const missingSettlements = (snap.settlements || []).filter(
            (s) =>
              !existingStIds.has(s.id) &&
              (!s.linkedExpenseId || nextExpenseIdSet.has(s.linkedExpenseId))
          );
          const mergedSettlements = [...(currentTx.settlements || []), ...missingSettlements];

          const existingResIds = new Set(
            (currentTx.bazarResolutions || []).map((r) => r.id)
          );
          const missingRes = (snap.bazarResolutions || []).filter(
            (r) =>
              !existingResIds.has(r.id) &&
              (!r.linkedExpenseId || nextExpenseIdSet.has(r.linkedExpenseId))
          );
          const mergedRes =
            missingRes.length > 0 || (currentTx.bazarResolutions?.length ?? 0) > 0
              ? [...(currentTx.bazarResolutions || []), ...missingRes]
              : currentTx.bazarResolutions;

          const mergedTx: DebtTransaction = {
            ...currentTx,
            settlements: mergedSettlements,
            ...(mergedRes !== undefined ? { bazarResolutions: mergedRes } : {}),
          };

          if (mergedTx.isLoanExpense) {
            const { updatedTx, nextExpenses: reconciledExp } =
              reconcileLoanExpenseTxAndSettlements(mergedTx, nextFriends, nextExpenses);
            nextDebtTxs = nextDebtTxs.map((t) => (t.id === snap.id ? updatedTx : t));
            nextExpenses = reconciledExp;
          } else {
            nextDebtTxs = nextDebtTxs.map((t) => (t.id === snap.id ? mergedTx : t));
          }
        }
      }

      return {
        ...prev,
        friends: nextFriends,
        expenses: nextExpenses,
        incomes: nextIncomes,
        transfers: nextTransfers,
        upcoming: nextUpcoming,
        estimatedExpenses: nextEstimated,
        bazarHistory: nextBazarHistory,
        bazarPurchaseLog: nextBazarLog,
        expenseTemplates: nextExpenseTemplates,
        bazarTemplates: nextBazarTemplates,
        errandTemplates: nextErrandTemplates,
        recurringTemplates: nextRecurringTemplates,
        savingsGoals: nextSavingsGoals,
        savingsTransactions: nextSavingsTransactions,
        loans: nextLoans,
        loanRepayments: nextLoanRepayments,
        errands: nextErrands,
        debtTransactions: nextDebtTxs,
        trash: (prev.trash || []).filter((t) => t.id !== trashId),
      };
    });

    setPendingTrashConflict(null);
    notify(
      analysisNow.canPartialRestore
        ? isEn
          ? 'Restored from Trash'
          : 'ট্র্যাশ থেকে ফিরিয়ে আনা হয়েছে'
        : isEn
          ? 'Removed conflicting item from Trash'
          : 'অমিল আইটেমটি ট্র্যাশ থেকে সরানো হয়েছে'
    );
  };

  const handleDeleteTrashPermanent = (trashId: string) => {
    updateData((prev) => ({
      ...prev,
      trash: (prev.trash || []).filter((t) => t.id !== trashId),
    }));
    notify(isEn ? 'Deleted permanently' : 'স্থায়ীভাবে মুছে ফেলা হয়েছে');
  };

  const handleEmptyTrash = () => {
    updateData((prev) => ({
      ...prev,
      trash: [],
    }));
    notify(isEn ? 'Trash emptied' : 'ট্র্যাশ খালি করা হয়েছে');
  };

  const handleAddFriend = (name: string): Friend => {
    const newFriend: Friend = {
      id: generateId(),
      name,
      createdAt: Date.now(),
    };
    updateData((prev) => ({
      ...prev,
      friends: [...prev.friends, newFriend],
      settings: { ...prev.settings, onboardingDismissed: true },
    }));
    return newFriend;
  };

  const handleDeleteFriend = (friendId: string) => {
    const cur = dataRef.current;
    const targetFriend = cur.friends.find((f) => f.id === friendId);
    if (!targetFriend) return;

    const friendTxs = cur.debtTransactions.filter((t) => t.friendId === friendId);
    const removedTxIds = new Set(friendTxs.map((t) => t.id));
    const removedExpIds = new Set<string>();
    const removedIncIds = new Set<string>();
    for (const tx of friendTxs) {
      if (tx.linkedExpenseId) removedExpIds.add(tx.linkedExpenseId);
      if (tx.linkedIncomeId) removedIncIds.add(tx.linkedIncomeId);
      for (const st of tx.settlements || []) {
        if (st.linkedExpenseId) removedExpIds.add(st.linkedExpenseId);
      }
      for (const res of tx.bazarResolutions || []) {
        if (res.linkedExpenseId) removedExpIds.add(res.linkedExpenseId);
      }
    }

    const removedExpenses = cur.expenses.filter(
      (e) =>
        removedExpIds.has(e.id) ||
        Boolean(e.linkedDebtTxId && removedTxIds.has(e.linkedDebtTxId))
    );
    const actualRemovedExpIds = new Set(removedExpenses.map((e) => e.id));
    const removedIncomes = cur.incomes.filter(
      (i) =>
        removedIncIds.has(i.id) ||
        Boolean(i.linkedDebtTxId && removedTxIds.has(i.linkedDebtTxId))
    );
    const modifiedSplitExpenses = cur.expenses.filter(
      (e) =>
        !actualRemovedExpIds.has(e.id) &&
        e.paymentSplit?.some((p) => p.debtTxId && removedTxIds.has(p.debtTxId))
    );
    const linkedUpcomingIdSet = new Set(
      [
        ...friendTxs.map((t) => t.linkedUpcomingId),
        ...removedExpenses.map((e) => e.linkedUpcomingId),
      ].filter((v): v is string => Boolean(v))
    );
    const modifiedUpcoming = cur.upcoming.filter(
      (u) =>
        linkedUpcomingIdSet.has(u.id) ||
        (u.convertedDebtTxId && removedTxIds.has(u.convertedDebtTxId)) ||
        (u.convertedExpenseId && actualRemovedExpIds.has(u.convertedExpenseId)) ||
        Boolean(u.linkedExpenseIds?.some((eid) => actualRemovedExpIds.has(eid))) ||
        Boolean(u.linkedDebtTxIds?.some((did) => removedTxIds.has(did)))
    );
    const linkedEstimatedIdSet = new Set(
      [
        ...friendTxs.map((t) => t.linkedEstimatedId),
        ...removedExpenses.map((e) => e.linkedEstimatedId),
      ].filter((v): v is string => Boolean(v))
    );
    const modifiedEstimated = (cur.estimatedExpenses || []).filter(
      (est) =>
        linkedEstimatedIdSet.has(est.id) ||
        (est.linkedExpenseId && actualRemovedExpIds.has(est.linkedExpenseId)) ||
        Boolean(est.linkedEstimatedIds?.some((eid) => actualRemovedExpIds.has(eid))) ||
        Boolean(est.linkedDebtTxIds?.some((did) => removedTxIds.has(did)))
    );
    const partyAmount = friendTxs.reduce((s, t) => s + t.amount, 0);
    const isStore = targetFriend.partyType === 'store';

    moveToTrash(
      'party_bundle',
      `${isStore ? 'দোকান' : 'বন্ধু'}: ${targetFriend.name}`,
      `${isStore ? 'Store' : 'Friend'}: ${targetFriend.name}`,
      {
        emoji: isStore ? '🏪' : '👤',
        amount: partyAmount > 0 ? partyAmount : undefined,
        partyOrSubject: targetFriend.name,
        friends: [targetFriend],
        debtTransactions: friendTxs,
        expenses: removedExpenses,
        incomes: removedIncomes,
        modifiedBefore:
          modifiedSplitExpenses.length > 0 ||
          modifiedUpcoming.length > 0 ||
          modifiedEstimated.length > 0
            ? {
                ...(modifiedSplitExpenses.length > 0
                  ? { expenses: modifiedSplitExpenses }
                  : {}),
                ...(modifiedUpcoming.length > 0 ? { upcoming: modifiedUpcoming } : {}),
                ...(modifiedEstimated.length > 0
                  ? { estimatedExpenses: modifiedEstimated }
                  : {}),
              }
            : undefined,
      },
      (filtered) => {
        const { nextEstimated, nextUpcoming } = syncLinkedPlansForIds(
          filtered.estimatedExpenses || [],
          filtered.upcoming,
          filtered.expenses,
          filtered.debtTransactions,
          filtered.settings.lastUsedAccount || 'cash',
          actualRemovedExpIds,
          removedTxIds
        );
        return {
          ...filtered,
          expenses: filtered.expenses.map((e) =>
            e.paymentSplit?.some((p) => p.debtTxId && removedTxIds.has(p.debtTxId))
              ? {
                  ...e,
                  paymentSplit: e.paymentSplit.map((p) =>
                    p.debtTxId && removedTxIds.has(p.debtTxId)
                      ? { ...p, debtTxId: undefined }
                      : p
                  ),
                }
              : e
          ),
          upcoming: nextUpcoming,
          estimatedExpenses: nextEstimated,
        };
      }
    );
  };

  const handleSaveDebtTransaction = (
    tx: Omit<DebtTransaction, 'id' | 'createdAt' | 'linkedExpenseId' | 'linkedIncomeId'>,
    editId?: string,
    options?: { paymentParts?: DebtPaymentSplitPart[]; editSplitGroupId?: string }
  ) => {
    const normalizedParts = options?.paymentParts
      ? summarizePartsByAccount(options.paymentParts)
      : [];
    const hasSplitParts = normalizedParts.length >= 2;
    const editSplitGroupId = options?.editSplitGroupId;

    updateData((prev) => {
      const friendName =
        prev.friends.find((f) => f.id === tx.friendId)?.name || (isEn ? 'Friend' : 'বন্ধু');
      const linkedNote = tx.note.trim() ? `${friendName} (${tx.note.trim()})` : friendName;
      const now = Date.now();
      const txId = editId || generateId();
      const oldTx = editId ? prev.debtTransactions.find((t) => t.id === editId) : undefined;

      // Special sync when editing a loan-funded expense debt
      if (oldTx?.isLoanExpense) {
        const mergedTx: DebtTransaction = {
          ...oldTx,
          ...tx,
          id: txId,
          type: 'took',
          isLoanExpense: true,
          settlements: oldTx.settlements || [],
        };
        const { updatedTx, nextExpenses } = reconcileLoanExpenseTxAndSettlements(
          mergedTx,
          prev.friends,
          prev.expenses
        );
        const nextDebtTxs = prev.debtTransactions.map((t) =>
          t.id === editId ? updatedTx : t
        );
        const touchedExpIds = new Set<string>();
        for (const s of oldTx.settlements || []) {
          if (s.linkedExpenseId) touchedExpIds.add(s.linkedExpenseId);
        }
        for (const s of updatedTx.settlements || []) {
          if (s.linkedExpenseId) touchedExpIds.add(s.linkedExpenseId);
        }
        for (const e of prev.expenses) {
          if (e.linkedDebtTxId === txId) touchedExpIds.add(e.id);
        }
        const synced = syncLinkedPlansForIds(
          prev.estimatedExpenses || [],
          prev.upcoming,
          nextExpenses,
          nextDebtTxs,
          prev.settings.lastUsedAccount || 'cash',
          touchedExpIds,
          new Set([txId])
        );

        return {
          ...prev,
          debtTransactions: nextDebtTxs,
          expenses: nextExpenses,
          estimatedExpenses: synced.nextEstimated,
          upcoming: synced.nextUpcoming,
        };
      }

      const cleanDisc =
        tx.type === 'repayment_paid'
          ? Math.max(0, roundMoney(Number(tx.discountAmount) || 0))
          : 0;
      const cleanDiscNote =
        cleanDisc > 0 && typeof tx.discountNote === 'string' && tx.discountNote.trim()
          ? tx.discountNote.trim()
          : undefined;
      const cleanTxAmount = Math.max(0, roundMoney(Number(tx.amount) || 0));

      if (hasSplitParts || editSplitGroupId) {
        const replacedTxs = editSplitGroupId
          ? prev.debtTransactions.filter(
              (t) => t.splitGroupId === editSplitGroupId || (editId && t.id === editId)
            )
          : oldTx
            ? [oldTx]
            : [];
        const replacedTxIds = new Set(replacedTxs.map((t) => t.id));
        const replacedExpIds = new Set(
          replacedTxs
            .map((t) => t.linkedExpenseId)
            .filter((v): v is string => Boolean(v))
        );
        const replacedIncIds = new Set(
          replacedTxs
            .map((t) => t.linkedIncomeId)
            .filter((v): v is string => Boolean(v))
        );

        const nextExpenses = prev.expenses.filter(
          (e) =>
            !replacedExpIds.has(e.id) &&
            !(e.linkedDebtTxId && replacedTxIds.has(e.linkedDebtTxId))
        );
        const nextIncomes = prev.incomes.filter(
          (i) =>
            !replacedIncIds.has(i.id) &&
            !(i.linkedDebtTxId && replacedTxIds.has(i.linkedDebtTxId))
        );
        const keptDebtTxs = prev.debtTransactions.filter((t) => !replacedTxIds.has(t.id));

        const baseCreatedAt =
          replacedTxs.length > 0
            ? Math.min(...replacedTxs.map((t) => t.createdAt || now))
            : now;

        const partsToCreate: DebtPaymentSplitPart[] = hasSplitParts
          ? normalizedParts
          : [
              {
                account: normalizedParts[0]?.account || tx.account || 'cash',
                amount: cleanTxAmount,
              },
            ];
        const nextGroupId =
          partsToCreate.length >= 2 ? editSplitGroupId || generateId() : undefined;

        const createdDebtTxs: DebtTransaction[] = [];
        partsToCreate.forEach((part, idx) => {
          const partTxId = generateId();
          const partCreatedAt = baseCreatedAt + idx;
          let linkedExpenseId: string | undefined;
          let linkedIncomeId: string | undefined;

          if (tx.type === 'repayment_paid' && part.amount > 0) {
            linkedExpenseId = generateId();
            nextExpenses.push({
              id: linkedExpenseId,
              amount: part.amount,
              category: 'system',
              subCategory: 'debt_repayment',
              account: part.account,
              date: tx.date,
              note: linkedNote,
              createdAt: partCreatedAt,
              linkedDebtTxId: partTxId,
            });
          } else if (tx.type === 'repayment_received' && part.amount > 0) {
            linkedIncomeId = generateId();
            nextIncomes.push({
              id: linkedIncomeId,
              amount: part.amount,
              account: part.account,
              date: tx.date,
              note: linkedNote,
              source: 'debt_return',
              monthKey: getMonthKeyFromDate(tx.date),
              createdAt: partCreatedAt,
              linkedDebtTxId: partTxId,
            });
          }

          const { discountAmount: _ignoredDisc, discountNote: _ignoredNote, ...baseTxFields } = tx;
          createdDebtTxs.push({
            ...baseTxFields,
            id: partTxId,
            account: part.account,
            amount: part.amount,
            ...(idx === 0 && cleanDisc > 0
              ? {
                  discountAmount: cleanDisc,
                  ...(cleanDiscNote ? { discountNote: cleanDiscNote } : {}),
                }
              : {}),
            createdAt: partCreatedAt,
            linkedExpenseId,
            linkedIncomeId,
            ...(nextGroupId ? { splitGroupId: nextGroupId } : {}),
          });
        });

        const hasCashPart = partsToCreate.some((p) => p.amount > 0);
        const lastPartAccount = partsToCreate[partsToCreate.length - 1]?.account;
        const nextDebtTxs = [...keptDebtTxs, ...createdDebtTxs];
        const touchedExpIds = new Set<string>(replacedExpIds);
        for (const e of prev.expenses) {
          if (e.linkedDebtTxId && replacedTxIds.has(e.linkedDebtTxId)) {
            touchedExpIds.add(e.id);
          }
        }
        const synced = syncLinkedPlansForIds(
          prev.estimatedExpenses || [],
          prev.upcoming,
          nextExpenses,
          nextDebtTxs,
          prev.settings.lastUsedAccount || 'cash',
          touchedExpIds,
          replacedTxIds
        );
        return {
          ...prev,
          debtTransactions: nextDebtTxs,
          expenses: nextExpenses,
          incomes: nextIncomes,
          estimatedExpenses: synced.nextEstimated,
          upcoming: synced.nextUpcoming,
          settings: {
            ...prev.settings,
            lastUsedAccount:
              hasCashPart && lastPartAccount && isCashAccount(lastPartAccount)
                ? (lastPartAccount as CashAccountId)
                : prev.settings.lastUsedAccount,
            onboardingDismissed: true,
          },
        };
      }

      let nextExpenses = [...prev.expenses];
      let nextIncomes = [...prev.incomes];
      let linkedExpenseId: string | undefined;
      let linkedIncomeId: string | undefined;

      // Sync linked expense for repayment_paid (only when real cash > 0)
      if (tx.type === 'repayment_paid' && cleanTxAmount > 0) {
        const existingExpId = oldTx?.linkedExpenseId;
        const hasExistingExp =
          existingExpId && nextExpenses.some((e) => e.id === existingExpId);
        if (hasExistingExp && existingExpId) {
          linkedExpenseId = existingExpId;
          nextExpenses = nextExpenses.map((e) =>
            e.id === existingExpId
              ? {
                  ...e,
                  amount: cleanTxAmount,
                  category: 'system',
                  subCategory: 'debt_repayment',
                  account: tx.account,
                  date: tx.date,
                  note: linkedNote,
                  linkedDebtTxId: txId,
                }
              : e
          );
        } else {
          linkedExpenseId = generateId();
          nextExpenses.push({
            id: linkedExpenseId,
            amount: cleanTxAmount,
            category: 'system',
            subCategory: 'debt_repayment',
            account: tx.account,
            date: tx.date,
            note: linkedNote,
            createdAt: now,
            linkedDebtTxId: txId,
          });
        }
      } else {
        nextExpenses = nextExpenses.filter(
          (e) => e.id !== oldTx?.linkedExpenseId && e.linkedDebtTxId !== txId
        );
      }

      // Sync linked income for repayment_received
      if (tx.type === 'repayment_received' && cleanTxAmount > 0) {
        const existingIncId = oldTx?.linkedIncomeId;
        const hasExistingInc =
          existingIncId && nextIncomes.some((i) => i.id === existingIncId);
        if (hasExistingInc && existingIncId) {
          linkedIncomeId = existingIncId;
          nextIncomes = nextIncomes.map((i) =>
            i.id === existingIncId
              ? {
                  ...i,
                  amount: cleanTxAmount,
                  account: tx.account,
                  date: tx.date,
                  note: linkedNote,
                  source: 'debt_return',
                  monthKey: getMonthKeyFromDate(tx.date),
                  linkedDebtTxId: txId,
                }
              : i
          );
        } else {
          linkedIncomeId = generateId();
          nextIncomes.push({
            id: linkedIncomeId,
            amount: cleanTxAmount,
            account: tx.account,
            date: tx.date,
            note: linkedNote,
            source: 'debt_return',
            monthKey: getMonthKeyFromDate(tx.date),
            createdAt: now,
            linkedDebtTxId: txId,
          });
        }
      } else {
        nextIncomes = nextIncomes.filter(
          (i) => i.id !== oldTx?.linkedIncomeId && i.linkedDebtTxId !== txId
        );
      }

      const { discountAmount: _ignoredDisc, discountNote: _ignoredNote, ...baseTxFields } = tx;
      const savedTx: DebtTransaction = {
        ...baseTxFields,
        id: txId,
        amount: cleanTxAmount,
        ...(cleanDisc > 0
          ? {
              discountAmount: cleanDisc,
              ...(cleanDiscNote ? { discountNote: cleanDiscNote } : {}),
            }
          : {}),
        createdAt: oldTx ? oldTx.createdAt : now,
        linkedExpenseId,
        linkedIncomeId,
      };

      const nextDebtTxs = editId
        ? prev.debtTransactions.map((t) => (t.id === editId ? savedTx : t))
        : [...prev.debtTransactions, savedTx];

      const touchedExpIds = new Set<string>();
      if (oldTx?.linkedExpenseId) touchedExpIds.add(oldTx.linkedExpenseId);
      if (linkedExpenseId) touchedExpIds.add(linkedExpenseId);
      for (const e of prev.expenses) {
        if (e.linkedDebtTxId === txId) touchedExpIds.add(e.id);
      }
      const synced = syncLinkedPlansForIds(
        prev.estimatedExpenses || [],
        prev.upcoming,
        nextExpenses,
        nextDebtTxs,
        prev.settings.lastUsedAccount || 'cash',
        touchedExpIds,
        new Set([txId])
      );

      return {
        ...prev,
        debtTransactions: nextDebtTxs,
        expenses: nextExpenses,
        incomes: nextIncomes,
        estimatedExpenses: synced.nextEstimated,
        upcoming: synced.nextUpcoming,
        settings: {
          ...prev.settings,
          lastUsedAccount:
            cleanTxAmount > 0 && isCashAccount(tx.account)
              ? tx.account
              : prev.settings.lastUsedAccount,
          onboardingDismissed: true,
        },
      };
    });
    if (hasSplitParts) {
      const friendName =
        dataRef.current.friends.find((f) => f.id === tx.friendId)?.name ||
        (isEn ? 'Friend' : 'বন্ধু');
      notify(
        `${friendName}: ${formatTaka(tx.amount, { lang })} = ${formatDebtSplitSummary(normalizedParts, lang)}`
      );
    } else {
      notify(
        editId || editSplitGroupId
          ? isEn
            ? 'Transaction updated'
            : 'লেনদেন আপডেট হয়েছে'
          : tx.type === 'repayment_paid' &&
              tx.amount === 0 &&
              (tx.discountAmount || 0) > 0
            ? isEn
              ? `Discount ${formatTaka(tx.discountAmount || 0, { lang })} recorded`
              : `ছাড় ${formatTaka(tx.discountAmount || 0, { lang })} সংরক্ষিত হয়েছে`
            : isEn
              ? 'Transaction saved'
              : 'লেনদেন সংরক্ষিত হয়েছে'
      );
    }
  };

  const handleDeleteDebtTransaction = (txId: string) => {
    const cur = dataRef.current;
    const target = cur.debtTransactions.find((t) => t.id === txId);
    if (!target) return;
    const groupTxs = target.splitGroupId
      ? cur.debtTransactions.filter((t) => t.splitGroupId === target.splitGroupId)
      : [target];
    const deletedTxs = groupTxs.length > 0 ? groupTxs : [target];
    const deletedTxIds = new Set(deletedTxs.map((t) => t.id));

    const friendName =
      cur.friends.find((f) => f.id === target.friendId)?.name ||
      (isEn ? 'Friend' : 'বন্ধু');
    const linkedSettlementExpIds = new Set<string>();
    const linkedDirectExpIds = new Set<string>();
    const linkedDirectIncIds = new Set<string>();
    const linkedEstimatedIds = new Set<string>();
    const linkedUpcomingIds = new Set<string>();

    for (const dt of deletedTxs) {
      if (dt.linkedExpenseId) linkedDirectExpIds.add(dt.linkedExpenseId);
      if (dt.linkedIncomeId) linkedDirectIncIds.add(dt.linkedIncomeId);
      if (dt.linkedEstimatedId) linkedEstimatedIds.add(dt.linkedEstimatedId);
      if (dt.linkedUpcomingId) linkedUpcomingIds.add(dt.linkedUpcomingId);
      for (const s of dt.settlements || []) {
        if (s.linkedExpenseId) linkedSettlementExpIds.add(s.linkedExpenseId);
      }
      for (const res of dt.bazarResolutions || []) {
        if (res.linkedExpenseId) linkedSettlementExpIds.add(res.linkedExpenseId);
      }
    }

    const removedExpenses = cur.expenses.filter(
      (e) =>
        linkedDirectExpIds.has(e.id) ||
        (e.linkedDebtTxId && deletedTxIds.has(e.linkedDebtTxId)) ||
        linkedSettlementExpIds.has(e.id)
    );
    const removedExpIds = new Set(removedExpenses.map((e) => e.id));
    for (const e of removedExpenses) {
      if (e.linkedEstimatedId) linkedEstimatedIds.add(e.linkedEstimatedId);
      if (e.linkedUpcomingId) linkedUpcomingIds.add(e.linkedUpcomingId);
    }
    const removedIncomes = cur.incomes.filter(
      (i) =>
        linkedDirectIncIds.has(i.id) ||
        (i.linkedDebtTxId && deletedTxIds.has(i.linkedDebtTxId))
    );
    const modifiedSplitExpenses = cur.expenses.filter(
      (e) =>
        !removedExpIds.has(e.id) &&
        e.paymentSplit?.some((p) => p.debtTxId && deletedTxIds.has(p.debtTxId))
    );
    const modifiedUpcoming = cur.upcoming.filter(
      (u) =>
        linkedUpcomingIds.has(u.id) ||
        (u.convertedDebtTxId && deletedTxIds.has(u.convertedDebtTxId)) ||
        (u.convertedExpenseId && removedExpIds.has(u.convertedExpenseId)) ||
        Boolean(u.linkedExpenseIds?.some((eid) => removedExpIds.has(eid))) ||
        Boolean(u.linkedDebtTxIds?.some((did) => deletedTxIds.has(did)))
    );
    const modifiedEstimated = (cur.estimatedExpenses || []).filter(
      (est) =>
        linkedEstimatedIds.has(est.id) ||
        (est.linkedExpenseId && removedExpIds.has(est.linkedExpenseId)) ||
        Boolean(est.linkedEstimatedIds?.some((eid) => removedExpIds.has(eid))) ||
        Boolean(est.linkedDebtTxIds?.some((did) => deletedTxIds.has(did)))
    );
    const cleanNote = target.note?.trim();
    const totalGroupAmount = roundMoney(
      deletedTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0)
    );

    moveToTrash(
      'debt_tx',
      cleanNote ? `${friendName}: ${cleanNote}` : `লেনদেন: ${friendName}`,
      cleanNote ? `${friendName}: ${cleanNote}` : `Debt: ${friendName}`,
      {
        emoji: '🤝',
        amount: totalGroupAmount,
        partyOrSubject: friendName,
        debtTransactions: deletedTxs,
        expenses: removedExpenses,
        incomes: removedIncomes,
        modifiedBefore:
          modifiedSplitExpenses.length > 0 ||
          modifiedUpcoming.length > 0 ||
          modifiedEstimated.length > 0
            ? {
                ...(modifiedSplitExpenses.length > 0
                  ? { expenses: modifiedSplitExpenses }
                  : {}),
                ...(modifiedUpcoming.length > 0 ? { upcoming: modifiedUpcoming } : {}),
                ...(modifiedEstimated.length > 0
                  ? { estimatedExpenses: modifiedEstimated }
                  : {}),
              }
            : undefined,
      },
      (filtered) => {
        const { nextEstimated, nextUpcoming } = syncLinkedPlansForIds(
          filtered.estimatedExpenses || [],
          filtered.upcoming,
          filtered.expenses,
          filtered.debtTransactions,
          filtered.settings.lastUsedAccount || 'cash',
          removedExpIds,
          deletedTxIds
        );
        return {
          ...filtered,
          expenses: filtered.expenses.map((e) =>
            e.paymentSplit?.some((p) => p.debtTxId && deletedTxIds.has(p.debtTxId))
              ? {
                  ...e,
                  paymentSplit: e.paymentSplit.map((p) =>
                    p.debtTxId && deletedTxIds.has(p.debtTxId)
                      ? { ...p, debtTxId: undefined }
                      : p
                  ),
                }
              : e
          ),
          upcoming: nextUpcoming,
          estimatedExpenses: nextEstimated,
        };
      }
    );
  };

  const handleReceiveBazarExtraDebt = (
    debtTxId: string,
    params: {
      amount: number;
      account: CashOrReserveAccountId;
      date: string;
      note?: string;
      paymentParts?: DebtPaymentSplitPart[];
    }
  ): boolean => {
    const targetNow = dataRef.current.debtTransactions.find((t) => t.id === debtTxId);
    if (!targetNow || !targetNow.isBazarExtra) return false;
    const summaryNow = getBazarExtraDebtSummary(targetNow);
    const amtNow = Math.min(summaryNow.remaining, roundMoney(params.amount));
    if (!Number.isFinite(amtNow) || amtNow <= 0 || !params.date) return false;

    const normalizedParts = params.paymentParts
      ? summarizePartsByAccount(params.paymentParts)
      : [];
    const partsToUse: DebtPaymentSplitPart[] =
      normalizedParts.length >= 2
        ? normalizedParts
        : [{ account: params.account, amount: amtNow }];
    const isSplit = partsToUse.length >= 2;
    const splitGroupId = isSplit ? generateId() : undefined;

    const firstResId = generateId();
    const fullySettled = Math.max(0, roundMoney(summaryNow.remaining - amtNow)) === 0;
    const partyName =
      dataRef.current.friends.find((f) => f.id === targetNow.friendId)?.name ||
      (isEn ? 'Home' : 'বাড়ি');

    updateData((prev) => {
      const tx = prev.debtTransactions.find((t) => t.id === debtTxId);
      if (!tx || !tx.isBazarExtra) return prev;
      const summary = getBazarExtraDebtSummary(tx);
      const amt = Math.min(summary.remaining, Math.round(params.amount * 100) / 100);
      if (amt <= 0) return prev;

      const now = Date.now();
      let remainingAllowed = amt;
      const createdRes: BazarDebtResolution[] = [];
      partsToUse.forEach((p, idx) => {
        if (remainingAllowed <= 0) return;
        const partAmt = Math.min(remainingAllowed, roundMoney(p.amount));
        if (partAmt <= 0) return;
        remainingAllowed = Math.max(0, roundMoney(remainingAllowed - partAmt));
        createdRes.push({
          id: idx === 0 ? firstResId : generateId(),
          kind: 'receive',
          amount: partAmt,
          account: isCashAccount(p.account) ? p.account : params.account,
          date: params.date,
          note: params.note?.trim() || undefined,
          ...(splitGroupId ? { splitGroupId } : {}),
          createdAt: now + idx,
        });
      });

      if (createdRes.length === 0) return prev;
      const nextResolutions = [...(tx.bazarResolutions || []), ...createdRes];
      const lastResAcc = createdRes[createdRes.length - 1].account || params.account;

      return {
        ...prev,
        debtTransactions: prev.debtTransactions.map((t) =>
          t.id === debtTxId ? { ...t, bazarResolutions: nextResolutions } : t
        ),
        settings: {
          ...prev.settings,
          lastUsedAccount: isCashAccount(lastResAcc)
            ? lastResAcc
            : prev.settings.lastUsedAccount,
        },
      };
    });
    const accDesc = isSplit
      ? formatDebtSplitSummary(partsToUse, lang)
      : getAccountLabel(params.account, lang);
    notify(
      fullySettled
        ? isEn
          ? `Received ${formatTaka(amtNow, { lang })} · ${partyName} (${accDesc})`
          : `পাওনা আদায় ${formatTaka(amtNow, { lang })} · ${partyName} (${accDesc})`
        : isEn
          ? `Partial received ${formatTaka(amtNow, { lang })} · ${partyName} (${accDesc})`
          : `আংশিক আদায় ${formatTaka(amtNow, { lang })} · ${partyName} (${accDesc})`,
      () => handleUndoBazarDebtResolution(debtTxId, firstResId)
    );
    return true;
  };

  const handleWriteOffBazarExtraDebt = (
    debtTxId: string,
    params: { amount: number; date: string; note?: string }
  ): boolean => {
    const targetNow = dataRef.current.debtTransactions.find((t) => t.id === debtTxId);
    if (!targetNow || !targetNow.isBazarExtra) return false;
    const summaryNow = getBazarExtraDebtSummary(targetNow);
    const amtNow = Math.min(summaryNow.remaining, roundMoney(params.amount));
    if (!Number.isFinite(amtNow) || amtNow <= 0 || !params.date) return false;

    const resId = generateId();
    const expId = generateId();
    const fullySettled = Math.max(0, roundMoney(summaryNow.remaining - amtNow)) === 0;
    const partyName =
      dataRef.current.friends.find((f) => f.id === targetNow.friendId)?.name ||
      (isEn ? 'Home' : 'বাড়ি');

    updateData((prev) => {
      const tx = prev.debtTransactions.find((t) => t.id === debtTxId);
      if (!tx || !tx.isBazarExtra) return prev;
      const summary = getBazarExtraDebtSummary(tx);
      const amt = Math.min(summary.remaining, Math.round(params.amount * 100) / 100);
      if (amt <= 0) return prev;

      const friendName =
        prev.friends.find((f) => f.id === tx.friendId)?.name ||
        (isEn ? 'Home' : 'বাড়ি');
      const now = Date.now();
      const isErrand = Boolean(tx.isErrandExtra);
      const linkedErrand =
        isErrand && tx.linkedErrandId
          ? (prev.errands || []).find((e) => e.id === tx.linkedErrandId)
          : undefined;
      const resolvedPair =
        isErrand && linkedErrand
          ? resolveErrandTwoLevelCategory(
              linkedErrand.categoryId,
              linkedErrand.subCategoryId,
              prev.errandCategories,
              prev.customCategories,
              prev.customParentCategories
            )
          : isErrand
            ? { category: 'others', subCategory: 'general' }
            : { category: 'food', subCategory: 'groceries' };

      const defaultNote = isErrand
        ? `${friendName} — ${
            linkedErrand
              ? `${linkedErrand.title} (${isEn ? 'Written off' : 'ছেড়ে দেওয়া'})`
              : isEn
                ? 'Family errand extra (Written off)'
                : 'ফ্যামিলি কাজের বাড়তি খরচ (ছেড়ে দেওয়া)'
          }`
        : `${friendName} — ${isEn ? 'Bazar extra (Written off)' : 'বাজারের বাড়তি খরচ (ছেড়ে দেওয়া)'}`;

      const writeoffExp: ExpenseEntry = {
        id: expId,
        amount: amt,
        category: resolvedPair.category,
        subCategory: resolvedPair.subCategory,
        account: tx.account || 'cash',
        date: params.date,
        note: params.note?.trim() || defaultNote,
        createdAt: now,
        linkedDebtTxId: debtTxId,
        ...(isErrand
          ? {
              linkedErrandId: tx.linkedErrandId,
              isErrandWriteoff: true,
              noteMeta: {
                kind: 'errand_writeoff' as const,
                partyName: friendName,
                errandTitle: linkedErrand?.title || tx.note,
              },
            }
          : {
              linkedBazarTripId: tx.linkedBazarTripId,
              isBazarWriteoff: true,
              noteMeta: {
                kind: 'bazar_writeoff' as const,
                partyName: friendName,
                origNote: tx.note,
              },
            }),
      };
      const res: BazarDebtResolution = {
        id: resId,
        kind: 'writeoff',
        amount: amt,
        date: params.date,
        note: params.note?.trim() || undefined,
        linkedExpenseId: expId,
        createdAt: now,
      };
      const nextResolutions = [...(tx.bazarResolutions || []), res];

      return {
        ...prev,
        expenses: [...prev.expenses, writeoffExp],
        debtTransactions: prev.debtTransactions.map((t) =>
          t.id === debtTxId ? { ...t, bazarResolutions: nextResolutions } : t
        ),
      };
    });
    notify(
      fullySettled
        ? isEn
          ? `Written off ${formatTaka(amtNow, { lang })} · ${partyName}`
          : `ছেড়ে দেওয়া হয়েছে ${formatTaka(amtNow, { lang })} · ${partyName}`
        : isEn
          ? `Partial write-off ${formatTaka(amtNow, { lang })} · ${partyName}`
          : `আংশিক ছেড়ে দেওয়া হয়েছে ${formatTaka(amtNow, { lang })} · ${partyName}`,
      () => handleUndoBazarDebtResolution(debtTxId, resId)
    );
    return true;
  };

  const handleUndoBazarDebtResolution = (debtTxId: string, resolutionId: string) => {
    updateData((prev) => {
      const tx = prev.debtTransactions.find((t) => t.id === debtTxId);
      const targetRes = tx?.bazarResolutions?.find((r) => r.id === resolutionId);
      if (!tx || !targetRes) return prev;

      const targetGroupId = targetRes.splitGroupId;
      const removedRes = targetGroupId
        ? (tx.bazarResolutions || []).filter((r) => r.splitGroupId === targetGroupId)
        : [targetRes];
      const removedIds = new Set(removedRes.map((r) => r.id));
      const removedExpIds = new Set(
        removedRes
          .map((r) => r.linkedExpenseId)
          .filter((v): v is string => Boolean(v))
      );

      const remainingRes = (tx.bazarResolutions || []).filter(
        (r) => !removedIds.has(r.id)
      );
      const nextExpenses =
        removedExpIds.size > 0
          ? prev.expenses.filter((e) => !removedExpIds.has(e.id))
          : prev.expenses;

      return {
        ...prev,
        debtTransactions: prev.debtTransactions.map((t) =>
          t.id === debtTxId ? { ...t, bazarResolutions: remainingRes } : t
        ),
        expenses: nextExpenses,
      };
    });
    notify(
      isEn
        ? 'Action undone & receivable restored'
        : 'পূর্বাবস্থায় ফেরানো হয়েছে'
    );
  };

  const handleSettleLoanDebt = (
    debtTxId: string,
    params: {
      amount: number;
      discountAmount?: number;
      discountNote?: string;
      account: CashOrReserveAccountId;
      date: string;
      paymentParts?: DebtPaymentSplitPart[];
    }
  ): SettlementReceiptSummary | null => {
    const currentData = dataRef.current;
    const targetNow = currentData.debtTransactions.find((t) => t.id === debtTxId);
    if (!targetNow || !params.date) return null;

    const friendMapNow = new Map<string, Friend>(currentData.friends.map((f) => [f.id, f]));
    const kind = getCreditKind(targetNow, friendMapNow);
    const isStore = kind === 'store_credit';
    const prevRemaining = getCreditRemaining(targetNow);

    const rawDiscount = params.discountAmount ? roundMoney(params.discountAmount) : 0;
    if (!Number.isFinite(rawDiscount) || rawDiscount < 0) return null;
    if (rawDiscount > prevRemaining + 0.001) return null;
    const discountAmt = Math.min(prevRemaining, rawDiscount);
    const cleanDiscNote =
      discountAmt > 0 && typeof params.discountNote === 'string' && params.discountNote.trim()
        ? params.discountNote.trim()
        : undefined;

    const rawPay = roundMoney(params.amount);
    if (!Number.isFinite(rawPay) || rawPay < 0) return null;
    if (rawPay + discountAmt > prevRemaining + 0.001) return null;
    const payAmt = Math.min(Math.max(0, roundMoney(prevRemaining - discountAmt)), rawPay);
    if (payAmt <= 0 && discountAmt <= 0) return null;

    const normalizedParts =
      payAmt > 0 && params.paymentParts
        ? summarizePartsByAccount(params.paymentParts)
        : [];
    const partsToUse: DebtPaymentSplitPart[] =
      payAmt > 0
        ? normalizedParts.length >= 2
          ? normalizedParts
          : [{ account: params.account, amount: payAmt }]
        : [];
    const isSplit = partsToUse.length >= 2;
    const batchId = isSplit ? generateId() : undefined;
    const singleSettlementId = !isSplit ? generateId() : undefined;

    const newRem = Math.max(0, roundMoney(prevRemaining - payAmt - discountAmt));
    const partyName =
      friendMapNow.get(targetNow.friendId)?.name ||
      (isStore ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Friend' : 'বন্ধু');
    const receipt: SettlementReceiptSummary = {
      partyName,
      isStore,
      totalPaid: payAmt,
      ...(discountAmt > 0 ? { totalDiscount: discountAmt } : {}),
      account: partsToUse[0]?.account || params.account,
      paymentParts: isSplit ? partsToUse : undefined,
      date: params.date,
      batchId,
      items: [
        {
          debtTxId: targetNow.id,
          date: targetNow.date,
          category: targetNow.expenseCategory || 'others',
          note: targetNow.note || '',
          prevRemaining,
          paidAmount: payAmt,
          ...(discountAmt > 0 ? { discountAmount: discountAmt } : {}),
          newRemaining: newRem,
          settledFull: newRem === 0,
        },
      ],
    };

    updateData((prev) => {
      const tx = prev.debtTransactions.find((t) => t.id === debtTxId);
      if (!tx) return prev;
      const remaining = getCreditRemaining(tx);
      const actualDiscount = Math.min(remaining, discountAmt);
      let remainingNeeded = Math.min(
        Math.max(0, roundMoney(remaining - actualDiscount)),
        payAmt
      );
      if (remainingNeeded <= 0 && actualDiscount <= 0) return prev;

      const now = Date.now();
      const createdSettlements: DebtSettlement[] = [];
      if (remainingNeeded <= 0 && actualDiscount > 0) {
        createdSettlements.push({
          id: singleSettlementId || generateId(),
          amount: 0,
          discountAmount: actualDiscount,
          ...(cleanDiscNote ? { discountNote: cleanDiscNote } : {}),
          account: params.account,
          date: params.date,
          createdAt: now,
        });
      } else {
        partsToUse.forEach((p, idx) => {
          if (remainingNeeded <= 0) return;
          const partAmt = Math.min(remainingNeeded, roundMoney(p.amount));
          if (partAmt <= 0) return;
          remainingNeeded = Math.max(0, roundMoney(remainingNeeded - partAmt));
          createdSettlements.push({
            id: singleSettlementId && idx === 0 ? singleSettlementId : generateId(),
            amount: partAmt,
            ...(idx === 0 && actualDiscount > 0
              ? {
                  discountAmount: actualDiscount,
                  ...(cleanDiscNote ? { discountNote: cleanDiscNote } : {}),
                }
              : {}),
            account: p.account,
            date: params.date,
            ...(batchId ? { batchId } : {}),
            createdAt: now + idx,
          });
        });
      }

      if (createdSettlements.length === 0) return prev;

      const nextSettlements = [...(tx.settlements || []), ...createdSettlements];

      const { updatedTx, nextExpenses } = reconcileLoanExpenseTxAndSettlements(
        { ...tx, settlements: nextSettlements },
        prev.friends,
        prev.expenses
      );

      return {
        ...prev,
        debtTransactions: prev.debtTransactions.map((t) =>
          t.id === debtTxId ? updatedTx : t
        ),
        expenses: nextExpenses,
        settings: {
          ...prev.settings,
          lastUsedAccount:
            payAmt > 0 &&
            isCashAccount(createdSettlements[createdSettlements.length - 1].account)
              ? (createdSettlements[createdSettlements.length - 1]
                  .account as CashAccountId)
              : prev.settings.lastUsedAccount,
        },
      };
    });

    const accDesc = isSplit
      ? formatDebtSplitSummary(partsToUse, lang)
      : getAccountLabel(params.account, lang);
    const discNote =
      discountAmt > 0
        ? isEn
          ? ` (Discount ${formatTaka(discountAmt, { lang })})`
          : ` (ছাড় ${formatTaka(discountAmt, { lang })})`
        : '';
    notify(
      payAmt === 0 && discountAmt > 0
        ? isEn
          ? `Discount ${formatTaka(discountAmt, { lang })} settled · ${partyName}`
          : `ছাড় ${formatTaka(discountAmt, { lang })} সেটেল হয়েছে · ${partyName}`
        : isSplit
          ? isEn
            ? `Settled ${formatTaka(payAmt, { lang })} = ${accDesc} · ${partyName}${discNote}`
            : `সেটেল হয়েছে ${formatTaka(payAmt, { lang })} = ${accDesc} · ${partyName}${discNote}`
          : isEn
            ? `Settled ${formatTaka(payAmt, { lang })} · ${partyName} (${accDesc})${discNote}`
            : `সেটেল হয়েছে ${formatTaka(payAmt, { lang })} · ${partyName} (${accDesc})${discNote}`,
      batchId
        ? () => handleUndoSettlementBatch(batchId)
        : singleSettlementId
          ? () => handleUndoDebtSettlement(debtTxId, singleSettlementId)
          : undefined
    );
    return receipt;
  };

  const handleSmartSettleBatch = (params: {
    allocations: {
      debtTxId: string;
      amount: number;
      discountAmount?: number;
      discountNote?: string;
    }[];
    account: CashOrReserveAccountId;
    date: string;
    paymentParts?: DebtPaymentSplitPart[];
    discountNote?: string;
  }): SettlementReceiptSummary | null => {
    if (!params.date) return null;
    const batchDiscNote =
      typeof params.discountNote === 'string' && params.discountNote.trim()
        ? params.discountNote.trim()
        : undefined;
    const validAllocations = params.allocations
      .map((a) => ({
        debtTxId: a.debtTxId,
        amount: Math.max(0, roundMoney(a.amount)),
        discountAmount: Math.max(0, roundMoney(a.discountAmount || 0)),
        discountNote:
          typeof a.discountNote === 'string' && a.discountNote.trim()
            ? a.discountNote.trim()
            : batchDiscNote,
      }))
      .filter(
        (a) =>
          Number.isFinite(a.amount) &&
          Number.isFinite(a.discountAmount) &&
          (a.amount > 0 || a.discountAmount > 0)
      );
    if (validAllocations.length === 0) return null;

    const currentData = dataRef.current;
    const friendMapNow = new Map<string, Friend>(currentData.friends.map((f) => [f.id, f]));
    const receiptItems: SettlementReceiptItem[] = [];
    let partyName = '';
    let isStore = false;

    for (const alloc of validAllocations) {
      const tx = currentData.debtTransactions.find((t) => t.id === alloc.debtTxId);
      if (!tx) continue;
      const kind = getCreditKind(tx, friendMapNow);
      const txIsStore = kind === 'store_credit';
      const prevRem = getCreditRemaining(tx);

      if (alloc.discountAmount > prevRem + 0.001) return null;
      if (alloc.amount + alloc.discountAmount > prevRem + 0.001) return null;

      const discAmt = Math.min(prevRem, alloc.discountAmount);
      const payAmt = Math.min(Math.max(0, roundMoney(prevRem - discAmt)), alloc.amount);
      if (payAmt <= 0 && discAmt <= 0) continue;

      const newRem = Math.max(0, roundMoney(prevRem - payAmt - discAmt));
      if (!partyName) {
        isStore = txIsStore;
        partyName =
          friendMapNow.get(tx.friendId)?.name ||
          (isStore ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Friend' : 'বন্ধু');
      }
      receiptItems.push({
        debtTxId: tx.id,
        date: tx.date,
        category: tx.expenseCategory || 'others',
        note: tx.note || '',
        prevRemaining: prevRem,
        paidAmount: payAmt,
        ...(discAmt > 0 ? { discountAmount: discAmt } : {}),
        newRemaining: newRem,
        settledFull: newRem === 0,
      });
    }

    const totalPaid = roundMoney(receiptItems.reduce((s, r) => s + r.paidAmount, 0));
    const totalDiscount = roundMoney(
      receiptItems.reduce((s, r) => s + (r.discountAmount || 0), 0)
    );
    if (receiptItems.length === 0 || (totalPaid <= 0 && totalDiscount <= 0)) return null;

    const rawParts =
      totalPaid > 0 && params.paymentParts
        ? summarizePartsByAccount(params.paymentParts)
        : [];
    const partsToUse: DebtPaymentSplitPart[] =
      totalPaid > 0
        ? rawParts.length >= 2
          ? rawParts
          : [{ account: params.account, amount: totalPaid }]
        : [];
    const isSplitAccounts = partsToUse.length >= 2;
    const isMulti = receiptItems.length >= 2 || isSplitAccounts;
    const batchId = isMulti ? generateId() : undefined;
    const singleSettlementId = !isMulti ? generateId() : undefined;
    const singleTxId = receiptItems[0].debtTxId;

    updateData((prev) => {
      const allocMap = new Map(validAllocations.map((a) => [a.debtTxId, a]));
      let nextExpenses = [...prev.expenses];
      const now = Date.now();
      let idx = 0;
      const partPool = partsToUse.map((p) => ({
        account: p.account,
        remaining: p.amount,
      }));

      const nextDebtTxs = prev.debtTransactions.map((tx) => {
        const req = allocMap.get(tx.id);
        if (!req || (req.amount <= 0 && req.discountAmount <= 0)) return tx;
        const rem = getCreditRemaining(tx);
        const discAmt = Math.min(rem, req.discountAmount);
        let needCash = Math.min(Math.max(0, roundMoney(rem - discAmt)), req.amount);
        if (needCash <= 0 && discAmt <= 0) return tx;

        const itemDiscNote = discAmt > 0 ? req.discountNote : undefined;
        const createdForTx: DebtSettlement[] = [];
        if (needCash <= 0 && discAmt > 0) {
          createdForTx.push({
            id: singleSettlementId && tx.id === singleTxId ? singleSettlementId : generateId(),
            amount: 0,
            discountAmount: discAmt,
            ...(itemDiscNote ? { discountNote: itemDiscNote } : {}),
            account: params.account,
            date: params.date,
            ...(batchId ? { batchId } : {}),
            createdAt: now + idx++,
          });
        } else {
          for (const pr of partPool) {
            if (needCash <= 0) break;
            if (pr.remaining <= 0) continue;
            const take = roundMoney(Math.min(needCash, pr.remaining));
            if (take <= 0) continue;
            pr.remaining = Math.max(0, roundMoney(pr.remaining - take));
            needCash = Math.max(0, roundMoney(needCash - take));
            createdForTx.push({
              id:
                singleSettlementId && tx.id === singleTxId && createdForTx.length === 0
                  ? singleSettlementId
                  : generateId(),
              amount: take,
              ...(discAmt > 0 && createdForTx.length === 0
                ? {
                    discountAmount: discAmt,
                    ...(itemDiscNote ? { discountNote: itemDiscNote } : {}),
                  }
                : {}),
              account: pr.account,
              date: params.date,
              ...(batchId ? { batchId } : {}),
              createdAt: now + idx++,
            });
          }
        }

        if (createdForTx.length === 0) return tx;

        const nextSettlements = [...(tx.settlements || []), ...createdForTx];

        const { updatedTx, nextExpenses: reconciled } = reconcileLoanExpenseTxAndSettlements(
          { ...tx, settlements: nextSettlements },
          prev.friends,
          nextExpenses
        );
        nextExpenses = reconciled;
        return updatedTx;
      });

      const lastUsedAcc = partsToUse[partsToUse.length - 1]?.account;
      return {
        ...prev,
        debtTransactions: nextDebtTxs,
        expenses: nextExpenses,
        settings: {
          ...prev.settings,
          lastUsedAccount:
            totalPaid > 0 && lastUsedAcc && isCashAccount(lastUsedAcc)
              ? (lastUsedAcc as CashAccountId)
              : prev.settings.lastUsedAccount,
        },
      };
    });

    const accDesc = isSplitAccounts
      ? formatDebtSplitSummary(partsToUse, lang)
      : getAccountLabel(params.account, lang);
    const discNote =
      totalDiscount > 0
        ? isEn
          ? ` (Discount ${formatTaka(totalDiscount, { lang })})`
          : ` (ছাড় ${formatTaka(totalDiscount, { lang })})`
        : '';
    notify(
      totalPaid === 0 && totalDiscount > 0
        ? isEn
          ? `Discount ${formatTaka(totalDiscount, { lang })} settled · ${partyName}`
          : `ছাড় ${formatTaka(totalDiscount, { lang })} সেটেল হয়েছে · ${partyName}`
        : isSplitAccounts
          ? isEn
            ? `Settled ${formatTaka(totalPaid, { lang })} = ${accDesc} · ${partyName}${discNote}`
            : `সেটেল হয়েছে ${formatTaka(totalPaid, { lang })} = ${accDesc} · ${partyName}${discNote}`
          : isEn
            ? `Settled ${formatTaka(totalPaid, { lang })} · ${partyName} (${accDesc})${discNote}`
            : `সেটেল হয়েছে ${formatTaka(totalPaid, { lang })} · ${partyName} (${accDesc})${discNote}`,
      batchId
        ? () => handleUndoSettlementBatch(batchId)
        : singleSettlementId
          ? () => handleUndoDebtSettlement(singleTxId, singleSettlementId)
          : undefined
    );

    return {
      partyName,
      isStore,
      totalPaid,
      ...(totalDiscount > 0 ? { totalDiscount } : {}),
      account: partsToUse[0]?.account || params.account,
      paymentParts: isSplitAccounts ? partsToUse : undefined,
      date: params.date,
      batchId,
      items: receiptItems,
    };
  };

  const handleUndoSettlementBatch = (batchId: string) => {
    updateData((prev) => {
      const touchedExpIds = new Set<string>(
        prev.expenses.filter((e) => e.linkedBatchId === batchId).map((e) => e.id)
      );
      const touchedDebtIds = new Set<string>();
      let nextExpenses = prev.expenses.filter((e) => e.linkedBatchId !== batchId);
      const nextDebtTxs = prev.debtTransactions.map((tx) => {
        const hasBatch = (tx.settlements || []).some((s) => s.batchId === batchId);
        if (!hasBatch) return tx;
        touchedDebtIds.add(tx.id);
        for (const s of tx.settlements || []) {
          if (s.linkedExpenseId) touchedExpIds.add(s.linkedExpenseId);
        }
        const removedExpIds = new Set(
          (tx.settlements || [])
            .filter((s) => s.batchId === batchId && s.linkedExpenseId)
            .map((s) => s.linkedExpenseId!)
        );
        nextExpenses = nextExpenses.filter((e) => !removedExpIds.has(e.id));
        const remainingSettlements = (tx.settlements || []).filter(
          (s) => s.batchId !== batchId
        );
        const { updatedTx, nextExpenses: reconciled } =
          reconcileLoanExpenseTxAndSettlements(
            { ...tx, settlements: remainingSettlements },
            prev.friends,
            nextExpenses
          );
        nextExpenses = reconciled;
        return updatedTx;
      });

      const synced = syncLinkedPlansForIds(
        prev.estimatedExpenses || [],
        prev.upcoming,
        nextExpenses,
        nextDebtTxs,
        prev.settings.lastUsedAccount || 'cash',
        touchedExpIds,
        touchedDebtIds
      );

      return {
        ...prev,
        debtTransactions: nextDebtTxs,
        expenses: nextExpenses,
        estimatedExpenses: synced.nextEstimated,
        upcoming: synced.nextUpcoming,
      };
    });
    notify(
      isEn
        ? 'Batch settlement undone & balance restored'
        : 'গ্রুপ সেটেলমেন্ট বাতিল ও ব্যালেন্স ফেরানো হয়েছে'
    );
  };

  const handleUpdateSingleSettlement = (
    debtTxId: string,
    settlementId: string,
    updates: {
      amount: number;
      discountAmount?: number;
      discountNote?: string;
      account: CashOrReserveAccountId;
      date: string;
    }
  ) => {
    const cleanAmt = Math.max(0, roundMoney(updates.amount));
    const hasDiscUpdate = typeof updates.discountAmount === 'number';
    const rawNewDisc = hasDiscUpdate ? Math.max(0, roundMoney(updates.discountAmount || 0)) : 0;
    const hasDiscNoteUpdate = updates.discountNote !== undefined;

    updateData((prev) => {
      const tx = prev.debtTransactions.find((t) => t.id === debtTxId);
      if (!tx) return prev;
      const existingSt = (tx.settlements || []).find((s) => s.id === settlementId);
      if (!existingSt) return prev;
      const targetDisc = hasDiscUpdate
        ? rawNewDisc
        : Math.max(0, roundMoney(existingSt.discountAmount || 0));

      const otherPaid = (tx.settlements || [])
        .filter((s) => s.id !== settlementId)
        .reduce((sum, s) => sum + s.amount + (s.discountAmount || 0), 0);
      const cancelledAmt = Math.max(0, roundMoney(tx.cancelledAmount || 0));
      const maxDiscAllowed = Math.max(0, roundMoney(tx.amount - cancelledAmt - otherPaid));
      const clampedDisc = Math.min(maxDiscAllowed, targetDisc);
      const maxAmtAllowed = Math.max(0, roundMoney(maxDiscAllowed - clampedDisc));
      const clampedAmt = Math.min(maxAmtAllowed, cleanAmt);
      if (clampedAmt <= 0 && clampedDisc <= 0) return prev;

      const resolvedDiscNote =
        clampedDisc > 0
          ? hasDiscNoteUpdate
            ? updates.discountNote?.trim() || undefined
            : existingSt.discountNote?.trim() || undefined
          : undefined;

      const nextSettlements = (tx.settlements || []).map((s) => {
        if (s.id !== settlementId) return s;
        const nextSt: DebtSettlement = {
          ...s,
          amount: clampedAmt,
          account: updates.account,
          date: updates.date,
        };
        if (clampedDisc > 0) {
          nextSt.discountAmount = clampedDisc;
          if (resolvedDiscNote) nextSt.discountNote = resolvedDiscNote;
          else delete nextSt.discountNote;
        } else {
          delete nextSt.discountAmount;
          delete nextSt.discountNote;
        }
        return nextSt;
      });

      const { updatedTx, nextExpenses } = reconcileLoanExpenseTxAndSettlements(
        { ...tx, settlements: nextSettlements },
        prev.friends,
        prev.expenses
      );

      const nextDebtTxs = prev.debtTransactions.map((t) =>
        t.id === debtTxId ? updatedTx : t
      );
      const touchedExpIds = new Set<string>();
      for (const s of tx.settlements || []) {
        if (s.linkedExpenseId) touchedExpIds.add(s.linkedExpenseId);
      }
      for (const s of updatedTx.settlements || []) {
        if (s.linkedExpenseId) touchedExpIds.add(s.linkedExpenseId);
      }
      for (const e of prev.expenses) {
        if (e.linkedDebtTxId === debtTxId || e.linkedDebtSettlementId === settlementId) {
          touchedExpIds.add(e.id);
        }
      }
      const synced = syncLinkedPlansForIds(
        prev.estimatedExpenses || [],
        prev.upcoming,
        nextExpenses,
        nextDebtTxs,
        prev.settings.lastUsedAccount || 'cash',
        touchedExpIds,
        new Set([debtTxId])
      );

      return {
        ...prev,
        debtTransactions: nextDebtTxs,
        expenses: nextExpenses,
        estimatedExpenses: synced.nextEstimated,
        upcoming: synced.nextUpcoming,
      };
    });
    notify(isEn ? 'Settlement updated' : 'পরিশোধ আপডেট হয়েছে');
  };

  const handleRepairDataManual = (): DataRepairResult => {
    const snapshot: HisabData = JSON.parse(JSON.stringify(data));
    const res = repairDuplicateData(snapshot);
    if (res.totalFixes > 0) {
      setPreRepairBackup(snapshot);
      setData(res.data);
    }
    setLastRepairResult(res);
    notify(isEn ? res.summaryEn : res.summaryBn);
    return res;
  };

  const handleUndoDataRepair = () => {
    if (!preRepairBackup) return;
    setData(preRepairBackup);
    setPreRepairBackup(null);
    setLastRepairResult(null);
    notify(
      isEn
        ? 'Restored data to pre-repair state'
        : 'ঠিক করার আগের অবস্থায় ফিরিয়ে আনা হয়েছে'
    );
  };

  const handleUndoDebtSettlement = (debtTxId: string, settlementId: string) => {
    const targetTxNow = dataRef.current.debtTransactions.find((t) => t.id === debtTxId);
    const targetStNow = targetTxNow?.settlements?.find((s) => s.id === settlementId);
    if (targetStNow?.batchId) {
      const bId = targetStNow.batchId;
      const batchItems = dataRef.current.debtTransactions.flatMap((t) =>
        (t.settlements || [])
          .filter((s) => s.batchId === bId)
          .map((s) => ({ txId: t.id, s }))
      );
      const hasMultiOnSameTx = batchItems.filter((x) => x.txId === debtTxId).length >= 2;
      const hasMultiAccounts = new Set(batchItems.map((x) => x.s.account)).size >= 2;
      if (hasMultiOnSameTx || hasMultiAccounts) {
        handleUndoSettlementBatch(bId);
        return;
      }
    }

    updateData((prev) => {
      const tx = prev.debtTransactions.find((t) => t.id === debtTxId);
      const targetSettlement = tx?.settlements?.find((s) => s.id === settlementId);
      if (!tx || !targetSettlement) return prev;

      const remainingSettlements = (tx.settlements || []).filter(
        (s) => s.id !== settlementId
      );
      const filteredExpenses = prev.expenses.filter(
        (e) =>
          e.id !== targetSettlement.linkedExpenseId &&
          e.linkedDebtSettlementId !== settlementId
      );

      const { updatedTx, nextExpenses } = reconcileLoanExpenseTxAndSettlements(
        { ...tx, settlements: remainingSettlements, settledDate: undefined },
        prev.friends,
        filteredExpenses
      );

      const nextDebtTxs = prev.debtTransactions.map((t) =>
        t.id === debtTxId ? updatedTx : t
      );
      const touchedExpIds = new Set<string>();
      for (const s of tx.settlements || []) {
        if (s.linkedExpenseId) touchedExpIds.add(s.linkedExpenseId);
      }
      for (const s of updatedTx.settlements || []) {
        if (s.linkedExpenseId) touchedExpIds.add(s.linkedExpenseId);
      }
      for (const e of prev.expenses) {
        if (e.linkedDebtTxId === debtTxId || e.linkedDebtSettlementId === settlementId) {
          touchedExpIds.add(e.id);
        }
      }
      const synced = syncLinkedPlansForIds(
        prev.estimatedExpenses || [],
        prev.upcoming,
        nextExpenses,
        nextDebtTxs,
        prev.settings.lastUsedAccount || 'cash',
        touchedExpIds,
        new Set([debtTxId])
      );

      return {
        ...prev,
        debtTransactions: nextDebtTxs,
        expenses: nextExpenses,
        estimatedExpenses: synced.nextEstimated,
        upcoming: synced.nextUpcoming,
      };
    });
    notify(isEn ? 'Settlement undone & balance restored' : 'সেটেল পূর্বাবস্থায় ফেরানো হয়েছে');
  };

  const handleSplitExpense = ({
    totalAmount,
    totalPeople,
    friendIds,
    account,
    date,
    note,
    alsoAddMyExpense,
    category,
    subCategory,
  }: {
    totalAmount: number;
    totalPeople: number;
    friendIds: string[];
    account: CashOrReserveAccountId;
    date: string;
    note: string;
    alsoAddMyExpense: boolean;
    category: ExpenseCategory;
    subCategory?: string;
  }) => {
    const perShare = Math.round((totalAmount / totalPeople) * 100) / 100;
    const newTxs: DebtTransaction[] = friendIds.map((friendId, idx) => ({
      id: generateId(),
      friendId,
      type: 'gave',
      amount: perShare,
      account,
      date,
      note: isEn ? `${note} (split ${totalPeople})` : `${note} (${totalPeople} জনে ভাগ)`,
      createdAt: Date.now() + idx,
    }));

    updateData((prev) => {
      const pair = resolveTwoLevelCategory(
        category,
        subCategory,
        prev.customCategories,
        prev.customParentCategories
      );
      const nextExpenses = alsoAddMyExpense
        ? [
            ...prev.expenses,
            {
              id: generateId(),
              amount: perShare,
              category: pair.category,
              subCategory: pair.subCategory,
              account,
              date,
              note: isEn ? `${note} (my share)` : `${note} (আমার অংশ)`,
              createdAt: Date.now(),
            },
          ]
        : prev.expenses;

      return {
        ...prev,
        debtTransactions: [...prev.debtTransactions, ...newTxs],
        expenses: nextExpenses,
        settings: {
          ...prev.settings,
          lastUsedAccount: isCashAccount(account)
            ? account
            : prev.settings.lastUsedAccount,
        },
      };
    });
  };

  const navigateToTab = useCallback(
    (nextTab: TabId) => {
      setMoreMenuOpen(false);
      setExpenseSheetOpen(false);
      setExpenseSheetInitialSource(undefined);
      setEditingExpense(null);
      setSearchOpen(false);
      setReportImageState((prev) => (prev.open ? { ...prev, open: false } : prev));

      if (nextTab === activeTabRef.current) {
        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const nextHistory = [...tabHistoryRef.current, nextTab];
      if (nextHistory.length > 20) nextHistory.shift();
      tabHistoryRef.current = nextHistory;
      savedScrollTopRef.current = 0;
      wasBackgroundLockedRef.current = false;
      setActiveTab(nextTab);
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = 0;
      }
      requestAnimationFrame(() => {
        if (mainScrollRef.current) {
          mainScrollRef.current.scrollTop = 0;
        }
      });
      try {
        window.history.pushState({ hisabTab: nextTab }, '');
      } catch {
        // ignore in restricted environments
      }
    },
    []
  );

  // Attempt native/PWA portrait lock and prevent root window scrolling
  useEffect(() => {
    try {
      const orientation = screen.orientation as
        | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
        | undefined;
      if (orientation && typeof orientation.lock === 'function') {
        void orientation.lock('portrait').catch(() => {});
      }
    } catch {
      // ignore if unsupported in browser
    }

    const resetWindowScroll = () => {
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    };
    window.addEventListener('scroll', resetWindowScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', resetWindowScroll);
    };
  }, []);

  // Lock background scroll in <main> whenever any modal or bottom sheet is open and restore on close
  useEffect(() => {
    const syncDialogLock = () => {
      const anyDialog = document.querySelectorAll('[role="dialog"]').length > 0;
      setHasOpenModal(anyDialog);
    };

    syncDialogLock();
    const observer = new MutationObserver(syncDialogLock);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const isBackgroundLocked =
    hasOpenModal ||
    moreMenuOpen ||
    expenseSheetOpen ||
    searchOpen ||
    reportImageState.open ||
    reportPdfState.open ||
    supportOpen ||
    myRealCostOpen ||
    trashOpen ||
    savedFilesOpen;

  useEffect(() => {
    const mainEl = mainScrollRef.current;
    if (!mainEl) return;
    if (isBackgroundLocked && !wasBackgroundLockedRef.current) {
      savedScrollTopRef.current = mainEl.scrollTop;
      wasBackgroundLockedRef.current = true;
    } else if (!isBackgroundLocked && wasBackgroundLockedRef.current) {
      wasBackgroundLockedRef.current = false;
      requestAnimationFrame(() => {
        if (mainScrollRef.current) {
          mainScrollRef.current.scrollTop = savedScrollTopRef.current;
        }
      });
    }
  }, [isBackgroundLocked]);

  // Mobile soft-keyboard visibility detection (hides BottomNav ONLY while typing with soft keyboard)
  useEffect(() => {
    const baselineHeights: Record<'portrait' | 'landscape', number> = {
      portrait: window.innerHeight,
      landscape: window.innerHeight,
    };
    let blurTimer: ReturnType<typeof setTimeout> | null = null;
    let scrollFocusTimer: ReturnType<typeof setTimeout> | null = null;

    const isEditableTarget = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.tagName === 'TEXTAREA') return true;
      if (el.tagName !== 'INPUT') return false;
      const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
      return !['checkbox', 'radio', 'file', 'range', 'button', 'submit', 'reset', 'date', 'time'].includes(
        type
      );
    };

    const evaluateKeyboard = () => {
      const orientKey = window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
      const vvHeight = window.visualViewport?.height ?? window.innerHeight;
      const focusedEditable = isEditableTarget(document.activeElement);

      if (!focusedEditable) {
        baselineHeights[orientKey] = Math.max(
          baselineHeights[orientKey],
          window.innerHeight,
          vvHeight
        );
        setIsKeyboardOpen(false);
        return;
      }

      const isCoarsePointer =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches;
      const baseline = Math.max(baselineHeights[orientKey], window.innerHeight);
      const shrunk = baseline - vvHeight > 140;

      setIsKeyboardOpen(Boolean(focusedEditable && (shrunk || (isCoarsePointer && window.innerHeight - vvHeight > 100))));
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (scrollFocusTimer) {
        clearTimeout(scrollFocusTimer);
        scrollFocusTimer = null;
      }
      if (isEditableTarget(e.target)) {
        const targetEl = e.target as HTMLElement;
        setTimeout(evaluateKeyboard, 120);
        scrollFocusTimer = setTimeout(() => {
          try {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
          } catch {
            // ignore
          }
          if (window.scrollX !== 0 || window.scrollY !== 0) {
            window.scrollTo(0, 0);
          }
        }, 220);
      }
    };

    const handleFocusOut = () => {
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(evaluateKeyboard, 80);
    };

    const vv = window.visualViewport;
    vv?.addEventListener('resize', evaluateKeyboard);
    window.addEventListener('resize', evaluateKeyboard);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);

    return () => {
      if (blurTimer) clearTimeout(blurTimer);
      if (scrollFocusTimer) clearTimeout(scrollFocusTimer);
      vv?.removeEventListener('resize', evaluateKeyboard);
      window.removeEventListener('resize', evaluateKeyboard);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, []);

  // Android / browser hardware back button handler (never removes BottomNav)
  useEffect(() => {
    try {
      window.history.replaceState({ hisabTab: 'home' }, '');
    } catch {
      // ignore
    }

    const stepBack = (): boolean => {
      if (tryPopDialogBackHandler()) {
        return true;
      }
      const overlays = overlaysRef.current;
      if (overlays.pendingTrashConflictOpen) {
        setPendingTrashConflict(null);
        return true;
      }
      if (overlays.savedFilesOpen) {
        setSavedFilesOpen(false);
        return true;
      }
      if (overlays.trashOpen) {
        setTrashOpen(false);
        return true;
      }
      if (overlays.myRealCostOpen) {
        setMyRealCostOpen(false);
        return true;
      }
      if (overlays.supportOpen) {
        setSupportOpen(false);
        return true;
      }
      if (overlays.reportPdfOpen) {
        setReportPdfState((prev) => ({ ...prev, open: false }));
        return true;
      }
      if (overlays.reportImageOpen) {
        setReportImageState((prev) => ({ ...prev, open: false }));
        return true;
      }
      if (overlays.searchOpen) {
        setSearchOpen(false);
        return true;
      }
      if (overlays.expenseSheetOpen) {
        setExpenseSheetOpen(false);
        setExpenseSheetInitialSource(undefined);
        setEditingExpense(null);
        return true;
      }
      if (overlays.moreMenuOpen) {
        setMoreMenuOpen(false);
        return true;
      }
      if (tabHistoryRef.current.length > 1) {
        const nextStack = tabHistoryRef.current.slice(0, -1);
        const prevTab = nextStack[nextStack.length - 1] || 'home';
        tabHistoryRef.current = nextStack;
        savedScrollTopRef.current = 0;
        wasBackgroundLockedRef.current = false;
        setActiveTab(prevTab);
        if (mainScrollRef.current) {
          mainScrollRef.current.scrollTop = 0;
        }
        return true;
      }
      if (activeTabRef.current !== 'home') {
        tabHistoryRef.current = ['home'];
        savedScrollTopRef.current = 0;
        wasBackgroundLockedRef.current = false;
        setActiveTab('home');
        if (mainScrollRef.current) {
          mainScrollRef.current.scrollTop = 0;
        }
        return true;
      }
      return false;
    };

    // When the native Capacitor backButton listener is active it handles every Back press,
    // so the popstate path must not run a second time for the same press.
    let nativeBackActive = false;

    const handlePopState = () => {
      if (nativeBackActive) return;
      const hadNestedDialog = hasDialogOnBackStack();
      const overlays = overlaysRef.current;
      const hadOverlay =
        overlays.reportPdfOpen ||
        overlays.reportImageOpen ||
        overlays.searchOpen ||
        overlays.expenseSheetOpen ||
        overlays.moreMenuOpen ||
        overlays.supportOpen ||
        overlays.myRealCostOpen ||
        overlays.trashOpen ||
        overlays.savedFilesOpen ||
        overlays.pendingTrashConflictOpen;
      const handled = stepBack();
      if ((hadOverlay || hadNestedDialog) && handled && hasDialogOnBackStack()) {
        try {
          window.history.pushState({ hisabDialog: true, hisabTab: activeTabRef.current }, '');
        } catch {
          // ignore
        }
      } else if (hadOverlay && handled) {
        try {
          window.history.pushState({ hisabTab: activeTabRef.current }, '');
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('popstate', handlePopState);

    let isMounted = true;
    let capBackHandle: { remove?: () => Promise<void> | void } | null = null;

    const handleNativeBack = () => {
      // Exit dialog already open: Back closes only the dialog.
      if (exitConfirmOpenRef.current) {
        setExitConfirmOpen(false);
        return;
      }
      // PIN lock screen: nothing underneath can be navigated, so ask to exit.
      if (isLockedRef.current) {
        setExitConfirmOpen(true);
        return;
      }
      // Dialogs, overlays, inner screens and tab history take priority.
      if (stepBack()) return;
      // Home with nothing left to close: ask before exiting.
      setExitConfirmOpen(true);
    };

    if (isNativePlatform()) {
      void resolveNativeAppPlugin(5, 300)
        .then((capApp) => {
          if (!isMounted) return;
          if (capApp?.addListener) {
            nativeBackActive = true;
            return Promise.resolve(capApp.addListener('backButton', handleNativeBack))
              .then((handle) => {
                if (!isMounted) {
                  try {
                    void handle?.remove?.();
                  } catch {
                    // ignore
                  }
                  return;
                }
                capBackHandle = handle;
                setNativeBackHandlerActive(true);
              })
              .catch((err) => {
                console.error('Failed to register native backButton listener:', err);
                nativeBackActive = false;
                setNativeBackHandlerActive(false);
                const liveEn = dataRef.current.settings.language === 'en';
                notify(
                  liveEn
                    ? 'Back button handler unavailable. Please update the app.'
                    : 'ব্যাক বাটন হ্যান্ডলার পাওয়া যায়নি, অ্যাপ আপডেট করুন।'
                );
              });
          } else {
            console.error('Native App plugin not available on native platform after retries');
            nativeBackActive = false;
            setNativeBackHandlerActive(false);
            const liveEn = dataRef.current.settings.language === 'en';
            notify(
              liveEn
                ? 'Back button handler unavailable. Please update the app.'
                : 'ব্যাক বাটন হ্যান্ডলার পাওয়া যায়নি, অ্যাপ আপডেট করুন।'
            );
          }
        })
        .catch((err) => {
          console.error('Error resolving native App plugin:', err);
          nativeBackActive = false;
          setNativeBackHandlerActive(false);
          if (isMounted) {
            const liveEn = dataRef.current.settings.language === 'en';
            notify(
              liveEn
                ? 'Back button handler unavailable. Please update the app.'
                : 'ব্যাক বাটন হ্যান্ডলার পাওয়া যায়নি, অ্যাপ আপডেট করুন।'
            );
          }
        });
    }

    return () => {
      isMounted = false;
      setNativeBackHandlerActive(false);
      window.removeEventListener('popstate', handlePopState);
      try {
        void capBackHandle?.remove?.();
      } catch {
        // ignore
      }
    };
  }, []);

  // Push a history guard when opening top-level sheets so Android back closes them cleanly
  useEffect(() => {
    if (
      moreMenuOpen ||
      expenseSheetOpen ||
      searchOpen ||
      reportImageState.open ||
      reportPdfState.open ||
      supportOpen ||
      myRealCostOpen ||
      trashOpen ||
      savedFilesOpen
    ) {
      try {
        window.history.pushState({ hisabOverlay: true, hisabTab: activeTabRef.current }, '');
      } catch {
        // ignore
      }
    }
  }, [
    moreMenuOpen,
    expenseSheetOpen,
    searchOpen,
    reportImageState.open,
    reportPdfState.open,
    supportOpen,
    myRealCostOpen,
    trashOpen,
    savedFilesOpen,
  ]);

  const exitConfirmDialog = (
    <ExitConfirmDialog
      open={exitConfirmOpen}
      isEn={isEn}
      onCancel={() => setExitConfirmOpen(false)}
      onExit={() => {
        setExitConfirmOpen(false);
        exitNativeApp();
      }}
    />
  );

  if (isLocked) {
    return (
      <>
        <PinLockScreen
          expectedHash={data.settings.pinHash}
          lang={lang}
          onUnlock={() => setIsLocked(false)}
        />
        {exitConfirmDialog}
      </>
    );
  }

  return (
    <div
      id="app"
      className="app-shell bg-gradient-to-b from-[#FFF4F9] to-white dark:bg-[#150B14] dark:bg-none text-[#1F2430] dark:text-[#F5EFF4]"
      style={
        {
          '--bottom-nav-offset': isKeyboardOpen
            ? '0px'
            : 'calc(5rem + env(safe-area-inset-bottom, 0px))',
        } as React.CSSProperties
      }
    >
      <header className="shrink-0 z-30 pt-safe transition-colors duration-200 backdrop-blur-md bg-[#FFF4F9]/90 dark:bg-[#150B14]/90 border-b border-[rgba(226,19,110,0.08)] dark:border-white/10">
        <div className="max-w-[480px] w-full mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigateToTab('home')}
            style={{ whiteSpace: 'nowrap', lineHeight: 1.4, letterSpacing: 0 }}
            className="text-lg sm:text-xl font-black tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 rounded-lg px-1 transition-colors text-[#E2136E] dark:text-[#FF4D94] inline-flex items-center gap-1.5"
          >
            <img src="./pwa-192x192.png" alt="" className="w-6 h-6 object-contain shrink-0" />
            <span>{isEn ? 'Amar Hisab' : 'আমার হিসাব'}</span>
            {hasDueDot && (
              <span
                aria-label={isEn ? 'Due items' : 'বাকি বা মেয়াদোত্তীর্ণ কাজ'}
                className="w-2 h-2 rounded-full bg-[#E2136E] dark:bg-[#FF4D94] ml-0.5 -translate-y-2 shrink-0"
              />
            )}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={isEn ? 'Global Search' : 'সার্চ করুন'}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] dark:border-white/10 text-[#1F2430] dark:text-[#F5EFF4] shadow-xs hover:border-[#E2136E]/40 transition-colors"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => handleChangeLanguage(isEn ? 'bn' : 'en')}
              aria-label={isEn ? 'Switch to Bengali' : 'Switch to English'}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] dark:border-white/10 text-[#1F2430] dark:text-[#F5EFF4] text-xs font-extrabold shadow-xs hover:border-[#E2136E]/40 transition-colors"
            >
              {isEn ? 'বাং' : 'EN'}
            </button>
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={
                data.settings.theme === 'dark'
                  ? isEn
                    ? 'Switch to light mode'
                    : 'লাইট মোড চালু করুন'
                  : isEn
                    ? 'Switch to dark mode'
                    : 'ডার্ক মোড চালু করুন'
              }
              className="w-10 h-10 rounded-full flex items-center justify-center bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] dark:border-white/10 text-[#1F2430] dark:text-[#F5EFF4] shadow-xs hover:border-[#E2136E]/40 transition-colors"
            >
              {data.settings.theme === 'dark' ? (
                <Sun className="w-[18px] h-[18px]" />
              ) : (
                <Moon className="w-[18px] h-[18px]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('settings')}
              aria-label={isEn ? 'Open settings' : 'সেটিংস খুলুন'}
              className={`w-10 h-10 rounded-full flex items-center justify-center border shadow-xs transition-colors ${
                activeTab === 'settings'
                  ? 'bg-[#FCE7F1] dark:bg-[#E2136E]/25 border-[#E2136E]/40 text-[#E2136E] dark:text-[#FF4D94]'
                  : 'bg-white dark:bg-[#211421] border-[rgba(226,19,110,0.12)] dark:border-white/10 text-[#1F2430] dark:text-[#F5EFF4] hover:border-[#E2136E]/40'
              }`}
            >
              <Settings className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </header>

      <div className="shrink-0">
        <OfflineIndicator lang={lang} />
      </div>

      <main
        ref={mainScrollRef}
        className={`app-main bottom-nav-clearance ${
          isBackgroundLocked ? '!overflow-y-hidden' : ''
        }`}
      >
        <div className="max-w-[480px] w-full mx-auto px-4 pt-3">
          {activeTab === 'home' && (
            <>
              <SmartEntryBar
                lang={lang}
                defaultAccount={
                  (['bkash', 'bank', 'cash'].includes(data.settings.lastUsedAccount)
                    ? data.settings.lastUsedAccount
                    : 'cash') as 'bkash' | 'bank' | 'cash'
                }
                expenses={data.expenses}
                customCategories={data.customCategories}
                customParentCategories={data.customParentCategories}
                categoryOverrides={data.categoryOverrides}
                bazarCatalog={resolveBazarCatalog(data.bazarCustomNodes, true)}
                onCreateCustomCategory={handleCreateCustomCategory}
                onSave={(entry, editId, options) => handleSaveExpense(entry, editId, options)}
                onNotify={notify}
              />
              <HomeView
              data={data}
              selectedMonth={selectedMonth}
              onChangeMonth={setSelectedMonth}
              onOpenQuickAdd={() => {
                setEditingExpense(null);
                setExpenseQuickMode(true);
                setExpenseSheetInitialSource(undefined);
                setExpenseSheetOpen(true);
              }}
              onOpenAddCredit={() => {
                setEditingExpense(null);
                setExpenseQuickMode(false);
                setExpenseSheetInitialSource('credit');
                setExpenseSheetOpen(true);
              }}
              onEditExpense={(entry) => {
                setEditingExpense(entry);
                setExpenseQuickMode(false);
                setExpenseSheetInitialSource(undefined);
                setExpenseSheetOpen(true);
              }}
              onDeleteExpenseWithUndo={(entry) => handleDeleteExpense(entry.id)}
              onToggleDailyCardExpanded={handleToggleDailyCardExpanded}
              onUseTemplate={handleQuickUseTemplate}
              onSaveTemplate={handleSaveTemplate}
              onDeleteTemplate={handleDeleteTemplate}
              onCreateCustomCategory={handleCreateCustomCategory}
              onNavigateTab={navigateToTab}
              onNavigateExpensesWithFilter={(filters) => {
                if (filters.specificDate) {
                  setSelectedMonth(getMonthKeyFromDate(filters.specificDate));
                }
                setExpensesNavFilter(filters);
                navigateToTab('expenses');
              }}
              onUpdateMonthBudget={handleUpdateMonthBudget}
              onAddIncome={handleAddIncome}
              onEditIncome={handleEditIncome}
              onDeleteIncome={handleDeleteIncome}
              onSaveOpeningBalances={handleSaveOpeningBalances}
              onAddTransfer={handleAddTransfer}
              onDeleteTransfer={handleDeleteTransfer}
              onSaveLoan={handleSaveLoan}
              onDeleteLoan={handleDeleteLoan}
              onSaveLoanRepayment={handleSaveLoanRepayment}
              onDeleteLoanRepayment={handleDeleteLoanRepayment}
              onSaveSavingsGoal={handleSaveSavingsGoal}
              onDeleteSavingsGoal={handleDeleteSavingsGoal}
              onAddSavingsTransaction={handleAddSavingsTransaction}
              onDeleteSavingsTransaction={handleDeleteSavingsTransaction}
              onChooseSampleData={() => {
                setData((prev) => createSampleData(prev.settings));
                setSelectedMonth(getCurrentMonthKey());
                notify(isEn ? 'Sample data loaded' : 'নমুনা ডাটা লোড হয়েছে');
              }}
              onDismissOnboarding={() => {
                updateData((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, onboardingDismissed: true },
                }));
              }}
              onSettleLoanDebt={handleSettleLoanDebt}
              onSmartSettleBatch={handleSmartSettleBatch}
              onUndoSettlementBatch={handleUndoSettlementBatch}
              onUndoDebtSettlement={handleUndoDebtSettlement}
              onUpdateSingleSettlement={handleUpdateSingleSettlement}
              onCopyPreviousMonthBudget={handleCopyPreviousMonthBudget}
              onUpdateUserName={handleUpdateUserName}
              onDismissNamePrompt={handleDismissNamePrompt}
              onToggleHideBalances={handleToggleHideBalances}
              onNavigateDebtsParty={(friendId, openSmartSettle) => {
                setDebtsNavTarget({
                  friendId,
                  openSmartSettle,
                  nonce: Date.now() + Math.random(),
                });
                navigateToTab('debts');
              }}
              onSnoozeDebtClearReminder={handleSnoozeDebtClearReminder}
              onDismissDebtClearReminderToday={handleDismissDebtClearReminderToday}
              onShareExternalBackup={async () => {
                const json = JSON.stringify(dataRef.current, null, 2);
                const blob = new Blob([json], { type: 'application/json' });
                const filename = `amar-hisab-backup-${getTodayISO()}.json`;
                const res = await shareFile(blob, filename, {
                  category: 'backups',
                  dialogTitle: isEn ? 'Share Backup' : 'ব্যাকআপ শেয়ার করুন',
                  shareTitle: filename,
                  shareText: isEn ? 'Amar Hisab backup file' : 'আমার হিসাব ব্যাকআপ ফাইল',
                });
                if (res.status === 'shared') {
                  updateData((prev) => ({
                    ...prev,
                    settings: {
                      ...prev.settings,
                      lastExternalBackupDate: getTodayISO(),
                    },
                  }));
                  notify(isEn ? 'Backup shared' : 'ব্যাকআপ শেয়ার সম্পন্ন হয়েছে');
                }
              }}
              onDismissExternalBackupReminder={(todayIso) => {
                updateData((prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    externalBackupReminderDismissedDate: todayIso,
                  },
                }));
              }}
              onNotify={notify}
            />
            </>
          )}

          {activeTab === 'expenses' && (
            <ExpensesView
              data={data}
              selectedMonth={selectedMonth}
              onChangeMonth={setSelectedMonth}
              onAddNew={() => {
                setEditingExpense(null);
                setExpenseQuickMode(false);
                setExpenseSheetInitialSource(undefined);
                setExpenseSheetOpen(true);
              }}
              onEdit={(entry) => {
                setEditingExpense(entry);
                setExpenseQuickMode(false);
                setExpenseSheetInitialSource(undefined);
                setExpenseSheetOpen(true);
              }}
              onDelete={handleDeleteExpense}
              onSettleLoanDebt={handleSettleLoanDebt}
              onSmartSettleBatch={handleSmartSettleBatch}
              onUndoDebtSettlement={handleUndoDebtSettlement}
              onUndoSettlementBatch={handleUndoSettlementBatch}
              onUpdateSingleSettlement={handleUpdateSingleSettlement}
              onSaveDebtTransaction={handleSaveDebtTransaction}
              onDeleteDebtTransaction={handleDeleteDebtTransaction}
              onCreateCustomCategory={handleCreateCustomCategory}
              onQuickCategorizeExpense={handleQuickCategorizeExpense}
              navigationFilter={expensesNavFilter}
              onClearNavigationFilter={() => setExpensesNavFilter(null)}
              onOpenReportImage={() =>
                setReportImageState({ open: true, kind: 'daily' })
              }
              onOpenReportPdf={() =>
                setReportPdfState({ open: true, kind: 'daily' })
              }
            />
          )}

          {activeTab === 'upcoming' && (
            <UpcomingView
              data={data}
              onSaveUpcoming={handleSaveUpcoming}
              onToggleComplete={handleToggleUpcomingComplete}
              onDeleteUpcoming={handleDeleteUpcoming}
              onDeleteRecurringTemplate={handleDeleteRecurringTemplate}
              onSaveEstimated={handleSaveEstimatedExpense}
              onToggleEstimatedComplete={handleToggleEstimatedComplete}
              onDeleteEstimated={handleDeleteEstimatedExpense}
              onMoveEstimatedToNextMonth={handleMoveEstimatedToNextMonth}
              onCopyEstimatedFromMonth={handleCopyEstimatedFromMonth}
              onCreateCustomCategory={handleCreateCustomCategory}
              onOpenReportImage={(mk) =>
                setReportImageState({ open: true, kind: 'estimated', monthKey: mk })
              }
              onOpenReportPdf={(mk) =>
                setReportPdfState({ open: true, kind: 'estimated', monthKey: mk })
              }
            />
          )}

          {activeTab === 'bazar' && (
            <FamilyExpenseView
              data={data}
              onNavigateTab={navigateToTab}
              onAddBazarItem={handleAddBazarItem}
              onUpdateBazarItem={handleUpdateBazarItem}
              onMoveBazarItemShop={handleMoveBazarItemShop}
              onDeleteBazarItem={handleDeleteBazarItem}
              onMarkBazarItemBought={handleMarkBazarItemBought}
              onGroupPayBazarShop={handleGroupPayBazarShop}
              onUnmarkBazarItemBought={handleUnmarkBazarItemBought}
              onToggleBazarFavorite={handleToggleBazarFavorite}
              onSaveBazarBudget={handleSaveBazarBudget}
              onSaveErrandBudget={handleSaveErrandBudget}
              onFinishBazarTrip={handleFinishBazarTrip}
              onDeleteFinishedBazarTrip={handleDeleteFinishedBazarTrip}
              onSaveBazarTemplate={handleSaveBazarTemplate}
              onLoadBazarTemplate={handleLoadBazarTemplate}
              onDeleteBazarTemplate={handleDeleteBazarTemplate}
              onSaveBazarCustomNode={handleSaveBazarCustomNode}
              onRenameBazarNode={handleRenameBazarNode}
              onToggleHideBazarNode={handleToggleHideBazarNode}
              onCreateErrand={handleCreateErrand}
              onUpdateErrand={handleUpdateErrand}
              onDeleteErrand={handleDeleteErrand}
              onAddErrandExtraCash={handleAddErrandExtraCash}
              onSaveErrandSpendingLine={handleSaveErrandSpendingLine}
              onDeleteErrandSpendingLine={handleDeleteErrandSpendingLine}
              onFinishErrand={handleFinishErrand}
              onReopenErrand={handleReopenErrand}
              onDeleteErrandTemplate={handleDeleteErrandTemplate}
              onCreateErrandCategory={handleCreateErrandCategory}
              onOpenReportImage={() =>
                setReportImageState({ open: true, kind: 'family' })
              }
              onOpenReportPdf={() =>
                setReportPdfState({ open: true, kind: 'family' })
              }
              onNotify={notify}
            />
          )}

          {activeTab === 'accounts' && (
            <AccountsView
              data={data}
              onNavigateTab={navigateToTab}
              onSaveOpeningBalances={handleSaveOpeningBalances}
              onAddTransfer={handleAddTransfer}
              onDeleteTransfer={handleDeleteTransfer}
              onAddSavingsTransaction={handleAddSavingsTransaction}
              onDeleteSavingsTransaction={handleDeleteSavingsTransaction}
              onAddIncome={handleAddIncome}
              onEditIncome={handleEditIncome}
              onDeleteIncome={handleDeleteIncome}
              onSaveLoan={handleSaveLoan}
              onDeleteLoan={handleDeleteLoan}
              onSaveLoanRepayment={handleSaveLoanRepayment}
              onDeleteLoanRepayment={handleDeleteLoanRepayment}
              onNotify={notify}
            />
          )}

          {activeTab === 'debts' && (
            <DebtsView
              data={data}
              onAddFriend={handleAddFriend}
              onDeleteFriend={handleDeleteFriend}
              onSaveDebtTransaction={handleSaveDebtTransaction}
              onDeleteDebtTransaction={handleDeleteDebtTransaction}
              onSettleLoanDebt={handleSettleLoanDebt}
              onSmartSettleBatch={handleSmartSettleBatch}
              onUndoDebtSettlement={handleUndoDebtSettlement}
              onUndoSettlementBatch={handleUndoSettlementBatch}
              onUpdateSingleSettlement={handleUpdateSingleSettlement}
              onReceiveBazarExtraDebt={handleReceiveBazarExtraDebt}
              onWriteOffBazarExtraDebt={handleWriteOffBazarExtraDebt}
              onUndoBazarDebtResolution={handleUndoBazarDebtResolution}
              onSplitExpense={handleSplitExpense}
              onCreateCustomCategory={handleCreateCustomCategory}
              initialNavigation={debtsNavTarget}
              onConsumeInitialNavigation={() => setDebtsNavTarget(null)}
              onNotify={notify}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              data={data}
              expenses={data.expenses}
              lang={lang}
              selectedMonth={selectedMonth}
              onChangeMonth={setSelectedMonth}
              onOpenReportImage={() =>
                setReportImageState({ open: true, kind: 'monthly' })
              }
              onOpenReportPdf={() =>
                setReportPdfState({ open: true, kind: 'monthly' })
              }
              onToggleCloseMonth={handleToggleCloseMonth}
              onNotify={notify}
            />
          )}

          {activeTab === 'savings' && (
            <SavingsView
              data={data}
              onSaveGoal={handleSaveSavingsGoal}
              onDeleteGoal={handleDeleteSavingsGoal}
              onAddSavingsTransaction={handleAddSavingsTransaction}
              onDeleteSavingsTransaction={handleDeleteSavingsTransaction}
              onUpdateOpeningReserve={handleUpdateOpeningReserve}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              data={data}
              onToggleTheme={handleToggleTheme}
              onToggleCountExpensesInBudget={handleToggleCountExpensesInBudget}
              onToggleBudgetCarryForward={handleToggleBudgetCarryForward}
              onToggleAllowPayingFromReserve={handleToggleAllowPayingFromReserve}
              onChangeLanguage={handleChangeLanguage}
              onUpdatePin={handleUpdatePin}
              onUpdateLowBalanceSettings={handleUpdateLowBalanceSettings}
              onUpdateReminderSettings={handleUpdateReminderSettings}
              onUpdateReportPageUrl={handleUpdateReportPageUrl}
              onUpdateUserName={handleUpdateUserName}
              onToggleSeasonalEvening={handleToggleSeasonalEvening}
              onUpdateDebtClearReminderSettings={handleUpdateDebtClearReminderSettings}
              onSaveTemplate={handleSaveTemplate}
              onDeleteTemplate={handleDeleteTemplate}
              onCreateCustomCategory={handleCreateCustomCategory}
              onDeleteCustomCategory={handleDeleteCustomCategory}
              onAddCustomParentCategory={handleAddCustomParentCategory}
              onDeleteCustomParentCategory={handleDeleteCustomParentCategory}
              onUpdateCategoryOverride={handleUpdateCategoryOverride}
              onToggleHideCategory={handleToggleHideCategory}
              onReorderCategories={handleReorderCategories}
              onRelocateLegacyCategory={handleRelocateLegacyCategory}
              onUndoCategoryMigration={handleUndoCategoryMigration}
              onRerunCategoryMigration={handleRerunCategoryMigration}
              hasCategoryMigrationBackup={Boolean(preCategoryMigrationBackupJson)}
              onCreateErrandCategory={handleCreateErrandCategory}
              onUpdateErrandCategoryEmoji={handleUpdateErrandCategoryEmoji}
              onDeleteErrandCategory={handleDeleteErrandCategory}
              onImportDailyToErrandCategories={handleImportDailyToErrandCategories}
              onFixErrandCategoryDuplicates={handleFixErrandCategoryDuplicates}
              onUndoErrandCategoryMerge={handleUndoErrandCategoryMerge}
              hasErrandMergeBackup={Boolean(preErrandMergeBackupJson)}
              onUndoErrandTwoLevelMigration={handleUndoErrandTwoLevelMigration}
              hasErrandTwoLevelBackup={Boolean(preErrandTwoLevelBackupJson)}
              lastErrandMergeResult={lastErrandMergeResult}
              onRepairData={handleRepairDataManual}
              onUndoDataRepair={handleUndoDataRepair}
              hasRepairBackup={Boolean(preRepairBackup)}
              lastRepairResult={lastRepairResult}
              onRestoreData={(restored) => {
                skipErrandTwoLevelAutoRef.current = false;
                setPreErrandTwoLevelBackupJson(null);
                setData({
                  ...restored,
                  settings: {
                    ...restored.settings,
                    lastBackupDate: getTodayISO(),
                  },
                });
                setSelectedMonth(getCurrentMonthKey());
              }}
              onBackupExported={() => {
                updateData((prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    lastBackupDate: getTodayISO(),
                  },
                }));
              }}
              onLoadSampleData={() => {
                setData((prev) => createSampleData(prev.settings));
                setSelectedMonth(getCurrentMonthKey());
                notify(isEn ? 'Sample data loaded' : 'নমুনা ডাটা লোড হয়েছে');
              }}
              onResetAllData={() => {
                const fresh = createEmptyData();
                fresh.settings.theme = data.settings.theme;
                fresh.settings.language = data.settings.language;
                fresh.settings.onboardingDismissed = true;
                setData(fresh);
                setSelectedMonth(getCurrentMonthKey());
                notify(isEn ? 'All data cleared' : 'সব ডাটা মুছে ফেলা হয়েছে');
              }}
              onEmptyTrash={handleEmptyTrash}
              onOpenSavedFiles={() => setSavedFilesOpen(true)}
              onUpdateBackupSettings={(patch) => {
                updateData((prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    ...patch,
                  },
                }));
              }}
              onExternalBackupShared={() => {
                updateData((prev) => ({
                  ...prev,
                  settings: {
                    ...prev.settings,
                    lastExternalBackupDate: getTodayISO(),
                  },
                }));
              }}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      <QuickExpenseSheet
        isOpen={expenseSheetOpen}
        lang={lang}
        defaultAccount={data.settings.lastUsedAccount || 'cash'}
        balances={accountBalances}
        allowPayingFromReserve={Boolean(data.settings.allowPayingFromReserve)}
        friends={data.friends}
        bazarShopNames={Array.from(
          new Set(
            [
              ...(data.bazarList || []).map((b) => b.shopName?.trim() || ''),
              ...(data.bazarPurchaseLog || []).map((r) => r.shopName?.trim() || ''),
            ].filter(Boolean)
          )
        )}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        hiddenCategoryIds={data.hiddenCategoryIds}
        categoryOrder={data.categoryOrder}
        recentExpenses={data.expenses}
        onCreateCustomCategory={handleCreateCustomCategory}
        onClose={() => {
          setExpenseSheetOpen(false);
          setExpenseSheetInitialSource(undefined);
          setEditingExpense(null);
        }}
        onSave={handleSaveExpense}
        initialEntry={editingExpense}
        quickMode={expenseQuickMode}
        initialPaymentSource={expenseSheetInitialSource}
      />

      <GlobalSearchModal
        isOpen={searchOpen}
        data={data}
        onClose={() => setSearchOpen(false)}
      />

      <ReportImageModal
        isOpen={reportImageState.open}
        initialKind={reportImageState.kind}
        initialMonth={reportImageState.monthKey || selectedMonth}
        data={data}
        onClose={() =>
          setReportImageState((prev) => ({ ...prev, open: false, monthKey: undefined }))
        }
        onNotify={notify}
      />

      <ReportPdfModal
        isOpen={reportPdfState.open}
        initialKind={reportPdfState.kind}
        initialMonth={reportPdfState.monthKey || selectedMonth}
        data={data}
        onClose={() =>
          setReportPdfState((prev) => ({ ...prev, open: false, monthKey: undefined }))
        }
        onNotify={notify}
      />

      <MoreMenuSheet
        isOpen={moreMenuOpen}
        activeTab={activeTab}
        lang={lang}
        trashCount={validTrash.length}
        onSelectPage={(page) => navigateToTab(page)}
        onOpenMyRealCost={() => {
          setMoreMenuOpen(false);
          setMyRealCostOpen(true);
        }}
        onOpenTrash={() => {
          setMoreMenuOpen(false);
          setTrashOpen(true);
        }}
        onOpenSupport={() => {
          setMoreMenuOpen(false);
          setSupportOpen(true);
        }}
        onClose={() => setMoreMenuOpen(false)}
      />

      <SupportModal
        isOpen={supportOpen}
        lang={lang}
        onClose={() => setSupportOpen(false)}
      />

      <MyRealCostModal
        isOpen={myRealCostOpen}
        data={data}
        lang={lang}
        initialMonthKey={selectedMonth}
        onClose={() => setMyRealCostOpen(false)}
      />

      <TrashModal
        isOpen={trashOpen}
        trash={validTrash}
        lang={lang}
        onRestore={handleRestoreTrash}
        onDeletePermanent={handleDeleteTrashPermanent}
        onEmptyTrash={handleEmptyTrash}
        onClose={() => setTrashOpen(false)}
      />

      <SavedFilesModal
        isOpen={savedFilesOpen}
        lang={lang}
        onClose={() => setSavedFilesOpen(false)}
        onRestoreData={(restored) => {
          skipErrandTwoLevelAutoRef.current = false;
          setPreErrandTwoLevelBackupJson(null);
          setData({
            ...restored,
            settings: {
              ...restored.settings,
              lastBackupDate: getTodayISO(),
            },
          });
          setSelectedMonth(getCurrentMonthKey());
        }}
        onNotify={notify}
      />

      {/* Persistent 5-Tab Bottom Bar outside screen content */}
      <BottomNav
        activeTab={activeTab}
        moreOpen={moreMenuOpen}
        isKeyboardOpen={isKeyboardOpen}
        lang={lang}
        onSelectTab={(tab) => navigateToTab(tab)}
        onToggleMore={() => {
          setExpenseSheetOpen(false);
          setExpenseSheetInitialSource(undefined);
          setSearchOpen(false);
          setMoreMenuOpen((prev) => !prev);
        }}
      />

      {pendingTrashConflict && (
        <div
          className="fixed modal-above-nav z-[95] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Restore conflict' : 'ফিরিয়ে আনতে সতর্কতা'}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingTrashConflict(null);
          }}
        >
          <div className="w-full max-w-sm rounded-[22px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.14)] p-5 shadow-2xl space-y-3.5 animate-wallet-in">
            <h3 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4]">
              {isEn
                ? pendingTrashConflict.entry.labelEn
                : pendingTrashConflict.entry.labelBn}
            </h3>
            <p className="text-xs text-[#7A8190] dark:text-slate-300 leading-relaxed">
              {isEn
                ? pendingTrashConflict.analysis.reasonEn
                : pendingTrashConflict.analysis.reasonBn}
            </p>
            {pendingTrashConflict.analysis.canPartialRestore &&
              (isEn
                ? pendingTrashConflict.analysis.restorableSummaryEn
                : pendingTrashConflict.analysis.restorableSummaryBn) && (
                <p className="text-[11px] font-semibold text-[#1FA971] bg-[#E8F7F0] dark:bg-[#1FA971]/15 rounded-xl px-3 py-2">
                  {isEn ? 'Available to restore: ' : 'ফেরত আনা যাবে: '}
                  {isEn
                    ? pendingTrashConflict.analysis.restorableSummaryEn
                    : pendingTrashConflict.analysis.restorableSummaryBn}
                </p>
              )}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingTrashConflict(null)}
                className="flex-1 min-h-[42px] rounded-[12px] border border-[rgba(226,19,110,0.14)] text-xs font-semibold text-[#1F2430] dark:text-slate-200"
              >
                {isEn ? 'Cancel' : 'বাতিল'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleRestoreTrash(pendingTrashConflict.entry.id, 'partial')
                }
                className="flex-1 min-h-[42px] px-3 rounded-[12px] bg-[#E2136E] hover:bg-[#c8105f] text-xs font-bold text-white shadow-xs transition-colors"
              >
                {pendingTrashConflict.analysis.canPartialRestore
                  ? isEn
                    ? 'Restore Available Parts'
                    : 'যতটুকু সম্ভব ফেরত আনুন'
                  : isEn
                    ? 'Remove from Trash'
                    : 'ট্র্যাশ থেকে সরান'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          style={{
            bottom: isKeyboardOpen
              ? '1rem'
              : 'calc(5.25rem + env(safe-area-inset-bottom, 0px))',
          }}
          className="fixed left-1/2 -translate-x-1/2 z-[80] max-w-[calc(100vw-1.5rem)] px-4 py-2.5 rounded-2xl bg-slate-900/95 dark:bg-slate-100/95 backdrop-blur-md text-white dark:text-slate-900 text-xs font-semibold shadow-2xl flex flex-wrap items-center justify-center gap-2 text-center border border-white/10 dark:border-slate-800/10"
        >
          <span className="leading-snug">{toast.msg}</span>
          {toast.onUndo && (
            <>
              <span aria-hidden="true" className="opacity-60">
                ·
              </span>
              <button
                type="button"
                onClick={() => {
                  const undoFn = toast.onUndo;
                  setToast(null);
                  undoFn?.();
                }}
                className="text-[#FF4D94] dark:text-[#E2136E] font-bold underline cursor-pointer"
              >
                {isEn ? 'Undo' : 'ফিরিয়ে আনুন'}
              </button>
            </>
          )}
          {toast.actions && toast.actions.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap justify-center pt-0.5">
              {toast.actions.map((act, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setToast(null);
                    void act.onClick();
                  }}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-transform active:scale-95 cursor-pointer ${
                    act.primary
                      ? 'bg-[#E2136E] text-white shadow-xs'
                      : 'bg-white/15 dark:bg-slate-900/10 text-white dark:text-slate-900 border border-white/20 dark:border-slate-900/15'
                  }`}
                >
                  {act.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {closedMonthPrompt?.isOpen && (
        <div
          className="fixed modal-above-nav z-[80] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-[20px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] p-5 shadow-2xl space-y-3.5 animate-wallet-in">
            <div className="flex items-center gap-2.5 text-[#E8590C] dark:text-[#FB923C]">
              <div className="w-9 h-9 rounded-full bg-[#E8590C]/15 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                {closedMonthPrompt.title}
              </h3>
            </div>
            <p className="text-xs text-[#7A8190] dark:text-slate-300 leading-relaxed">
              {closedMonthPrompt.message}
            </p>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setClosedMonthPrompt(null)}
                className="flex-1 min-h-[44px] wallet-btn-secondary text-xs"
              >
                {isEn ? 'Cancel' : 'বাতিল'}
              </button>
              <button
                type="button"
                onClick={closedMonthPrompt.onConfirm}
                className="flex-1 min-h-[44px] rounded-[14px] bg-[#E8590C] hover:bg-[#D94E04] text-xs font-bold text-white shadow-xs transition-colors"
              >
                {closedMonthPrompt.confirmLabel || (isEn ? 'Yes, Proceed' : 'হ্যাঁ, বদলান')}
              </button>
            </div>
          </div>
        </div>
      )}
      {exitConfirmDialog}
    </div>
  );

}
