import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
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
  CashOrReserveAccountId,
  CategoryGroupId,
  DebtTransaction,
  EstimatedExpenseItem,
  ExpenseCategory,
  ExpenseEntry,
  Friend,
  HisabData,
} from '../types';
import {
  computeAccountBalances,
  formatBengaliDate,
  formatBengaliMonthYear,
  formatDigits,
  formatTaka,
  getAccountLabel,
  getCurrentMonthKey,
  getDebtTxExpensePortion,
  getMonthKeyFromDate,
  getNextMonthKey,
  getPrevMonthKey,
  getTodayISO,
  parseNumericInput,
  roundMoney,
} from '../utils/bengali';
import {
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { getCreditExpensePendingInfo } from '../utils/creditRecords';
import { isInDialogCloseCooldown, useDialogBackAndCooldown } from '../utils/dialogBackStack';
import {
  getEstimatedLinkedDebtIds,
  getEstimatedLinkedExpenseIds,
  isDebtTxEligibleForEstimatedLink,
  isEstimatedLinkedFromExisting,
  isExpenseEligibleForEstimatedLink,
} from '../utils/estimatedLinks';
import { formatExpensePaymentSplitSummary, resolveDisplayNote } from '../utils/systemNotes';
import { AccountSelector } from './AccountSelector';
import { CategoryIcon } from './CategoryIcon';
import { CategoryPicker } from './CategoryPicker';

type EstimatedDialogState =
  | { kind: 'none' }
  | { kind: 'form'; editingItemId: string | null }
  | { kind: 'tick'; itemId: string }
  | { kind: 'linked_expenses'; itemId: string }
  | { kind: 'confirm_action'; actionKind: 'untick' | 'delete_paid'; itemId: string }
  | {
      kind: 'paid_edit_confirm';
      editId: string;
      itemPayload: Omit<EstimatedExpenseItem, 'id' | 'createdAt' | 'completed'>;
      paidUpdates: {
        actualAmount: number;
        paidDate: string;
        paidAccount: CashOrReserveAccountId;
      };
    };

interface EstimatedUpcomingSectionProps {
  data: HisabData;
  onSaveEstimated: (
    item: Omit<EstimatedExpenseItem, 'id' | 'createdAt' | 'completed'>,
    editId?: string,
    paidUpdates?: {
      actualAmount?: number;
      paidDate?: string;
      paidAccount?: CashOrReserveAccountId;
    }
  ) => void;
  onToggleEstimatedComplete: (
    id: string,
    params?: {
      mode?: 'new' | 'existing';
      account?: CashOrReserveAccountId;
      actualAmount?: number;
      date?: string;
      linkedExpenseIds?: string[];
      linkedDebtTxIds?: string[];
    }
  ) => boolean | void;
  onDeleteEstimated: (id: string) => void;
  onMoveEstimatedToNextMonth: (ids: string[], targetMonthKey: string) => void;
  onCopyEstimatedFromMonth: (sourceMonthKey: string, targetMonthKey: string) => void;
  onCreateCustomCategory?: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  onOpenReportImage?: (monthKey: string) => void;
  onOpenReportPdf?: (monthKey: string) => void;
}

export const EstimatedUpcomingSection: React.FC<EstimatedUpcomingSectionProps> = ({
  data,
  onSaveEstimated,
  onToggleEstimatedComplete,
  onDeleteEstimated,
  onMoveEstimatedToNextMonth,
  onCopyEstimatedFromMonth,
  onCreateCustomCategory,
  onOpenReportImage,
  onOpenReportPdf,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const allowPayingFromReserve = Boolean(data.settings.allowPayingFromReserve);
  const currentMonth = getCurrentMonthKey();
  const nextMonth = getNextMonthKey(currentMonth);
  const today = getTodayISO();

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const prevMonthOfSelected = getPrevMonthKey(selectedMonth);
  const isPastMonth = selectedMonth < currentMonth;
  const isFutureMonth = selectedMonth > currentMonth;

  const balances = useMemo(() => computeAccountBalances(data), [data]);

  const [activeDialog, setActiveDialog] = useState<EstimatedDialogState>({ kind: 'none' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Add / Edit modal form state
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [subCategory, setSubCategory] = useState<string>('general');
  const [estimatedAmountStr, setEstimatedAmountStr] = useState('');
  const [note, setNote] = useState('');
  const [itemMonth, setItemMonth] = useState(selectedMonth);
  const [editActualStr, setEditActualStr] = useState('');
  const [editPaidDate, setEditPaidDate] = useState(today);
  const [editPaidAccount, setEditPaidAccount] = useState<CashOrReserveAccountId>(
    data.settings.lastUsedAccount || 'cash'
  );
  const [formError, setFormError] = useState('');

  // Tick-to-spend modal form state
  const [tickMode, setTickMode] = useState<'new' | 'existing'>('new');
  const [tickActualStr, setTickActualStr] = useState('');
  const [tickAccount, setTickAccount] = useState<CashOrReserveAccountId>(
    data.settings.lastUsedAccount || 'cash'
  );
  const [tickDate, setTickDate] = useState(today);
  const [tickSearchQuery, setTickSearchQuery] = useState('');
  const [tickIncludeAdjMonths, setTickIncludeAdjMonths] = useState(false);
  const [tickSelectedExpenseIds, setTickSelectedExpenseIds] = useState<string[]>([]);
  const [tickSelectedDebtTxIds, setTickSelectedDebtTxIds] = useState<string[]>([]);
  const [tickError, setTickError] = useState('');

  const resetDialogForms = () => {
    setTickMode('new');
    setTickActualStr('');
    setTickDate(today);
    setTickAccount(data.settings.lastUsedAccount || 'cash');
    setTickSearchQuery('');
    setTickIncludeAdjMonths(false);
    setTickSelectedExpenseIds([]);
    setTickSelectedDebtTxIds([]);
    setTickError('');
    setFormError('');
    setIsSubmitting(false);
    isSubmittingRef.current = false;
  };

  const closeDialog = () => {
    if (isSubmittingRef.current) return;
    resetDialogForms();
    setActiveDialog({ kind: 'none' });
  };

  useDialogBackAndCooldown(activeDialog.kind !== 'none', closeDialog, !isSubmittingRef.current);

  const editingItem = useMemo(
    () =>
      activeDialog.kind === 'form' && activeDialog.editingItemId
        ? (data.estimatedExpenses || []).find((e) => e.id === activeDialog.editingItemId) || null
        : null,
    [activeDialog, data.estimatedExpenses]
  );

  const tickingItem = useMemo(
    () =>
      activeDialog.kind === 'tick'
        ? (data.estimatedExpenses || []).find((e) => e.id === activeDialog.itemId) || null
        : null,
    [activeDialog, data.estimatedExpenses]
  );

  const viewingLinkedItem = useMemo(
    () =>
      activeDialog.kind === 'linked_expenses'
        ? (data.estimatedExpenses || []).find((e) => e.id === activeDialog.itemId) || null
        : null,
    [activeDialog, data.estimatedExpenses]
  );

  const confirmAction = useMemo(() => {
    if (activeDialog.kind !== 'confirm_action') return null;
    const item = (data.estimatedExpenses || []).find((e) => e.id === activeDialog.itemId);
    if (!item) return null;
    return { kind: activeDialog.actionKind, item };
  }, [activeDialog, data.estimatedExpenses]);

  const friendMap = useMemo(() => {
    const map = new Map<string, Friend>();
    for (const f of data.friends) {
      map.set(f.id, f);
    }
    return map;
  }, [data.friends]);

  const getLinkedExpensesForItem = useMemo(() => {
    return (item: EstimatedExpenseItem): ExpenseEntry[] => {
      const idsSet = new Set(getEstimatedLinkedExpenseIds(item));
      return data.expenses
        .filter(
          (exp) =>
            exp.account !== 'loan' &&
            (exp.account as string) !== 'credit' &&
            (exp.linkedEstimatedId === item.id || idsSet.has(exp.id))
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    };
  }, [data.expenses]);

  const getLinkedDebtTxsForItem = useMemo(() => {
    return (item: EstimatedExpenseItem): DebtTransaction[] => {
      const idsSet = new Set(getEstimatedLinkedDebtIds(item));
      return data.debtTransactions
        .filter(
          (tx) =>
            tx.isLoanExpense &&
            (tx.linkedEstimatedId === item.id || idsSet.has(tx.id))
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    };
  }, [data.debtTransactions]);

  const pendingPaidEditConfirm =
    activeDialog.kind === 'paid_edit_confirm' ? activeDialog : null;

  const monthItems = useMemo(
    () =>
      (data.estimatedExpenses || [])
        .filter((e) => e.monthKey === selectedMonth)
        .sort((a, b) => a.createdAt - b.createdAt),
    [data.estimatedExpenses, selectedMonth]
  );

  const prevMonthItemCount = useMemo(
    () =>
      (data.estimatedExpenses || []).filter((e) => e.monthKey === prevMonthOfSelected)
        .length,
    [data.estimatedExpenses, prevMonthOfSelected]
  );

  const summary = useMemo(() => {
    let estimatedTotal = 0;
    let completedEstimatedTotal = 0;
    let actualTotal = 0;
    let doneCount = 0;
    const pendingIds: string[] = [];

    for (const item of monthItems) {
      estimatedTotal += item.estimatedAmount;
      if (item.completed) {
        doneCount += 1;
        completedEstimatedTotal += item.estimatedAmount;
        actualTotal += item.actualAmount ?? item.estimatedAmount;
      } else {
        pendingIds.push(item.id);
      }
    }

    estimatedTotal = Math.round(estimatedTotal * 100) / 100;
    completedEstimatedTotal = Math.round(completedEstimatedTotal * 100) / 100;
    actualTotal = Math.round(actualTotal * 100) / 100;
    const diff = Math.round((completedEstimatedTotal - actualTotal) * 100) / 100;

    return {
      estimatedTotal,
      completedEstimatedTotal,
      actualTotal,
      diff,
      doneCount,
      totalCount: monthItems.length,
      pendingIds,
    };
  }, [monthItems]);

  // Group items by normalized category
  const categoryGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        categoryId: string;
        estimatedSum: number;
        completedEstimatedSum: number;
        actualSum: number;
        doneCount: number;
        pendingItems: EstimatedExpenseItem[];
        doneItems: EstimatedExpenseItem[];
      }
    >();

    for (const item of monthItems) {
      const resolved = resolveTwoLevelCategory(
        item.category,
        item.subCategory,
        data.customCategories,
        data.customParentCategories
      );
      const cid = resolved.category;
      let g = map.get(cid);
      if (!g) {
        g = {
          categoryId: cid,
          estimatedSum: 0,
          completedEstimatedSum: 0,
          actualSum: 0,
          doneCount: 0,
          pendingItems: [],
          doneItems: [],
        };
        map.set(cid, g);
      }
      g.estimatedSum = Math.round((g.estimatedSum + item.estimatedAmount) * 100) / 100;
      if (item.completed) {
        g.doneCount += 1;
        g.completedEstimatedSum =
          Math.round((g.completedEstimatedSum + item.estimatedAmount) * 100) / 100;
        g.actualSum =
          Math.round((g.actualSum + (item.actualAmount ?? item.estimatedAmount)) * 100) /
          100;
        g.doneItems.push(item);
      } else {
        g.pendingItems.push(item);
      }
    }

    return Array.from(map.values()).sort(
      (a, b) =>
        Number(b.pendingItems.length > 0) - Number(a.pendingItems.length > 0) ||
        b.estimatedSum - a.estimatedSum
    );
  }, [monthItems, data.customCategories, data.customParentCategories]);

  const openAddModal = () => {
    if (isInDialogCloseCooldown()) return;
    setName('');
    setCategory('food');
    setSubCategory('general');
    setEstimatedAmountStr('');
    setNote('');
    setItemMonth(selectedMonth);
    setFormError('');
    setActiveDialog({ kind: 'form', editingItemId: null });
  };

  const openEditModal = (item: EstimatedExpenseItem) => {
    if (isInDialogCloseCooldown()) return;
    const resolved = resolveTwoLevelCategory(
      item.category,
      item.subCategory,
      data.customCategories,
      data.customParentCategories
    );
    const cleanedNote = isNoteSameAsCategoryName(
      item.note,
      resolved.category,
      resolved.subCategory,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    )
      ? ''
      : item.note || '';
    setName(item.name);
    setCategory(resolved.category);
    setSubCategory(resolved.subCategory);
    setEstimatedAmountStr(String(item.estimatedAmount));
    setNote(cleanedNote);
    setItemMonth(item.monthKey);
    setEditActualStr(String(item.actualAmount ?? item.estimatedAmount));
    setEditPaidDate(item.paidDate || today);
    setEditPaidAccount(
      item.paidAccount || data.settings.lastUsedAccount || 'cash'
    );
    setFormError('');
    setActiveDialog({ kind: 'form', editingItemId: item.id });
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError(
        isEn
          ? 'Enter expense name (e.g. Mess Meal or Salon)'
          : 'খরচের নাম লিখুন (যেমন: মেস মিল বা সেলুন)'
      );
      return;
    }
    const estNum = parseNumericInput(estimatedAmountStr);
    if (!Number.isFinite(estNum) || estNum <= 0) {
      setFormError(
        isEn ? 'Enter a valid positive estimated amount' : 'সঠিক সম্ভাব্য খরচের পরিমাণ লিখুন'
      );
      return;
    }
    if (!itemMonth || !/^\d{4}-\d{2}$/.test(itemMonth)) {
      setFormError(isEn ? 'Select a valid month' : 'সঠিক মাস নির্বাচন করুন');
      return;
    }

    const resolvedPair = resolveTwoLevelCategory(
      category,
      subCategory,
      data.customCategories,
      data.customParentCategories
    );
    const payload: Omit<EstimatedExpenseItem, 'id' | 'createdAt' | 'completed'> = {
      name: name.trim(),
      category: resolvedPair.category,
      subCategory: resolvedPair.subCategory,
      estimatedAmount: Math.round(estNum * 100) / 100,
      note: note.trim(),
      monthKey: itemMonth,
    };

    if (editingItem && editingItem.completed && !isEstimatedLinkedFromExisting(editingItem)) {
      const actualAmt = parseNumericInput(editActualStr);
      if (!Number.isFinite(actualAmt) || actualAmt <= 0) {
        setFormError(
          isEn ? 'Enter a valid actual amount' : 'সঠিক আসল খরচের পরিমাণ লিখুন'
        );
        return;
      }
      if (!editPaidDate) {
        setFormError(isEn ? 'Select the expense date' : 'খরচের তারিখ দিন');
        return;
      }
      setActiveDialog({
        kind: 'paid_edit_confirm',
        editId: editingItem.id,
        itemPayload: payload,
        paidUpdates: {
          actualAmount: Math.round(actualAmt * 100) / 100,
          paidDate: editPaidDate,
          paidAccount: editPaidAccount,
        },
      });
      return;
    }

    onSaveEstimated(payload, editingItem?.id);
    if (!editingItem && itemMonth !== selectedMonth) {
      setSelectedMonth(itemMonth);
    }
    closeDialog();
  };

  const handleTickItem = (item: EstimatedExpenseItem) => {
    if (isInDialogCloseCooldown()) return;
    if (item.completed) {
      setActiveDialog({ kind: 'confirm_action', actionKind: 'untick', itemId: item.id });
    } else {
      setTickMode('new');
      setTickAccount(data.settings.lastUsedAccount || 'cash');
      setTickActualStr(String(item.estimatedAmount));
      setTickDate(today);
      setTickSearchQuery('');
      setTickIncludeAdjMonths(false);
      setTickSelectedExpenseIds([]);
      setTickSelectedDebtTxIds([]);
      setTickError('');
      setActiveDialog({ kind: 'tick', itemId: item.id });
    }
  };

  const handleRequestDelete = (item: EstimatedExpenseItem) => {
    if (isInDialogCloseCooldown()) return;
    if (item.completed) {
      setActiveDialog({ kind: 'confirm_action', actionKind: 'delete_paid', itemId: item.id });
    } else {
      onDeleteEstimated(item.id);
    }
  };

  const candidateExistingExpenses = useMemo(() => {
    if (!tickingItem) return [];
    const targetMonth = tickingItem.monthKey || selectedMonth;
    const prevM = getPrevMonthKey(targetMonth);
    const nextM = getNextMonthKey(targetMonth);
    const allowedMonths = tickIncludeAdjMonths
      ? new Set([prevM, targetMonth, nextM])
      : new Set([targetMonth]);

    const itemCatPair = resolveTwoLevelCategory(
      tickingItem.category,
      tickingItem.subCategory,
      data.customCategories,
      data.customParentCategories
    );
    const itemNameTokens = `${tickingItem.name} ${tickingItem.note || ''}`
      .toLowerCase()
      .split(/[\s,()·›\-_/]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    const q = tickSearchQuery.trim().toLowerCase();

    const list: Array<{
      exp: ExpenseEntry;
      catScore: number;
      nameScore: number;
      amountDiff: number;
      displayTitle: string;
      catDisplayLabel: string;
      accountLabel: string;
    }> = [];

    for (const exp of data.expenses) {
      if (!isExpenseEligibleForEstimatedLink(exp, tickingItem.id)) continue;
      const expMonth = getMonthKeyFromDate(exp.date);
      if (!allowedMonths.has(expMonth)) continue;

      const disp = getTwoLevelCategoryDisplay(
        exp.category,
        exp.subCategory,
        lang,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      );
      const rawNote = resolveDisplayNote(exp, lang, data.customCategories);
      const cleanNote =
        rawNote &&
        !isNoteSameAsCategoryName(
          rawNote,
          disp.categoryId,
          disp.subCategoryId,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides
        )
          ? rawNote
          : '';
      const displayTitle = cleanNote || disp.primaryLabel;
      const catDisplayLabel = disp.isGeneral
        ? disp.categoryLabel
        : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;
      const accountLabel =
        exp.paymentSplit && exp.paymentSplit.length > 0
          ? formatExpensePaymentSplitSummary(exp.paymentSplit, lang)
          : getAccountLabel(exp.account || 'cash', lang);

      if (q) {
        const haystack = `${displayTitle} ${catDisplayLabel} ${accountLabel} ${exp.date} ${exp.amount}`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      const expCatPair = resolveTwoLevelCategory(
        exp.category,
        exp.subCategory,
        data.customCategories,
        data.customParentCategories
      );
      const catScore =
        expCatPair.category === itemCatPair.category
          ? expCatPair.subCategory === itemCatPair.subCategory
            ? 2
            : 1
          : 0;

      const targetText = `${displayTitle} ${disp.primaryLabel} ${catDisplayLabel}`.toLowerCase();
      let nameScore = 0;
      const itemFullLower = tickingItem.name.trim().toLowerCase();
      if (itemFullLower && targetText.includes(itemFullLower)) {
        nameScore += 5;
      }
      for (const tok of itemNameTokens) {
        if (targetText.includes(tok)) nameScore += 1;
      }

      const amountDiff = Math.abs(exp.amount - tickingItem.estimatedAmount);
      list.push({
        exp,
        catScore,
        nameScore,
        amountDiff,
        displayTitle,
        catDisplayLabel,
        accountLabel,
      });
    }

    list.sort(
      (a, b) =>
        b.catScore - a.catScore ||
        b.nameScore - a.nameScore ||
        a.amountDiff - b.amountDiff ||
        b.exp.date.localeCompare(a.exp.date) ||
        b.exp.createdAt - a.exp.createdAt
    );

    return list;
  }, [
    tickingItem,
    selectedMonth,
    tickIncludeAdjMonths,
    data.expenses,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    lang,
    tickSearchQuery,
  ]);

  const candidateExistingDebtTxs = useMemo(() => {
    if (!tickingItem) return [];
    const targetMonth = tickingItem.monthKey || selectedMonth;
    const prevM = getPrevMonthKey(targetMonth);
    const nextM = getNextMonthKey(targetMonth);
    const allowedMonths = tickIncludeAdjMonths
      ? new Set([prevM, targetMonth, nextM])
      : new Set([targetMonth]);

    const existingExpIds = new Set(data.expenses.map((e) => e.id));
    const itemCatPair = resolveTwoLevelCategory(
      tickingItem.category,
      tickingItem.subCategory,
      data.customCategories,
      data.customParentCategories
    );
    const itemNameTokens = `${tickingItem.name} ${tickingItem.note || ''}`
      .toLowerCase()
      .split(/[\s,()·›\-_/]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    const q = tickSearchQuery.trim().toLowerCase();

    const list: Array<{
      tx: DebtTransaction;
      catScore: number;
      nameScore: number;
      amountDiff: number;
      displayTitle: string;
      catDisplayLabel: string;
      partyName: string;
      creditKind: 'person_loan' | 'store_credit';
      badgeLabel: string;
      statusLabel: string;
      expenseAmount: number;
    }> = [];

    for (const tx of data.debtTransactions) {
      if (
        !isDebtTxEligibleForEstimatedLink(
          tx,
          existingExpIds,
          data.estimatedExpenses || [],
          tickingItem.id
        )
      ) {
        continue;
      }
      const txMonth = getMonthKeyFromDate(tx.date);
      if (!allowedMonths.has(txMonth)) continue;

      const info = getCreditExpensePendingInfo(tx, friendMap);
      const expenseAmount = getDebtTxExpensePortion(tx);
      const partyName =
        friendMap.get(tx.friendId)?.name ||
        (info.creditKind === 'store_credit'
          ? isEn
            ? 'Store'
            : 'দোকান'
          : isEn
            ? 'Lender'
            : 'ঋণদাতা');
      const disp = getTwoLevelCategoryDisplay(
        tx.expenseCategory || 'others',
        tx.expenseSubCategory,
        lang,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      );
      const rawNote = tx.note?.trim() || '';
      const displayTitle = rawNote || disp.primaryLabel;
      const catDisplayLabel = disp.isGeneral
        ? disp.categoryLabel
        : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;
      const badgeLabel =
        info.creditKind === 'store_credit'
          ? isEn
            ? 'On credit'
            : 'বাকিতে'
          : isEn
            ? 'On loan'
            : 'ঋণে';
      const statusLabel =
        info.status === 'repaid'
          ? isEn
            ? 'Fully repaid'
            : 'সম্পূর্ণ পরিশোধিত'
          : info.status === 'partial'
            ? isEn
              ? `Partly paid ${formatTaka(info.paidExpenseAmount, { lang })}`
              : `আংশিক পরিশোধ ${formatTaka(info.paidExpenseAmount, { lang })}`
            : isEn
              ? 'Unpaid'
              : 'বাকি';

      if (q) {
        const haystack =
          `${displayTitle} ${catDisplayLabel} ${partyName} ${badgeLabel} ${statusLabel} ${tx.date} ${expenseAmount}`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      const txCatPair = resolveTwoLevelCategory(
        tx.expenseCategory || 'others',
        tx.expenseSubCategory,
        data.customCategories,
        data.customParentCategories
      );
      const catScore =
        txCatPair.category === itemCatPair.category
          ? txCatPair.subCategory === itemCatPair.subCategory
            ? 2
            : 1
          : 0;

      const targetText = `${displayTitle} ${disp.primaryLabel} ${catDisplayLabel} ${partyName}`.toLowerCase();
      let nameScore = 0;
      const itemFullLower = tickingItem.name.trim().toLowerCase();
      if (itemFullLower && targetText.includes(itemFullLower)) {
        nameScore += 5;
      }
      for (const tok of itemNameTokens) {
        if (targetText.includes(tok)) nameScore += 1;
      }

      const amountDiff = Math.abs(expenseAmount - tickingItem.estimatedAmount);
      list.push({
        tx,
        catScore,
        nameScore,
        amountDiff,
        displayTitle,
        catDisplayLabel,
        partyName,
        creditKind: info.creditKind,
        badgeLabel,
        statusLabel,
        expenseAmount,
      });
    }

    list.sort(
      (a, b) =>
        b.catScore - a.catScore ||
        b.nameScore - a.nameScore ||
        a.amountDiff - b.amountDiff ||
        b.tx.date.localeCompare(a.tx.date) ||
        b.tx.createdAt - a.tx.createdAt
    );

    return list;
  }, [
    tickingItem,
    selectedMonth,
    tickIncludeAdjMonths,
    data.expenses,
    data.debtTransactions,
    data.estimatedExpenses,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    friendMap,
    lang,
    isEn,
    tickSearchQuery,
  ]);

  const selectedExistingCount =
    tickSelectedExpenseIds.length + tickSelectedDebtTxIds.length;

  const selectedExpensesTotal = useMemo(() => {
    if (tickSelectedExpenseIds.length === 0 && tickSelectedDebtTxIds.length === 0) return 0;
    const expIdSet = new Set(tickSelectedExpenseIds);
    const debtIdSet = new Set(tickSelectedDebtTxIds);
    const expSum = data.expenses
      .filter((e) => expIdSet.has(e.id))
      .reduce((sum, e) => sum + e.amount, 0);
    const debtSum = data.debtTransactions
      .filter((tx) => debtIdSet.has(tx.id))
      .reduce((sum, tx) => sum + getDebtTxExpensePortion(tx), 0);
    return roundMoney(expSum + debtSum);
  }, [tickSelectedExpenseIds, tickSelectedDebtTxIds, data.expenses, data.debtTransactions]);

  const toggleSelectExistingExpense = (expId: string) => {
    setTickError('');
    setTickSelectedExpenseIds((prev) =>
      prev.includes(expId) ? prev.filter((id) => id !== expId) : [...prev, expId]
    );
  };

  const toggleSelectExistingDebtTx = (txId: string) => {
    setTickError('');
    setTickSelectedDebtTxIds((prev) =>
      prev.includes(txId) ? prev.filter((id) => id !== txId) : [...prev, txId]
    );
  };

  const parsedTickActual =
    tickActualStr.trim() === '' ? 0 : parseNumericInput(tickActualStr);
  const tickExceedsBalance =
    tickMode === 'new' &&
    Number.isFinite(parsedTickActual) &&
    parsedTickActual > 0 &&
    parsedTickActual > balances[tickAccount];

  const confirmTickEstimated = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tickingItem || isSubmittingRef.current) return;

    if (tickMode === 'existing') {
      if (tickSelectedExpenseIds.length === 0 && tickSelectedDebtTxIds.length === 0) {
        setTickError(
          isEn
            ? 'Select at least one expense to link'
            : 'কমপক্ষে একটি খরচ নির্বাচন করুন'
        );
        return;
      }
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setTickError('');

      const ok = onToggleEstimatedComplete(tickingItem.id, {
        mode: 'existing',
        linkedExpenseIds: tickSelectedExpenseIds,
        linkedDebtTxIds: tickSelectedDebtTxIds,
      });

      if (ok === false) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setTickError(
          isEn
            ? 'Could not link selected expenses. Please try again.'
            : 'নির্বাচিত খরচ যুক্ত করা যায়নি, আবার চেষ্টা করুন।'
        );
        return;
      }

      isSubmittingRef.current = false;
      setIsSubmitting(false);
      resetDialogForms();
      setActiveDialog({ kind: 'none' });
      return;
    }

    if (!Number.isFinite(parsedTickActual) || parsedTickActual <= 0) {
      setTickError(
        isEn ? 'Enter a valid positive amount' : 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন'
      );
      return;
    }
    if (!tickDate) {
      setTickError(isEn ? 'Select the date' : 'তারিখ দিন');
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setTickError('');

    const ok = onToggleEstimatedComplete(tickingItem.id, {
      mode: 'new',
      account: tickAccount,
      actualAmount: Math.round(parsedTickActual * 100) / 100,
      date: tickDate,
    });

    if (ok === false) {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setTickError(isEn ? 'Failed to save expense. Please try again.' : 'সংরক্ষণ করা যায়নি, আবার চেষ্টা করুন।');
      return;
    }

    isSubmittingRef.current = false;
    setIsSubmitting(false);
    resetDialogForms();
    setActiveDialog({ kind: 'none' });
  };

  const renderDiffBadge = (diff: number, hasDone: boolean) => {
    if (!hasDone) return null;
    if (diff > 0) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#1FA971]/12 text-[#1FA971] dark:text-[#34D399] text-[11px] font-bold tabular-nums whitespace-nowrap">
          {isEn
            ? `Saved ${formatTaka(diff, { lang })}`
            : `৳${formatDigits(diff, lang)} সাশ্রয়`}
        </span>
      );
    }
    if (diff < 0) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#E8590C]/12 text-[#E8590C] dark:text-[#FB923C] text-[11px] font-bold tabular-nums whitespace-nowrap">
          {isEn
            ? `Over ${formatTaka(Math.abs(diff), { lang })}`
            : `৳${formatDigits(Math.abs(diff), lang)} বেশি`}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#ECECF1] dark:bg-[#2A2536] text-[#7A8190] dark:text-slate-300 text-[11px] font-semibold whitespace-nowrap">
        {isEn ? 'Exact' : 'সমান'}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Month Selector & Summary Card */}
      <section className="wallet-card p-4 sm:p-5 space-y-3">
        {/* Top Row: Quick month pills ("চলতি মাস" | "আগামী মাস") + arrows */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ECECF1] dark:border-[#2A2536]">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedMonth(currentMonth)}
              className={`min-h-[36px] px-3 rounded-[12px] text-xs font-bold transition-colors whitespace-nowrap ${
                selectedMonth === currentMonth
                  ? 'bg-[#E2136E] dark:bg-[#FF4D94] text-white'
                  : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-300 border border-[#ECECF1] dark:border-[#2A2536]'
              }`}
            >
              {isEn ? 'This Month' : 'চলতি মাস'}
            </button>
            <button
              type="button"
              onClick={() => setSelectedMonth(nextMonth)}
              className={`min-h-[36px] px-3 rounded-[12px] text-xs font-bold transition-colors whitespace-nowrap ${
                selectedMonth === nextMonth
                  ? 'bg-[#E2136E] dark:bg-[#FF4D94] text-white'
                  : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-300 border border-[#ECECF1] dark:border-[#2A2536]'
              }`}
            >
              {isEn ? 'Next Month' : 'আগামী মাস'}
            </button>

            <div className="flex items-center gap-0.5 bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] rounded-[12px] p-0.5">
              <button
                type="button"
                onClick={() => setSelectedMonth(getPrevMonthKey(selectedMonth))}
                aria-label={isEn ? 'Previous month' : 'আগের মাস'}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#7A8190] dark:text-slate-300 hover:bg-[#FDE7F1]/70 hover:text-[#E2136E] dark:hover:bg-[#FF4D94]/15 dark:hover:text-[#FF4D94]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs sm:text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] whitespace-nowrap">
                {formatBengaliMonthYear(selectedMonth, lang)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedMonth(getNextMonthKey(selectedMonth))}
                aria-label={isEn ? 'Next month' : 'পরের মাস'}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#7A8190] dark:text-slate-300 hover:bg-[#FDE7F1]/70 hover:text-[#E2136E] dark:hover:bg-[#FF4D94]/15 dark:hover:text-[#FF4D94]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenReportImage?.(selectedMonth)}
              className="min-h-[42px] px-3.5 rounded-[14px] border border-[#E2136E]/20 bg-[#FDE7F1] dark:bg-[#FF4D94]/15 text-xs sm:text-sm font-bold text-[#E2136E] dark:text-[#FF4D94] hover:opacity-90 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ImageIcon className="w-4 h-4" />
              <span>{isEn ? 'Create report image' : 'রিপোর্ট ছবি করুন'}</span>
            </button>
            {onOpenReportPdf && (
              <button
                type="button"
                onClick={() => onOpenReportPdf(selectedMonth)}
                aria-label={isEn ? 'Create PDF' : 'PDF তৈরি করুন'}
                className="min-h-[42px] px-3 rounded-[14px] border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs sm:text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#2A2536] flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FileText className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
                <span>PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[42px] px-3.5 rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs sm:text-sm font-bold text-white shadow-[0_4px_14px_rgba(226,19,110,0.28)] active:scale-[0.99] flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{isEn ? 'Add Estimated' : 'নতুন সম্ভাব্য খরচ'}</span>
            </button>
          </div>
        </div>

        {isFutureMonth && (
          <div className="rounded-[14px] bg-[#7C5CFC]/10 border border-[#7C5CFC]/25 px-3 py-2 text-xs text-[#7C5CFC] dark:text-[#A78BFA] font-medium">
            {isEn
              ? 'Next/future month planning — items here do not affect any balance until ticked.'
              : 'আগামী মাসের পরিকল্পনা — টিক না দেওয়া পর্যন্ত কোনো ব্যালেন্স থেকে টাকা কাটা হবে না।'}
          </div>
        )}

        {/* Summary Numbers */}
        <div className="grid grid-cols-3 gap-2.5 text-xs tabular-nums">
          <div className="p-2.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
              {isEn ? 'Estimated Total' : 'সম্ভাব্য মোট'}
            </p>
            <p className="mt-0.5 text-sm sm:text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] break-words">
              {formatTaka(summary.estimatedTotal, { lang })}
            </p>
          </div>
          <div className="p-2.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
              {isEn ? 'Actual So Far' : 'এখন পর্যন্ত আসল'}
            </p>
            <p className="mt-0.5 text-sm sm:text-base font-bold text-[#E2136E] dark:text-[#FF4D94] break-words">
              {formatTaka(summary.actualTotal, { lang })}
            </p>
          </div>
          <div className="p-2.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
              {summary.doneCount === 0
                ? isEn
                  ? 'Completed'
                  : 'সম্পন্ন'
                : summary.diff >= 0
                  ? isEn
                    ? 'Saved'
                    : 'সাশ্রয়'
                  : isEn
                    ? 'Extra Spent'
                    : 'বেশি খরচ'}
            </p>
            <p
              className={`mt-0.5 text-sm sm:text-base font-bold break-words ${
                summary.doneCount === 0
                  ? 'text-[#1F2430] dark:text-slate-300'
                  : summary.diff >= 0
                    ? 'text-[#1FA971] dark:text-[#34D399]'
                    : 'text-[#E8590C] dark:text-[#FB923C]'
              }`}
            >
              {summary.doneCount === 0
                ? isEn
                  ? `0/${summary.totalCount}`
                  : `০/${formatDigits(summary.totalCount, lang)}`
                : formatTaka(Math.abs(summary.diff), { lang })}
            </p>
          </div>
        </div>

        {/* Completion count + Copy from Last Month */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <span className="font-semibold text-[#7A8190] dark:text-slate-300 tabular-nums">
            {summary.totalCount > 0
              ? isEn
                ? `${summary.doneCount} of ${summary.totalCount} done`
                : `${formatDigits(summary.totalCount, lang)}টির মধ্যে ${formatDigits(summary.doneCount, lang)}টি হয়েছে`
              : isEn
                ? 'No items planned for this month'
                : 'এই মাসের কোনো সম্ভাব্য খরচ নেই'}
          </span>

          {prevMonthItemCount > 0 && (
            <button
              type="button"
              onClick={() => onCopyEstimatedFromMonth(prevMonthOfSelected, selectedMonth)}
              className="min-h-[36px] px-3 rounded-[12px] border border-[#E2136E]/25 bg-[#FDE7F1]/70 dark:bg-[#FF4D94]/15 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:opacity-90 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isEn ? 'Copy last month’s list' : 'আগের মাসের তালিকা কপি করুন'}
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Past Month Unspent Rollover Banner */}
      {isPastMonth && summary.pendingIds.length > 0 && (
        <section className="rounded-[18px] bg-[#F5A524]/10 border border-[#F5A524]/35 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#1F2430] dark:text-amber-200">
              {isEn
                ? `${summary.pendingIds.length} unticked item(s) left in ${formatBengaliMonthYear(selectedMonth, lang)}`
                : `${formatBengaliMonthYear(selectedMonth, lang)}-এ ${formatDigits(summary.pendingIds.length, lang)}টি খরচ বাকি আছে`}
            </p>
            <p className="text-[11px] text-[#7A8190] dark:text-amber-300/85">
              {isEn
                ? `Move unticked items to ${formatBengaliMonthYear(getNextMonthKey(selectedMonth), lang)}`
                : `বাকি খরচগুলো ${formatBengaliMonthYear(getNextMonthKey(selectedMonth), lang)}-এ নিতে পারেন`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const targetMk = getNextMonthKey(selectedMonth);
              onMoveEstimatedToNextMonth(summary.pendingIds, targetMk);
              setSelectedMonth(targetMk);
            }}
            className="min-h-[38px] px-3 rounded-[12px] bg-[#F5A524] hover:bg-[#D99018] text-xs font-bold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>{isEn ? 'Move all to next month' : 'পরের মাসে নিন'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* Category-Grouped Estimated Expenses List */}
      {categoryGroups.length === 0 ? (
        <section className="wallet-card p-8 text-center space-y-3">
          <svg className="w-12 h-12 mx-auto text-[#E2136E]/35" viewBox="0 0 48 48" fill="none" aria-hidden="true">
            <rect x="8" y="8" width="32" height="32" rx="8" stroke="currentColor" strokeWidth="2.5" strokeDasharray="4 3" />
            <path d="M16 18h16M16 25h12M16 32h8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
            {isEn
              ? `No estimated expenses for ${formatBengaliMonthYear(selectedMonth, lang)}`
              : `${formatBengaliMonthYear(selectedMonth, lang)}-এর কোনো সম্ভাব্য খরচ লেখা হয়নি`}
          </p>
          <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
            {isEn
              ? 'Plan expected monthly expenses by category without exact dates. Tick them as you spend.'
              : 'নির্দিষ্ট তারিখ ছাড়াই মাসের সম্ভাব্য খরচ লিখে রাখুন। খরচ হলে টিক দিয়ে আসল টাকা লিখুন।'}
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[40px] px-4 rounded-[14px] border border-[#E2136E]/35 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#FDE7F1]/60"
          >
            + {isEn ? 'Add Estimated' : 'নতুন সম্ভাব্য খরচ'}
          </button>
        </section>
      ) : (
        <div className="space-y-3">
          {categoryGroups.map((group) => (
            <section
              key={group.categoryId}
              className="wallet-card p-4 space-y-2.5"
            >
              {/* Category Header with Estimated Total, Actual Total, Diff & Count */}
              <div className="pb-2 border-b border-[rgba(226,19,110,0.08)] dark:border-[rgba(255,77,148,0.12)] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CategoryIcon
                      categoryId={group.categoryId}
                      subCategoryId="general"
                      customCategories={data.customCategories}
                      customParentCategories={data.customParentCategories}
                      categoryOverrides={data.categoryOverrides}
                      tile
                      tileSize="sm"
                    />
                    <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                      {getTwoLevelCategoryDisplay(
                        group.categoryId,
                        'general',
                        lang,
                        data.customCategories,
                        data.customParentCategories,
                        data.categoryOverrides
                      ).categoryLabel}
                    </h2>
                  </div>
                  <span className="text-[11px] font-semibold text-[#7A8190] dark:text-[#A496A4] tabular-nums shrink-0">
                    {isEn
                      ? `${group.doneCount} of ${group.pendingItems.length + group.doneItems.length} done`
                      : `${formatDigits(group.pendingItems.length + group.doneItems.length, lang)}টির মধ্যে ${formatDigits(group.doneCount, lang)}টি হয়েছে`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#7A8190] dark:text-slate-400">
                    <span>
                      {isEn ? 'Est:' : 'সম্ভাব্য:'}{' '}
                      <strong className="text-[#1F2430] dark:text-[#F1EEF5]">
                        {formatTaka(group.estimatedSum, { lang })}
                      </strong>
                    </span>
                    <span>
                      {isEn ? 'Actual:' : 'আসল:'}{' '}
                      <strong className="text-[#E2136E] dark:text-[#FF4D94]">
                        {formatTaka(group.actualSum, { lang })}
                      </strong>
                    </span>
                  </div>
                  {renderDiffBadge(
                    Math.round((group.completedEstimatedSum - group.actualSum) * 100) / 100,
                    group.doneCount > 0
                  )}
                </div>
              </div>

              {/* Unticked Items */}
              {group.pendingItems.length > 0 && (
                <div className="space-y-2">
                  {group.pendingItems.map((item) => {
                    const disp = getTwoLevelCategoryDisplay(
                      item.category,
                      item.subCategory,
                      lang,
                      data.customCategories,
                      data.customParentCategories,
                      data.categoryOverrides
                    );
                    const cleanNote = isNoteSameAsCategoryName(
                      item.note,
                      disp.categoryId,
                      disp.subCategoryId,
                      data.customCategories,
                      data.customParentCategories,
                      data.categoryOverrides
                    )
                      ? ''
                      : item.note || '';
                    return (
                    <div
                      key={item.id}
                      className="rounded-[14px] border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018]/70 p-3 flex items-start justify-between gap-2"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTickItem(item);
                          }}
                          aria-label={
                            isEn
                              ? `Mark ${item.name} as spent`
                              : `${item.name} খরচ হিসেবে চিহ্নিত করুন`
                          }
                          className="min-h-[42px] min-w-[42px] -ml-1 -mt-1 flex items-center justify-center rounded-xl hover:bg-[#FDE7F1]/60 dark:hover:bg-[#FF4D94]/10 shrink-0 transition-colors"
                        >
                          <span className="w-6 h-6 rounded-lg border-2 border-[#E2136E] dark:border-[#FF4D94] flex items-center justify-center" />
                        </button>

                        <div className="min-w-0 pt-0.5 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] break-words">
                              {item.name}
                            </p>
                            {!disp.isGeneral && (
                              <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-[#211421] border border-[rgba(226,19,110,0.12)] text-[10px] font-semibold text-[#7A8190] dark:text-[#A496A4]">
                                {disp.subCategoryEmoji} {disp.subCategoryLabel}
                              </span>
                            )}
                          </div>
                          {cleanNote && (
                            <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-0.5 break-words">
                              {cleanNote}
                            </p>
                          )}
                          {isPastMonth && (
                            <button
                              type="button"
                              onClick={() =>
                                onMoveEstimatedToNextMonth(
                                  [item.id],
                                  getNextMonthKey(selectedMonth)
                                )
                              }
                              className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5A524]/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold hover:bg-[#F5A524]/25"
                            >
                              <span>{isEn ? 'Move to next month' : 'পরের মাসে নিন'}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums mr-1">
                          {formatTaka(item.estimatedAmount, { lang })}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(item);
                          }}
                          aria-label={isEn ? 'Edit estimated expense' : 'সম্পাদনা'}
                          className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E2136E] dark:hover:text-[#FF4D94]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRequestDelete(item);
                          }}
                          aria-label={isEn ? 'Delete estimated expense' : 'মুছুন'}
                          className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E8590C] dark:hover:text-[#FB923C]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}

              {/* Ticked / Completed Items (Struck-through, moved below within category) */}
              {group.doneItems.length > 0 && (
                <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536] pt-1">
                  {group.doneItems.map((item) => {
                    const actualAmt = item.actualAmount ?? item.estimatedAmount;
                    const itemDiff =
                      Math.round((item.estimatedAmount - actualAmt) * 100) / 100;
                    const diffText =
                      itemDiff > 0
                        ? isEn
                          ? ` (${formatTaka(itemDiff, { lang })} saved)`
                          : ` (${formatTaka(itemDiff, { lang })} সাশ্রয়)`
                        : itemDiff < 0
                          ? isEn
                            ? ` (${formatTaka(Math.abs(itemDiff), { lang })} over)`
                            : ` (${formatTaka(Math.abs(itemDiff), { lang })} বেশি)`
                          : '';

                    const disp = getTwoLevelCategoryDisplay(
                      item.category,
                      item.subCategory,
                      lang,
                      data.customCategories,
                      data.customParentCategories,
                      data.categoryOverrides
                    );
                    const cleanNote = isNoteSameAsCategoryName(
                      item.note,
                      disp.categoryId,
                      disp.subCategoryId,
                      data.customCategories,
                      data.customParentCategories,
                      data.categoryOverrides
                    )
                      ? ''
                      : item.note || '';

                    return (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-start justify-between gap-2"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTickItem(item);
                            }}
                            aria-label={
                              isEn
                                ? `Undo ${item.name}`
                                : `${item.name} অপরিশোধিত অবস্থায় ফেরান`
                            }
                            className="min-h-[40px] min-w-[40px] -ml-1 -mt-0.5 flex items-center justify-center rounded-xl shrink-0"
                          >
                            <span className="w-6 h-6 rounded-lg bg-[#1FA971] text-white flex items-center justify-center">
                              <Check className="w-4 h-4" />
                            </span>
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-[#7A8190] dark:text-slate-400 line-through break-words">
                              {item.name}
                              {!disp.isGeneral && (
                                <span className="ml-1.5 text-[11px] no-underline font-normal">
                                  ({disp.subCategoryLabel})
                                </span>
                              )}
                            </p>
                            <p className="text-xs tabular-nums mt-0.5 break-words">
                              <span className="text-[#1F2430] dark:text-[#F1EEF5] font-medium">
                                {isEn
                                  ? `Est ${formatTaka(item.estimatedAmount, { lang })} → Actual ${formatTaka(actualAmt, { lang })}`
                                  : `সম্ভাব্য ${formatTaka(item.estimatedAmount, { lang })} → আসল ${formatTaka(actualAmt, { lang })}`}
                              </span>
                              {diffText && (
                                <span
                                  className={`font-bold ${
                                    itemDiff > 0
                                      ? 'text-[#1FA971] dark:text-[#34D399]'
                                      : 'text-[#E8590C] dark:text-[#FB923C]'
                                  }`}
                                >
                                  {diffText}
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-[#7A8190] dark:text-slate-400 mt-0.5">
                              {item.paidDate
                                ? formatBengaliDate(item.paidDate, true, lang)
                                : ''}
                              {item.paidAccount
                                ? `${item.paidDate ? ' · ' : ''}${getAccountLabel(item.paidAccount, lang)}`
                                : ''}
                              {cleanNote ? ` · ${cleanNote}` : ''}
                            </p>
                            {isEstimatedLinkedFromExisting(item) && (() => {
                              const linkedExpCount = getLinkedExpensesForItem(item).length;
                              const linkedDebtCount = getLinkedDebtTxsForItem(item).length;
                              const linkedCount =
                                linkedExpCount + linkedDebtCount ||
                                getEstimatedLinkedExpenseIds(item).length +
                                  getEstimatedLinkedDebtIds(item).length ||
                                1;
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!isInDialogCloseCooldown()) {
                                      setActiveDialog({ kind: 'linked_expenses', itemId: item.id });
                                    }
                                  }}
                                  className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#2B7BE4]/10 dark:bg-[#4D96F2]/15 text-[#2B7BE4] dark:text-[#60A5FA] text-[11px] font-semibold hover:bg-[#2B7BE4]/20 transition-colors"
                                >
                                  <Link2 className="w-3 h-3 shrink-0" />
                                  <span>
                                    {isEn
                                      ? `Linked to ${linkedCount} expense${linkedCount > 1 ? 's' : ''}`
                                      : `${formatDigits(linkedCount, lang)}টি খরচের সাথে যুক্ত`}
                                  </span>
                                </button>
                              );
                            })()}
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(item);
                            }}
                            aria-label={isEn ? 'Edit completed item' : 'সম্পাদনা'}
                            className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E2136E] dark:hover:text-[#FF4D94]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRequestDelete(item);
                            }}
                            aria-label={isEn ? 'Delete completed item' : 'মুছুন'}
                            className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E8590C] dark:hover:text-[#FB923C]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Tick Modal ("আসল খরচ কত হলো?") */}
      {tickingItem && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Enter Actual Expense' : 'আসল খরচ লিখুন'}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingRef.current) closeDialog();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'How much was actually spent?' : 'আসল খরচ কত হলো?'}
                </h3>
                <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-0.5">
                  {tickingItem.name} ·{' '}
                  {(() => {
                    const d = getTwoLevelCategoryDisplay(
                      tickingItem.category,
                      tickingItem.subCategory,
                      lang,
                      data.customCategories,
                      data.customParentCategories,
                      data.categoryOverrides
                    );
                    return d.isGeneral ? d.categoryLabel : `${d.categoryLabel} › ${d.subCategoryLabel}`;
                  })()} ·{' '}
                  {isEn ? 'Est.' : 'সম্ভাব্য'}{' '}
                  {formatTaka(tickingItem.estimatedAmount, { lang })}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeDialog}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536] disabled:opacity-50"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={confirmTickEstimated} className="space-y-3.5">
              {/* Two-option mode switch */}
              <div
                role="tablist"
                aria-label={isEn ? 'Expense recording mode' : 'খরচ যুক্ত করার ধরন'}
                className="segmented-track"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tickMode === 'new'}
                  onClick={() => {
                    setTickMode('new');
                    setTickError('');
                  }}
                  className={`segmented-btn text-xs ${
                    tickMode === 'new'
                      ? 'segmented-btn-active-pink'
                      : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Record new expense' : 'নতুন খরচ রেকর্ড করুন'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tickMode === 'existing'}
                  onClick={() => {
                    setTickMode('existing');
                    setTickError('');
                  }}
                  className={`segmented-btn text-xs ${
                    tickMode === 'existing'
                      ? 'segmented-btn-active-pink'
                      : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Already recorded' : 'আগেই রেকর্ড করা আছে'}
                </button>
              </div>

              {tickMode === 'new' ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                        {isEn ? 'Actual Amount (৳)' : 'আসল খরচ (৳)'}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        value={tickActualStr}
                        onChange={(e) => {
                          setTickActualStr(e.target.value);
                          setTickError('');
                        }}
                        className="w-full min-h-[46px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                        {isEn ? 'Date' : 'তারিখ'}
                      </label>
                      <input
                        type="date"
                        value={tickDate}
                        onChange={(e) => {
                          setTickDate(e.target.value);
                          setTickError('');
                        }}
                        className="w-full min-h-[46px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                      />
                    </div>
                  </div>

                  <AccountSelector<CashOrReserveAccountId>
                    value={tickAccount}
                    onChange={(acc) => {
                      if (acc !== 'loan') setTickAccount(acc as CashOrReserveAccountId);
                      setTickError('');
                    }}
                    balances={balances}
                    lang={lang}
                    includeLoan={false}
                    includeReserve={allowPayingFromReserve}
                    label={isEn ? 'Pay From Account' : 'কোন অ্যাকাউন্ট থেকে খরচ হলো'}
                  />

                  {tickExceedsBalance && (
                    <div className="rounded-[14px] bg-[#F5A524]/15 border border-[#F5A524]/30 px-3 py-2 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-[#F5A524] shrink-0 mt-0.5" />
                      <span>
                        {isEn
                          ? `Warning: ${getAccountLabel(tickAccount, lang)} only has ${formatTaka(balances[tickAccount], { lang })}.`
                          : `সতর্কতা: ${getAccountLabel(tickAccount, lang)} অ্যাকাউন্টে আছে ${formatTaka(balances[tickAccount], { lang })}।`}
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2.5">
                  {/* Search input */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#7A8190] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={tickSearchQuery}
                      onChange={(e) => setTickSearchQuery(e.target.value)}
                      placeholder={
                        isEn
                          ? 'Search recorded expenses...'
                          : 'রেকর্ড করা খরচ খুঁজুন...'
                      }
                      className="w-full min-h-[42px] pl-9 pr-8 rounded-[12px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs sm:text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                    />
                    {tickSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setTickSearchQuery('')}
                        aria-label={isEn ? 'Clear search' : 'খোঁজা মুছুন'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7A8190] hover:text-[#1F2430] dark:hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Toggle to include prev/next month */}
                  <label className="flex items-center gap-2 text-xs text-[#7A8190] dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={tickIncludeAdjMonths}
                      onChange={(e) => setTickIncludeAdjMonths(e.target.checked)}
                      className="w-4 h-4 rounded border-[#ECECF1] dark:border-[#2A2536] accent-[#E2136E]"
                    />
                    <span>
                      {isEn
                        ? 'Also show previous & next month expenses'
                        : 'আগের ও পরের মাসের খরচও দেখান'}
                    </span>
                  </label>

                  {/* Live selected sum + diff badge */}
                  <div className="rounded-[12px] bg-[#FFF4F9] dark:bg-[#2A1828] border border-[#E2136E]/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <div>
                      <span className="text-[#7A8190] dark:text-slate-300">
                        {isEn
                          ? `Selected (${selectedExistingCount}): `
                          : `নির্বাচিত (${formatDigits(selectedExistingCount, lang)}টি): `}
                      </span>
                      <strong className="text-sm text-[#1F2430] dark:text-[#F1EEF5]">
                        {formatTaka(selectedExpensesTotal, { lang })}
                      </strong>
                    </div>
                    {selectedExistingCount > 0 &&
                      renderDiffBadge(
                        Math.round(
                          (tickingItem.estimatedAmount - selectedExpensesTotal) * 100
                        ) / 100,
                        true
                      )}
                  </div>

                  {/* Candidate expenses & loan/credit expenses list */}
                  <div className="max-h-[260px] overflow-y-auto space-y-2.5 pr-0.5">
                    {candidateExistingExpenses.length === 0 &&
                    candidateExistingDebtTxs.length === 0 ? (
                      <div className="py-6 px-3 text-center rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-dashed border-[#ECECF1] dark:border-[#2A2536]">
                        <p className="text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                          {isEn
                            ? 'No matching unlinked expenses found'
                            : 'যুক্ত করার মতো কোনো খরচ পাওয়া যায়নি'}
                        </p>
                        {!tickIncludeAdjMonths && (
                          <p className="text-[11px] text-[#7A8190] dark:text-slate-400 mt-1">
                            {isEn
                              ? 'Try enabling previous & next month above.'
                              : 'উপরের আগের ও পরের মাসের অপশনটি চালু করে দেখুন।'}
                          </p>
                        )}
                      </div>
                    ) : (
                      <>
                        {candidateExistingExpenses.length > 0 && (
                          <div className="space-y-1.5">
                            {candidateExistingDebtTxs.length > 0 && (
                              <p className="text-[11px] font-bold text-[#7A8190] dark:text-slate-400 px-0.5">
                                {isEn ? 'Recorded expenses' : 'রেকর্ড করা খরচ'}
                              </p>
                            )}
                            {candidateExistingExpenses.map((row) => {
                              const checked = tickSelectedExpenseIds.includes(row.exp.id);
                              return (
                                <button
                                  key={row.exp.id}
                                  type="button"
                                  onClick={() => toggleSelectExistingExpense(row.exp.id)}
                                  className={`w-full text-left rounded-[12px] border p-2.5 flex items-start gap-2.5 transition-colors ${
                                    checked
                                      ? 'border-[#E2136E] bg-[#FDE7F1]/55 dark:bg-[#FF4D94]/15'
                                      : 'border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] hover:border-[#E2136E]/40'
                                  }`}
                                >
                                  <span
                                    className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                                      checked
                                        ? 'bg-[#E2136E] border-[#E2136E] text-white'
                                        : 'border-[#7A8190]/50 bg-white dark:bg-[#1C1923]'
                                    }`}
                                  >
                                    {checked && <Check className="w-3.5 h-3.5" />}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-start justify-between gap-2">
                                      <p className="text-xs sm:text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                                        {row.displayTitle}
                                      </p>
                                      <span className="text-xs sm:text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums shrink-0">
                                        {formatTaka(row.exp.amount, { lang })}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-[#7A8190] dark:text-slate-400 truncate mt-0.5">
                                      {row.catDisplayLabel} ·{' '}
                                      {formatBengaliDate(row.exp.date, true, lang)} ·{' '}
                                      {row.accountLabel}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {candidateExistingDebtTxs.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-bold text-[#7A8190] dark:text-slate-400 px-0.5 pt-0.5">
                              {isEn ? 'Loan / credit expenses' : 'ঋণ ও বাকির খরচ'}
                            </p>
                            {candidateExistingDebtTxs.map((row) => {
                              const checked = tickSelectedDebtTxIds.includes(row.tx.id);
                              return (
                                <button
                                  key={row.tx.id}
                                  type="button"
                                  onClick={() => toggleSelectExistingDebtTx(row.tx.id)}
                                  className={`w-full text-left rounded-[12px] border p-2.5 flex items-start gap-2.5 transition-colors ${
                                    checked
                                      ? 'border-[#E2136E] bg-[#FDE7F1]/55 dark:bg-[#FF4D94]/15'
                                      : 'border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] hover:border-[#E2136E]/40'
                                  }`}
                                >
                                  <span
                                    className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                                      checked
                                        ? 'bg-[#E2136E] border-[#E2136E] text-white'
                                        : 'border-[#7A8190]/50 bg-white dark:bg-[#1C1923]'
                                    }`}
                                  >
                                    {checked && <Check className="w-3.5 h-3.5" />}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                        <p className="text-xs sm:text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                                          {row.displayTitle}
                                        </p>
                                        <span
                                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                            row.creditKind === 'store_credit'
                                              ? 'bg-[#F5A524]/15 text-[#B45309] dark:text-amber-300'
                                              : 'bg-[#7C5CFC]/15 text-[#6D28D9] dark:text-[#C4B5FD]'
                                          }`}
                                        >
                                          {row.badgeLabel}
                                        </span>
                                      </div>
                                      <span className="text-xs sm:text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums shrink-0">
                                        {formatTaka(row.expenseAmount, { lang })}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-[#7A8190] dark:text-slate-400 truncate mt-0.5">
                                      {row.partyName} · {row.catDisplayLabel} ·{' '}
                                      {formatBengaliDate(row.tx.date, true, lang)} ·{' '}
                                      {row.statusLabel}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {tickError && (
                <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]">
                  {tickError}
                </p>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeDialog}
                  className="flex-1 min-h-[48px] rounded-[14px] wallet-btn-secondary text-sm font-semibold disabled:opacity-50"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    (tickMode === 'existing' && selectedExistingCount === 0)
                  }
                  className="flex-[2] min-h-[48px] rounded-[14px] wallet-btn-primary text-sm font-bold disabled:opacity-60 disabled:pointer-events-none"
                >
                  {isSubmitting
                    ? isEn
                      ? 'Saving...'
                      : 'সংরক্ষণ হচ্ছে...'
                    : tickMode === 'existing'
                      ? isEn
                        ? 'Link Selected Expenses'
                        : 'নির্বাচিত খরচ যুক্ত করুন'
                      : isEn
                        ? 'Confirm & Record Expense'
                        : 'নিশ্চিত ও খরচ যোগ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Linked Expenses Viewer Modal */}
      {viewingLinkedItem && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Linked Expenses' : 'যুক্ত খরচসমূহ'}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDialog();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[80vh] flex flex-col rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden shrink-0" />
            <div className="flex items-center justify-between mb-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                  {isEn ? 'Linked Expenses' : 'যুক্ত খরচসমূহ'}
                </h3>
                <p className="text-xs text-[#7A8190] dark:text-slate-400 truncate">
                  {viewingLinkedItem.name} · {isEn ? 'Total:' : 'মোট:'}{' '}
                  <strong className="text-[#1F2430] dark:text-[#F1EEF5]">
                    {formatTaka(
                      viewingLinkedItem.actualAmount ?? viewingLinkedItem.estimatedAmount,
                      { lang }
                    )}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={closeDialog}
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
              {(() => {
                const linkedExps = getLinkedExpensesForItem(viewingLinkedItem);
                const linkedDebts = getLinkedDebtTxsForItem(viewingLinkedItem);
                if (linkedExps.length === 0 && linkedDebts.length === 0) {
                  return (
                    <p className="py-6 text-center text-xs text-[#7A8190] dark:text-slate-400">
                      {isEn ? 'No linked expenses found.' : 'কোনো যুক্ত খরচ পাওয়া যায়নি।'}
                    </p>
                  );
                }
                return (
                  <>
                    {linkedExps.map((exp) => {
                      const disp = getTwoLevelCategoryDisplay(
                        exp.category,
                        exp.subCategory,
                        lang,
                        data.customCategories,
                        data.customParentCategories,
                        data.categoryOverrides
                      );
                      const rawNote = resolveDisplayNote(exp, lang, data.customCategories);
                      const title =
                        rawNote &&
                        !isNoteSameAsCategoryName(
                          rawNote,
                          disp.categoryId,
                          disp.subCategoryId,
                          data.customCategories,
                          data.customParentCategories,
                          data.categoryOverrides
                        )
                          ? rawNote
                          : disp.primaryLabel;
                      const catLabel = disp.isGeneral
                        ? disp.categoryLabel
                        : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;
                      const accLabel =
                        exp.paymentSplit && exp.paymentSplit.length > 0
                          ? formatExpensePaymentSplitSummary(exp.paymentSplit, lang)
                          : getAccountLabel(exp.account || 'cash', lang);
                      return (
                        <div key={exp.id} className="py-2.5 flex items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                              {title}
                            </p>
                            <p className="text-xs text-[#7A8190] dark:text-slate-400 truncate">
                              {catLabel} · {formatBengaliDate(exp.date, true, lang)} · {accLabel}
                            </p>
                          </div>
                          <span className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums shrink-0">
                            {formatTaka(exp.amount, { lang })}
                          </span>
                        </div>
                      );
                    })}
                    {linkedDebts.map((tx) => {
                      const info = getCreditExpensePendingInfo(tx, friendMap);
                      const expAmt = getDebtTxExpensePortion(tx);
                      const partyName =
                        friendMap.get(tx.friendId)?.name ||
                        (info.creditKind === 'store_credit'
                          ? isEn
                            ? 'Store'
                            : 'দোকান'
                          : isEn
                            ? 'Lender'
                            : 'ঋণদাতা');
                      const disp = getTwoLevelCategoryDisplay(
                        tx.expenseCategory || 'others',
                        tx.expenseSubCategory,
                        lang,
                        data.customCategories,
                        data.customParentCategories,
                        data.categoryOverrides
                      );
                      const title = tx.note?.trim() || disp.primaryLabel;
                      const catLabel = disp.isGeneral
                        ? disp.categoryLabel
                        : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;
                      const badgeLabel =
                        info.creditKind === 'store_credit'
                          ? isEn
                            ? 'On credit'
                            : 'বাকিতে'
                          : isEn
                            ? 'On loan'
                            : 'ঋণে';
                      const statusLabel =
                        info.status === 'repaid'
                          ? isEn
                            ? 'Fully repaid'
                            : 'সম্পূর্ণ পরিশোধিত'
                          : info.status === 'partial'
                            ? isEn
                              ? `Partly paid ${formatTaka(info.paidExpenseAmount, { lang })}`
                              : `আংশিক পরিশোধ ${formatTaka(info.paidExpenseAmount, { lang })}`
                            : isEn
                              ? 'Unpaid'
                              : 'বাকি';
                      return (
                        <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                                {title}
                              </p>
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                  info.creditKind === 'store_credit'
                                    ? 'bg-[#F5A524]/15 text-[#B45309] dark:text-amber-300'
                                    : 'bg-[#7C5CFC]/15 text-[#6D28D9] dark:text-[#C4B5FD]'
                                }`}
                              >
                                {badgeLabel}
                              </span>
                            </div>
                            <p className="text-xs text-[#7A8190] dark:text-slate-400 truncate">
                              {partyName} · {catLabel} · {formatBengaliDate(tx.date, true, lang)} · {statusLabel}
                            </p>
                          </div>
                          <span className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums shrink-0">
                            {formatTaka(expAmt, { lang })}
                          </span>
                        </div>
                      );
                    })}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Undo / Delete Completed Item Confirmation Modal */}
      {confirmAction && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Confirm Action' : 'নিশ্চিত করুন'}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingRef.current) closeDialog();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl space-y-4 animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-1 sm:hidden" />
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F5A524]/15 text-[#F5A524] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {confirmAction.kind === 'untick'
                    ? isEn
                      ? 'Mark as Unspent?'
                      : 'অপরিশোধিত অবস্থায় ফেরাবেন?'
                    : isEn
                      ? 'Delete Completed Item?'
                      : 'খরচ হওয়া আইটেম মুছবেন?'}
                </h3>
                <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-1">
                  {(() => {
                    const isExistingLinked = isEstimatedLinkedFromExisting(confirmAction.item);
                    const linkedCount =
                      getLinkedExpensesForItem(confirmAction.item).length +
                        getLinkedDebtTxsForItem(confirmAction.item).length ||
                      getEstimatedLinkedExpenseIds(confirmAction.item).length +
                        getEstimatedLinkedDebtIds(confirmAction.item).length ||
                      1;
                    if (confirmAction.kind === 'untick') {
                      if (isExistingLinked) {
                        return isEn
                          ? `This will mark "${confirmAction.item.name}" as pending and unlink the ${linkedCount} recorded expense(s). Your original expenses and account balances will be kept untouched.`
                          : `এতে “${confirmAction.item.name}” অপরিশোধিত অবস্থায় ফিরে যাবে এবং যুক্ত ${formatDigits(linkedCount, lang)}টি খরচের সংযোগ খোলা হবে। আপনার আসল খরচ ও অ্যাকাউন্ট ব্যালেন্স অপরিবর্তিত থাকবে।`;
                      }
                      return isEn
                        ? `This will remove "${confirmAction.item.name}" from Daily Expenses and restore ${formatTaka(confirmAction.item.actualAmount ?? confirmAction.item.estimatedAmount, { lang })} to your account balance.`
                        : `এতে “${confirmAction.item.name}” দৈনিক খরচ থেকে মুছে যাবে এবং অ্যাকাউন্টে ${formatTaka(confirmAction.item.actualAmount ?? confirmAction.item.estimatedAmount, { lang })} ব্যালেন্স ফিরে আসবে।`;
                    }
                    if (isExistingLinked) {
                      return isEn
                        ? `Deleting "${confirmAction.item.name}" will move only this estimated item to Trash. Your ${linkedCount} original linked expense(s) and account balances will be kept untouched.`
                        : `“${confirmAction.item.name}” মুছলে শুধু এই সম্ভাব্য খরচটি ট্র্যাশে যাবে। আপনার যুক্ত ${formatDigits(linkedCount, lang)}টি আসল খরচ ও অ্যাকাউন্ট ব্যালেন্স অক্ষুণ্ণ থাকবে।`;
                    }
                    return isEn
                      ? `Deleting "${confirmAction.item.name}" will move 1 estimated item and 1 linked Daily Expense (${formatTaka(confirmAction.item.actualAmount ?? confirmAction.item.estimatedAmount, { lang })}) to Trash and restore the account balance. Everything can be restored from Trash for 30 days.`
                      : `“${confirmAction.item.name}” মুছলে ১টি সম্ভাব্য খরচ ও ১টি যুক্ত দৈনিক খরচ (${formatTaka(confirmAction.item.actualAmount ?? confirmAction.item.estimatedAmount, { lang })}) ট্র্যাশে যাবে এবং ব্যালেন্স ফিরে আসবে। সবকিছু ট্র্যাশ থেকে ৩০ দিন পর্যন্ত ফেরত আনা যাবে।`;
                  })()}
                </p>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeDialog}
                className="flex-1 min-h-[46px] rounded-[14px] wallet-btn-secondary text-sm font-semibold disabled:opacity-50"
              >
                {isEn ? 'Cancel' : 'বাতিল'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  if (isSubmittingRef.current) return;
                  isSubmittingRef.current = true;
                  setIsSubmitting(true);
                  if (confirmAction.kind === 'untick') {
                    onToggleEstimatedComplete(confirmAction.item.id);
                  } else {
                    onDeleteEstimated(confirmAction.item.id);
                  }
                  isSubmittingRef.current = false;
                  setIsSubmitting(false);
                  closeDialog();
                }}
                className={`flex-1 min-h-[46px] rounded-[14px] text-sm font-bold text-white transition-colors disabled:opacity-60 disabled:pointer-events-none ${
                  confirmAction.kind === 'delete_paid'
                    ? 'bg-[#E8590C] hover:bg-[#D14B05]'
                    : 'bg-[#F5A524] hover:bg-[#D99018]'
                }`}
              >
                {isSubmitting
                  ? isEn
                    ? 'Saving...'
                    : 'সংরক্ষণ হচ্ছে...'
                  : confirmAction.kind === 'untick'
                    ? isEn
                      ? 'Yes, Undo'
                      : 'হ্যাঁ, ফেরান'
                    : isEn
                      ? 'Yes, Delete'
                      : 'হ্যাঁ, মুছুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Edit of Completed Item Modal */}
      {pendingPaidEditConfirm && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Confirm Update' : 'আপডেট নিশ্চিত করুন'}
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingRef.current) closeDialog();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl space-y-4 animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-1 sm:hidden" />
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FDE7F1] dark:bg-[#FF4D94]/15 text-[#E2136E] dark:text-[#FF4D94] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Update Linked Expense?' : 'যুক্ত দৈনিক খরচ আপডেট করবেন?'}
                </h3>
                <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-1">
                  {isEn
                    ? 'Saving these edits will also update the linked Daily Expense entry and recalculate your account balance.'
                    : 'এই পরিবর্তন সেভ করলে “দৈনিক খরচ”-এর যুক্ত হিসাব এবং অ্যাকাউন্ট ব্যালেন্সও আপডেট হবে।'}
                </p>
              </div>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeDialog}
                className="flex-1 min-h-[46px] rounded-[14px] wallet-btn-secondary text-sm font-semibold disabled:opacity-50"
              >
                {isEn ? 'Cancel' : 'বাতিল'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  if (isSubmittingRef.current) return;
                  isSubmittingRef.current = true;
                  setIsSubmitting(true);
                  onSaveEstimated(
                    pendingPaidEditConfirm.itemPayload,
                    pendingPaidEditConfirm.editId,
                    pendingPaidEditConfirm.paidUpdates
                  );
                  isSubmittingRef.current = false;
                  setIsSubmitting(false);
                  closeDialog();
                }}
                className="flex-1 min-h-[46px] rounded-[14px] wallet-btn-primary text-sm font-bold disabled:opacity-60 disabled:pointer-events-none"
              >
                {isSubmitting
                  ? isEn
                    ? 'Saving...'
                    : 'সংরক্ষণ হচ্ছে...'
                  : isEn
                    ? 'Confirm Update'
                    : 'আপডেট নিশ্চিত করুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Estimated Expense Modal */}
      {activeDialog.kind === 'form' && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={
            editingItem
              ? isEn
                ? 'Edit Estimated Expense'
                : 'সম্ভাব্য খরচ সম্পাদনা'
              : isEn
                ? 'Add Estimated Expense'
                : 'নতুন সম্ভাব্য খরচ যোগ'
          }
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDialog();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {editingItem
                  ? isEn
                    ? 'Edit Estimated Expense'
                    : 'সম্ভাব্য খরচ সম্পাদনা'
                  : isEn
                    ? 'New Estimated Expense'
                    : 'নতুন সম্ভাব্য খরচ'}
              </h3>
              <button
                type="button"
                onClick={closeDialog}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Expense Name' : 'খরচের নাম'}
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder={
                    isEn ? 'e.g. Mess Meal, Salon, Rickshaw' : 'যেমন: মেস মিল, সেলুন, রিকশা ভাড়া'
                  }
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFormError('');
                  }}
                  className="w-full min-h-[46px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Estimated Cost (৳)' : 'সম্ভাব্য খরচ (৳)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={isEn ? 'e.g. 500' : 'যেমন: ৫০০'}
                    value={estimatedAmountStr}
                    onChange={(e) => {
                      setEstimatedAmountStr(e.target.value);
                      setFormError('');
                    }}
                    className="w-full min-h-[46px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Month' : 'মাস'}
                  </label>
                  <input
                    type="month"
                    value={itemMonth}
                    onChange={(e) => {
                      setItemMonth(e.target.value);
                      setFormError('');
                    }}
                    className="w-full min-h-[46px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                  />
                </div>
              </div>

              {editingItem?.completed &&
                (isEstimatedLinkedFromExisting(editingItem) ? (
                  <div className="rounded-[14px] bg-[#2B7BE4]/10 dark:bg-[#4D96F2]/15 border border-[#2B7BE4]/25 p-3 space-y-1">
                    <p className="text-xs font-semibold text-[#2B7BE4] dark:text-[#60A5FA]">
                      {isEn
                        ? 'Linked to existing expense(s)'
                        : 'আগেই রেকর্ড করা খরচের সাথে যুক্ত'}
                    </p>
                    <p className="text-[11px] text-[#7A8190] dark:text-slate-300">
                      {isEn
                        ? `Total actual: ${formatTaka(editingItem.actualAmount ?? editingItem.estimatedAmount, { lang })}. To change amounts or dates, edit the linked expenses in Daily Expenses.`
                        : `মোট আসল খরচ: ${formatTaka(editingItem.actualAmount ?? editingItem.estimatedAmount, { lang })}। টাকা বা তারিখ পরিবর্তন করতে দৈনিক খরচ থেকে আসল খরচটি এডিট করুন।`}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-[14px] bg-[#FDE7F1]/60 dark:bg-[#FF4D94]/10 border border-[#E2136E]/25 p-3 space-y-3">
                    <p className="text-xs font-semibold text-[#E2136E] dark:text-[#FF4D94]">
                      {isEn ? 'Actual Payment Details' : 'আসল খরচের তথ্য'}
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                          {isEn ? 'Actual Amount (৳)' : 'আসল খরচ (৳)'}
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editActualStr}
                          onChange={(e) => {
                            setEditActualStr(e.target.value);
                            setFormError('');
                          }}
                          className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                          {isEn ? 'Date' : 'তারিখ'}
                        </label>
                        <input
                          type="date"
                          value={editPaidDate}
                          onChange={(e) => setEditPaidDate(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                        />
                      </div>
                    </div>
                    <AccountSelector<CashOrReserveAccountId>
                      value={editPaidAccount}
                      onChange={(acc) => {
                        if (acc !== 'loan') setEditPaidAccount(acc as CashOrReserveAccountId);
                      }}
                      balances={balances}
                      lang={lang}
                      includeLoan={false}
                      includeReserve={allowPayingFromReserve || editPaidAccount === 'reserve'}
                      label={isEn ? 'Paid Account' : 'অ্যাকাউন্ট'}
                    />
                  </div>
                ))}

              <CategoryPicker
                value={category}
                subCategoryValue={subCategory}
                onChange={setCategory}
                onChangePair={(c, sc) => {
                  setCategory(c);
                  setSubCategory(sc);
                }}
                customCategories={data.customCategories}
                customParentCategories={data.customParentCategories}
                categoryOverrides={data.categoryOverrides}
                hiddenCategoryIds={data.hiddenCategoryIds}
                categoryOrder={data.categoryOrder}
                onCreateCustomCategory={onCreateCustomCategory}
                lang={lang}
                label={isEn ? 'Category' : 'ক্যাটাগরি'}
              />

              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Note (Optional)' : 'নোট (ঐচ্ছিক)'}
                </label>
                <input
                  type="text"
                  placeholder={isEn ? 'e.g. Monthly haircut or snack' : 'যেমন: আনুমানিক বাজেট'}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>

              {formError && (
                <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]">
                  {formError}
                </p>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="flex-1 min-h-[48px] rounded-[14px] wallet-btn-secondary text-sm font-semibold"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  className="flex-[2] min-h-[48px] rounded-[14px] wallet-btn-primary text-sm font-bold"
                >
                  {editingItem
                    ? isEn
                      ? 'Save Changes'
                      : 'পরিবর্তন সেভ করুন'
                    : isEn
                      ? 'Add'
                      : 'যোগ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
