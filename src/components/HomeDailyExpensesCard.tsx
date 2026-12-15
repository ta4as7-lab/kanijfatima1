import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  CashAccountId,
  CashOrReserveAccountId,
  ExpenseEntry,
  ExpenseTemplate,
  HisabData,
} from '../types';
import {
  CASH_ACCOUNTS,
  computeAccountBalances,
  computeUnsettledLoanDebtsTotal,
  formatBengaliDate,
  formatBengaliTime,
  formatTaka,
  getAccountLabel,
  getCurrentMonthKey,
  getMonthKeyFromDate,
  getTodayISO,
  getWeekStartISO,
  getYesterdayISO,
  isCashOrReserveAccount,
  parseNumericInput,
} from '../utils/bengali';
import {
  getParentCategories,
  getSubCategoriesForParent,
  getTwoLevelCategoryDisplay,
  normalizeParentCategoryId,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { formatExpensePaymentSplitSummary, resolveDisplayNote } from '../utils/systemNotes';
import { AccountSelector } from './AccountSelector';
import { CategoryIcon } from './CategoryIcon';
import { CategoryPicker } from './CategoryPicker';

export type DailyCardPeriod = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

export interface ExpensesNavigationFilters {
  section?: 'daily' | 'loan' | 'all';
  category?: string; // 'all' | 'group:<id>' | parentCategoryId | 'parent::sub'
  subCategory?: string;
  account?: 'all' | CashOrReserveAccountId | 'loan';
  specificDate?: string; // optional YYYY-MM-DD
}

interface HomeDailyExpensesCardProps {
  data: HisabData;
  expanded: boolean;
  onToggleExpand: () => void;
  onEditExpense: (entry: ExpenseEntry) => void;
  onDeleteExpenseWithUndo: (entry: ExpenseEntry) => void;
  onOpenQuickAdd: () => void;
  onUseTemplate: (tpl: ExpenseTemplate) => void;
  onSaveTemplate: (
    tpl: Omit<ExpenseTemplate, 'id' | 'createdAt'>,
    editId?: string
  ) => void;
  onDeleteTemplate: (id: string) => void;
  onCreateCustomCategory: (input: {
    nameBn: string;
    nameEn: string;
    groupId: import('../types').CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  onViewAllWithFilters: (filters: ExpensesNavigationFilters) => void;
  onOpenLoanExpensesSection: () => void;
  hideNavLinks?: boolean;
}

export const HomeDailyExpensesCard: React.FC<HomeDailyExpensesCardProps> = ({
  data,
  expanded,
  onToggleExpand,
  onEditExpense,
  onDeleteExpenseWithUndo,
  onOpenQuickAdd,
  onUseTemplate,
  onSaveTemplate,
  onDeleteTemplate,
  onCreateCustomCategory,
  onViewAllWithFilters,
  onOpenLoanExpensesSection,
  hideNavLinks = false,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const today = getTodayISO();
  const yesterday = getYesterdayISO(today);
  const weekStart = getWeekStartISO(today);
  const currentMonth = getCurrentMonthKey();

  const [period, setPeriod] = useState<DailyCardPeriod>('today');
  const [customDate, setCustomDate] = useState<string>(today);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>('all');
  const [accountFilter, setAccountFilter] = useState<'all' | CashOrReserveAccountId>('all');

  // Swipe-left state
  const touchStartXRef = useRef<Record<string, number>>({});
  const [swipeOffsetId, setSwipeOffsetId] = useState<string | null>(null);
  const [swipeDx, setSwipeDx] = useState<number>(0);

  // Template long-press / modal state
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTpl, setEditingTpl] = useState<ExpenseTemplate | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplAmountStr, setTplAmountStr] = useState('');
  const [tplCategory, setTplCategory] = useState('transport');
  const [tplSubCategory, setTplSubCategory] = useState('general');
  const [tplNote, setTplNote] = useState('');
  const [tplAccount, setTplAccount] = useState<CashOrReserveAccountId>(
    data.settings.lastUsedAccount || 'cash'
  );
  const [tplError, setTplError] = useState('');

  const balances = useMemo(() => computeAccountBalances(data), [data]);
  const parentCategories = useMemo(
    () =>
      getParentCategories(
        data.customParentCategories,
        data.categoryOverrides,
        data.hiddenCategoryIds,
        data.categoryOrder,
        false,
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
    if (categoryFilter === 'all') return [];
    const targetParent = normalizeParentCategoryId(
      categoryFilter.startsWith('group:') ? categoryFilter.slice(6) : categoryFilter,
      data.customCategories,
      data.customParentCategories
    );
    return getSubCategoriesForParent(
      targetParent,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides,
      data.hiddenCategoryIds,
      data.categoryOrder,
      true
    );
  }, [
    categoryFilter,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    data.hiddenCategoryIds,
    data.categoryOrder,
  ]);
  const unsettledLoanTotal = useMemo(
    () => computeUnsettledLoanDebtsTotal(data),
    [data]
  );
  const debtTxMap = useMemo(
    () => new Map(data.debtTransactions.map((t) => [t.id, t])),
    [data.debtTransactions]
  );

  const filteredExpenses = useMemo(() => {
    return data.expenses
      .filter((e) => {
        if (period === 'today') return e.date === today;
        if (period === 'yesterday') return e.date === yesterday;
        if (period === 'week') return e.date >= weekStart && e.date <= today;
        if (period === 'month') return getMonthKeyFromDate(e.date) === currentMonth;
        return e.date === (customDate || today);
      })
      .filter((e) => {
        if (categoryFilter === 'all') return true;
        const resolved = resolveTwoLevelCategory(
          e.category,
          e.subCategory,
          data.customCategories,
          data.customParentCategories
        );
        const targetParent = normalizeParentCategoryId(
          categoryFilter.startsWith('group:') ? categoryFilter.slice(6) : categoryFilter,
          data.customCategories,
          data.customParentCategories
        );
        if (resolved.category !== targetParent) return false;
        if (subCategoryFilter !== 'all' && resolved.subCategory !== subCategoryFilter) {
          return false;
        }
        return true;
      })
      .filter((e) => {
        if (accountFilter === 'all') return true;
        if (e.paymentSplit && e.paymentSplit.length > 0) {
          return e.paymentSplit.some((p) => p.source === accountFilter);
        }
        return (e.account || 'cash') === accountFilter;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [
    data.expenses,
    data.customCategories,
    data.customParentCategories,
    period,
    today,
    yesterday,
    weekStart,
    currentMonth,
    customDate,
    categoryFilter,
    subCategoryFilter,
    accountFilter,
  ]);

  const periodTotal = useMemo(
    () =>
      Math.round(filteredExpenses.reduce((s, e) => s + e.amount, 0) * 100) / 100,
    [filteredExpenses]
  );

  const visibleExpenses = useMemo(
    () => filteredExpenses.slice(0, 5),
    [filteredExpenses]
  );

  const isMultiDayPeriod = period === 'week' || period === 'month';

  const groupedVisibleDays = useMemo(() => {
    if (!isMultiDayPeriod) return [];
    const map = new Map<string, { date: string; subtotal: number; items: ExpenseEntry[] }>();
    for (const exp of visibleExpenses) {
      const existing = map.get(exp.date);
      if (existing) {
        existing.items.push(exp);
        existing.subtotal = Math.round((existing.subtotal + exp.amount) * 100) / 100;
      } else {
        map.set(exp.date, { date: exp.date, subtotal: exp.amount, items: [exp] });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [isMultiDayPeriod, visibleExpenses]);

  const periodHeading = useMemo(() => {
    if (period === 'today') return isEn ? "Today's Spending" : 'আজকের খরচ';
    if (period === 'yesterday') return isEn ? "Yesterday's Spending" : 'গতকালের খরচ';
    if (period === 'week') return isEn ? "This Week's Spending" : 'এই সপ্তাহের খরচ';
    if (period === 'month') return isEn ? "This Month's Spending" : 'এই মাসের খরচ';
    return formatBengaliDate(customDate || today, false, lang);
  }, [period, customDate, today, isEn, lang]);

  const emptyMessage = useMemo(() => {
    if (period === 'today') return isEn ? 'No expenses today' : 'আজ কোনো খরচ নেই';
    if (period === 'yesterday') return isEn ? 'No expenses yesterday' : 'গতকাল কোনো খরচ নেই';
    return isEn ? 'No expenses found for this filter' : 'এই ফিল্টারে কোনো খরচ নেই';
  }, [period, isEn]);

  const openTemplateModal = (tpl?: ExpenseTemplate) => {
    if (tpl) {
      setEditingTpl(tpl);
      setTplName(tpl.name);
      setTplAmountStr(String(tpl.amount));
      const resolved = resolveTwoLevelCategory(
        tpl.category,
        tpl.subCategory,
        data.customCategories,
        data.customParentCategories
      );
      setTplCategory(resolved.category);
      setTplSubCategory(resolved.subCategory);
      setTplNote(tpl.note || '');
      setTplAccount(
        isCashOrReserveAccount(tpl.account) ? tpl.account : data.settings.lastUsedAccount || 'cash'
      );
    } else {
      setEditingTpl(null);
      setTplName('');
      setTplAmountStr('');
      setTplCategory('transport');
      setTplSubCategory('bus');
      setTplNote('');
      setTplAccount(data.settings.lastUsedAccount || 'cash');
    }
    setTplError('');
    setTemplateModalOpen(true);
  };

  const handleSaveTplForm = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseNumericInput(tplAmountStr);
    if (!tplName.trim()) {
      setTplError(isEn ? 'Enter a template name' : 'টেমপ্লেটের নাম লিখুন');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setTplError(isEn ? 'Enter a positive amount' : 'সঠিক ধনাত্মক টাকা লিখুন');
      return;
    }
    const resolved = resolveTwoLevelCategory(
      tplCategory,
      tplSubCategory,
      data.customCategories,
      data.customParentCategories
    );
    onSaveTemplate(
      {
        name: tplName.trim(),
        amount: Math.round(num * 100) / 100,
        category: resolved.category,
        subCategory: resolved.subCategory,
        note: tplNote.trim() || undefined,
        account: tplAccount,
      },
      editingTpl?.id
    );
    setTemplateModalOpen(false);
  };

  const renderExpenseRow = (exp: ExpenseEntry) => {
    const isSwipingThis = swipeOffsetId === exp.id;
    const txOffset = isSwipingThis ? Math.max(-96, Math.min(0, swipeDx)) : 0;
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
    const linkedDiscount = (() => {
      if (!exp.linkedDebtTxId) return 0;
      const dt = debtTxMap.get(exp.linkedDebtTxId);
      if (!dt) return 0;
      const direct = (dt.settlements || []).find((st) => st.linkedExpenseId === exp.id);
      if (direct?.discountAmount && direct.discountAmount > 0) return direct.discountAmount;
      const batchId = direct?.batchId || exp.linkedBatchId;
      if (batchId) {
        const sum = (dt.settlements || [])
          .filter((st) => st.batchId === batchId && (st.discountAmount || 0) > 0)
          .reduce((s, st) => s + (st.discountAmount || 0), 0);
        if (sum > 0) return Math.round(sum * 100) / 100;
      }
      return 0;
    })();

    return (
      <div key={exp.id} className="relative overflow-hidden rounded-xl">
        {/* Swipe delete reveal background */}
        <div className="absolute inset-y-0 right-0 w-24 bg-red-600 flex items-center justify-end pr-4 rounded-r-xl">
          <Trash2 className="w-4 h-4 text-white" />
        </div>

        <div
          style={{ transform: `translateX(${txOffset}px)` }}
          onTouchStart={(ev) => {
            touchStartXRef.current[exp.id] = ev.touches[0].clientX;
            setSwipeOffsetId(exp.id);
            setSwipeDx(0);
          }}
          onTouchMove={(ev) => {
            const startX = touchStartXRef.current[exp.id];
            if (typeof startX !== 'number') return;
            const dx = ev.touches[0].clientX - startX;
            if (dx < -8) {
              setSwipeDx(dx);
            }
          }}
          onTouchEnd={() => {
            if (isSwipingThis && swipeDx <= -72) {
              onDeleteExpenseWithUndo(exp);
            }
            setSwipeOffsetId(null);
            setSwipeDx(0);
          }}
          className="relative touch-pan-y bg-white dark:bg-[#1C1923] py-2.5 flex items-center justify-between gap-2.5 transition-transform duration-150"
        >
          <button
            type="button"
            onClick={() => onEditExpense(exp)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left min-h-[44px]"
          >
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
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                  {disp.primaryLabel}
                </p>
                {exp.linkedUpcomingId && (
                  <span className="text-[11px] font-semibold text-[#E2136E] dark:text-[#FF4D94] shrink-0">
                    · {isEn ? 'From Upcoming' : 'আপকামিং থেকে'}
                  </span>
                )}
                {exp.linkedEstimatedId && (
                  <span className="text-[11px] font-semibold text-[#E2136E] dark:text-[#FF4D94] shrink-0">
                    · {isEn ? 'From Estimated' : 'সম্ভাব্য খরচ থেকে'}
                  </span>
                )}
                {exp.linkedBazarTripId && (
                  <span className="text-[11px] font-semibold text-[#1FA971] dark:text-[#34D399] shrink-0">
                    · {isEn ? 'Bazar' : 'বাজার'}
                  </span>
                )}
                {exp.linkedErrandId && !exp.isErrandWriteoff && (
                  <span className="text-[11px] font-semibold text-[#E2136E] dark:text-[#FF4D94] shrink-0">
                    · {isEn ? 'Errand' : 'কাজ'}
                  </span>
                )}
                {(exp.isBazarWriteoff || exp.isErrandWriteoff) && (
                  <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                    · {isEn ? 'Written off' : 'ছেড়ে দেওয়া'}
                  </span>
                )}
                {exp.isStoreCreditPayment && (
                  <span className="text-[11px] font-semibold text-[#E8590C] dark:text-[#FB923C] shrink-0">
                    · {isEn ? 'Buy on Credit' : 'বাকিতে ক্রয়'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {[
                  !disp.isGeneral ? disp.categoryLabel : null,
                  cleanNote || null,
                  exp.paymentSplit && exp.paymentSplit.length > 0
                    ? formatExpensePaymentSplitSummary(exp.paymentSplit, lang)
                    : getAccountLabel(exp.account || 'cash', lang),
                  linkedDiscount > 0
                    ? isEn
                      ? `after ${formatTaka(linkedDiscount, { lang })} discount`
                      : `${formatTaka(linkedDiscount, { lang })} ছাড়ের পর`
                    : null,
                  timeStr || null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatTaka(exp.amount, { lang })}
            </span>
            <button
              type="button"
              onClick={() => onDeleteExpenseWithUndo(exp)}
              aria-label={isEn ? 'Delete expense' : 'খরচ মুছুন'}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const templates = data.expenseTemplates || [];

  return (
    <section
      aria-label={isEn ? 'Daily Expenses' : 'দৈনিক খরচ'}
      className="rounded-[18px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-4 sm:p-5 space-y-3 shadow-[0_4px_16px_rgba(226,19,110,0.06)]"
    >
      {/* Card Header + Period Total + Expand/Collapse */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="flex items-center gap-2 min-h-[44px] flex-1 text-left min-w-0"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Daily Expenses' : 'দৈনিক খরচ'}
              </h2>
              <span className="text-xs font-extrabold text-[#E2136E] dark:text-[#FF4D94] tabular-nums">
                {periodHeading} {formatTaka(periodTotal, { lang })}
              </span>
            </div>
          </div>
          <span className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0">
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {!hideNavLinks && (
          <button
            type="button"
            onClick={onOpenQuickAdd}
            aria-label={isEn ? 'Add daily expense' : 'নতুন খরচ যোগ করুন'}
            className="min-h-[42px] min-w-[42px] px-3.5 rounded-[12px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] hover:brightness-105 text-white text-xs font-bold flex items-center justify-center gap-1 shrink-0 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">{isEn ? 'Add' : 'যোগ'}</span>
          </button>
        )}
      </div>

      {/* One-Tap Expense Template Chips directly under quick "+" row */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {templates.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onPointerDown={() => {
              longPressTriggeredRef.current = false;
              longPressTimerRef.current = window.setTimeout(() => {
                longPressTriggeredRef.current = true;
                openTemplateModal(tpl);
              }, 520);
            }}
            onPointerUp={() => {
              if (longPressTimerRef.current) {
                clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
            }}
            onPointerLeave={() => {
              if (longPressTimerRef.current) {
                clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }
            }}
            onClick={() => {
              if (longPressTriggeredRef.current) {
                longPressTriggeredRef.current = false;
                return;
              }
              onUseTemplate(tpl);
            }}
            title={
              isEn
                ? 'Tap to add · Hold to edit or delete'
                : 'ট্যাপ করলে যোগ হবে · ধরে রাখলে এডিট/ডিলিট'
            }
            className="min-h-[38px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] hover:border-[#E2136E]/50 text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5] flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums"
          >
            <Zap className="w-3.5 h-3.5 text-[#F5A524] shrink-0" />
            <span>{tpl.name}</span>
            <span className="text-[#E2136E] dark:text-[#FF4D94] font-bold">
              {formatTaka(tpl.amount, { lang })}
            </span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => openTemplateModal()}
          className="min-h-[38px] px-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] hover:border-[#E2136E] hover:text-[#E2136E] dark:hover:text-[#FF4D94] flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{isEn ? 'Template' : 'দ্রুত বাটন'}</span>
        </button>
      </div>

      {/* Collapsible Dropdown Body */}
      {expanded && (
        <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
          {/* Period / Category / Account Dropdowns */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              aria-label={isEn ? 'Period filter' : 'সময়ের ফিল্টার'}
              value={period}
              onChange={(e) => setPeriod(e.target.value as DailyCardPeriod)}
              className="min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
            >
              <option value="today">{isEn ? 'Today' : 'আজ'}</option>
              <option value="yesterday">{isEn ? 'Yesterday' : 'গতকাল'}</option>
              <option value="week">{isEn ? 'This Week' : 'এই সপ্তাহ'}</option>
              <option value="month">{isEn ? 'This Month' : 'এই মাস'}</option>
              <option value="custom">{isEn ? 'Choose Date' : 'তারিখ বেছে নিন'}</option>
            </select>

            <select
              aria-label={isEn ? 'Category filter' : 'ক্যাটাগরি ফিল্টার'}
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setSubCategoryFilter('all');
              }}
              className="min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
            >
              <option value="all">{isEn ? 'All Categories' : 'সব ক্যাটাগরি'}</option>
              {parentCategories.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.emoji} {isEn ? p.nameEn : p.nameBn}
                </option>
              ))}
            </select>

            <select
              aria-label={isEn ? 'Account filter' : 'অ্যাকাউন্ট ফিল্টার'}
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value as 'all' | CashOrReserveAccountId)}
              className="min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
            >
              <option value="all">{isEn ? 'All Accounts' : 'সব অ্যাকাউন্ট'}</option>
              {CASH_ACCOUNTS.map((acc) => (
                <option key={acc} value={acc}>
                  {getAccountLabel(acc, lang)}
                </option>
              ))}
              {(data.settings.allowPayingFromReserve ||
                data.expenses.some((e) => e.account === 'reserve')) && (
                <option value="reserve">{getAccountLabel('reserve', lang)}</option>
              )}
            </select>
          </div>

          {categoryFilter !== 'all' && availableSubCategories.length > 0 && (
            <select
              aria-label={isEn ? 'Sub-category filter' : 'সাব-ক্যাটাগরি ফিল্টার'}
              value={subCategoryFilter}
              onChange={(e) => setSubCategoryFilter(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
            >
              <option value="all">{isEn ? 'All Sub-categories' : 'সব সাব-ক্যাটাগরি'}</option>
              {availableSubCategories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.emoji || ''} {isEn ? s.nameEn : s.nameBn}
                </option>
              ))}
            </select>
          )}

          {period === 'custom' && (
            <div>
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="w-full sm:w-auto min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5]"
              />
            </div>
          )}

          {/* Expense Items */}
          {visibleExpenses.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
              {emptyMessage}
            </p>
          ) : isMultiDayPeriod ? (
            <div className="space-y-3">
              {groupedVisibleDays.map((grp) => (
                <div key={grp.date} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-100 dark:border-slate-800">
                    <span>{formatBengaliDate(grp.date, true, lang)}</span>
                    <span className="tabular-nums text-slate-700 dark:text-slate-300">
                      {formatTaka(grp.subtotal, { lang })}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {grp.items.map(renderExpenseRow)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleExpenses.map(renderExpenseRow)}
            </div>
          )}

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            {!hideNavLinks && unsettledLoanTotal > 0 ? (
              <button
                type="button"
                onClick={onOpenLoanExpensesSection}
                className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline tabular-nums"
              >
                {isEn
                  ? `Loan Expenses ${formatTaka(unsettledLoanTotal, { lang })} (unpaid)`
                  : `ঋণে করা খরচ ${formatTaka(unsettledLoanTotal, { lang })} (বাকি)`}
              </button>
            ) : (
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                {isEn ? 'Swipe left on an item to delete' : 'মুছতে বামে সোয়াইপ করুন'}
              </span>
            )}

            {!hideNavLinks && (
              <button
                type="button"
                onClick={() =>
                  onViewAllWithFilters({
                    section: 'daily',
                    category: categoryFilter,
                    subCategory: subCategoryFilter !== 'all' ? subCategoryFilter : undefined,
                    account: accountFilter,
                    specificDate:
                      period === 'today'
                        ? today
                        : period === 'yesterday'
                          ? yesterday
                          : period === 'custom'
                            ? customDate
                            : undefined,
                  })
                }
                className="min-h-[36px] px-2 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:underline ml-auto"
              >
                {isEn ? 'See All →' : 'সব দেখুন →'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Template Create / Edit / Delete Modal */}
      {templateModalOpen && (
        <div
          className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Quick Expense Template' : 'দ্রুত খরচ টেমপ্লেট'}
        >
          <div className="w-full sm:max-w-md rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5]">
                {editingTpl
                  ? isEn
                    ? 'Edit Quick Template'
                    : 'টেমপ্লেট সম্পাদনা'
                  : isEn
                    ? 'New Quick Template'
                    : 'নতুন দ্রুত টেমপ্লেট'}
              </h3>
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTplForm} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                    {isEn ? 'Label' : 'নাম'}
                  </label>
                  <input
                    type="text"
                    autoFocus
                    placeholder={isEn ? 'e.g. Bus Fare' : 'যেমন: বাস ভাড়া'}
                    value={tplName}
                    onChange={(e) => {
                      setTplName(e.target.value);
                      setTplError('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                    {isEn ? 'Amount (৳)' : 'টাকা (৳)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={isEn ? 'e.g. 20' : 'যেমন: ২০'}
                    value={tplAmountStr}
                    onChange={(e) => {
                      setTplAmountStr(e.target.value);
                      setTplError('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                  />
                </div>
              </div>

              <CategoryPicker
                value={tplCategory}
                subCategoryValue={tplSubCategory}
                onChange={setTplCategory}
                onChangePair={(c, s) => {
                  setTplCategory(c);
                  setTplSubCategory(s);
                }}
                customCategories={data.customCategories}
                customParentCategories={data.customParentCategories}
                categoryOverrides={data.categoryOverrides}
                hiddenCategoryIds={data.hiddenCategoryIds}
                categoryOrder={data.categoryOrder}
                onCreateCustomCategory={onCreateCustomCategory}
                lang={lang}
                label={isEn ? 'Category & Sub-category' : 'ক্যাটাগরি ও সাব-ক্যাটাগরি'}
              />

              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                  {isEn ? 'Default Note (optional)' : 'নোট (ঐচ্ছিক)'}
                </label>
                <input
                  type="text"
                  placeholder={isEn ? 'Leave blank for no note' : 'খালি রাখলে নোট খালি থাকবে'}
                  value={tplNote}
                  onChange={(e) => setTplNote(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                />
              </div>

              <AccountSelector<CashOrReserveAccountId>
                value={tplAccount}
                onChange={(acc) => {
                  if (acc !== 'loan') setTplAccount(acc);
                }}
                balances={balances}
                lang={lang}
                includeLoan={false}
                includeReserve={Boolean(data.settings.allowPayingFromReserve)}
                label={isEn ? 'Account' : 'অ্যাকাউন্ট'}
              />

              {tplError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{tplError}</p>
              )}

              <div className="flex gap-2 pt-1">
                {editingTpl && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteTemplate(editingTpl.id);
                      setTemplateModalOpen(false);
                    }}
                    className="min-h-[48px] px-3.5 rounded-[14px] border border-red-300 dark:border-red-800 text-xs font-semibold text-red-600 dark:text-red-400"
                  >
                    {isEn ? 'Delete' : 'মুছুন'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTemplateModalOpen(false)}
                  className="flex-1 wallet-btn-secondary text-sm"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  className="flex-[2] wallet-btn-primary text-sm"
                >
                  {editingTpl ? (isEn ? 'Update' : 'আপডেট') : isEn ? 'Save' : 'সংরক্ষণ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
