import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Image as ImageIcon,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  CategoryGroupId,
  DebtPaymentSplitPart,
  DebtTransaction,
  ExpenseEntry,
  Friend,
  HisabData,
  ReserveAccountId,
} from '../types';
import {
  ALL_ACCOUNTS,
  computeAccountBalances,
  computeUnsettledLoanDebtsTotal,
  formatBengaliDate,
  formatBengaliMonthYear,
  formatBengaliTime,
  formatDigits,
  formatShortBengaliDate,
  formatTaka,
  getAccountLabel,
  getCurrentMonthKey,
  getDebtTxExpensePortion,
  getDebtTxRemaining,
  getDebtTxSettledAmount,
  getMonthKeyFromDate,
  getNextMonthKey,
  getPrevMonthKey,
  getTodayISO,
  roundMoney,
} from '../utils/bengali';
import {
  CreditExpensePendingInfo,
  getCreditDiscount,
  getCreditExpensePendingInfo,
  getCreditKind,
  getCreditRemaining,
  getDueDateUrgency,
  SettlementReceiptSummary,
} from '../utils/creditRecords';
import {
  detectSuggestedCategoryFromNote,
  getParentCategories,
  getParentCategoryDef,
  getParentCategoryLabel,
  getSubCategoriesForParent,
  getSubCategoryDef,
  getSubCategoryLabel,
  getTwoLevelCategoryDisplay,
  normalizeParentCategoryId,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { isInDialogCloseCooldown, useDialogBackAndCooldown } from '../utils/dialogBackStack';
import { getAccountEmoji } from '../utils/emoji';
import {
  formatExpensePaymentSplitSummary,
  getExpenseTagBadges,
  resolveDisplayNote,
} from '../utils/systemNotes';
import { CategoryIcon } from './CategoryIcon';
import { ExpensesNavigationFilters } from './HomeDailyExpensesCard';
import {
  ConfirmSettledLoanActionModal,
  EditLoanExpenseModal,
  LoanExpenseDetailModal,
  PendingSettledLoanConfirm,
  SettleLoanExpenseModal,
} from './LoanExpenseModals';
import { SmartSettleModal } from './SmartSettleModal';

type ExpenseSectionFilter = 'daily' | 'loan' | 'all';

type DailyFeedItem =
  | { kind: 'expense'; id: string; date: string; createdAt: number; exp: ExpenseEntry }
  | {
      kind: 'pending_credit';
      id: string;
      date: string;
      createdAt: number;
      info: CreditExpensePendingInfo;
    }
  | {
      kind: 'repaid_credit';
      id: string;
      date: string;
      createdAt: number;
      info: CreditExpensePendingInfo;
    };

type ExpensesDialogState =
  | { kind: 'none' }
  | { kind: 'detail'; txId: string }
  | { kind: 'settle'; txId: string }
  | { kind: 'smart'; partyId: string }
  | { kind: 'edit_loan'; txId: string }
  | { kind: 'confirm_settled'; confirm: PendingSettledLoanConfirm };

interface ExpensesViewProps {
  data: HisabData;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  onAddNew: () => void;
  onEdit: (entry: ExpenseEntry) => void;
  onDelete: (id: string) => void;
  onSettleLoanDebt: (
    debtTxId: string,
    params: {
      amount: number;
      discountAmount?: number;
      account: CashOrReserveAccountId;
      paymentParts?: DebtPaymentSplitPart[];
      date: string;
    }
  ) => SettlementReceiptSummary | null | void;
  onSmartSettleBatch: (params: {
    allocations: { debtTxId: string; amount: number; discountAmount?: number }[];
    account: CashOrReserveAccountId;
    paymentParts?: DebtPaymentSplitPart[];
    date: string;
  }) => SettlementReceiptSummary | null;
  onUndoDebtSettlement: (debtTxId: string, settlementId: string) => void;
  onUndoSettlementBatch?: (batchId: string) => void;
  onUpdateSingleSettlement: (
    debtTxId: string,
    settlementId: string,
    updates: { amount: number; discountAmount?: number; account: CashOrReserveAccountId; date: string }
  ) => void;
  onSaveDebtTransaction: (
    tx: Omit<DebtTransaction, 'id' | 'createdAt' | 'linkedExpenseId' | 'linkedIncomeId'>,
    editId?: string,
    options?: {
      paymentParts?: DebtPaymentSplitPart[];
      editSplitGroupId?: string;
    }
  ) => void;
  onDeleteDebtTransaction: (txId: string) => void;
  onCreateCustomCategory?: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  onQuickCategorizeExpense?: (expenseId: string, category: string, subCategory: string) => void;
  navigationFilter?: ExpensesNavigationFilters | null;
  onClearNavigationFilter?: () => void;
  onOpenReportImage?: () => void;
  onOpenReportPdf?: () => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  data,
  selectedMonth,
  onChangeMonth,
  onAddNew,
  onEdit,
  onDelete,
  onSettleLoanDebt,
  onSmartSettleBatch,
  onUndoDebtSettlement,
  onUndoSettlementBatch,
  onUpdateSingleSettlement,
  onSaveDebtTransaction,
  onDeleteDebtTransaction,
  onCreateCustomCategory,
  onQuickCategorizeExpense,
  navigationFilter,
  onClearNavigationFilter,
  onOpenReportImage,
  onOpenReportPdf,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const today = getTodayISO();
  const currentMonth = getCurrentMonthKey();

  const [sectionFilter, setSectionFilter] = useState<ExpenseSectionFilter>('all');
  const [filterCat, setFilterCat] = useState<string>('all');
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>('all');
  const [filterAcc, setFilterAcc] = useState<'all' | AccountId | ReserveAccountId>('all');
  const [specificDateFilter, setSpecificDateFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [includePendingInTotal, setIncludePendingInTotal] = useState(false);
  const [highlightedExpenseId, setHighlightedExpenseId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedExpenseId) return;
    const timer = window.setTimeout(() => setHighlightedExpenseId(null), 2200);
    return () => window.clearTimeout(timer);
  }, [highlightedExpenseId]);

  useEffect(() => {
    if (!navigationFilter) return;
    if (navigationFilter.section) {
      setSectionFilter(navigationFilter.section);
    }
    if (navigationFilter.category !== undefined) {
      const raw = navigationFilter.category;
      if (raw === 'all' || !raw) {
        setFilterCat('all');
        setSubCategoryFilter('all');
      } else if (raw.includes('::')) {
        const [p, s] = raw.split('::');
        setFilterCat(normalizeParentCategoryId(p, data.customCategories, data.customParentCategories));
        setSubCategoryFilter(s || 'all');
      } else if (raw.startsWith('group:')) {
        setFilterCat(
          normalizeParentCategoryId(raw.slice(6), data.customCategories, data.customParentCategories)
        );
        setSubCategoryFilter(navigationFilter.subCategory || 'all');
      } else {
        const isDirectParent =
          normalizeParentCategoryId(raw, data.customCategories, data.customParentCategories) === raw;
        const resolved = resolveTwoLevelCategory(
          raw,
          navigationFilter.subCategory,
          data.customCategories,
          data.customParentCategories
        );
        setFilterCat(resolved.category);
        if (navigationFilter.subCategory) {
          setSubCategoryFilter(navigationFilter.subCategory);
        } else if (isDirectParent) {
          setSubCategoryFilter('all');
        } else {
          setSubCategoryFilter(resolved.subCategory === 'general' ? 'all' : resolved.subCategory);
        }
      }
    } else if (navigationFilter.subCategory) {
      setSubCategoryFilter(navigationFilter.subCategory);
    }
    if (navigationFilter.account !== undefined) {
      setFilterAcc(navigationFilter.account);
    }
    setSpecificDateFilter(navigationFilter.specificDate || null);
    onClearNavigationFilter?.();
  }, [navigationFilter, onClearNavigationFilter, data.customCategories, data.customParentCategories]);

  const [activeDialog, setActiveDialog] = useState<ExpensesDialogState>({ kind: 'none' });
  const closeDialog = () => setActiveDialog({ kind: 'none' });
  useDialogBackAndCooldown(activeDialog.kind !== 'none', closeDialog);

  const balances = useMemo(() => computeAccountBalances(data), [data]);
  const friendObjMap = useMemo(
    () => new Map<string, Friend>(data.friends.map((f) => [f.id, f])),
    [data.friends]
  );
  const friendMap = useMemo(
    () => new Map(data.friends.map((f) => [f.id, f.name])),
    [data.friends]
  );
  const debtTxMap = useMemo(
    () => new Map<string, DebtTransaction>(data.debtTransactions.map((t) => [t.id, t])),
    [data.debtTransactions]
  );

  const parentCategories = useMemo(
    () =>
      getParentCategories(
        data.customParentCategories,
        data.categoryOverrides,
        data.hiddenCategoryIds,
        data.categoryOrder,
        true,
        true
      ),
    [
      data.customParentCategories,
      data.categoryOverrides,
      data.hiddenCategoryIds,
      data.categoryOrder,
    ]
  );

  const availableSubCategories = useMemo(() => {
    if (filterCat === 'all') return [];
    return getSubCategoriesForParent(
      filterCat,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides,
      data.hiddenCategoryIds,
      data.categoryOrder,
      true
    );
  }, [
    filterCat,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    data.hiddenCategoryIds,
    data.categoryOrder,
  ]);

  const matchesCategoryFilter = (
    rawCat: string,
    rawSubCat: string | undefined,
    parentFilter: string,
    subFilter: string
  ): boolean => {
    if (parentFilter === 'all') return true;
    const resolved = resolveTwoLevelCategory(
      rawCat,
      rawSubCat,
      data.customCategories,
      data.customParentCategories
    );
    const normFilterParent = normalizeParentCategoryId(
      parentFilter.startsWith('group:') ? parentFilter.slice(6) : parentFilter,
      data.customCategories,
      data.customParentCategories
    );
    if (resolved.category !== normFilterParent) return false;
    if (subFilter !== 'all' && resolved.subCategory !== subFilter) return false;
    return true;
  };

  const selectedFilterDisplayLabel = useMemo(() => {
    if (filterCat === 'all') return isEn ? 'All' : 'সব';
    const parentLabel = getParentCategoryLabel(
      filterCat,
      lang,
      data.customParentCategories,
      data.categoryOverrides
    );
    if (subCategoryFilter === 'all') return parentLabel;
    const subLabel = getSubCategoryLabel(
      filterCat,
      subCategoryFilter,
      lang,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );
    return `${parentLabel} · ${subLabel}`;
  }, [
    filterCat,
    subCategoryFilter,
    lang,
    isEn,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
  ]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const matchesCreditSearch = (info: CreditExpensePendingInfo, q: string): boolean => {
    if (!q) return true;
    const tx = info.tx;
    const resolved = resolveTwoLevelCategory(
      tx.expenseCategory || 'others',
      tx.expenseSubCategory,
      data.customCategories,
      data.customParentCategories
    );
    const parentDef = getParentCategoryDef(
      resolved.category,
      data.customParentCategories,
      data.categoryOverrides
    );
    const subDef = getSubCategoryDef(
      resolved.category,
      resolved.subCategory,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );
    const partyName = friendMap.get(tx.friendId) || '';
    const noteText = resolveDisplayNote(tx, lang, data.customCategories);
    const tokens = [
      partyName,
      noteText,
      tx.note || '',
      parentDef.nameBn,
      parentDef.nameEn,
      subDef.nameBn,
      subDef.nameEn,
      ...(subDef.aliases || []),
      info.creditKind === 'store_credit'
        ? 'on credit store credit বাকিতে বাকি দোকান'
        : 'on loan ঋণে ধার',
      String(info.totalExpenseAmount),
      String(info.remainingExpensePortion),
      String(tx.amount),
    ]
      .join(' ')
      .toLowerCase();
    return tokens.includes(q);
  };

  const matchesExpenseSearch = (exp: ExpenseEntry, q: string): boolean => {
    if (!q) return true;
    const resolved = resolveTwoLevelCategory(
      exp.category,
      exp.subCategory,
      data.customCategories,
      data.customParentCategories
    );
    const parentDef = getParentCategoryDef(
      resolved.category,
      data.customParentCategories,
      data.categoryOverrides
    );
    const subDef = getSubCategoryDef(
      resolved.category,
      resolved.subCategory,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );
    const noteText = resolveDisplayNote(exp, lang, data.customCategories);
    const linkedDebt = exp.linkedDebtTxId ? debtTxMap.get(exp.linkedDebtTxId) : undefined;
    const linkedPartyName = linkedDebt ? friendMap.get(linkedDebt.friendId) || '' : '';
    const splitPartyNames = (exp.paymentSplit || [])
      .map((p) => p.partyName || (p.partyId ? friendMap.get(p.partyId) || '' : ''))
      .join(' ');
    const tokens = [
      noteText,
      exp.note || '',
      parentDef.nameBn,
      parentDef.nameEn,
      subDef.nameBn,
      subDef.nameEn,
      ...(subDef.aliases || []),
      getAccountLabel(exp.account || 'cash', 'bn'),
      getAccountLabel(exp.account || 'cash', 'en'),
      linkedPartyName,
      splitPartyNames,
      exp.linkedDebtTxId ? 'repaid store credit শোধ বাকি' : '',
      String(exp.amount),
    ]
      .join(' ')
      .toLowerCase();
    return tokens.includes(q);
  };

  // Unsettled loan-funded expenses ("ঋণে করা খরচ")
  const unsettledLoanExpenses = useMemo(() => {
    return data.debtTransactions
      .filter((tx) => tx.isLoanExpense && getDebtTxRemaining(tx) > 0)
      .filter((tx) =>
        matchesCategoryFilter(
          tx.expenseCategory || 'others',
          tx.expenseSubCategory,
          filterCat,
          subCategoryFilter
        )
      )
      .filter((tx) => {
        if (!normalizedSearch) return true;
        return matchesCreditSearch(
          getCreditExpensePendingInfo(tx, friendObjMap),
          normalizedSearch
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [
    data.debtTransactions,
    filterCat,
    subCategoryFilter,
    normalizedSearch,
    friendObjMap,
    friendMap,
    lang,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
  ]);

  const totalUnsettledLoansAll = useMemo(
    () => computeUnsettledLoanDebtsTotal(data),
    [data]
  );

  const filteredUnsettledLoansTotal = useMemo(
    () =>
      Math.round(
        unsettledLoanExpenses.reduce((sum, tx) => sum + getDebtTxRemaining(tx), 0) * 100
      ) / 100,
    [unsettledLoanExpenses]
  );

  const multiRecordParties = useMemo(() => {
    const byParty = new Map<string, DebtTransaction[]>();
    for (const tx of data.debtTransactions) {
      if (!tx.isLoanExpense || getCreditRemaining(tx) <= 0) continue;
      const arr = byParty.get(tx.friendId) || [];
      arr.push(tx);
      byParty.set(tx.friendId, arr);
    }
    const list: { party: Friend; records: DebtTransaction[]; totalRemaining: number }[] = [];
    for (const [partyId, records] of byParty.entries()) {
      if (records.length >= 2) {
        const party = friendObjMap.get(partyId);
        if (party) {
          list.push({
            party,
            records,
            totalRemaining:
              Math.round(records.reduce((s, r) => s + getCreditRemaining(r), 0) * 100) / 100,
          });
        }
      }
    }
    return list;
  }, [data.debtTransactions, friendObjMap]);

  const smartSettlePartyData = useMemo(
    () =>
      activeDialog.kind === 'smart'
        ? multiRecordParties.find((p) => p.party.id === activeDialog.partyId) || null
        : null,
    [multiRecordParties, activeDialog]
  );

  // Normal daily expenses ("দৈনিক খরচ", including settled loan-funded expense entries)
  const monthExpenses = useMemo(() => {
    return data.expenses
      .filter((e) => getMonthKeyFromDate(e.date) === selectedMonth)
      .filter((e) => (specificDateFilter ? e.date === specificDateFilter : true))
      .filter((e) => matchesCategoryFilter(e.category, e.subCategory, filterCat, subCategoryFilter))
      .filter((e) => {
        if (filterAcc === 'all') return true;
        if (e.paymentSplit && e.paymentSplit.length > 0) {
          return e.paymentSplit.some((p) => p.source === filterAcc);
        }
        return (e.account || 'cash') === filterAcc;
      })
      .filter((e) => matchesExpenseSearch(e, normalizedSearch))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [
    data.expenses,
    selectedMonth,
    specificDateFilter,
    filterCat,
    subCategoryFilter,
    filterAcc,
    normalizedSearch,
    friendMap,
    debtTxMap,
    lang,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
  ]);

  // Loan & Store-credit records purchased in selectedMonth (pending & compact fully-repaid markers)
  const { pendingMonthCredits, repaidMonthCredits } = useMemo(() => {
    const pending: CreditExpensePendingInfo[] = [];
    const repaid: CreditExpensePendingInfo[] = [];

    for (const tx of data.debtTransactions) {
      if (!tx.isLoanExpense) continue;
      if (getMonthKeyFromDate(tx.date) !== selectedMonth) continue;
      if (specificDateFilter && tx.date !== specificDateFilter) continue;
      if (
        !matchesCategoryFilter(
          tx.expenseCategory || 'others',
          tx.expenseSubCategory,
          filterCat,
          subCategoryFilter
        )
      ) {
        continue;
      }
      if (filterAcc !== 'all' && filterAcc !== 'loan') continue;

      const info = getCreditExpensePendingInfo(tx, friendObjMap);
      if (!matchesCreditSearch(info, normalizedSearch)) continue;

      if (info.remainingExpensePortion > 0) {
        pending.push(info);
      } else if (info.status === 'repaid') {
        repaid.push(info);
      }
    }

    pending.sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.createdAt - a.tx.createdAt);
    repaid.sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.createdAt - a.tx.createdAt);

    return { pendingMonthCredits: pending, repaidMonthCredits: repaid };
  }, [
    data.debtTransactions,
    selectedMonth,
    specificDateFilter,
    filterCat,
    subCategoryFilter,
    filterAcc,
    normalizedSearch,
    friendObjMap,
    friendMap,
    lang,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
  ]);

  const monthExpenseIdSet = useMemo(
    () => new Set(monthExpenses.map((e) => e.id)),
    [monthExpenses]
  );

  // Exclude split-debt unpaid portion if its full split ExpenseEntry is already counted in monthExpenses
  const isPendingAlreadyInExpenses = (info: CreditExpensePendingInfo): boolean =>
    Boolean(
      info.isSplitDebt &&
        info.tx.linkedSplitExpenseId &&
        monthExpenseIdSet.has(info.tx.linkedSplitExpenseId)
    );

  const pendingUncountedTotal = useMemo(
    () =>
      roundMoney(
        pendingMonthCredits.reduce(
          (sum, info) =>
            sum + (isPendingAlreadyInExpenses(info) ? 0 : info.remainingExpensePortion),
          0
        )
      ),
    [pendingMonthCredits, monthExpenseIdSet]
  );

  const pendingSplitTotal = useMemo(
    () =>
      roundMoney(
        pendingMonthCredits.reduce(
          (sum, info) =>
            sum + (isPendingAlreadyInExpenses(info) ? info.remainingExpensePortion : 0),
          0
        )
      ),
    [pendingMonthCredits, monthExpenseIdSet]
  );

  const monthTotal = useMemo(
    () => roundMoney(monthExpenses.reduce((sum, e) => sum + e.amount, 0)),
    [monthExpenses]
  );

  const displayedMonthTotal = useMemo(
    () => roundMoney(monthTotal + (includePendingInTotal ? pendingUncountedTotal : 0)),
    [monthTotal, includePendingInTotal, pendingUncountedTotal]
  );

  const todayFeedItems = useMemo(() => {
    const items: DailyFeedItem[] = [];
    for (const exp of monthExpenses) {
      if (exp.date === today) {
        items.push({ kind: 'expense', id: `exp-${exp.id}`, date: exp.date, createdAt: exp.createdAt, exp });
      }
    }
    for (const info of pendingMonthCredits) {
      if (info.tx.date === today) {
        items.push({
          kind: 'pending_credit',
          id: `pending-${info.tx.id}`,
          date: info.tx.date,
          createdAt: info.tx.createdAt,
          info,
        });
      }
    }
    for (const info of repaidMonthCredits) {
      if (info.tx.date === today) {
        items.push({
          kind: 'repaid_credit',
          id: `repaid-${info.tx.id}`,
          date: info.tx.date,
          createdAt: info.tx.createdAt,
          info,
        });
      }
    }
    return items.sort((a, b) => b.createdAt - a.createdAt);
  }, [monthExpenses, pendingMonthCredits, repaidMonthCredits, today]);

  const todayTotal = useMemo(
    () =>
      roundMoney(
        todayFeedItems.reduce(
          (sum, item) => sum + (item.kind === 'expense' ? item.exp.amount : 0),
          0
        )
      ),
    [todayFeedItems]
  );

  const todayPendingUncountedTotal = useMemo(
    () =>
      roundMoney(
        todayFeedItems.reduce(
          (sum, item) =>
            sum +
            (item.kind === 'pending_credit' && !isPendingAlreadyInExpenses(item.info)
              ? item.info.remainingExpensePortion
              : 0),
          0
        )
      ),
    [todayFeedItems, monthExpenseIdSet]
  );

  const todayDisplayedTotal = useMemo(
    () => roundMoney(todayTotal + (includePendingInTotal ? todayPendingUncountedTotal : 0)),
    [todayTotal, includePendingInTotal, todayPendingUncountedTotal]
  );

  const groupedByDay = useMemo(() => {
    const groups: {
      date: string;
      realTotal: number;
      pendingUncounted: number;
      total: number;
      items: DailyFeedItem[];
    }[] = [];
    const map = new Map<string, DailyFeedItem[]>();
    const skipToday = selectedMonth === currentMonth && !specificDateFilter;

    for (const exp of monthExpenses) {
      if (skipToday && exp.date === today) continue;
      const arr = map.get(exp.date) || [];
      arr.push({ kind: 'expense', id: `exp-${exp.id}`, date: exp.date, createdAt: exp.createdAt, exp });
      map.set(exp.date, arr);
    }
    for (const info of pendingMonthCredits) {
      if (skipToday && info.tx.date === today) continue;
      const arr = map.get(info.tx.date) || [];
      arr.push({
        kind: 'pending_credit',
        id: `pending-${info.tx.id}`,
        date: info.tx.date,
        createdAt: info.tx.createdAt,
        info,
      });
      map.set(info.tx.date, arr);
    }
    for (const info of repaidMonthCredits) {
      if (skipToday && info.tx.date === today) continue;
      const arr = map.get(info.tx.date) || [];
      arr.push({
        kind: 'repaid_credit',
        id: `repaid-${info.tx.id}`,
        date: info.tx.date,
        createdAt: info.tx.createdAt,
        info,
      });
      map.set(info.tx.date, arr);
    }

    for (const [date, items] of map.entries()) {
      items.sort((a, b) => b.createdAt - a.createdAt);
      const realTotal = roundMoney(
        items.reduce((s, i) => s + (i.kind === 'expense' ? i.exp.amount : 0), 0)
      );
      const pendingUncounted = roundMoney(
        items.reduce(
          (s, i) =>
            s +
            (i.kind === 'pending_credit' && !isPendingAlreadyInExpenses(i.info)
              ? i.info.remainingExpensePortion
              : 0),
          0
        )
      );
      const total = roundMoney(realTotal + (includePendingInTotal ? pendingUncounted : 0));
      groups.push({ date, realTotal, pendingUncounted, total, items });
    }
    groups.sort((a, b) => b.date.localeCompare(a.date));
    return groups;
  }, [
    monthExpenses,
    pendingMonthCredits,
    repaidMonthCredits,
    selectedMonth,
    currentMonth,
    specificDateFilter,
    today,
    includePendingInTotal,
    monthExpenseIdSet,
  ]);

  const detailTx = useMemo(
    () =>
      activeDialog.kind === 'detail'
        ? data.debtTransactions.find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );
  const settlingTx = useMemo(
    () =>
      activeDialog.kind === 'settle'
        ? data.debtTransactions.find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );
  const editingLoanTx = useMemo(
    () =>
      activeDialog.kind === 'edit_loan'
        ? data.debtTransactions.find((t) => t.id === activeDialog.txId) || null
        : null,
    [data.debtTransactions, activeDialog]
  );
  const pendingConfirm =
    activeDialog.kind === 'confirm_settled' ? activeDialog.confirm : null;

  const handleRequestDeleteLoanTx = (tx: DebtTransaction) => {
    if ((tx.settlements?.length || 0) > 0) {
      setActiveDialog({ kind: 'confirm_settled', confirm: { kind: 'delete', tx } });
    } else {
      closeDialog();
      onDeleteDebtTransaction(tx.id);
    }
  };

  const renderExpenseRow = (exp: ExpenseEntry) => {
    const disp = getTwoLevelCategoryDisplay(
      exp.category,
      exp.subCategory,
      lang,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );
    const cleanNote = resolveDisplayNote(exp, lang, data.customCategories);
    const timeStr = formatBengaliTime(exp.createdAt, lang);
    const tagBadges = getExpenseTagBadges(exp, lang);
    const badgeClassByTone: Record<string, string> = {
      pink: 'bg-[#FDE7F1] dark:bg-[#FF4D94]/15 text-[#E2136E] dark:text-[#FF4D94]',
      green: 'bg-[#E8F7F0] dark:bg-[#1FA971]/20 text-[#1FA971] dark:text-[#34D399]',
      amber: 'bg-[#FEF6E9] dark:bg-[#F5A524]/20 text-[#B45309] dark:text-amber-300',
      orange: 'bg-[#FDF1EA] dark:bg-[#E8590C]/20 text-[#E8590C] dark:text-[#FB923C]',
      purple: 'bg-[#F2EEFF] dark:bg-[#7C5CFC]/20 text-[#7C5CFC] dark:text-[#A78BFA]',
    };
    const smartSuggestion =
      disp.categoryId === 'others' && cleanNote && onQuickCategorizeExpense
        ? detectSuggestedCategoryFromNote(
            cleanNote,
            data.customCategories,
            data.customParentCategories
          )
        : null;
    const suggestionDisp = smartSuggestion
      ? getTwoLevelCategoryDisplay(
          smartSuggestion.category,
          smartSuggestion.subCategory,
          lang,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides
        )
      : null;

    const linkedDebtTx = exp.linkedDebtTxId ? debtTxMap.get(exp.linkedDebtTxId) : undefined;
    const isLinkedLoanRepayment = Boolean(linkedDebtTx && linkedDebtTx.isLoanExpense);
    const linkedIsStore =
      Boolean(linkedDebtTx) &&
      (exp.isStoreCreditPayment || getCreditKind(linkedDebtTx!, friendObjMap) === 'store_credit');
    const linkedPartyName = linkedDebtTx
      ? friendMap.get(linkedDebtTx.friendId) ||
        (linkedIsStore ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Friend' : 'বন্ধু')
      : '';
    const linkedPurchaseDate = linkedDebtTx
      ? linkedDebtTx.date.slice(0, 4) === exp.date.slice(0, 4)
        ? formatShortBengaliDate(linkedDebtTx.date, lang)
        : formatBengaliDate(linkedDebtTx.date, false, lang)
      : '';
    const linkedRepaymentLabel = linkedDebtTx
      ? linkedIsStore
        ? isEn
          ? `Store credit repayment · ${linkedPurchaseDate} expense · ${linkedPartyName}`
          : `দোকানের বাকি শোধ — ${linkedPurchaseDate}-এর খরচ · ${linkedPartyName}`
        : isEn
          ? `Repaid · ${linkedPurchaseDate} expense · ${linkedPartyName}`
          : `শোধ — ${linkedPurchaseDate}-এর খরচ · ${linkedPartyName}`
      : '';
    const linkedSettlementDiscount = (() => {
      if (!linkedDebtTx) return 0;
      const direct = (linkedDebtTx.settlements || []).find(
        (st) => st.linkedExpenseId === exp.id
      );
      if (direct?.discountAmount && direct.discountAmount > 0) {
        return direct.discountAmount;
      }
      const batchId = direct?.batchId || exp.linkedBatchId;
      if (batchId) {
        const batchSum = (linkedDebtTx.settlements || [])
          .filter((st) => st.batchId === batchId && (st.discountAmount || 0) > 0)
          .reduce((s, st) => s + (st.discountAmount || 0), 0);
        if (batchSum > 0) return roundMoney(batchSum);
      }
      return 0;
    })();
    const linkedDiscountSuffix =
      linkedSettlementDiscount > 0
        ? isEn
          ? ` · after ${formatTaka(linkedSettlementDiscount, { lang })} discount`
          : ` · ${formatTaka(linkedSettlementDiscount, { lang })} ছাড়ের পর`
        : '';
    const isHighlighted = highlightedExpenseId === exp.id;

    return (
      <div
        key={exp.id}
        data-expense-id={exp.id}
        className={`py-3 flex items-center justify-between gap-2.5 transition-colors ${
          isHighlighted
            ? 'bg-[#E8F7F0]/80 dark:bg-[#1FA971]/20 rounded-2xl px-2 -mx-2 ring-1 ring-[#1FA971]/40'
            : ''
        }`}
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <CategoryIcon
            categoryId={disp.categoryId}
            subCategoryId={disp.subCategoryId}
            customCategories={data.customCategories}
            customParentCategories={data.customParentCategories}
            categoryOverrides={data.categoryOverrides}
            tile
            tileSize="md"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                {disp.primaryLabel}
              </p>
              {tagBadges.map((b) => (
                <span
                  key={b.id}
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                    badgeClassByTone[b.tone] || badgeClassByTone.pink
                  }`}
                >
                  {b.label}
                </span>
              ))}
            </div>
            <p className="text-xs text-[#7A8190] dark:text-[#A496A4] mt-0.5 truncate">
              {[
                !disp.isGeneral ? disp.categoryLabel : null,
                exp.paymentSplit && exp.paymentSplit.length > 0
                  ? formatExpensePaymentSplitSummary(exp.paymentSplit, lang)
                  : getAccountLabel(exp.account || 'cash', lang),
                timeStr || null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {cleanNote && (
              <p className="text-xs text-[#4B5563] dark:text-[#D1C7D0] mt-0.5 line-clamp-2">
                {cleanNote}
              </p>
            )}
            {isLinkedLoanRepayment && linkedDebtTx && (
              <button
                type="button"
                onClick={() => {
                  if (isInDialogCloseCooldown()) return;
                  setActiveDialog({ kind: 'detail', txId: linkedDebtTx.id });
                }}
                className="mt-1.5 inline-flex items-center gap-1 max-w-full px-2 py-1 rounded-lg bg-[#FDF1EA] dark:bg-[#E8590C]/15 border border-[#E8590C]/25 text-[11px] font-semibold text-[#C2410C] dark:text-[#FB923C] hover:brightness-95 text-left"
              >
                <Link2 className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {linkedRepaymentLabel}
                  {linkedDiscountSuffix}
                </span>
                <ArrowUpRight className="w-3 h-3 shrink-0 opacity-75" />
              </button>
            )}
            {smartSuggestion && suggestionDisp && onQuickCategorizeExpense && (
              <button
                type="button"
                onClick={() =>
                  onQuickCategorizeExpense(
                    exp.id,
                    smartSuggestion.category,
                    smartSuggestion.subCategory
                  )
                }
                className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FDE7F1]/80 dark:bg-[#FF4D94]/15 border border-[#E2136E]/25 text-[10px] font-bold text-[#E2136E] dark:text-[#FF4D94] hover:brightness-95"
              >
                <span>
                  {isEn
                    ? `Move to: ${suggestionDisp.categoryLabel} → ${suggestionDisp.subCategoryLabel}`
                    : `ক্যাটাগরি বদলান: ${suggestionDisp.categoryLabel} → ${suggestionDisp.subCategoryLabel}`}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <span className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums mr-1">
            {formatTaka(exp.amount, { lang })}
          </span>
          <button
            type="button"
            onClick={() => onEdit(exp)}
            aria-label={isEn ? 'Edit expense' : 'খরচ সম্পাদনা'}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E2136E] dark:hover:text-[#FF4D94] hover:bg-[#FDE7F1]/70 dark:hover:bg-[#FF4D94]/15"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(exp.id)}
            aria-label={isEn ? 'Delete expense' : 'খরচ মুছুন'}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E8590C] dark:hover:text-[#FB923C] hover:bg-[#E8590C]/10"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const renderPendingCreditRow = (info: CreditExpensePendingInfo) => {
    const { tx, creditKind, isSplitDebt, totalExpenseAmount, paidExpenseAmount, discountAmount, immediatePaidAtPurchase, remainingExpensePortion } = info;
    const isStore = creditKind === 'store_credit';
    const partyName =
      friendMap.get(tx.friendId) ||
      (isStore ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Friend' : 'বন্ধু');
    const disp = getTwoLevelCategoryDisplay(
      tx.expenseCategory || 'others',
      tx.expenseSubCategory,
      lang,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );
    const cleanNote = resolveDisplayNote(tx, lang, data.customCategories);
    const timeStr = formatBengaliTime(tx.createdAt, lang);
    const isPartial = paidExpenseAmount > 0 || discountAmount > 0;

    let progressLine = '';
    if (isSplitDebt) {
      if (paidExpenseAmount > 0) {
        progressLine = isEn
          ? `${formatTaka(paidExpenseAmount, { lang })} paid of ${formatTaka(totalExpenseAmount, { lang })} · Remaining ${formatTaka(remainingExpensePortion, { lang })}`
          : `${formatTaka(totalExpenseAmount, { lang })}-এর মধ্যে ${formatTaka(paidExpenseAmount, { lang })} শোধ · বাকি ${formatTaka(remainingExpensePortion, { lang })}`;
      } else {
        progressLine = isEn
          ? `Remaining ${formatTaka(remainingExpensePortion, { lang })} of ${formatTaka(totalExpenseAmount, { lang })} (split entry already logged)`
          : `বাকি ${formatTaka(remainingExpensePortion, { lang })} (মোট ${formatTaka(totalExpenseAmount, { lang })}) · মূল খরচ দৈনিক হিসাবে আছে`;
      }
    } else if (immediatePaidAtPurchase > 0 && paidExpenseAmount === immediatePaidAtPurchase && discountAmount === 0) {
      progressLine = isEn
        ? `Remaining ${formatTaka(remainingExpensePortion, { lang })} of ${formatTaka(totalExpenseAmount, { lang })} · Paid ${formatTaka(immediatePaidAtPurchase, { lang })} at purchase`
        : `বাকি ${formatTaka(remainingExpensePortion, { lang })} (মোট ${formatTaka(totalExpenseAmount, { lang })}) · কেনার সময় ${formatTaka(immediatePaidAtPurchase, { lang })} দেওয়া`;
    } else if (isPartial) {
      const discText =
        discountAmount > 0
          ? isEn
            ? ` · Discount ${formatTaka(discountAmount, { lang })}`
            : ` · ছাড় ${formatTaka(discountAmount, { lang })}`
          : '';
      progressLine = isEn
        ? `${formatTaka(paidExpenseAmount, { lang })} paid of ${formatTaka(totalExpenseAmount, { lang })}${discText} · Remaining ${formatTaka(remainingExpensePortion, { lang })}${
            immediatePaidAtPurchase > 0
              ? ` (${formatTaka(immediatePaidAtPurchase, { lang })} at purchase)`
              : ''
          }`
        : `${formatTaka(totalExpenseAmount, { lang })}-এর মধ্যে ${formatTaka(paidExpenseAmount, { lang })} শোধ${discText} · বাকি ${formatTaka(remainingExpensePortion, { lang })}${
            immediatePaidAtPurchase > 0
              ? ` (কেনার সময় ${formatTaka(immediatePaidAtPurchase, { lang })})`
              : ''
          }`;
    } else {
      progressLine = isEn
        ? `Remaining ${formatTaka(remainingExpensePortion, { lang })} of ${formatTaka(totalExpenseAmount, { lang })}`
        : `বাকি ${formatTaka(remainingExpensePortion, { lang })} (মোট ${formatTaka(totalExpenseAmount, { lang })})`;
    }

    return (
      <div key={`pending-${tx.id}`} data-debt-row-id={tx.id} className="py-2 first:pt-1 last:pb-1">
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            if (isInDialogCloseCooldown()) return;
            setActiveDialog({ kind: 'settle', txId: tx.id });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (isInDialogCloseCooldown()) return;
              setActiveDialog({ kind: 'settle', txId: tx.id });
            }
          }}
          className={`rounded-2xl border border-dashed px-3 py-2.5 flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
            isStore
              ? 'border-[#E8590C]/45 bg-[#FDF1EA]/70 hover:bg-[#FDF1EA] dark:border-[#FB923C]/35 dark:bg-[#2A1914]/65 dark:hover:bg-[#2A1914]'
              : 'border-[#F5A524]/55 bg-[#FEF6E9]/70 hover:bg-[#FEF6E9] dark:border-[#F5A524]/35 dark:bg-[#271E14]/65 dark:hover:bg-[#271E14]'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <CategoryIcon
              categoryId={disp.categoryId}
              subCategoryId={disp.subCategoryId}
              customCategories={data.customCategories}
              customParentCategories={data.customParentCategories}
              categoryOverrides={data.categoryOverrides}
              tile
              tileSize="md"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                  {disp.primaryLabel}
                </p>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                    isStore
                      ? 'bg-[#FDF1EA] dark:bg-[#E8590C]/20 text-[#C2410C] dark:text-[#FB923C] border border-[#E8590C]/25'
                      : 'bg-[#F2EEFF] dark:bg-[#7C5CFC]/20 text-[#6D4AFF] dark:text-[#C4B5FD] border border-[#7C5CFC]/25'
                  }`}
                >
                  {isStore
                    ? isEn
                      ? `On credit · ${partyName}`
                      : `বাকিতে · ${partyName}`
                    : isEn
                      ? `On loan · ${partyName}`
                      : `ঋণে · ${partyName}`}
                </span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-[#B45309] dark:text-amber-300 text-[10px] font-bold whitespace-nowrap">
                  <Clock className="w-2.5 h-2.5 shrink-0" />
                  <span>
                    {isPartial
                      ? isEn
                        ? 'Partly paid'
                        : 'আংশিক শোধ'
                      : isEn
                        ? 'Not paid yet'
                        : 'এখনো শোধ হয়নি'}
                  </span>
                </span>
                {isSplitDebt && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[#F2EEFF] dark:bg-[#7C5CFC]/20 text-[#7C5CFC] dark:text-[#A78BFA] text-[10px] font-bold whitespace-nowrap">
                    {isEn ? 'Split' : 'ভাগ'}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#7A8190] dark:text-[#A496A4] mt-0.5 truncate">
                {[!disp.isGeneral ? disp.categoryLabel : null, timeStr || null]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {cleanNote && (
                <p className="text-xs text-[#4B5563] dark:text-[#D1C7D0] mt-0.5 line-clamp-1">
                  {cleanNote}
                </p>
              )}
              <p className="text-[11px] font-medium text-[#9A3412] dark:text-amber-200/90 mt-0.5 tabular-nums">
                {progressLine}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0 space-y-0.5">
            <p className="text-sm font-bold text-[#C2410C] dark:text-[#FB923C] tabular-nums">
              {formatTaka(remainingExpensePortion, { lang })}
            </p>
            <p className="text-[10px] font-bold text-[#E8590C] dark:text-amber-300 whitespace-nowrap">
              {isEn ? 'Tap to settle' : 'শোধ করতে ট্যাপ'}
            </p>
          </div>
        </div>
      </div>
    );
  };

  const renderRepaidCreditRow = (info: CreditExpensePendingInfo) => {
    const { tx, creditKind, isSplitDebt, totalExpenseAmount } = info;
    const isStore = creditKind === 'store_credit';
    const partyName =
      friendMap.get(tx.friendId) ||
      (isStore ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Friend' : 'বন্ধু');
    const disp = getTwoLevelCategoryDisplay(
      tx.expenseCategory || 'others',
      tx.expenseSubCategory,
      lang,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );

    const linkedRepaymentExpIds = (tx.settlements || [])
      .map((s) => s.linkedExpenseId)
      .filter((id): id is string => Boolean(id));
    const visibleRepaymentExpId =
      !isSplitDebt
        ? [...linkedRepaymentExpIds]
            .reverse()
            .find((id) => monthExpenseIdSet.has(id)) ||
          data.expenses.find((e) => e.linkedDebtTxId === tx.id && monthExpenseIdSet.has(e.id))?.id
        : undefined;

    const handleOpenRepaymentLink = () => {
      if (isInDialogCloseCooldown()) return;
      if (visibleRepaymentExpId) {
        const el = document.querySelector(`[data-expense-id="${visibleRepaymentExpId}"]`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setHighlightedExpenseId(visibleRepaymentExpId);
          return;
        }
      }
      setActiveDialog({ kind: 'detail', txId: tx.id });
    };

    return (
      <div key={`repaid-${tx.id}`} data-debt-row-id={tx.id} className="py-1.5">
        <button
          type="button"
          onClick={handleOpenRepaymentLink}
          className="w-full rounded-xl bg-[#E8F7F0]/65 dark:bg-[#1FA971]/10 border border-[#1FA971]/25 px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#E8F7F0] dark:hover:bg-[#1FA971]/20 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#1FA971] dark:text-[#34D399] shrink-0" />
            <div className="min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
              <span className="font-bold text-[#15803D] dark:text-[#34D399] whitespace-nowrap">
                {isEn ? 'Fully repaid' : 'পুরোটা শোধ হয়েছে'}
              </span>
              <span className="text-[#4B5563] dark:text-[#D1C7D0] truncate">
                · {disp.primaryLabel} ({partyName} · {formatTaka(totalExpenseAmount, { lang })})
              </span>
            </div>
          </div>
          <span className="text-[11px] font-bold text-[#1FA971] dark:text-[#34D399] whitespace-nowrap shrink-0 flex items-center gap-0.5">
            <span>{isEn ? 'Repayment' : 'শোধ দেখুন'}</span>
            <ArrowUpRight className="w-3 h-3" />
          </span>
        </button>
      </div>
    );
  };

  const renderDailyFeedItem = (item: DailyFeedItem) => {
    if (item.kind === 'expense') return renderExpenseRow(item.exp);
    if (item.kind === 'pending_credit') return renderPendingCreditRow(item.info);
    return renderRepaidCreditRow(item.info);
  };

  const showLoanSection = sectionFilter === 'loan' || sectionFilter === 'all';
  const showDailySection = sectionFilter === 'daily' || sectionFilter === 'all';

  return (
    <div className="space-y-3.5">
      {/* Month + Report Buttons Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-0.5 bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] dark:border-[rgba(255,77,148,0.14)] rounded-[16px] p-1 shadow-[0_6px_20px_rgba(226,19,110,0.06)] min-w-0">
          <button
            type="button"
            onClick={() => onChangeMonth(getPrevMonthKey(selectedMonth))}
            aria-label={isEn ? 'Previous month' : 'আগের মাস'}
            className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7A8190] dark:text-[#A496A4] hover:bg-[#FDE7F1]/70 hover:text-[#E2136E] dark:hover:bg-[#FF4D94]/15 dark:hover:text-[#FF4D94]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-1.5 text-xs sm:text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] whitespace-nowrap truncate">
            {formatBengaliMonthYear(selectedMonth, lang)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(getNextMonthKey(selectedMonth))}
            aria-label={isEn ? 'Next month' : 'পরের মাস'}
            disabled={selectedMonth >= currentMonth}
            className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7A8190] dark:text-[#A496A4] hover:bg-[#FDE7F1]/70 hover:text-[#E2136E] dark:hover:bg-[#FF4D94]/15 dark:hover:text-[#FF4D94] disabled:opacity-35 disabled:pointer-events-none"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenReportImage && (
            <button
              type="button"
              onClick={onOpenReportImage}
              className="min-h-[44px] px-3 rounded-[16px] bg-[#FDE7F1] dark:bg-[#FF4D94]/15 border border-[#E2136E]/20 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:opacity-90 flex items-center gap-1.5 whitespace-nowrap"
            >
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span>{isEn ? 'Report Image' : 'রিপোর্ট ছবি'}</span>
            </button>
          )}
          {onOpenReportPdf && (
            <button
              type="button"
              onClick={onOpenReportPdf}
              aria-label={isEn ? 'Create PDF' : 'PDF তৈরি করুন'}
              className="min-h-[44px] px-3 rounded-[16px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A1A29] flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileText className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
              <span>PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Full-Width Primary CTA: + New Expense */}
      <button
        type="button"
        onClick={onAddNew}
        className="w-full wallet-btn-primary text-sm"
      >
        <Plus className="w-4 h-4" />
        <span>{isEn ? 'New Expense' : 'নতুন খরচ'}</span>
      </button>

      {/* Section Filter: Daily Expenses | Loans | All (44px Segmented Track) */}
      <div
        role="tablist"
        aria-label={isEn ? 'Expense sections' : 'খরচের বিভাগ'}
        className="segmented-track"
      >
        {(
          [
            {
              id: 'daily',
              label: isEn ? 'Daily Expenses' : 'দৈনিক খরচ',
            },
            {
              id: 'loan',
              label: isEn
                ? `Loans${unsettledLoanExpenses.length > 0 ? ` (${unsettledLoanExpenses.length})` : ''}`
                : `ঋণে খরচ${unsettledLoanExpenses.length > 0 ? ` (${formatDigits(unsettledLoanExpenses.length, lang)})` : ''}`,
            },
            {
              id: 'all',
              label: isEn ? 'All' : 'সব',
            },
          ] as const
        ).map((tab) => {
          const active = sectionFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSectionFilter(tab.id)}
              className={`segmented-btn truncate ${
                active
                  ? tab.id === 'loan'
                    ? 'bg-[#7C5CFC] text-white shadow-xs'
                    : 'segmented-btn-active-pink'
                  : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Category, Account & Specific Date Filters */}
      <div className="space-y-2.5">
        <div className={`grid gap-2 ${filterCat !== 'all' && availableSubCategories.length > 0 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <select
            aria-label={isEn ? 'Filter by category' : 'ক্যাটাগরি ফিল্টার'}
            value={filterCat}
            onChange={(e) => {
              setFilterCat(e.target.value);
              setSubCategoryFilter('all');
            }}
            className="w-full min-h-[44px] px-3.5 rounded-[16px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] dark:border-[rgba(255,77,148,0.14)] text-xs font-semibold text-[#1F2430] dark:text-[#F5EFF4] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
          >
            <option value="all">{isEn ? 'All Categories' : 'সব ক্যাটাগরি'}</option>
            {parentCategories.map((p) => (
              <option key={p.id} value={p.id}>
                {p.emoji} {isEn ? p.nameEn : p.nameBn}
              </option>
            ))}
          </select>

          {filterCat !== 'all' && availableSubCategories.length > 0 && (
            <select
              aria-label={isEn ? 'Filter by sub-category' : 'সাব-ক্যাটাগরি ফিল্টার'}
              value={subCategoryFilter}
              onChange={(e) => setSubCategoryFilter(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[16px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] dark:border-[rgba(255,77,148,0.14)] text-xs font-semibold text-[#1F2430] dark:text-[#F5EFF4] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            >
              <option value="all">{isEn ? 'All Sub-categories' : 'সব সাব-ক্যাটাগরি'}</option>
              {availableSubCategories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.emoji || ''} {isEn ? s.nameEn : s.nameBn}
                </option>
              ))}
            </select>
          )}
        </div>

        {showDailySection && (
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 fade-mask-right-24 pr-6">
            {(['all', ...ALL_ACCOUNTS] as const).map((acc) => {
              const active = filterAcc === acc;
              const label =
                acc === 'all'
                  ? isEn
                    ? 'All Accounts'
                    : 'সব অ্যাকাউন্ট'
                  : `${getAccountEmoji(acc)} ${getAccountLabel(acc, lang)}`;
              return (
                <button
                  key={acc}
                  type="button"
                  onClick={() => setFilterAcc(acc)}
                  className={`min-h-[40px] px-3.5 rounded-[14px] text-xs font-bold whitespace-nowrap shrink-0 transition-colors border ${
                    active
                      ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                      : 'bg-white dark:bg-[#211421] text-[#7A8190] dark:text-[#A496A4] border-[rgba(226,19,110,0.10)] dark:border-[rgba(255,77,148,0.14)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}

        <div className="relative">
          <Search className="w-4 h-4 text-[#7A8190] dark:text-[#A496A4] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label={isEn ? 'Search expenses' : 'খরচ খুঁজুন'}
            placeholder={
              isEn
                ? 'Search note, category, person, store, or amount...'
                : 'নোট, ক্যাটাগরি, ব্যক্তি, দোকান বা টাকা খুঁজুন...'
            }
            className="w-full min-h-[42px] pl-10 pr-9 rounded-[16px] bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.10)] dark:border-[rgba(255,77,148,0.14)] text-xs font-medium text-[#1F2430] dark:text-[#F5EFF4] placeholder:text-[#7A8190] dark:placeholder:text-[#A496A4] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={isEn ? 'Clear search' : 'সার্চ মুছুন'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E2136E]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {specificDateFilter && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[16px] bg-[#FDE7F1]/80 dark:bg-[#FF4D94]/12 border border-[#E2136E]/25 text-xs">
            <span className="font-semibold text-[#B80F5A] dark:text-[#FF4D94]">
              {isEn ? 'Date filter:' : 'নির্বাচিত তারিখ:'}{' '}
              {formatBengaliDate(specificDateFilter, true, lang)}
            </span>
            <button
              type="button"
              onClick={() => setSpecificDateFilter(null)}
              className="inline-flex items-center gap-1 font-semibold text-[#7A8190] dark:text-[#A496A4] hover:text-[#E8590C]"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isEn ? 'Clear' : 'সরান'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Section 2: ঋণে করা খরচ (Distinct Orange/Amber Card) */}
      {showLoanSection && (unsettledLoanExpenses.length > 0 || sectionFilter === 'loan') && (
        <section
          aria-label={isEn ? 'Loan-Funded Expenses' : 'ঋণে করা খরচ'}
          className="rounded-[24px] bg-gradient-to-br from-[#FEF6E9] via-white to-[#FDF1EA] dark:from-[#2A1C16] dark:via-[#211421] dark:to-[#24151E] border border-[#F5A524]/30 p-4 space-y-3 shadow-[0_6px_20px_rgba(226,19,110,0.06)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#1F2430] dark:text-amber-200">
                {isEn ? 'Loan-Funded Expenses (Unsettled)' : 'ঋণে করা খরচ'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-amber-300/90">
                {isEn
                  ? 'Not counted in daily expenses, charts, or budget until settled. Tap an item for details.'
                  : 'সেটেল না করা পর্যন্ত দৈনিক খরচ, চার্ট বা বাজেটে যুক্ত হয় না। বিস্তারিত দেখতে ট্যাপ করুন।'}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[11px] font-medium text-[#E8590C] dark:text-[#FB923C]">
                {isEn ? 'Total Unsettled Loan' : 'মোট বাকি ঋণ'}
              </p>
              <p className="text-lg font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                {formatTaka(
                  filterCat === 'all' ? totalUnsettledLoansAll : filteredUnsettledLoansTotal,
                  { lang }
                )}
              </p>
            </div>
          </div>

          {multiRecordParties.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {multiRecordParties.map((mp) => (
                <button
                  key={mp.party.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isInDialogCloseCooldown()) return;
                    setActiveDialog({ kind: 'smart', partyId: mp.party.id });
                  }}
                  className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#E8590C]/35 text-[11px] font-bold text-[#E8590C] dark:text-[#FB923C] hover:bg-[#E8590C] hover:text-white transition-colors tabular-nums"
                >
                  {isEn
                    ? `Smart Settle: ${mp.party.name} (${mp.records.length} · ${formatTaka(mp.totalRemaining, { lang })})`
                    : `স্মার্ট সেটেল: ${mp.party.name} (${formatDigits(mp.records.length, lang)}টি · ${formatTaka(mp.totalRemaining, { lang })})`}
                </button>
              ))}
            </div>
          )}

          {unsettledLoanExpenses.length === 0 ? (
            <p className="text-xs text-[#7A8190] dark:text-amber-300 py-3 text-center">
              {isEn
                ? 'No unsettled loan-funded expenses right now.'
                : 'এই মুহূর্তে কোনো অপরিশোধিত ঋণের খরচ নেই।'}
            </p>
          ) : (
            <div className="divide-y divide-[#F5A524]/20">
              {unsettledLoanExpenses.map((tx) => {
                const txDisp = getTwoLevelCategoryDisplay(
                  tx.expenseCategory || 'others',
                  tx.expenseSubCategory,
                  lang,
                  data.customCategories,
                  data.customParentCategories,
                  data.categoryOverrides
                );
                const cleanTxNote = resolveDisplayNote(tx, lang, data.customCategories);
                const isStoreCredit = getCreditKind(tx, friendObjMap) === 'store_credit';
                const urgency = getDueDateUrgency(tx.dueDate, today);
                const friendName =
                  friendMap.get(tx.friendId) ||
                  (isStoreCredit ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Friend' : 'বন্ধু');
                const expPortion = getDebtTxExpensePortion(tx);
                const settledSum = getDebtTxSettledAmount(tx);
                const discountSum = getCreditDiscount(tx);
                const remaining = getDebtTxRemaining(tx);
                const isPartial = settledSum > 0 || discountSum > 0;
                const statusLabel = isPartial
                  ? isEn
                    ? 'Partly Settled'
                    : 'আংশিক সেটেল'
                  : isEn
                    ? 'Unpaid'
                    : 'বাকি';

                return (
                  <div
                    key={tx.id}
                    onClick={() => {
                      if (isInDialogCloseCooldown()) return;
                      setActiveDialog({ kind: 'detail', txId: tx.id });
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isInDialogCloseCooldown()) return;
                        setActiveDialog({ kind: 'detail', txId: tx.id });
                      }
                    }}
                    className="py-3 flex items-center justify-between gap-2.5 cursor-pointer hover:bg-[#F5A524]/10 px-2 rounded-2xl transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <CategoryIcon
                        categoryId={txDisp.categoryId}
                        subCategoryId={txDisp.subCategoryId}
                        customCategories={data.customCategories}
                        customParentCategories={data.customParentCategories}
                        categoryOverrides={data.categoryOverrides}
                        tile
                        tileSize="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                            {txDisp.primaryLabel}
                          </p>
                          {isStoreCredit && (
                            <span className="px-1.5 py-0.5 rounded-md bg-[#E8590C]/12 text-[#E8590C] dark:text-[#FB923C] text-[10px] font-bold whitespace-nowrap">
                              {isEn ? 'Buy on Credit' : 'বাকিতে ক্রয়'}
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                              isPartial
                                ? 'bg-[#F5A524]/15 text-[#B45309] dark:text-amber-300'
                                : 'bg-[#E8590C]/10 text-[#E8590C] dark:text-[#FB923C]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-[#1F2430] dark:text-[#F5EFF4] mt-0.5 truncate">
                          {friendName}
                        </p>
                        <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] tabular-nums truncate">
                          {!txDisp.isGeneral ? `${txDisp.categoryLabel} · ` : ''}
                          {formatBengaliDate(tx.date, true, lang)}
                        </p>
                        {cleanTxNote && (
                          <p className="text-[11px] text-[#4B5563] dark:text-[#D1C7D0] line-clamp-1 mt-0.5">
                            {cleanTxNote}
                          </p>
                        )}
                        {tx.dueDate && (
                          <p
                            className={`text-[11px] font-semibold mt-0.5 ${
                              urgency.state === 'overdue'
                                ? 'text-red-600 dark:text-red-400'
                                : urgency.state === 'due_soon'
                                  ? 'text-orange-600 dark:text-orange-400'
                                  : 'text-[#7A8190] dark:text-[#A496A4]'
                            }`}
                          >
                            {isEn ? 'Due:' : 'পরিশোধ:'} {formatShortBengaliDate(tx.dueDate, lang)}
                            {urgency.state === 'overdue'
                              ? isEn
                                ? ' (Overdue)'
                                : ' (মেয়াদ পার)'
                              : urgency.state === 'due_soon'
                                ? isEn
                                  ? ' (Due soon)'
                                  : ' (শিগগির)'
                                : ''}
                          </p>
                        )}
                        <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] tabular-nums mt-0.5">
                          {isEn ? 'Amount:' : isStoreCredit ? 'বাকি:' : 'খরচ:'}{' '}
                          {formatTaka(expPortion, { lang })}
                          {tx.amount !== expPortion && (
                            <>
                              {' '}
                              · {isEn ? 'Loan:' : 'ধার:'} {formatTaka(tx.amount, { lang })}
                            </>
                          )}
                          {settledSum > 0 && (
                            <>
                              {' '}
                              · {isEn ? 'Paid:' : 'শোধ:'} {formatTaka(settledSum, { lang })}
                            </>
                          )}
                          {discountSum > 0 && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              {' '}
                              · {isEn ? 'Discount:' : 'ছাড়:'} {formatTaka(discountSum, { lang })}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="text-right">
                        <p className="text-[11px] text-[#E8590C] dark:text-[#FB923C] font-semibold">
                          {isEn ? 'Due' : 'বাকি'}
                        </p>
                        <p className="text-sm font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                          {formatTaka(remaining, { lang })}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isInDialogCloseCooldown()) return;
                          setActiveDialog({ kind: 'settle', txId: tx.id });
                        }}
                        className="min-h-[38px] px-3.5 rounded-[14px] bg-[#E8590C] hover:bg-[#D14B05] text-xs font-bold text-white flex items-center gap-1 whitespace-nowrap shrink-0 shadow-xs"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Settle' : 'সেটেল'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Section 1: দৈনিক খরচ */}
      {showDailySection && (
        <>
          {/* Month Summary Strip */}
          <div className="wallet-card px-4 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-xs font-medium text-[#7A8190] dark:text-slate-400">
                  {filterCat === 'all'
                    ? isEn
                      ? 'Total Daily Expenses (This Month)'
                      : 'মোট দৈনিক খরচ (এই মাস)'
                    : isEn
                      ? `${selectedFilterDisplayLabel} Spending`
                      : `${selectedFilterDisplayLabel} খাতে খরচ`}
                  {filterAcc !== 'all' && ` · ${getAccountLabel(filterAcc, lang)}`}
                </span>
                {includePendingInTotal && pendingUncountedTotal > 0 && (
                  <p className="text-[11px] font-semibold text-[#C2410C] dark:text-amber-300 mt-0.5 tabular-nums">
                    {isEn
                      ? `Display total includes ${formatTaka(pendingUncountedTotal, { lang })} pending`
                      : `প্রদর্শিত মোটে ${formatTaka(pendingUncountedTotal, { lang })} বকেয়া ধরা আছে`}
                  </p>
                )}
              </div>
              <span className="text-lg font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums shrink-0">
                {formatTaka(displayedMonthTotal, { lang })}
              </span>
            </div>

            {(pendingUncountedTotal > 0 || pendingSplitTotal > 0) && (
              <div className="pt-2 border-t border-[#ECECF1] dark:border-[#2A2536] space-y-2">
                <p className="text-xs font-medium text-[#B45309] dark:text-amber-300 tabular-nums">
                  {pendingUncountedTotal > 0 ? (
                    includePendingInTotal ? (
                      isEn ? (
                        `Pending on loan/credit: ${formatTaka(pendingUncountedTotal, { lang })} (included in display total only)`
                      ) : (
                        `ঋণ ও বাকি: ${formatTaka(pendingUncountedTotal, { lang })} (শুধু এই মোটে দেখানো হয়েছে)`
                      )
                    ) : isEn ? (
                      `Pending on loan/credit: ${formatTaka(pendingUncountedTotal, { lang })} (not counted yet)`
                    ) : (
                      `ঋণ ও বাকি ${formatTaka(pendingUncountedTotal, { lang })} (এখনো গণনায় নেই)`
                    )
                  ) : isEn ? (
                    `Unpaid split credit: ${formatTaka(pendingSplitTotal, { lang })} (full expense already counted)`
                  ) : (
                    `ভাগের বাকি ঋণ ${formatTaka(pendingSplitTotal, { lang })} (মূল খরচ গণনায় আছে)`
                  )}
                  {pendingUncountedTotal > 0 && pendingSplitTotal > 0 && (
                    <span className="text-[#7A8190] dark:text-slate-400">
                      {isEn
                        ? ` · Split unpaid: ${formatTaka(pendingSplitTotal, { lang })}`
                        : ` · ভাগের বাকি: ${formatTaka(pendingSplitTotal, { lang })}`}
                    </span>
                  )}
                </p>

                {pendingUncountedTotal > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#1F2430] dark:text-[#F5EFF4]">
                      {isEn ? 'Include pending in total' : 'মোট হিসাবে ঋণ ও বাকি ধরুন'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={includePendingInTotal}
                      aria-label={isEn ? 'Include pending in total' : 'মোট হিসাবে ঋণ ও বাকি ধরুন'}
                      onClick={() => setIncludePendingInTotal((v) => !v)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#E2136E] ${
                        includePendingInTotal
                          ? 'bg-[#E8590C]'
                          : 'bg-[#E5E7EB] dark:bg-[#332B3D]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                          includePendingInTotal ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Today's Expenses */}
          {selectedMonth === currentMonth && !specificDateFilter && (
            <section className="wallet-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? "Today's Expenses" : 'আজকের খরচ'} · {formatBengaliDate(today, false, lang)}
                </h2>
                <span className="text-sm font-bold text-[#E2136E] dark:text-[#FF4D94] tabular-nums">
                  {formatTaka(todayDisplayedTotal, { lang })}
                </span>
              </div>

              {todayFeedItems.length === 0 ? (
                <p className="text-xs text-[#7A8190] dark:text-slate-400 py-3">
                  {isEn ? 'No expenses recorded today yet.' : 'আজ এখনো কোনো খরচ লেখা হয়নি।'}
                </p>
              ) : (
                <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
                  {todayFeedItems.map(renderDailyFeedItem)}
                </div>
              )}
            </section>
          )}

          {/* Day-by-Day Grouped List */}
          {groupedByDay.length === 0 && (selectedMonth !== currentMonth || specificDateFilter !== null || todayFeedItems.length === 0) ? (
            <div className="wallet-card p-8 text-center space-y-3">
              <svg className="w-12 h-12 mx-auto text-[#E2136E]/35" viewBox="0 0 48 48" fill="none" aria-hidden="true">
                <rect x="8" y="8" width="32" height="34" rx="8" stroke="currentColor" strokeWidth="2.5" strokeDasharray="4 3" />
                <path d="M16 19h16M16 26h10M16 33h13" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'No daily expenses found' : 'কোনো দৈনিক খরচের হিসাব পাওয়া যায়নি'}
              </p>
              <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
                {isEn
                  ? 'Tap "New Expense" above to log your spending.'
                  : 'এই মাসে খরচ যোগ করতে “নতুন খরচ” বোতামে ট্যাপ করুন।'}
              </p>
              <button
                type="button"
                onClick={onAddNew}
                className="min-h-[40px] px-4 rounded-[14px] border border-[#E2136E]/35 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#FDE7F1]/60"
              >
                + {isEn ? 'New Expense' : 'নতুন খরচ'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedByDay.map((group) => (
                <section
                  key={group.date}
                  className="wallet-card p-4 space-y-1"
                >
                  <div className="flex items-center justify-between pb-1.5 border-b border-[#ECECF1] dark:border-[#2A2536]">
                    <h3 className="text-xs font-semibold text-[#7A8190] dark:text-slate-400">
                      {formatBengaliDate(group.date, true, lang)}
                    </h3>
                    <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                      {isEn ? 'Total ' : 'মোট '}
                      {formatTaka(group.total, { lang })}
                      {includePendingInTotal && group.pendingUncounted > 0 && (
                        <span className="ml-1 text-[10px] font-semibold text-[#C2410C] dark:text-amber-300">
                          {isEn ? '(incl. pending)' : '(বকেয়া সহ)'}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
                    {group.items.map(renderDailyFeedItem)}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {/* Shared Loan Expense Modals */}
      <LoanExpenseDetailModal
        tx={detailTx}
        friends={data.friends}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        lang={lang}
        onClose={closeDialog}
        onOpenSettle={(tx) => setActiveDialog({ kind: 'settle', txId: tx.id })}
        onOpenEdit={(tx) => setActiveDialog({ kind: 'edit_loan', txId: tx.id })}
        onRequestDelete={handleRequestDeleteLoanTx}
        onUndoSettlement={onUndoDebtSettlement}
        onUndoSettlementBatch={onUndoSettlementBatch}
        onUpdateSingleSettlement={onUpdateSingleSettlement}
      />

      <SettleLoanExpenseModal
        tx={settlingTx}
        friends={data.friends}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        balances={balances}
        defaultAccount={data.settings.lastUsedAccount || 'cash'}
        allowPayingFromReserve={data.settings.allowPayingFromReserve}
        lang={lang}
        onClose={closeDialog}
        onConfirmSettle={onSettleLoanDebt}
      />

      <SmartSettleModal
        isOpen={Boolean(smartSettlePartyData)}
        party={smartSettlePartyData?.party || null}
        openRecords={smartSettlePartyData?.records || []}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        balances={balances}
        defaultAccount={data.settings.lastUsedAccount || 'cash'}
        allowPayingFromReserve={data.settings.allowPayingFromReserve}
        lang={lang}
        onClose={closeDialog}
        onConfirmBatch={onSmartSettleBatch}
      />

      <EditLoanExpenseModal
        tx={editingLoanTx}
        friends={data.friends}
        balances={balances}
        customCategories={data.customCategories}
        customParentCategories={data.customParentCategories}
        categoryOverrides={data.categoryOverrides}
        hiddenCategoryIds={data.hiddenCategoryIds}
        categoryOrder={data.categoryOrder}
        onCreateCustomCategory={onCreateCustomCategory}
        lang={lang}
        onClose={closeDialog}
        onSave={(payload, editId, hasSettlements) => {
          if (hasSettlements) {
            setActiveDialog({
              kind: 'confirm_settled',
              confirm: { kind: 'edit', txId: editId, payload },
            });
          } else {
            onSaveDebtTransaction(payload, editId);
            closeDialog();
          }
        }}
      />

      <ConfirmSettledLoanActionModal
        pendingConfirm={pendingConfirm}
        lang={lang}
        onCancel={closeDialog}
        onConfirm={() => {
          if (!pendingConfirm) return;
          if (pendingConfirm.kind === 'delete') {
            onDeleteDebtTransaction(pendingConfirm.tx.id);
          } else {
            onSaveDebtTransaction(pendingConfirm.payload, pendingConfirm.txId);
          }
          closeDialog();
        }}
      />
    </div>
  );
};
