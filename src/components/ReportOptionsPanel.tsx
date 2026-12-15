import React, { useMemo } from 'react';
import { Calendar, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { CashAccountId, CashOrReserveAccountId, HisabData, Language } from '../types';
import {
  formatBengaliDate,
  formatBengaliMonthYear,
  formatTaka,
  getAccountLabel,
  getCurrentMonthKey,
  getNextMonthKey,
  getPrevMonthKey,
  getTodayISO,
} from '../utils/bengali';
import {
  getParentCategories,
  getSubCategoriesForParent,
} from '../utils/categories';
import { getBazarNodeName, resolveBazarCatalog } from '../utils/bazarCatalog';
import {
  buildInitialErrandCategories,
  hasErrandCategoryConflict,
} from '../utils/errandCategories';
import {
  LegacyOrCurrentReportKind,
  normalizeReportKind,
  ReportKind,
} from '../utils/reportCatalog';
import {
  AccountReportOptions,
  BalanceReportOptions,
  CategoryReportOptions,
  DailyReportOptions,
  DebtsReportOptions,
  EstimatedReportOptions,
  FamilyReportOptions,
  LoansCreditReportOptions,
  MonthEndReportOptions,
  MonthlyReportOptions,
  RealCostReportOptions,
  ReportOptions,
  SavingsReportOptions,
  UpcomingReportOptions,
} from '../utils/reportBuilder';

export interface ReportOptionsFormState {
  // Common options
  reportLang: Language;
  includeCharts: boolean;
  includeNotes: boolean;

  // Daily (A)
  dailyMode: 'single' | 'range';
  dailyFrom: string;
  dailyTo: string;
  expenseCategoryFilter: string;

  // Monthly (B), Month-End (J), Real Cost (M)
  monthKey: string;

  // Estimated (D)
  estimatedMonthKey: string;
  estimatedStatus: 'all' | 'pending' | 'completed';

  // Family (C - Bazar + Errands)
  familyMode: 'month' | 'range' | 'trip' | 'errand';
  familyScope: 'all' | 'bazar' | 'errands';
  familyTripId: string;
  familyErrandId: string;
  familyFrom: string;
  familyTo: string;
  familyMonthKey: string;
  familyCatFilter: string;

  // Balance (E)
  balanceMode: 'month' | 'range';
  balanceMonthKey: string;
  balanceFrom: string;
  balanceTo: string;
  balanceAccountFilter: CashOrReserveAccountId | 'all';

  // Debts (F)
  debtsMode: 'open' | 'range';
  debtsFrom: string;
  debtsTo: string;
  debtsPersonFilter: string;

  // Loans & Credit (G)
  loansMode: 'all' | 'month' | 'range';
  loansMonthKey: string;
  loansFrom: string;
  loansTo: string;
  loansStatus: 'all' | 'unsettled' | 'settled';
  loansPartyFilter: string;

  // Upcoming (H)
  upcomingMonthKey: string;
  upcomingSection: 'both' | 'fixed' | 'estimated';
  upcomingStatus: 'all' | 'pending' | 'paid';

  // Savings (I)
  savingsGoalFilter: string;

  // Category (K)
  categoryMode: 'month' | 'range';
  categoryMonthKey: string;
  categoryFrom: string;
  categoryTo: string;
  categoryIds: string[];

  // Account (L)
  accountId: CashOrReserveAccountId;
  accountMode: 'month' | 'range';
  accountMonthKey: string;
  accountFrom: string;
  accountTo: string;
}

export function getOffsetIsoDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createInitialReportFormState(
  data: HisabData,
  initialKind: LegacyOrCurrentReportKind,
  initialMonth?: string
): ReportOptionsFormState {
  const todayIso = getTodayISO();
  const curMonth = initialMonth || getCurrentMonthKey();
  const normalized = normalizeReportKind(initialKind);
  const sortedTrips = [...(data.bazarHistory || [])].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
  );
  const sortedErrands = [...(data.errands || [])].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
  );
  const firstParent = getParentCategories(
    data.customParentCategories,
    data.categoryOverrides,
    data.hiddenCategoryIds,
    data.categoryOrder,
    true,
    true
  )[0]?.id;

  return {
    reportLang: data.settings.language,
    includeCharts: true,
    includeNotes: true,

    dailyMode: 'single',
    dailyFrom: todayIso,
    dailyTo: todayIso,
    expenseCategoryFilter: 'all',

    monthKey: curMonth,

    estimatedMonthKey: curMonth,
    estimatedStatus: 'all',

    familyMode:
      normalized.defaultFamilyScope === 'bazar' && sortedTrips.length > 0
        ? 'trip'
        : 'month',
    familyScope: normalized.defaultFamilyScope || 'all',
    familyTripId: sortedTrips[0]?.id || '',
    familyErrandId: sortedErrands[0]?.id || '',
    familyFrom: getOffsetIsoDate(-6),
    familyTo: todayIso,
    familyMonthKey: curMonth,
    familyCatFilter: 'all',

    balanceMode: 'month',
    balanceMonthKey: curMonth,
    balanceFrom: `${curMonth}-01`,
    balanceTo: todayIso,
    balanceAccountFilter: 'all',

    debtsMode: 'open',
    debtsFrom: `${curMonth}-01`,
    debtsTo: todayIso,
    debtsPersonFilter: 'all',

    loansMode: 'all',
    loansMonthKey: curMonth,
    loansFrom: `${curMonth}-01`,
    loansTo: todayIso,
    loansStatus: 'all',
    loansPartyFilter: 'all',

    upcomingMonthKey: curMonth,
    upcomingSection: 'both',
    upcomingStatus: 'all',

    savingsGoalFilter: 'all',

    categoryMode: 'month',
    categoryMonthKey: curMonth,
    categoryFrom: `${curMonth}-01`,
    categoryTo: todayIso,
    categoryIds: firstParent ? [firstParent] : [],

    accountId: 'bkash',
    accountMode: 'month',
    accountMonthKey: curMonth,
    accountFrom: `${curMonth}-01`,
    accountTo: todayIso,
  };
}

export function buildReportOptionsFromForm(
  kind: ReportKind,
  form: ReportOptionsFormState,
  data: HisabData
): ReportOptions {
  const sortedTrips = [...(data.bazarHistory || [])].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
  );
  const sortedErrands = [...(data.errands || [])].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
  );

  switch (kind) {
    case 'daily': {
      const opts: DailyReportOptions = {
        mode: form.dailyMode,
        fromDate: form.dailyFrom,
        toDate: form.dailyMode === 'single' ? form.dailyFrom : form.dailyTo,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
        categoryFilter: form.expenseCategoryFilter,
      };
      return opts;
    }
    case 'monthly': {
      const opts: MonthlyReportOptions = {
        monthKey: form.monthKey,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
        categoryFilter: form.expenseCategoryFilter,
      };
      return opts;
    }
    case 'estimated': {
      const opts: EstimatedReportOptions = {
        monthKey: form.estimatedMonthKey,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
        categoryFilter: form.expenseCategoryFilter,
        status: form.estimatedStatus,
      };
      return opts;
    }
    case 'family': {
      const opts: FamilyReportOptions = {
        mode: form.familyMode,
        scope: form.familyScope,
        tripId: form.familyTripId || sortedTrips[0]?.id,
        errandId: form.familyErrandId || sortedErrands[0]?.id,
        fromDate: form.familyFrom,
        toDate: form.familyTo,
        monthKey: form.familyMonthKey,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
        categoryFilter: form.familyCatFilter,
      };
      return opts;
    }
    case 'balance': {
      const opts: BalanceReportOptions = {
        mode: form.balanceMode,
        monthKey: form.balanceMonthKey,
        fromDate: form.balanceFrom,
        toDate: form.balanceTo,
        accountFilter: form.balanceAccountFilter,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
      };
      return opts;
    }
    case 'debts': {
      const opts: DebtsReportOptions = {
        mode: form.debtsMode,
        fromDate: form.debtsFrom,
        toDate: form.debtsTo,
        personFilter: form.debtsPersonFilter,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
      };
      return opts;
    }
    case 'loans_credit': {
      const opts: LoansCreditReportOptions = {
        mode: form.loansMode,
        monthKey: form.loansMonthKey,
        fromDate: form.loansFrom,
        toDate: form.loansTo,
        status: form.loansStatus,
        partyFilter: form.loansPartyFilter,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
      };
      return opts;
    }
    case 'upcoming': {
      const opts: UpcomingReportOptions = {
        monthKey: form.upcomingMonthKey,
        part: form.upcomingSection,
        status: form.upcomingStatus,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
      };
      return opts;
    }
    case 'savings': {
      const opts: SavingsReportOptions = {
        goalFilter: form.savingsGoalFilter,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
      };
      return opts;
    }
    case 'month_end': {
      const opts: MonthEndReportOptions = {
        monthKey: form.monthKey,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
      };
      return opts;
    }
    case 'category': {
      const opts: CategoryReportOptions = {
        mode: form.categoryMode,
        monthKey: form.categoryMonthKey,
        fromDate: form.categoryFrom,
        toDate: form.categoryTo,
        categoryIds: form.categoryIds,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
      };
      return opts;
    }
    case 'account': {
      const opts: AccountReportOptions = {
        account: form.accountId,
        mode: form.accountMode,
        monthKey: form.accountMonthKey,
        fromDate: form.accountFrom,
        toDate: form.accountTo,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
      };
      return opts;
    }
    case 'real_cost': {
      const opts: RealCostReportOptions = {
        monthKey: form.monthKey,
        lang: form.reportLang,
        includeCharts: form.includeCharts,
        includeNotes: form.includeNotes,
      };
      return opts;
    }
  }
}

interface ReportOptionsPanelProps {
  kind: ReportKind;
  data: HisabData;
  uiLang: Language;
  form: ReportOptionsFormState;
  onPatchForm: (patch: Partial<ReportOptionsFormState>) => void;
}

const MonthChevronPicker: React.FC<{
  value: string;
  uiLang: Language;
  onChange: (next: string) => void;
}> = ({ value, uiLang, onChange }) => {
  const isEn = uiLang === 'en';
  return (
    <div className="flex items-center justify-between gap-2 bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] rounded-[14px] p-1.5">
      <button
        type="button"
        onClick={() => onChange(getPrevMonthKey(value))}
        aria-label={isEn ? 'Previous month' : 'আগের মাস'}
        className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/60 dark:hover:bg-[#FF4D94]/10"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <span className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
        {formatBengaliMonthYear(value, uiLang)}
      </span>
      <button
        type="button"
        onClick={() => onChange(getNextMonthKey(value))}
        aria-label={isEn ? 'Next month' : 'পরের মাস'}
        className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/60 dark:hover:bg-[#FF4D94]/10"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
};

const DateRangeInputs: React.FC<{
  from: string;
  to: string;
  uiLang: Language;
  onChangeFrom: (v: string) => void;
  onChangeTo: (v: string) => void;
}> = ({ from, to, uiLang, onChangeFrom, onChangeTo }) => {
  const isEn = uiLang === 'en';
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <div>
        <label className="block text-[11px] font-semibold text-[#7A8190] dark:text-slate-400 mb-1">
          {isEn ? 'From Date' : 'শুরুর তারিখ'}
        </label>
        <input
          type="date"
          value={from}
          onChange={(e) => {
            if (e.target.value) onChangeFrom(e.target.value);
          }}
          className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
        />
      </div>
      <div>
        <label className="block text-[11px] font-semibold text-[#7A8190] dark:text-slate-400 mb-1">
          {isEn ? 'To Date' : 'শেষ তারিখ'}
        </label>
        <input
          type="date"
          value={to}
          onChange={(e) => {
            if (e.target.value) onChangeTo(e.target.value);
          }}
          className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
        />
      </div>
    </div>
  );
};

export const ReportOptionsPanel: React.FC<ReportOptionsPanelProps> = ({
  kind,
  data,
  uiLang,
  form,
  onPatchForm,
}) => {
  const isEn = uiLang === 'en';
  const todayIso = getTodayISO();
  const currentMonth = getCurrentMonthKey();

  const sortedTrips = useMemo(
    () =>
      [...(data.bazarHistory || [])].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
      ),
    [data.bazarHistory]
  );
  const sortedErrands = useMemo(
    () =>
      [...(data.errands || [])].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
      ),
    [data.errands]
  );

  const bazarCatalog = useMemo(
    () => resolveBazarCatalog(data.bazarCustomNodes),
    [data.bazarCustomNodes]
  );

  const errandCategories = useMemo(() => {
    const raw =
      data.errandCategories && data.errandCategories.length > 0
        ? data.errandCategories
        : buildInitialErrandCategories(data.customCategories);
    const unique: typeof raw = [];
    for (const c of raw) {
      if (!hasErrandCategoryConflict(unique, c)) unique.push(c);
    }
    return unique;
  }, [data.errandCategories, data.customCategories]);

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
    [data.customParentCategories, data.categoryOverrides, data.hiddenCategoryIds, data.categoryOrder]
  );

  const selectedExpParent = useMemo(() => {
    if (!form.expenseCategoryFilter || form.expenseCategoryFilter === 'all') return 'all';
    if (form.expenseCategoryFilter.includes('::')) {
      return form.expenseCategoryFilter.split('::')[0];
    }
    return form.expenseCategoryFilter;
  }, [form.expenseCategoryFilter]);

  const selectedExpSub = useMemo(() => {
    if (!form.expenseCategoryFilter || !form.expenseCategoryFilter.includes('::')) return 'all';
    return form.expenseCategoryFilter.split('::')[1] || 'all';
  }, [form.expenseCategoryFilter]);

  const subCategoriesForSelectedParent = useMemo(() => {
    if (selectedExpParent === 'all') return [];
    return getSubCategoriesForParent(
      selectedExpParent,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides,
      undefined,
      data.categoryOrder
    );
  }, [
    selectedExpParent,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    data.categoryOrder,
  ]);

  const loanPartyChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of data.friends || []) {
      map.set(`friend:${f.id}`, f.name);
    }
    for (const l of data.loans || []) {
      const k = `lender:${l.lenderName.trim().toLowerCase()}`;
      if (!map.has(k)) map.set(k, l.lenderName);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [data.friends, data.loans]);

  const showTwoLevelExpenseCatFilter =
    kind === 'daily' || kind === 'monthly' || kind === 'estimated';

  return (
    <div className="space-y-3">
      {/* Period / Subject Section */}
      {kind !== 'savings' && (
        <section className="rounded-[16px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3.5 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
            <Calendar className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
            <span>
              {kind === 'account'
                ? isEn
                  ? 'Select Account & Period'
                  : 'অ্যাকাউন্ট ও সময়কাল বেছে নিন'
                : kind === 'monthly' ||
                    kind === 'estimated' ||
                    kind === 'upcoming' ||
                    kind === 'month_end' ||
                    kind === 'real_cost'
                  ? isEn
                    ? 'Select Month'
                    : 'মাস বেছে নিন'
                  : isEn
                    ? 'Select Period'
                    : 'সময়কাল বেছে নিন'}
            </span>
          </div>

          {/* A. Daily */}
          {kind === 'daily' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onPatchForm({ dailyMode: 'single', dailyFrom: todayIso })
                  }
                  className={`min-h-[36px] px-3 rounded-[10px] text-xs font-semibold border transition-colors ${
                    form.dailyMode === 'single' && form.dailyFrom === todayIso
                      ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                      : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                  }`}
                >
                  {isEn ? 'Today' : 'আজ'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onPatchForm({ dailyMode: 'single', dailyFrom: getOffsetIsoDate(-1) })
                  }
                  className={`min-h-[36px] px-3 rounded-[10px] text-xs font-semibold border transition-colors ${
                    form.dailyMode === 'single' && form.dailyFrom === getOffsetIsoDate(-1)
                      ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                      : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                  }`}
                >
                  {isEn ? 'Yesterday' : 'গতকাল'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onPatchForm({
                      dailyMode: 'range',
                      dailyFrom: getOffsetIsoDate(-6),
                      dailyTo: todayIso,
                    })
                  }
                  className={`min-h-[36px] px-3 rounded-[10px] text-xs font-semibold border transition-colors ${
                    form.dailyMode === 'range'
                      ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                      : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                  }`}
                >
                  {isEn ? 'This Week / Range' : 'এই সপ্তাহ / তারিখ সীমা'}
                </button>
              </div>
              {form.dailyMode === 'single' ? (
                <div>
                  <label className="block text-[11px] font-semibold text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Date' : 'তারিখ'}
                  </label>
                  <input
                    type="date"
                    value={form.dailyFrom}
                    onChange={(e) => {
                      if (e.target.value) onPatchForm({ dailyFrom: e.target.value });
                    }}
                    className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                  />
                </div>
              ) : (
                <DateRangeInputs
                  from={form.dailyFrom}
                  to={form.dailyTo}
                  uiLang={uiLang}
                  onChangeFrom={(v) => onPatchForm({ dailyFrom: v })}
                  onChangeTo={(v) => onPatchForm({ dailyTo: v })}
                />
              )}
            </div>
          )}

          {/* B / J / M Month Picker */}
          {(kind === 'monthly' || kind === 'month_end' || kind === 'real_cost') && (
            <MonthChevronPicker
              value={form.monthKey}
              uiLang={uiLang}
              onChange={(next) => onPatchForm({ monthKey: next })}
            />
          )}

          {/* D. Estimated */}
          {kind === 'estimated' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onPatchForm({ estimatedMonthKey: currentMonth })}
                  className={`min-h-[36px] px-3 rounded-[10px] text-xs font-semibold border transition-colors ${
                    form.estimatedMonthKey === currentMonth
                      ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                      : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                  }`}
                >
                  {isEn ? 'This Month' : 'চলতি মাস'}
                </button>
                <button
                  type="button"
                  onClick={() => onPatchForm({ estimatedMonthKey: getNextMonthKey(currentMonth) })}
                  className={`min-h-[36px] px-3 rounded-[10px] text-xs font-semibold border transition-colors ${
                    form.estimatedMonthKey === getNextMonthKey(currentMonth)
                      ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                      : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                  }`}
                >
                  {isEn ? 'Next Month' : 'আগামী মাস'}
                </button>
              </div>
              <MonthChevronPicker
                value={form.estimatedMonthKey}
                uiLang={uiLang}
                onChange={(next) => onPatchForm({ estimatedMonthKey: next })}
              />
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'all', bn: 'সব আইটেম', en: 'All Items' },
                    { id: 'pending', bn: 'শুধু বাকি', en: 'Pending' },
                    { id: 'completed', bn: 'হয়ে যাওয়া', en: 'Done Only' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onPatchForm({ estimatedStatus: st.id })}
                    className={`min-h-[38px] px-1.5 rounded-[10px] text-[11px] font-semibold border transition-colors ${
                      form.estimatedStatus === st.id
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                    }`}
                  >
                    {isEn ? st.en : st.bn}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* C. Family (Bazar + Errands unified) */}
          {kind === 'family' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'month', bn: 'মাসিক', en: 'Month' },
                    { id: 'range', bn: 'তারিখ সীমা', en: 'Range' },
                    { id: 'trip', bn: 'নির্দিষ্ট বাজার', en: 'Single Trip' },
                    { id: 'errand', bn: 'নির্দিষ্ট কাজ', en: 'Single Errand' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onPatchForm({ familyMode: m.id })}
                    className={`min-h-[38px] px-2 rounded-[10px] text-xs font-semibold border transition-colors ${
                      form.familyMode === m.id
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                    }`}
                  >
                    {isEn ? m.en : m.bn}
                  </button>
                ))}
              </div>

              {(form.familyMode === 'month' || form.familyMode === 'range') && (
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'all', bn: 'দুটোই (বাজার + কাজ)', en: 'Both' },
                      { id: 'bazar', bn: 'শুধু বাজার', en: 'Bazar Only' },
                      { id: 'errands', bn: 'শুধু কাজ', en: 'Errands Only' },
                    ] as const
                  ).map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => onPatchForm({ familyScope: sc.id })}
                      className={`min-h-[36px] px-2 rounded-[10px] text-[11px] font-semibold border transition-colors ${
                        form.familyScope === sc.id
                          ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#FF4D94]/15 text-[#E2136E] dark:text-[#FF4D94]'
                          : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-slate-400'
                      }`}
                    >
                      {isEn ? sc.en : sc.bn}
                    </button>
                  ))}
                </div>
              )}

              {form.familyMode === 'trip' && (
                <div>
                  {sortedTrips.length === 0 ? (
                    <p className="text-xs text-amber-800 dark:text-amber-300 bg-[#F5A524]/15 rounded-[12px] p-3">
                      {isEn
                        ? 'No finished Bazar trips found yet. Finish a trip from the Bazar list first.'
                        : 'এখনো কোনো বাজার শেষ করা হয়নি। বাজার লিস্ট থেকে "বাজার শেষ" করলে এখানে পাওয়া যাবে।'}
                    </p>
                  ) : (
                    <select
                      value={form.familyTripId || sortedTrips[0]?.id || ''}
                      onChange={(e) => onPatchForm({ familyTripId: e.target.value })}
                      className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                    >
                      {sortedTrips.map((t) => (
                        <option key={t.id} value={t.id}>
                          {formatBengaliDate(t.date, false, uiLang)} ·{' '}
                          {formatTaka(t.totalSpent, { lang: uiLang })}
                          {t.fromWhom ? ` (${t.fromWhom})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {form.familyMode === 'errand' && (
                <div>
                  {sortedErrands.length === 0 ? (
                    <p className="text-xs text-amber-800 dark:text-amber-300 bg-[#F5A524]/15 rounded-[12px] p-3">
                      {isEn
                        ? 'No family errands found yet. Add an errand in Family → Errands first.'
                        : 'এখনো কোনো ফ্যামিলি কাজ যোগ করা হয়নি। ফ্যামিলি → কাজ ট্যাব থেকে যোগ করুন।'}
                    </p>
                  ) : (
                    <select
                      value={form.familyErrandId || sortedErrands[0]?.id || ''}
                      onChange={(e) => onPatchForm({ familyErrandId: e.target.value })}
                      className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                    >
                      {sortedErrands.map((err) => {
                        const tot = err.lines.reduce((s, l) => s + l.amount, 0);
                        return (
                          <option key={err.id} value={err.id}>
                            {err.title} · {formatBengaliDate(err.date, false, uiLang)} ·{' '}
                            {formatTaka(tot, { lang: uiLang })}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>
              )}

              {form.familyMode === 'month' && (
                <MonthChevronPicker
                  value={form.familyMonthKey}
                  uiLang={uiLang}
                  onChange={(next) => onPatchForm({ familyMonthKey: next })}
                />
              )}

              {form.familyMode === 'range' && (
                <DateRangeInputs
                  from={form.familyFrom}
                  to={form.familyTo}
                  uiLang={uiLang}
                  onChangeFrom={(v) => onPatchForm({ familyFrom: v })}
                  onChangeTo={(v) => onPatchForm({ familyTo: v })}
                />
              )}
            </div>
          )}

          {/* E. Balance */}
          {kind === 'balance' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'month', bn: 'মাসিক', en: 'Month' },
                    { id: 'range', bn: 'তারিখ সীমা', en: 'Date Range' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onPatchForm({ balanceMode: m.id })}
                    className={`min-h-[38px] px-2 rounded-[10px] text-xs font-semibold border transition-colors ${
                      form.balanceMode === m.id
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                    }`}
                  >
                    {isEn ? m.en : m.bn}
                  </button>
                ))}
              </div>
              {form.balanceMode === 'month' ? (
                <MonthChevronPicker
                  value={form.balanceMonthKey}
                  uiLang={uiLang}
                  onChange={(next) => onPatchForm({ balanceMonthKey: next })}
                />
              ) : (
                <DateRangeInputs
                  from={form.balanceFrom}
                  to={form.balanceTo}
                  uiLang={uiLang}
                  onChangeFrom={(v) => onPatchForm({ balanceFrom: v })}
                  onChangeTo={(v) => onPatchForm({ balanceTo: v })}
                />
              )}
            </div>
          )}

          {/* F. Debts */}
          {kind === 'debts' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'open', bn: 'বর্তমান বকেয়া (এখন)', en: 'Open Balances (Now)' },
                    { id: 'range', bn: 'তারিখ সীমা', en: 'Date Range' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onPatchForm({ debtsMode: m.id })}
                    className={`min-h-[38px] px-2 rounded-[10px] text-xs font-semibold border transition-colors ${
                      form.debtsMode === m.id
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                    }`}
                  >
                    {isEn ? m.en : m.bn}
                  </button>
                ))}
              </div>
              {form.debtsMode === 'range' && (
                <DateRangeInputs
                  from={form.debtsFrom}
                  to={form.debtsTo}
                  uiLang={uiLang}
                  onChangeFrom={(v) => onPatchForm({ debtsFrom: v })}
                  onChangeTo={(v) => onPatchForm({ debtsTo: v })}
                />
              )}
            </div>
          )}

          {/* G. Loans & Credit */}
          {kind === 'loans_credit' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'all', bn: 'সব সময়', en: 'All Time' },
                    { id: 'month', bn: 'মাসিক', en: 'Month' },
                    { id: 'range', bn: 'তারিখ সীমা', en: 'Range' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onPatchForm({ loansMode: m.id })}
                    className={`min-h-[38px] px-2 rounded-[10px] text-xs font-semibold border transition-colors ${
                      form.loansMode === m.id
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                    }`}
                  >
                    {isEn ? m.en : m.bn}
                  </button>
                ))}
              </div>
              {form.loansMode === 'month' && (
                <MonthChevronPicker
                  value={form.loansMonthKey}
                  uiLang={uiLang}
                  onChange={(next) => onPatchForm({ loansMonthKey: next })}
                />
              )}
              {form.loansMode === 'range' && (
                <DateRangeInputs
                  from={form.loansFrom}
                  to={form.loansTo}
                  uiLang={uiLang}
                  onChangeFrom={(v) => onPatchForm({ loansFrom: v })}
                  onChangeTo={(v) => onPatchForm({ loansTo: v })}
                />
              )}
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'all', bn: 'সব অবস্থা', en: 'All' },
                    { id: 'unsettled', bn: 'বকেয়া', en: 'Unsettled' },
                    { id: 'settled', bn: 'পরিশোধিত', en: 'Settled' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onPatchForm({ loansStatus: st.id })}
                    className={`min-h-[36px] px-2 rounded-[10px] text-[11px] font-semibold border transition-colors ${
                      form.loansStatus === st.id
                        ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#FF4D94]/15 text-[#E2136E] dark:text-[#FF4D94]'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-slate-400'
                    }`}
                  >
                    {isEn ? st.en : st.bn}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* H. Upcoming */}
          {kind === 'upcoming' && (
            <div className="space-y-2.5">
              <MonthChevronPicker
                value={form.upcomingMonthKey}
                uiLang={uiLang}
                onChange={(next) => onPatchForm({ upcomingMonthKey: next })}
              />
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'both', bn: 'ফিক্সড + সম্ভাব্য', en: 'Both' },
                    { id: 'fixed', bn: 'শুধু ফিক্সড বিল', en: 'Fixed Bills' },
                    { id: 'estimated', bn: 'শুধু সম্ভাব্য', en: 'Estimated' },
                  ] as const
                ).map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => onPatchForm({ upcomingSection: sec.id })}
                    className={`min-h-[36px] px-2 rounded-[10px] text-[11px] font-semibold border transition-colors ${
                      form.upcomingSection === sec.id
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                    }`}
                  >
                    {isEn ? sec.en : sec.bn}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'all', bn: 'সব', en: 'All' },
                    { id: 'pending', bn: 'শুধু বাকি', en: 'Pending' },
                    { id: 'paid', bn: 'পরিশোধিত', en: 'Paid' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onPatchForm({ upcomingStatus: st.id })}
                    className={`min-h-[34px] px-2 rounded-[10px] text-[11px] font-semibold border transition-colors ${
                      form.upcomingStatus === st.id
                        ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#FF4D94]/15 text-[#E2136E] dark:text-[#FF4D94]'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-slate-400'
                    }`}
                  >
                    {isEn ? st.en : st.bn}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* K. Category */}
          {kind === 'category' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'month', bn: 'মাসিক', en: 'Month' },
                    { id: 'range', bn: 'তারিখ সীমা', en: 'Date Range' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onPatchForm({ categoryMode: m.id })}
                    className={`min-h-[38px] px-2 rounded-[10px] text-xs font-semibold border transition-colors ${
                      form.categoryMode === m.id
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                    }`}
                  >
                    {isEn ? m.en : m.bn}
                  </button>
                ))}
              </div>
              {form.categoryMode === 'month' ? (
                <MonthChevronPicker
                  value={form.categoryMonthKey}
                  uiLang={uiLang}
                  onChange={(next) => onPatchForm({ categoryMonthKey: next })}
                />
              ) : (
                <DateRangeInputs
                  from={form.categoryFrom}
                  to={form.categoryTo}
                  uiLang={uiLang}
                  onChangeFrom={(v) => onPatchForm({ categoryFrom: v })}
                  onChangeTo={(v) => onPatchForm({ categoryTo: v })}
                />
              )}
              <div>
                <p className="text-[11px] font-semibold text-[#7A8190] dark:text-slate-400 mb-1.5">
                  {isEn
                    ? 'Pick 1 or more categories (leave empty for all):'
                    : '১ বা একাধিক ক্যাটাগরি বেছে নিন (খালি রাখলে সব):'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {parentCategories.map((p) => {
                    const picked = form.categoryIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          const next = picked
                            ? form.categoryIds.filter((x) => x !== p.id)
                            : [...form.categoryIds, p.id];
                          onPatchForm({ categoryIds: next });
                        }}
                        className={`min-h-[34px] px-2.5 rounded-[10px] text-xs font-semibold border transition-colors ${
                          picked
                            ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                            : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                        }`}
                      >
                        {p.emoji} {isEn ? p.nameEn : p.nameBn}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* L. Account */}
          {kind === 'account' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(['bkash', 'bank', 'cash', 'reserve'] as const).map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    onClick={() => onPatchForm({ accountId: acc })}
                    className={`min-h-[40px] px-2 rounded-[10px] text-xs font-bold border transition-colors ${
                      form.accountId === acc
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                    }`}
                  >
                    {getAccountLabel(acc, uiLang)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'month', bn: 'মাসিক', en: 'Month' },
                    { id: 'range', bn: 'তারিখ সীমা', en: 'Date Range' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onPatchForm({ accountMode: m.id })}
                    className={`min-h-[38px] px-2 rounded-[10px] text-xs font-semibold border transition-colors ${
                      form.accountMode === m.id
                        ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#FF4D94]/15 text-[#E2136E] dark:text-[#FF4D94]'
                        : 'bg-white dark:bg-[#1C1923] border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-slate-400'
                    }`}
                  >
                    {isEn ? m.en : m.bn}
                  </button>
                ))}
              </div>
              {form.accountMode === 'month' ? (
                <MonthChevronPicker
                  value={form.accountMonthKey}
                  uiLang={uiLang}
                  onChange={(next) => onPatchForm({ accountMonthKey: next })}
                />
              ) : (
                <DateRangeInputs
                  from={form.accountFrom}
                  to={form.accountTo}
                  uiLang={uiLang}
                  onChangeFrom={(v) => onPatchForm({ accountFrom: v })}
                  onChangeTo={(v) => onPatchForm({ accountTo: v })}
                />
              )}
            </div>
          )}
        </section>
      )}

      {/* Report Options & Specific Filters */}
      <section className="rounded-[16px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
          <SlidersHorizontal className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94]" />
          <span>{isEn ? 'Report Options' : 'রিপোর্ট অপশন'}</span>
        </div>

        {/* Language Toggle */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
            {isEn ? 'Report Language' : 'রিপোর্টের ভাষা'}
          </span>
          <div className="grid grid-cols-2 gap-1 bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] rounded-[12px] p-1">
            <button
              type="button"
              onClick={() => onPatchForm({ reportLang: 'bn' })}
              className={`min-h-[34px] px-3 rounded-[9px] text-xs font-bold transition-colors ${
                form.reportLang === 'bn'
                  ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white shadow-xs'
                  : 'text-[#7A8190] dark:text-slate-300'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => onPatchForm({ reportLang: 'en' })}
              className={`min-h-[34px] px-3 rounded-[9px] text-xs font-bold transition-colors ${
                form.reportLang === 'en'
                  ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white shadow-xs'
                  : 'text-[#7A8190] dark:text-slate-300'
              }`}
            >
              English
            </button>
          </div>
        </div>

        {/* Expense 2-level Category Filter (A, B, D) */}
        {showTwoLevelExpenseCatFilter && (
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Category Filter' : 'ক্যাটাগরি ফিল্টার'}
            </label>
            <div className="space-y-2">
              <select
                value={selectedExpParent}
                onChange={(e) => {
                  const nextParent = e.target.value;
                  onPatchForm({
                    expenseCategoryFilter: nextParent === 'all' ? 'all' : nextParent,
                  });
                }}
                className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
              >
                <option value="all">{isEn ? 'All Categories' : 'সব ক্যাটাগরি'}</option>
                {parentCategories.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.emoji} {isEn ? p.nameEn : p.nameBn}
                  </option>
                ))}
              </select>
              {selectedExpParent !== 'all' && subCategoriesForSelectedParent.length > 0 && (
                <select
                  value={selectedExpSub}
                  onChange={(e) => {
                    const nextSub = e.target.value;
                    onPatchForm({
                      expenseCategoryFilter:
                        nextSub === 'all'
                          ? selectedExpParent
                          : `${selectedExpParent}::${nextSub}`,
                    });
                  }}
                  className="w-full min-h-[40px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                >
                  <option value="all">
                    {isEn ? 'All Sub-categories' : 'সব উপ-ক্যাটাগরি'}
                  </option>
                  {subCategoriesForSelectedParent.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.emoji || ''} {isEn ? s.nameEn : s.nameBn}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}

        {/* Family Category Filter (C) */}
        {kind === 'family' && (
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Category Filter' : 'ক্যাটাগরি ফিল্টার'}
            </label>
            <select
              value={form.familyCatFilter}
              onChange={(e) => onPatchForm({ familyCatFilter: e.target.value })}
              className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            >
              <option value="all">{isEn ? 'All Categories' : 'সব ক্যাটাগরি'}</option>
              <optgroup label={isEn ? 'Family Errand Categories' : 'ফ্যামিলি কাজের ক্যাটাগরি'}>
                {errandCategories.map((ec) => (
                  <option key={ec.id} value={`errand:${ec.id}`}>
                    {ec.emoji} {isEn ? ec.nameEn : ec.nameBn}
                  </option>
                ))}
              </optgroup>
              <optgroup label={isEn ? 'Bazar Categories' : 'বাজারের ক্যাটাগরি'}>
                {bazarCatalog.l1.map((l1) => (
                  <option key={l1.id} value={`bazar:${l1.id}`}>
                    {getBazarNodeName(l1, uiLang)}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        )}

        {/* Balance Account Filter (E) */}
        {kind === 'balance' && (
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Account Filter' : 'অ্যাকাউন্ট ফিল্টার'}
            </label>
            <select
              value={form.balanceAccountFilter}
              onChange={(e) =>
                onPatchForm({ balanceAccountFilter: e.target.value as CashOrReserveAccountId | 'all' })
              }
              className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            >
              <option value="all">{isEn ? 'All Spendable Accounts' : 'সব খরচযোগ্য অ্যাকাউন্ট'}</option>
              {(['bkash', 'bank', 'cash', 'reserve'] as const).map((acc) => (
                <option key={acc} value={acc}>
                  {getAccountLabel(acc, uiLang)}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Debts Person Filter (F) */}
        {kind === 'debts' && (
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Person / Store Filter' : 'ব্যক্তি / দোকান ফিল্টার'}
            </label>
            <select
              value={form.debtsPersonFilter}
              onChange={(e) => onPatchForm({ debtsPersonFilter: e.target.value })}
              className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            >
              <option value="all">{isEn ? 'All People & Stores' : 'সব ব্যক্তি ও দোকান'}</option>
              {data.friends.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Loans & Credit Party Filter (G) */}
        {kind === 'loans_credit' && (
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Person / Store / Lender Filter' : 'দোকান / ব্যক্তি / ঋণদাতা ফিল্টার'}
            </label>
            <select
              value={form.loansPartyFilter}
              onChange={(e) => onPatchForm({ loansPartyFilter: e.target.value })}
              className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            >
              <option value="all">{isEn ? 'All Parties' : 'সকল পক্ষ'}</option>
              {loanPartyChoices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Reserve & Goals Filter (I) */}
        {kind === 'savings' && (
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Reserve / Purpose Filter' : 'রিজার্ভ / উদ্দেশ্য ফিল্টার'}
            </label>
            <select
              value={form.savingsGoalFilter}
              onChange={(e) => onPatchForm({ savingsGoalFilter: e.target.value })}
              className="w-full min-h-[42px] px-3 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            >
              <option value="all">{isEn ? 'Reserve & All Goals' : 'রিজার্ভ ও সব লক্ষ্য'}</option>
              <option value="__general__">{isEn ? 'General Reserve Only' : 'শুধু সাধারণ রিজার্ভ'}</option>
              {(data.savingsGoals || []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Charts & Notes Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {kind !== 'account' && (
            <label className="flex items-center justify-between gap-2 p-2.5 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] cursor-pointer">
              <span className="text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Include Charts' : 'চার্ট যোগ করুন'}
              </span>
              <input
                type="checkbox"
                checked={form.includeCharts}
                onChange={(e) => onPatchForm({ includeCharts: e.target.checked })}
                className="w-4 h-4 accent-[#E2136E]"
              />
            </label>
          )}
          <label className="flex items-center justify-between gap-2 p-2.5 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] cursor-pointer">
            <span className="text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Include Notes' : 'নোট দেখান'}
            </span>
            <input
              type="checkbox"
              checked={form.includeNotes}
              onChange={(e) => onPatchForm({ includeNotes: e.target.checked })}
              className="w-4 h-4 accent-[#E2136E]"
            />
          </label>
        </div>
      </section>
    </div>
  );
};
