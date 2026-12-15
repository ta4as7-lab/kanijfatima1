import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Link2,
  Pencil,
  Plus,
  Repeat,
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
  UpcomingItem,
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
  getTodayISO,
  parseNumericInput,
} from '../utils/bengali';
import {
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { getCreditExpensePendingInfo } from '../utils/creditRecords';
import { isInDialogCloseCooldown, useDialogBackAndCooldown } from '../utils/dialogBackStack';
import {
  getUpcomingLinkedDebtIds,
  getUpcomingLinkedExpenseIds,
  isUpcomingLinkedFromExisting,
} from '../utils/estimatedLinks';
import { formatExpensePaymentSplitSummary, resolveDisplayNote } from '../utils/systemNotes';
import { AccountSelector } from './AccountSelector';
import { CategoryIcon } from './CategoryIcon';
import { CategoryPicker } from './CategoryPicker';
import { EstimatedUpcomingSection } from './EstimatedUpcomingSection';
import { LinkExistingExpensesPicker } from './LinkExistingExpensesPicker';

type UpcomingPart = 'fixed' | 'estimated';
type UpcomingTabView = 'pending' | 'paid';

type UpcomingDialogState =
  | { kind: 'none' }
  | { kind: 'form'; editingItemId: string | null }
  | { kind: 'pay'; itemId: string }
  | { kind: 'linked_expenses'; itemId: string }
  | { kind: 'confirm_action'; actionKind: 'untick' | 'delete_paid'; itemId: string }
  | {
      kind: 'paid_edit_confirm';
      editId: string;
      itemPayload: Omit<UpcomingItem, 'id' | 'createdAt' | 'completed'>;
      paidUpdates: {
        paidAmount: number;
        paidDate: string;
        paidAccount: CashOrReserveAccountId;
      };
    };

interface UpcomingViewProps {
  data: HisabData;
  onSaveUpcoming: (
    item: Omit<UpcomingItem, 'id' | 'createdAt' | 'completed'>,
    editId?: string,
    paidUpdates?: {
      paidAmount?: number;
      paidDate?: string;
      paidAccount?: CashOrReserveAccountId;
    }
  ) => void;
  onToggleComplete: (
    id: string,
    params?: {
      mode?: 'new' | 'existing';
      account?: CashOrReserveAccountId;
      amount?: number;
      date?: string;
      linkedExpenseIds?: string[];
      linkedDebtTxIds?: string[];
    }
  ) => boolean | void;
  onDeleteUpcoming: (id: string) => void;
  onDeleteRecurringTemplate: (id: string) => void;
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

function calendarDaysDiff(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86400000);
}

export const UpcomingView: React.FC<UpcomingViewProps> = ({
  data,
  onSaveUpcoming,
  onToggleComplete,
  onDeleteUpcoming,
  onDeleteRecurringTemplate,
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
  const today = getTodayISO();

  const [upcomingPart, setUpcomingPart] = useState<UpcomingPart>('fixed');
  const [activeSubTab, setActiveSubTab] = useState<UpcomingTabView>('pending');

  const balances = useMemo(() => computeAccountBalances(data), [data]);

  const [activeDialog, setActiveDialog] = useState<UpcomingDialogState>({ kind: 'none' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Add / Edit form fields
  const [name, setName] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [expectedDate, setExpectedDate] = useState(today);
  const [category, setCategory] = useState<ExpenseCategory>('bills');
  const [subCategory, setSubCategory] = useState<string>('general');
  const [note, setNote] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [editPaidAmountStr, setEditPaidAmountStr] = useState('');
  const [editPaidDate, setEditPaidDate] = useState(today);
  const [editPaidAccount, setEditPaidAccount] = useState<CashOrReserveAccountId>(
    data.settings.lastUsedAccount || 'cash'
  );
  const [error, setError] = useState('');

  // Tick-to-pay form fields
  const [payMode, setPayMode] = useState<'new' | 'existing'>('new');
  const [payAccount, setPayAccount] = useState<CashOrReserveAccountId>(
    data.settings.lastUsedAccount || 'cash'
  );
  const [payAmountStr, setPayAmountStr] = useState('');
  const [payDate, setPayDate] = useState(today);
  const [paySelectedExpenseIds, setPaySelectedExpenseIds] = useState<string[]>([]);
  const [paySelectedDebtTxIds, setPaySelectedDebtTxIds] = useState<string[]>([]);
  const [payError, setPayError] = useState('');

  const resetDialogForms = () => {
    setPayMode('new');
    setPayAmountStr('');
    setPayDate(today);
    setPayAccount(data.settings.lastUsedAccount || 'cash');
    setPaySelectedExpenseIds([]);
    setPaySelectedDebtTxIds([]);
    setPayError('');
    setError('');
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
        ? data.upcoming.find((u) => u.id === activeDialog.editingItemId) || null
        : null,
    [activeDialog, data.upcoming]
  );

  const payingItem = useMemo(
    () =>
      activeDialog.kind === 'pay'
        ? data.upcoming.find((u) => u.id === activeDialog.itemId) || null
        : null,
    [activeDialog, data.upcoming]
  );

  const viewingLinkedItem = useMemo(
    () =>
      activeDialog.kind === 'linked_expenses'
        ? data.upcoming.find((u) => u.id === activeDialog.itemId) || null
        : null,
    [activeDialog, data.upcoming]
  );

  const confirmAction = useMemo(() => {
    if (activeDialog.kind !== 'confirm_action') return null;
    const item = data.upcoming.find((u) => u.id === activeDialog.itemId);
    if (!item) return null;
    return { kind: activeDialog.actionKind, item };
  }, [activeDialog, data.upcoming]);

  const friendMap = useMemo(() => {
    const map = new Map<string, Friend>();
    for (const f of data.friends) map.set(f.id, f);
    return map;
  }, [data.friends]);

  const getLinkedExpensesForItem = useMemo(() => {
    return (item: UpcomingItem): ExpenseEntry[] => {
      const idsSet = new Set(getUpcomingLinkedExpenseIds(item));
      return data.expenses
        .filter(
          (exp) =>
            exp.account !== 'loan' &&
            (exp.account as string) !== 'credit' &&
            (exp.linkedUpcomingId === item.id || idsSet.has(exp.id))
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    };
  }, [data.expenses]);

  const getLinkedDebtTxsForItem = useMemo(() => {
    return (item: UpcomingItem): DebtTransaction[] => {
      const idsSet = new Set(getUpcomingLinkedDebtIds(item));
      return data.debtTransactions
        .filter(
          (tx) =>
            tx.isLoanExpense &&
            (tx.linkedUpcomingId === item.id || idsSet.has(tx.id))
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    };
  }, [data.debtTransactions]);

  const pendingPaidEditConfirm =
    activeDialog.kind === 'paid_edit_confirm' ? activeDialog : null;

  const allPendingItems = useMemo(() => {
    return data.upcoming
      .filter((u) => !u.completed)
      .sort((a, b) => a.expectedDate.localeCompare(b.expectedDate) || a.createdAt - b.createdAt);
  }, [data.upcoming]);

  const pendingThisMonthItems = useMemo(
    () => allPendingItems.filter((u) => u.monthKey <= currentMonth),
    [allPendingItems, currentMonth]
  );

  const pendingLaterItems = useMemo(
    () => allPendingItems.filter((u) => u.monthKey > currentMonth),
    [allPendingItems, currentMonth]
  );

  const pendingGroupedByMonth = useMemo(() => {
    const groupsMap = new Map<
      string,
      { monthKey: string; isLater: boolean; subtotal: number; items: UpcomingItem[] }
    >();
    for (const item of allPendingItems) {
      const mk = item.monthKey || getMonthKeyFromDate(item.expectedDate);
      const existing = groupsMap.get(mk);
      if (existing) {
        existing.items.push(item);
        existing.subtotal = Math.round((existing.subtotal + item.amount) * 100) / 100;
      } else {
        groupsMap.set(mk, {
          monthKey: mk,
          isLater: mk > currentMonth,
          subtotal: Math.round(item.amount * 100) / 100,
          items: [item],
        });
      }
    }
    return Array.from(groupsMap.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [allPendingItems, currentMonth]);

  const paidItems = useMemo(() => {
    return data.upcoming
      .filter((u) => u.completed)
      .sort(
        (a, b) =>
          (b.paidDate || b.expectedDate).localeCompare(a.paidDate || a.expectedDate) ||
          b.createdAt - a.createdAt
      );
  }, [data.upcoming]);

  const paidGroupedByMonth = useMemo(() => {
    const groupsMap = new Map<
      string,
      { monthKey: string; subtotal: number; items: UpcomingItem[] }
    >();
    for (const item of paidItems) {
      const mk = item.paidDate ? getMonthKeyFromDate(item.paidDate) : item.monthKey;
      const amt = item.paidAmount ?? item.amount;
      const existing = groupsMap.get(mk);
      if (existing) {
        existing.items.push(item);
        existing.subtotal = Math.round((existing.subtotal + amt) * 100) / 100;
      } else {
        groupsMap.set(mk, {
          monthKey: mk,
          subtotal: Math.round(amt * 100) / 100,
          items: [item],
        });
      }
    }
    return Array.from(groupsMap.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [paidItems]);

  const pendingThisMonthTotal = useMemo(
    () => Math.round(pendingThisMonthItems.reduce((sum, u) => sum + u.amount, 0) * 100) / 100,
    [pendingThisMonthItems]
  );

  const pendingLaterTotal = useMemo(
    () => Math.round(pendingLaterItems.reduce((sum, u) => sum + u.amount, 0) * 100) / 100,
    [pendingLaterItems]
  );

  const paidThisMonthTotal = useMemo(
    () =>
      Math.round(
        paidItems
          .filter(
            (u) => (u.paidDate ? getMonthKeyFromDate(u.paidDate) : u.monthKey) === currentMonth
          )
          .reduce((sum, u) => sum + (u.paidAmount ?? u.amount), 0) * 100
      ) / 100,
    [paidItems, currentMonth]
  );

  const currentAccountSummary = useMemo(() => {
    const availableBalance = balances.bkash + balances.bank + balances.cash;
    return {
      availableBalance,
      afterUpcoming: availableBalance - pendingThisMonthTotal,
    };
  }, [balances, pendingThisMonthTotal]);

  const openAddModal = () => {
    if (isInDialogCloseCooldown()) return;
    setName('');
    setAmountStr('');
    setExpectedDate(today);
    setCategory('bills');
    setSubCategory('general');
    setNote('');
    setIsRecurring(false);
    setError('');
    setActiveDialog({ kind: 'form', editingItemId: null });
  };

  const openEditModal = (item: UpcomingItem) => {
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
    setAmountStr(String(item.amount));
    setExpectedDate(item.expectedDate);
    setCategory(resolved.category);
    setSubCategory(resolved.subCategory);
    setNote(cleanedNote);
    setIsRecurring(item.isMonthlyRecurring);
    setEditPaidAmountStr(String(item.paidAmount ?? item.amount));
    setEditPaidDate(item.paidDate || item.expectedDate);
    setEditPaidAccount(
      item.paidAccount && item.paidAccount !== 'loan'
        ? item.paidAccount
        : data.settings.lastUsedAccount || 'cash'
    );
    setError('');
    setActiveDialog({ kind: 'form', editingItemId: item.id });
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(
        isEn
          ? 'Enter expense name (e.g. Mess Bill or WiFi Bill)'
          : 'খরচের নাম লিখুন (যেমন: মেস বিল বা ইন্টারনেট বিল)'
      );
      return;
    }
    const num = parseNumericInput(amountStr);
    if (!Number.isFinite(num) || num <= 0) {
      setError(isEn ? 'Enter a valid positive amount' : 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন');
      return;
    }
    if (!expectedDate) {
      setError(isEn ? 'Select an expected date' : 'সম্ভাব্য তারিখ দিন');
      return;
    }

    const resolvedPair = resolveTwoLevelCategory(
      category,
      subCategory,
      data.customCategories,
      data.customParentCategories
    );
    const itemMonth = getMonthKeyFromDate(expectedDate);
    const payload: Omit<UpcomingItem, 'id' | 'createdAt' | 'completed'> = {
      name: name.trim(),
      amount: Math.round(num * 100) / 100,
      expectedDate,
      category: resolvedPair.category,
      subCategory: resolvedPair.subCategory,
      note: note.trim(),
      isMonthlyRecurring: isRecurring,
      monthKey: itemMonth,
    };

    if (editingItem && editingItem.completed && !isUpcomingLinkedFromExisting(editingItem)) {
      const paidAmt = parseNumericInput(editPaidAmountStr);
      if (!Number.isFinite(paidAmt) || paidAmt <= 0) {
        setError(
          isEn ? 'Enter a valid paid amount' : 'সঠিক পরিশোধিত টাকার পরিমাণ লিখুন'
        );
        return;
      }
      if (!editPaidDate) {
        setError(isEn ? 'Select the paid date' : 'পরিশোধের তারিখ দিন');
        return;
      }
      setActiveDialog({
        kind: 'paid_edit_confirm',
        editId: editingItem.id,
        itemPayload: payload,
        paidUpdates: {
          paidAmount: Math.round(paidAmt * 100) / 100,
          paidDate: editPaidDate,
          paidAccount: editPaidAccount,
        },
      });
      return;
    }

    onSaveUpcoming(payload, editingItem?.id);
    closeDialog();
  };

  const handleTickItem = (item: UpcomingItem) => {
    if (isInDialogCloseCooldown()) return;
    if (item.completed) {
      setActiveDialog({ kind: 'confirm_action', actionKind: 'untick', itemId: item.id });
    } else {
      setPayMode('new');
      setPayAccount(data.settings.lastUsedAccount || 'cash');
      setPayAmountStr(String(item.amount));
      setPayDate(today);
      setPaySelectedExpenseIds([]);
      setPaySelectedDebtTxIds([]);
      setPayError('');
      setActiveDialog({ kind: 'pay', itemId: item.id });
    }
  };

  const handleRequestDelete = (item: UpcomingItem) => {
    if (isInDialogCloseCooldown()) return;
    if (item.completed) {
      setActiveDialog({ kind: 'confirm_action', actionKind: 'delete_paid', itemId: item.id });
    } else {
      onDeleteUpcoming(item.id);
    }
  };

  const selectedPayExistingCount =
    paySelectedExpenseIds.length + paySelectedDebtTxIds.length;
  const parsedPayAmount = payAmountStr.trim() === '' ? 0 : parseNumericInput(payAmountStr);
  const payExceedsBalance =
    payMode === 'new' &&
    Number.isFinite(parsedPayAmount) &&
    parsedPayAmount > 0 &&
    parsedPayAmount > balances[payAccount];

  const confirmPayUpcoming = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingItem || isSubmittingRef.current) return;

    if (payMode === 'existing') {
      if (selectedPayExistingCount === 0) {
        setPayError(
          isEn ? 'Select at least one expense to link' : 'কমপক্ষে একটি খরচ নির্বাচন করুন'
        );
        return;
      }
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setPayError('');

      const ok = onToggleComplete(payingItem.id, {
        mode: 'existing',
        linkedExpenseIds: paySelectedExpenseIds,
        linkedDebtTxIds: paySelectedDebtTxIds,
      });

      if (ok === false) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setPayError(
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

    if (!Number.isFinite(parsedPayAmount) || parsedPayAmount <= 0) {
      setPayError(isEn ? 'Enter a valid positive amount' : 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন');
      return;
    }
    if (!payDate) {
      setPayError(isEn ? 'Select the payment date' : 'পরিশোধের তারিখ দিন');
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setPayError('');

    const ok = onToggleComplete(payingItem.id, {
      mode: 'new',
      account: payAccount,
      amount: Math.round(parsedPayAmount * 100) / 100,
      date: payDate,
    });

    if (ok === false) {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setPayError(isEn ? 'Failed to save payment. Please try again.' : 'সংরক্ষণ করা যায়নি, আবার চেষ্টা করুন।');
      return;
    }

    isSubmittingRef.current = false;
    setIsSubmitting(false);
    resetDialogForms();
    setActiveDialog({ kind: 'none' });
  };

  const getDueStatus = (expected: string) => {
    const diff = calendarDaysDiff(today, expected);
    if (diff < 0) {
      return {
        tone: 'overdue' as const,
        badge: isEn
          ? `Overdue (${Math.abs(diff)}d)`
          : `বকেয়া (${formatDigits(Math.abs(diff), lang)} দিন)`,
      };
    }
    if (diff <= 3) {
      const label =
        diff === 0
          ? isEn
            ? 'Due today'
            : 'আজ শেষ তারিখ'
          : diff === 1
            ? isEn
              ? 'Due tomorrow'
              : 'আগামীকাল'
            : isEn
              ? `In ${diff} days`
              : `${formatDigits(diff, lang)} দিন বাকি`;
      return { tone: 'soon' as const, badge: label };
    }
    return { tone: 'normal' as const, badge: '' };
  };

  return (
    <div className="space-y-4">
      {/* Top Two-Part Switcher: নির্ধারিত খরচ | সম্ভাব্য খরচ */}
      <div
        role="tablist"
        aria-label={isEn ? 'Upcoming expense modes' : 'আপকামিং খরচের ধরন'}
        className="segmented-track"
      >
        <button
          type="button"
          role="tab"
          aria-selected={upcomingPart === 'fixed'}
          onClick={() => setUpcomingPart('fixed')}
          className={`segmented-btn ${
            upcomingPart === 'fixed'
              ? 'segmented-btn-active-pink'
              : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white'
          }`}
        >
          {isEn ? 'Fixed Bills' : 'নির্ধারিত খরচ'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={upcomingPart === 'estimated'}
          onClick={() => setUpcomingPart('estimated')}
          className={`segmented-btn ${
            upcomingPart === 'estimated'
              ? 'segmented-btn-active-pink'
              : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white'
          }`}
        >
          {isEn ? 'Estimated Plan' : 'সম্ভাব্য খরচ'}
        </button>
      </div>

      {upcomingPart === 'estimated' ? (
        <EstimatedUpcomingSection
          data={data}
          onSaveEstimated={onSaveEstimated}
          onToggleEstimatedComplete={onToggleEstimatedComplete}
          onDeleteEstimated={onDeleteEstimated}
          onMoveEstimatedToNextMonth={onMoveEstimatedToNextMonth}
          onCopyEstimatedFromMonth={onCopyEstimatedFromMonth}
          onCreateCustomCategory={onCreateCustomCategory}
          onOpenReportImage={onOpenReportImage}
          onOpenReportPdf={onOpenReportPdf}
        />
      ) : (
        <>
      {/* Month Card + Add Upcoming CTA */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="wallet-card px-3.5 py-2.5 flex-1 min-w-0">
          <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] truncate">
            {formatBengaliMonthYear(currentMonth, lang)}
          </p>
          <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4] truncate">
            {isEn ? 'Upcoming Expenses' : 'আপকামিং খরচ'}
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[48px] px-4 rounded-[16px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs sm:text-sm font-bold text-white shadow-[0_6px_18px_rgba(226,19,110,0.26)] active:scale-[0.98] flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{isEn ? 'Add Upcoming' : 'নতুন আপকামিং'}</span>
        </button>
      </div>

      {/* Amber-Tinted Summary Card */}
      <section className="rounded-[24px] bg-gradient-to-br from-[#FEF6E9] via-white to-[#FFF4F9] dark:from-[#2B1F16] dark:via-[#211421] dark:to-[#241522] border border-[#F5A524]/30 p-4 sm:p-5 space-y-3 shadow-[0_6px_20px_rgba(226,19,110,0.06)]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#B45309] dark:text-amber-300">
              {isEn ? 'Total Pending Upcoming Expenses' : 'মোট বাকি আপকামিং খরচ'}
            </p>
            <p className="mt-0.5 text-2xl sm:text-3xl font-extrabold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
              {formatTaka(pendingThisMonthTotal, { lang })}
            </p>
            {pendingLaterTotal > 0 && (
              <p className="mt-0.5 text-[11px] text-[#7A8190] dark:text-[#A496A4] tabular-nums">
                {isEn
                  ? `Coming in future months: ${formatTaka(pendingLaterTotal, { lang })} (not counted above)`
                  : `পরে আসছে (ভবিষ্যৎ মাস): ${formatTaka(pendingLaterTotal, { lang })} (এই মাসে ধরা হয়নি)`}
              </p>
            )}
          </div>
          {paidThisMonthTotal > 0 && (
            <div className="text-right">
              <p className="text-[11px] text-[#7A8190] dark:text-[#A496A4]">
                {isEn ? 'Paid this month' : 'এই মাসে পরিশোধিত'}
              </p>
              <p className="text-sm font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                {formatTaka(paidThisMonthTotal, { lang })}
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#F5A524]/20 text-xs">
          <div>
            <p className="text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'Available Balance' : 'মোট ব্যালেন্স'}
            </p>
            <p className="mt-0.5 text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
              {formatTaka(currentAccountSummary.availableBalance, { lang })}
            </p>
          </div>
          <div>
            <p className="text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'After Upcoming' : 'বাকি শোধের পর থাকবে'}
            </p>
            <p
              className={`mt-0.5 text-sm font-bold tabular-nums ${
                currentAccountSummary.afterUpcoming < 0
                  ? 'text-[#E8590C] dark:text-[#FB923C]'
                  : 'text-[#1FA971] dark:text-[#34D399]'
              }`}
            >
              {formatTaka(currentAccountSummary.afterUpcoming, { lang })}
            </p>
          </div>
        </div>
      </section>

      {/* Two Views Switcher: বাকি | পরিশোধিত (44px Segmented Track) */}
      <div
        role="tablist"
        aria-label={isEn ? 'Upcoming status tabs' : 'আপকামিং খরচের অবস্থা'}
        className="segmented-track"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'pending'}
          onClick={() => setActiveSubTab('pending')}
          className={`segmented-btn ${
            activeSubTab === 'pending'
              ? 'segmented-btn-active-white'
              : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white'
          }`}
        >
          {isEn
            ? `Pending (${allPendingItems.length})`
            : `বাকি (${formatDigits(allPendingItems.length, lang)})`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'paid'}
          onClick={() => setActiveSubTab('paid')}
          className={`segmented-btn ${
            activeSubTab === 'paid'
              ? 'segmented-btn-active-white text-[#E2136E] dark:text-[#FF4D94]'
              : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white'
          }`}
        >
          {isEn
            ? `Paid (${paidItems.length})`
            : `পরিশোধিত (${formatDigits(paidItems.length, lang)})`}
        </button>
      </div>

      {/* Pending List View (বাকি) - Grouped by Month */}
      {activeSubTab === 'pending' && (
        <div className="space-y-3">
          {pendingGroupedByMonth.length === 0 ? (
            <section className="wallet-card p-8 text-center space-y-3">
              <svg className="w-12 h-12 mx-auto text-[#E2136E]/35" viewBox="0 0 48 48" fill="none" aria-hidden="true">
                <rect x="7" y="10" width="34" height="30" rx="7" stroke="currentColor" strokeWidth="2.5" strokeDasharray="4 3" />
                <path d="M16 6v6M32 6v6M12 20h24" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'No pending upcoming expenses' : 'কোনো বাকি আপকামিং খরচ নেই'}
              </p>
              <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
                {isEn
                  ? 'Add bills, fees, or future expenses for this month or any future month.'
                  : 'চলতি মাস বা ভবিষ্যতের যেকোনো মাসের সম্ভাব্য খরচ আগে থেকেই লিখে রাখুন।'}
              </p>
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[40px] px-4 rounded-[14px] border border-[#E2136E]/35 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#FDE7F1]/60"
              >
                + {isEn ? 'Add Upcoming' : 'নতুন আপকামিং'}
              </button>
            </section>
          ) : (
            pendingGroupedByMonth.map((group) => (
              <section
                key={group.monthKey}
                className="wallet-card p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[rgba(226,19,110,0.08)] dark:border-[rgba(255,77,148,0.12)]">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] truncate">
                      {formatBengaliMonthYear(group.monthKey, lang)}
                    </h2>
                    {group.isLater && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#F3EBF0] dark:bg-[#2A1A29] text-[11px] font-semibold text-[#7A8190] dark:text-[#A496A4] whitespace-nowrap">
                        {isEn ? 'Coming later' : 'পরে আসছে'}
                      </span>
                    )}
                  </div>
                  <span className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums shrink-0">
                    {formatTaka(group.subtotal, { lang })}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {group.items.map((item) => {
                    const status = getDueStatus(item.expectedDate);
                    const disp = getTwoLevelCategoryDisplay(
                      item.category,
                      item.subCategory,
                      lang,
                      data.customCategories,
                      data.customParentCategories,
                      data.categoryOverrides
                    );
                    const catDisplayLabel = disp.isGeneral
                      ? disp.categoryLabel
                      : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;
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
                    const rowToneClass =
                      status.tone === 'overdue'
                        ? 'border-[#E8590C]/40 bg-[#E8590C]/5 dark:bg-[#E8590C]/10'
                        : status.tone === 'soon'
                          ? 'border-[#F5A524]/40 bg-[#F5A524]/5 dark:bg-[#F5A524]/10'
                          : 'border-[rgba(226,19,110,0.10)] dark:border-[rgba(255,77,148,0.14)] bg-[#FFF4F9]/45 dark:bg-[#150B14]/45';

                    return (
                      <div
                        key={item.id}
                        className={`rounded-[16px] border p-3.5 space-y-2.5 ${rowToneClass}`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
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
                              <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4] line-clamp-2 leading-snug">
                                {item.name}
                              </p>
                              <p className="text-xs text-[#7A8190] dark:text-[#A496A4] mt-1">
                                {catDisplayLabel} ·{' '}
                                <span
                                  className={
                                    status.tone === 'overdue'
                                      ? 'text-[#E8590C] dark:text-[#FB923C] font-semibold'
                                      : status.tone === 'soon'
                                        ? 'text-[#F5A524] dark:text-amber-400 font-semibold'
                                        : ''
                                  }
                                >
                                  {formatBengaliDate(item.expectedDate, true, lang)}
                                </span>
                                {item.isMonthlyRecurring &&
                                  (isEn ? ' · Repeat monthly' : ' · প্রতি মাসে')}
                              </p>
                              {status.badge && (
                                <span
                                  className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                                    status.tone === 'overdue'
                                      ? 'bg-[#E8590C]/12 text-[#E8590C] dark:text-[#FB923C]'
                                      : 'bg-[#F5A524]/15 text-[#B45309] dark:text-amber-300'
                                  }`}
                                >
                                  {status.badge}
                                </span>
                              )}
                              {cleanNote && (
                                <p className="text-xs text-[#7A8190] dark:text-[#A496A4] mt-0.5 line-clamp-2">
                                  {cleanNote}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="block text-base font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
                              {formatTaka(item.amount, { lang })}
                            </span>
                            <div className="flex items-center justify-end gap-0.5 mt-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(item);
                                }}
                                aria-label={isEn ? 'Edit upcoming expense' : 'সম্পাদনা'}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E2136E] dark:hover:text-[#FF4D94]"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRequestDelete(item);
                                }}
                                aria-label={isEn ? 'Delete upcoming expense' : 'মুছুন'}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E8590C] dark:hover:text-[#FB923C]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="flex justify-end pt-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTickItem(item);
                            }}
                            className="min-h-[38px] px-4 rounded-[12px] border border-[#E2136E]/25 bg-white dark:bg-[#211421] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#FDE7F1]/60 flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Mark Paid' : 'পরিশোধ করুন'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* Paid List View (পরিশোধিত) */}
      {activeSubTab === 'paid' && (
        <div className="space-y-3">
          {paidGroupedByMonth.length === 0 ? (
            <section className="wallet-card p-8 text-center space-y-2.5">
              <svg className="w-11 h-11 mx-auto text-[#E2136E]/35" viewBox="0 0 48 48" fill="none" aria-hidden="true">
                <circle cx="24" cy="24" r="16" stroke="currentColor" strokeWidth="2.5" strokeDasharray="4 3" />
                <path d="M17 24l5 5 10-10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <p className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn
                  ? 'No paid upcoming expenses yet'
                  : 'এখনো কোনো আপকামিং খরচ পরিশোধিত হয়নি'}
              </p>
              <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
                {isEn
                  ? 'Paid bills appear here with full payment details.'
                  : 'পরিশোধ করা বিলগুলো এখানে তালিকাভুক্ত থাকবে।'}
              </p>
            </section>
          ) : (
            paidGroupedByMonth.map((group) => (
              <section
                key={group.monthKey}
                className="wallet-card p-4 space-y-2"
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-[rgba(226,19,110,0.08)] dark:border-[rgba(255,77,148,0.12)]">
                  <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                    {formatBengaliMonthYear(group.monthKey, lang)}
                  </h2>
                  <span className="text-sm font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                    {formatTaka(group.subtotal, { lang })}
                  </span>
                </div>
                <div className="divide-y divide-[rgba(226,19,110,0.08)] dark:divide-[rgba(255,77,148,0.12)]">
                  {group.items.map((item) => {
                    const actualPaidAmt = item.paidAmount ?? item.amount;
                    const effectivePaidDate = item.paidDate || item.expectedDate;
                    const disp = getTwoLevelCategoryDisplay(
                      item.category,
                      item.subCategory,
                      lang,
                      data.customCategories,
                      data.customParentCategories,
                      data.categoryOverrides
                    );
                    const catDisplayLabel = disp.isGeneral
                      ? disp.categoryLabel
                      : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;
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
                        className="py-3 flex items-start justify-between gap-2.5"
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
                            className="min-h-[40px] min-w-[40px] -ml-1 flex items-center justify-center rounded-xl shrink-0"
                          >
                            <span className="w-6 h-6 rounded-lg bg-[#E2136E] dark:bg-[#FF4D94] text-white flex items-center justify-center">
                              <Check className="w-4 h-4" />
                            </span>
                          </button>
                          <CategoryIcon
                            categoryId={disp.categoryId}
                            subCategoryId={disp.subCategoryId}
                            customCategories={data.customCategories}
                            customParentCategories={data.customParentCategories}
                            categoryOverrides={data.categoryOverrides}
                            tile
                            tileSize="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-[#7A8190] dark:text-[#A496A4] line-through line-clamp-2">
                              {item.name}
                            </p>
                            <p className="text-xs text-[#7A8190] dark:text-[#A496A4] mt-0.5">
                              {catDisplayLabel} ·{' '}
                              {isEn ? 'Paid: ' : 'পরিশোধ: '}
                              {formatBengaliDate(effectivePaidDate, true, lang)}
                              {item.paidAccount
                                ? ` · ${getAccountLabel(item.paidAccount, lang)}`
                                : ''}
                            </p>
                            {cleanNote && (
                              <p className="text-xs text-[#7A8190] dark:text-slate-500 truncate">
                                {cleanNote}
                              </p>
                            )}
                            {isUpcomingLinkedFromExisting(item) && (() => {
                              const linkedCount =
                                getLinkedExpensesForItem(item).length +
                                  getLinkedDebtTxsForItem(item).length ||
                                getUpcomingLinkedExpenseIds(item).length +
                                  getUpcomingLinkedDebtIds(item).length ||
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
                          <div className="text-right mr-1">
                            <span className="block text-sm font-semibold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
                              {formatTaka(actualPaidAmt, { lang })}
                            </span>
                            {actualPaidAmt !== item.amount && (
                              <span className="block text-[10px] text-[#7A8190] line-through tabular-nums">
                                {formatTaka(item.amount, { lang })}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(item);
                            }}
                            aria-label={isEn ? 'Edit paid upcoming expense' : 'সম্পাদনা'}
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E2136E] dark:hover:text-[#FF4D94]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRequestDelete(item);
                            }}
                            aria-label={isEn ? 'Delete paid upcoming expense' : 'মুছুন'}
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E8590C]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* Monthly Recurring Templates */}
      {data.recurringTemplates.length > 0 && (
        <section className="wallet-card p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Repeat className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
            <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Monthly Recurring Bills' : 'মাসিক নিয়মিত খরচ (প্রতি মাসে যুক্ত হবে)'}
            </h2>
          </div>
          <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
            {data.recurringTemplates.map((tpl) => {
              const tplDisp = getTwoLevelCategoryDisplay(
                tpl.category,
                tpl.subCategory,
                lang,
                data.customCategories,
                data.customParentCategories,
                data.categoryOverrides
              );
              return (
              <div key={tpl.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                    {tpl.name}
                  </p>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {tplDisp.isGeneral ? tplDisp.categoryLabel : `${tplDisp.categoryLabel} › ${tplDisp.subCategoryLabel}`} ·{' '}
                    {isEn ? 'Auto-created every month' : 'প্রতি মাসে স্বয়ংক্রিয়ভাবে তৈরি হয়'}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                    {formatTaka(tpl.amount, { lang })}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteRecurringTemplate(tpl.id)}
                    aria-label={isEn ? 'Stop recurring' : 'মাসিক পুনরাবৃত্তি বন্ধ করুন'}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7A8190] hover:text-[#E8590C]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Pay From Account Modal (when ticking an upcoming item) */}
      {payingItem && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Confirm Payment' : 'পরিশোধ নিশ্চিত করুন'}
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
                  {isEn ? 'Which account to pay from?' : 'কোন অ্যাকাউন্ট থেকে পরিশোধ করবেন?'}
                </h3>
                <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-0.5">
                  {payingItem.name} ·{' '}
                  {(() => {
                    const d = getTwoLevelCategoryDisplay(
                      payingItem.category,
                      payingItem.subCategory,
                      lang,
                      data.customCategories,
                      data.customParentCategories,
                      data.categoryOverrides
                    );
                    return d.isGeneral ? d.categoryLabel : `${d.categoryLabel} › ${d.subCategoryLabel}`;
                  })()}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeDialog}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#FDE7F1]/70 hover:text-[#E2136E] dark:hover:bg-[#FF4D94]/15 dark:hover:text-[#FF4D94] disabled:opacity-50"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={confirmPayUpcoming} className="space-y-3.5">
              {/* Two-option mode switch */}
              <div
                role="tablist"
                aria-label={isEn ? 'Expense recording mode' : 'খরচ যুক্ত করার ধরন'}
                className="segmented-track"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={payMode === 'new'}
                  onClick={() => {
                    setPayMode('new');
                    setPayError('');
                  }}
                  className={`segmented-btn text-xs ${
                    payMode === 'new'
                      ? 'segmented-btn-active-pink'
                      : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Record new expense' : 'নতুন খরচ রেকর্ড করুন'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={payMode === 'existing'}
                  onClick={() => {
                    setPayMode('existing');
                    setPayError('');
                  }}
                  className={`segmented-btn text-xs ${
                    payMode === 'existing'
                      ? 'segmented-btn-active-pink'
                      : 'text-[#7A8190] dark:text-[#A496A4] hover:text-[#1F2430] dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Already recorded' : 'আগেই রেকর্ড করা আছে'}
                </button>
              </div>

              {payMode === 'new' ? (
                <>
                  <AccountSelector<CashOrReserveAccountId>
                    value={payAccount}
                    onChange={(acc) => {
                      if (acc !== 'loan') setPayAccount(acc as CashOrReserveAccountId);
                      setPayError('');
                    }}
                    balances={balances}
                    lang={lang}
                    includeLoan={false}
                    includeReserve={allowPayingFromReserve}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                        {isEn ? 'Actual Amount (৳)' : 'প্রকৃত খরচ (৳)'}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={payAmountStr}
                        onChange={(e) => {
                          setPayAmountStr(e.target.value);
                          setPayError('');
                        }}
                        className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                        {isEn ? 'Payment Date' : 'পরিশোধের তারিখ'}
                      </label>
                      <input
                        type="date"
                        value={payDate}
                        onChange={(e) => {
                          setPayDate(e.target.value);
                          setPayError('');
                        }}
                        className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                      />
                    </div>
                  </div>

                  {payExceedsBalance && (
                    <div className="rounded-[14px] bg-[#F5A524]/12 border border-[#F5A524]/30 px-3 py-2 flex items-start gap-2 text-xs text-[#1F2430] dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-[#F5A524] dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        {isEn
                          ? `Warning: ${getAccountLabel(payAccount, lang)} only has ${formatTaka(balances[payAccount], { lang })}.`
                          : `সতর্কতা: ${getAccountLabel(payAccount, lang)} অ্যাকাউন্টে আছে ${formatTaka(balances[payAccount], { lang })}।`}
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <LinkExistingExpensesPicker
                  data={data}
                  targetKind="upcoming"
                  targetId={payingItem.id}
                  targetName={payingItem.name}
                  targetNote={payingItem.note}
                  targetCategory={payingItem.category}
                  targetSubCategory={payingItem.subCategory}
                  targetAmount={payingItem.amount}
                  targetMonthKey={payingItem.monthKey || getMonthKeyFromDate(payingItem.expectedDate)}
                  selectedExpenseIds={paySelectedExpenseIds}
                  selectedDebtTxIds={paySelectedDebtTxIds}
                  onChangeSelectedExpenseIds={(ids) => {
                    setPayError('');
                    setPaySelectedExpenseIds(ids);
                  }}
                  onChangeSelectedDebtTxIds={(ids) => {
                    setPayError('');
                    setPaySelectedDebtTxIds(ids);
                  }}
                />
              )}

              {payError && (
                <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]">{payError}</p>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeDialog}
                  className="flex-1 wallet-btn-secondary disabled:opacity-50"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    (payMode === 'existing' && selectedPayExistingCount === 0)
                  }
                  className="flex-[2] wallet-btn-primary disabled:opacity-60 disabled:pointer-events-none"
                >
                  {isSubmitting
                    ? isEn
                      ? 'Saving...'
                      : 'সংরক্ষণ হচ্ছে...'
                    : payMode === 'existing'
                      ? isEn
                        ? 'Link Selected Expenses'
                        : 'নির্বাচিত খরচ যুক্ত করুন'
                      : isEn
                        ? 'Confirm & Pay'
                        : 'পরিশোধ নিশ্চিত করুন'}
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
                      viewingLinkedItem.paidAmount ?? viewingLinkedItem.amount,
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

      {/* Undo / Delete Paid Item Confirmation Modal */}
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
              <div className="w-10 h-10 rounded-xl bg-[#F5A524]/15 text-[#F5A524] dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {confirmAction.kind === 'untick'
                    ? isEn
                      ? 'Mark as Unpaid?'
                      : 'অপরিশোধিত অবস্থায় ফেরাবেন?'
                    : isEn
                      ? 'Delete Paid Item?'
                      : 'পরিশোধিত আইটেম মুছবেন?'}
                </h3>
                <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-1">
                  {(() => {
                    const isExistingLinked = isUpcomingLinkedFromExisting(confirmAction.item);
                    const linkedCount =
                      getLinkedExpensesForItem(confirmAction.item).length +
                        getLinkedDebtTxsForItem(confirmAction.item).length ||
                      getUpcomingLinkedExpenseIds(confirmAction.item).length +
                        getUpcomingLinkedDebtIds(confirmAction.item).length ||
                      1;
                    if (confirmAction.kind === 'untick') {
                      if (isExistingLinked) {
                        return isEn
                          ? `This will mark "${confirmAction.item.name}" as unpaid and unlink the ${linkedCount} recorded expense(s). Your original expenses and account balances will be kept untouched.`
                          : `এতে “${confirmAction.item.name}” অপরিশোধিত অবস্থায় ফিরে যাবে এবং যুক্ত ${formatDigits(linkedCount, lang)}টি খরচের সংযোগ খোলা হবে। আপনার আসল খরচগুলো থেকে যাবে ও ব্যালেন্স অপরিবর্তিত থাকবে।`;
                      }
                      return isEn
                        ? `This will remove "${confirmAction.item.name}" from Daily Expenses and restore ${formatTaka(confirmAction.item.paidAmount ?? confirmAction.item.amount, { lang })} to your account balance.`
                        : `এতে “${confirmAction.item.name}” দৈনিক খরচ থেকে মুছে যাবে এবং অ্যাকাউন্টে ${formatTaka(confirmAction.item.paidAmount ?? confirmAction.item.amount, { lang })} ব্যালেন্স ফিরে আসবে।`;
                    }
                    if (isExistingLinked) {
                      return isEn
                        ? `Deleting "${confirmAction.item.name}" will move only this fixed bill to Trash. Your ${linkedCount} original linked expense(s) and account balances will be kept untouched.`
                        : `“${confirmAction.item.name}” মুছলে শুধু এই ফিক্সড বিলটি ট্র্যাশে যাবে। আপনার যুক্ত ${formatDigits(linkedCount, lang)}টি আসল খরচ থেকে যাবে ও অ্যাকাউন্ট ব্যালেন্স অক্ষুণ্ণ থাকবে।`;
                    }
                    return isEn
                      ? `Deleting "${confirmAction.item.name}" will move 1 upcoming item and 1 linked Daily Expense (${formatTaka(confirmAction.item.paidAmount ?? confirmAction.item.amount, { lang })}) to Trash and restore the account balance. Everything can be restored from Trash for 30 days.`
                      : `“${confirmAction.item.name}” মুছলে ১টি আপকামিং আইটেম ও ১টি যুক্ত দৈনিক খরচ (${formatTaka(confirmAction.item.paidAmount ?? confirmAction.item.amount, { lang })}) ট্র্যাশে যাবে এবং ব্যালেন্স ফিরে আসবে। সবকিছু ট্র্যাশ থেকে ৩০ দিন পর্যন্ত ফেরত আনা যাবে।`;
                  })()}
                </p>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeDialog}
                className="flex-1 wallet-btn-secondary disabled:opacity-50"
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
                    onToggleComplete(confirmAction.item.id);
                  } else {
                    onDeleteUpcoming(confirmAction.item.id);
                  }
                  isSubmittingRef.current = false;
                  setIsSubmitting(false);
                  closeDialog();
                }}
                className={`flex-1 min-h-[48px] rounded-[14px] text-sm font-bold text-white disabled:opacity-60 disabled:pointer-events-none ${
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

      {/* Confirm Edit of Paid Item Modal */}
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
                className="flex-1 wallet-btn-secondary disabled:opacity-50"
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
                  onSaveUpcoming(
                    pendingPaidEditConfirm.itemPayload,
                    pendingPaidEditConfirm.editId,
                    pendingPaidEditConfirm.paidUpdates
                  );
                  isSubmittingRef.current = false;
                  setIsSubmitting(false);
                  closeDialog();
                }}
                className="flex-1 wallet-btn-primary disabled:opacity-60 disabled:pointer-events-none"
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

      {/* Add / Edit Upcoming Modal */}
      {activeDialog.kind === 'form' && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={
            editingItem
              ? isEn
                ? 'Edit Upcoming Expense'
                : 'আপকামিং খরচ সম্পাদনা'
              : isEn
                ? 'Add Upcoming Expense'
                : 'নতুন আপকামিং খরচ যোগ'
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
                    ? 'Edit Upcoming Expense'
                    : 'আপকামিং খরচ সম্পাদনা'
                  : isEn
                    ? 'New Upcoming Expense'
                    : 'নতুন আপকামিং খরচ'}
              </h3>
              <button
                type="button"
                onClick={closeDialog}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#FDE7F1]/70 hover:text-[#E2136E] dark:hover:bg-[#FF4D94]/15 dark:hover:text-[#FF4D94]"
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
                  placeholder={isEn ? 'e.g. Mess Bill, Mobile Bill' : 'যেমন: মেস বিল, মোবাইল বিল'}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError('');
                  }}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Planned Amount (৳)' : 'সম্ভাব্য পরিমাণ (৳)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={isEn ? 'e.g. 500' : 'যেমন: ৫০০'}
                    value={amountStr}
                    onChange={(e) => {
                      setAmountStr(e.target.value);
                      setError('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Expected Date' : 'সম্ভাব্য তারিখ'}
                  </label>
                  <input
                    type="date"
                    value={expectedDate}
                    onChange={(e) => setExpectedDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                </div>
              </div>

              {editingItem?.completed &&
                (isUpcomingLinkedFromExisting(editingItem) ? (
                  <div className="rounded-[14px] bg-[#2B7BE4]/10 dark:bg-[#4D96F2]/15 border border-[#2B7BE4]/25 p-3 space-y-1">
                    <p className="text-xs font-semibold text-[#2B7BE4] dark:text-[#60A5FA]">
                      {isEn
                        ? 'Linked to existing expense(s)'
                        : 'আগেই রেকর্ড করা খরচের সাথে যুক্ত'}
                    </p>
                    <p className="text-[11px] text-[#7A8190] dark:text-slate-300">
                      {isEn
                        ? `Total paid: ${formatTaka(editingItem.paidAmount ?? editingItem.amount, { lang })}. To change amounts or dates, edit the linked expenses in Daily Expenses.`
                        : `মোট পরিশোধিত: ${formatTaka(editingItem.paidAmount ?? editingItem.amount, { lang })}। টাকা বা তারিখ পরিবর্তন করতে দৈনিক খরচ থেকে আসল খরচটি এডিট করুন।`}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-[14px] bg-[#FDE7F1]/60 dark:bg-[#FF4D94]/10 border border-[#E2136E]/25 p-3 space-y-3">
                    <p className="text-xs font-bold text-[#E2136E] dark:text-[#FF4D94]">
                      {isEn ? 'Payment Details' : 'পরিশোধের তথ্য'}
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                          {isEn ? 'Paid Amount (৳)' : 'পরিশোধিত টাকা (৳)'}
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editPaidAmountStr}
                          onChange={(e) => {
                            setEditPaidAmountStr(e.target.value);
                            setError('');
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                          {isEn ? 'Paid Date' : 'পরিশোধের তারিখ'}
                        </label>
                        <input
                          type="date"
                          value={editPaidDate}
                          onChange={(e) => setEditPaidDate(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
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
                      label={isEn ? 'Paid Account' : 'পরিশোধিত অ্যাকাউন্ট'}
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
                  placeholder={isEn ? 'e.g. Room 302, Oct-Nov bill' : 'যেমন: রুম ৩০২, কারেন্ট বিলসহ'}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>

              <label className="flex items-center gap-3 p-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] cursor-pointer min-h-[48px]">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="w-5 h-5 accent-[#E2136E] rounded"
                />
                <div>
                  <p className="text-sm font-medium text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Repeat monthly' : 'প্রতি মাসে পুনরাবৃত্তি'}
                  </p>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {isEn
                      ? 'Automatically creates next month’s item when ticked'
                      : 'টিক দিলে স্বয়ংক্রিয়ভাবে পরের মাসের আইটেম তৈরি হবে'}
                  </p>
                </div>
              </label>

              {error && <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]">{error}</p>}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="flex-1 wallet-btn-secondary"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  className="flex-[2] wallet-btn-primary"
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
        </>
      )}
    </div>
  );
};
