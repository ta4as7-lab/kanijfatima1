import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FileText,
  Flame,
  Image as ImageIcon,
  Sparkles,
} from 'lucide-react';
import { AccountId, CashOrReserveAccountId, ExpenseEntry, HisabData, Language } from '../types';
import {
  ACCOUNT_COLORS,
  ALL_ACCOUNTS,
  computeLoanTotals,
  computeNoSpendStats,
  daysBetween,
  formatBengaliDate,
  formatBengaliMonthYear,
  formatDigits,
  formatPercent,
  formatTaka,
  getAccountLabel,
  getBazarExtraDebtSummary,
  getCurrentMonthKey,
  getDaysInMonth,
  getMonthKeyFromDate,
  getNextMonthKey,
  getPrevMonthKey,
  getTodayISO,
  roundMoney,
} from '../utils/bengali';
import {
  getIncomeSourceColor,
  getIncomeSourceLabel,
  getParentCategoryDef,
  getSubCategoryDef,
  getTwoLevelCategoryDisplay,
  normalizeIncomeSource,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { CategoryIcon } from './CategoryIcon';
import { MonthEndSummaryModal } from './MonthEndSummaryModal';
import { computeMonthBalances } from '../utils/balanceCarryForward';

interface ReportsViewProps {
  data: HisabData;
  expenses: ExpenseEntry[];
  lang: Language;
  selectedMonth: string;
  onChangeMonth: (monthKey: string) => void;
  onOpenReportImage?: () => void;
  onOpenReportPdf?: () => void;
  onToggleCloseMonth?: (monthKey: string) => void;
  onNotify: (msg: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  data,
  expenses,
  lang,
  selectedMonth,
  onChangeMonth,
  onOpenReportImage,
  onOpenReportPdf,
  onToggleCloseMonth,
  onNotify,
}) => {
  const isEn = lang === 'en';
  const today = getTodayISO();
  const currentMonth = getCurrentMonthKey();
  const [chartLevel, setChartLevel] = useState<'category' | 'subCategory'>('category');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const monthExpenses = useMemo(
    () => expenses.filter((e) => getMonthKeyFromDate(e.date) === selectedMonth),
    [expenses, selectedMonth]
  );

  const monthIncomes = useMemo(
    () =>
      data.incomes.filter(
        (i) => i.monthKey === selectedMonth || getMonthKeyFromDate(i.date) === selectedMonth
      ),
    [data.incomes, selectedMonth]
  );

  const totalSpent = useMemo(
    () => monthExpenses.reduce((sum, e) => sum + e.amount, 0),
    [monthExpenses]
  );

  const totalIncome = useMemo(
    () => monthIncomes.reduce((sum, i) => sum + i.amount, 0),
    [monthIncomes]
  );

  const categoryData = useMemo(() => {
    const parentTotals = new Map<
      string,
      { amount: number; subs: Map<string, number> }
    >();
    for (const e of monthExpenses) {
      const pair = resolveTwoLevelCategory(
        e.category,
        e.subCategory,
        data.customCategories,
        data.customParentCategories
      );
      let entry = parentTotals.get(pair.category);
      if (!entry) {
        entry = { amount: 0, subs: new Map() };
        parentTotals.set(pair.category, entry);
      }
      entry.amount += e.amount;
      entry.subs.set(pair.subCategory, (entry.subs.get(pair.subCategory) || 0) + e.amount);
    }
    return Array.from(parentTotals.entries())
      .map(([category, info]) => {
        const pDef = getParentCategoryDef(
          category,
          data.customParentCategories,
          data.categoryOverrides
        );
        const subLines = Array.from(info.subs.entries())
          .map(([subCategory, subAmt]) => {
            const sDef = getSubCategoryDef(
              category,
              subCategory,
              data.customCategories,
              data.customParentCategories,
              data.categoryOverrides
            );
            return {
              subCategory,
              label: isEn ? sDef.nameEn || sDef.nameBn : sDef.nameBn || sDef.nameEn,
              emoji: sDef.emoji || pDef.emoji,
              amount: subAmt,
              percent: info.amount > 0 ? (subAmt / info.amount) * 100 : 0,
            };
          })
          .filter((s) => s.amount > 0)
          .sort((a, b) => b.amount - a.amount);
        return {
          key: category,
          category,
          subCategory: undefined as string | undefined,
          label: isEn ? pDef.nameEn || pDef.nameBn : pDef.nameBn || pDef.nameEn,
          secondaryLabel: '',
          amount: info.amount,
          percent: totalSpent > 0 ? (info.amount / totalSpent) * 100 : 0,
          color: pDef.color,
          subLines,
        };
      })
      .filter((d) => d.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [
    monthExpenses,
    totalSpent,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    isEn,
  ]);

  const subCategoryData = useMemo(() => {
    const map = new Map<string, { category: string; subCategory: string; amount: number }>();
    for (const e of monthExpenses) {
      const pair = resolveTwoLevelCategory(
        e.category,
        e.subCategory,
        data.customCategories,
        data.customParentCategories
      );
      const key = `${pair.category}::${pair.subCategory}`;
      const existing = map.get(key);
      if (existing) {
        existing.amount += e.amount;
      } else {
        map.set(key, {
          category: pair.category,
          subCategory: pair.subCategory,
          amount: e.amount,
        });
      }
    }
    return Array.from(map.entries())
      .map(([key, item]) => {
        const disp = getTwoLevelCategoryDisplay(
          item.category,
          item.subCategory,
          lang,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides
        );
        return {
          key,
          category: item.category,
          subCategory: item.subCategory,
          label: disp.subCategoryLabel,
          secondaryLabel: disp.categoryLabel,
          amount: item.amount,
          percent: totalSpent > 0 ? (item.amount / totalSpent) * 100 : 0,
          color: disp.color,
          subLines: [] as {
            subCategory: string;
            label: string;
            emoji: string;
            amount: number;
            percent: number;
          }[],
        };
      })
      .filter((d) => d.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [
    monthExpenses,
    totalSpent,
    lang,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
  ]);

  const activeChartData = chartLevel === 'category' ? categoryData : subCategoryData;

  const incomeSourceBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const inc of monthIncomes) {
      const src = normalizeIncomeSource(inc.source);
      map.set(src, (map.get(src) || 0) + inc.amount);
    }
    return Array.from(map.entries())
      .map(([source, amount]) => ({
        source,
        label: getIncomeSourceLabel(source, lang),
        color: getIncomeSourceColor(source),
        amount,
        percent: totalIncome > 0 ? (amount / totalIncome) * 100 : 0,
      }))
      .filter((d) => d.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [monthIncomes, totalIncome, lang]);

  const accountBreakdown = useMemo(() => {
    const map: Partial<Record<CashOrReserveAccountId | AccountId, number>> = { bkash: 0, bank: 0, cash: 0, reserve: 0, loan: 0 };
    for (const e of monthExpenses) {
      const acc = e.account || 'cash';
      map[acc] = (map[acc] || 0) + e.amount;
    }
    return ALL_ACCOUNTS.map((acc) => ({
      account: acc,
      amount: map[acc] || 0,
      percent: totalSpent > 0 ? ((map[acc] || 0) / totalSpent) * 100 : 0,
      color: ACCOUNT_COLORS[acc],
    }));
  }, [monthExpenses, totalSpent]);

  const loanStats = useMemo(() => computeLoanTotals(data), [data]);
  const noSpendStats = useMemo(() => computeNoSpendStats(data, today), [data, today]);
  const monthBalances = useMemo(
    () => computeMonthBalances(data, selectedMonth),
    [data, selectedMonth]
  );

  const familyStats = useMemo(() => {
    const tripsInMonth = (data.bazarHistory || []).filter(
      (t) => getMonthKeyFromDate(t.date) === selectedMonth
    );
    const errandsInMonth = (data.errands || []).filter(
      (err) =>
        getMonthKeyFromDate(err.date) === selectedMonth ||
        (err.lines || []).some((l) => getMonthKeyFromDate(l.date) === selectedMonth)
    );

    const bazarTotal = roundMoney(tripsInMonth.reduce((s, t) => s + t.totalSpent, 0));
    let errandTotal = 0;
    let homeMoneySpent = 0;
    let ownMoneySpent = 0;
    let pendingDue = 0;

    for (const trip of tripsInMonth) {
      const isHome =
        (trip.sourceType || (trip.linkedExpenseIds.length === 0 ? 'home_budget' : 'own_money')) ===
        'home_budget';
      if (isHome) {
        const extra = trip.extraAmount || 0;
        const homePart =
          trip.budget > 0
            ? Math.min(trip.totalSpent, trip.budget)
            : Math.max(0, trip.totalSpent - extra);
        homeMoneySpent += homePart;
        ownMoneySpent += Math.max(0, trip.totalSpent - homePart);
      } else {
        ownMoneySpent += trip.totalSpent;
      }
      if (trip.linkedDebtTxId) {
        const dtx = data.debtTransactions.find((d) => d.id === trip.linkedDebtTxId);
        if (dtx) pendingDue += getBazarExtraDebtSummary(dtx).remaining;
      }
    }

    for (const err of errandsInMonth) {
      for (const l of err.lines || []) {
        if (getMonthKeyFromDate(l.date) !== selectedMonth) continue;
        errandTotal += l.amount;
        if (l.paidFrom === 'home_budget') homeMoneySpent += l.amount;
        else ownMoneySpent += l.amount;
      }
      if (getMonthKeyFromDate(err.date) === selectedMonth && err.linkedDebtTxId) {
        const dtx = data.debtTransactions.find((d) => d.id === err.linkedDebtTxId);
        if (dtx) pendingDue += getBazarExtraDebtSummary(dtx).remaining;
      }
    }

    return {
      hasAny: tripsInMonth.length > 0 || errandsInMonth.length > 0,
      bazarTotal,
      errandTotal: roundMoney(errandTotal),
      totalFamily: roundMoney(bazarTotal + errandTotal),
      homeMoneySpent: roundMoney(homeMoneySpent),
      ownMoneySpent: roundMoney(ownMoneySpent),
      pendingDue: roundMoney(pendingDue),
    };
  }, [data.bazarHistory, data.errands, data.debtTransactions, selectedMonth]);

  const pieSlices = useMemo(() => {
    const radius = 70;
    const circumference = 2 * Math.PI * radius;
    const gap = activeChartData.length > 1 ? 3 : 0;
    let offset = 0;
    return activeChartData.map((d) => {
      const rawLen = (d.percent / 100) * circumference;
      const len = Math.max(0, rawLen - gap);
      const slice = {
        ...d,
        dasharray: `${len} ${circumference}`,
        dashoffset: -offset,
      };
      offset += rawLen;
      return slice;
    });
  }, [activeChartData]);

  const daysInMonth = getDaysInMonth(selectedMonth);
  const dailyData = useMemo(() => {
    const totals = Array.from({ length: daysInMonth }, () => 0);
    for (const e of monthExpenses) {
      const dayIdx = Number(e.date.slice(8, 10)) - 1;
      if (dayIdx >= 0 && dayIdx < daysInMonth) {
        totals[dayIdx] += e.amount;
      }
    }
    const maxVal = Math.max(...totals, 1);
    return totals.map((amount, idx) => ({
      day: idx + 1,
      amount,
      heightPct: (amount / maxVal) * 100,
    }));
  }, [monthExpenses, daysInMonth]);

  const calendarCells = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const firstDow = new Date(y, m - 1, 1).getDay(); // 0=Sun..6=Sat
    // Shift so Saturday is column 0 (Bangladesh week)
    const offset = (firstDow + 1) % 7;
    const cells: ({ day: number; iso: string; spent: number; tracked: boolean } | null)[] = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    let noSpendCount = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${selectedMonth}-${String(d).padStart(2, '0')}`;
      const spent = dailyData[d - 1]?.amount || 0;
      const tracked = iso <= today;
      if (tracked && spent === 0) noSpendCount++;
      cells.push({ day: d, iso, spent, tracked });
    }
    return { cells, noSpendCount };
  }, [selectedMonth, daysInMonth, dailyData, today]);

  const peakDay = useMemo(() => {
    let best = { day: 1, amount: 0 };
    for (const d of dailyData) {
      if (d.amount > best.amount) best = d;
    }
    return best;
  }, [dailyData]);

  const inspectedCategory = activeCategory
    ? activeChartData.find((c) => c.key === activeCategory) || activeChartData[0]
    : activeChartData[0];

  const inspectedDay = activeDay
    ? dailyData.find((d) => d.day === activeDay) || null
    : peakDay.amount > 0
      ? peakDay
      : null;

  const hasLoans = loanStats.totalBorrowed > 0 || loanStats.summaries.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] rounded-[14px] p-1 shadow-xs">
          <button
            type="button"
            onClick={() => {
              onChangeMonth(getPrevMonthKey(selectedMonth));
              setActiveDay(null);
              setActiveCategory(null);
            }}
            aria-label={isEn ? 'Previous month' : 'আগের মাস'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/60 dark:hover:bg-[#FF4D94]/10"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] whitespace-nowrap">
            {formatBengaliMonthYear(selectedMonth, lang)}
          </span>
          <button
            type="button"
            onClick={() => {
              onChangeMonth(getNextMonthKey(selectedMonth));
              setActiveDay(null);
              setActiveCategory(null);
            }}
            aria-label={isEn ? 'Next month' : 'পরের মাস'}
            disabled={selectedMonth >= currentMonth}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#1F2430] dark:text-[#F1EEF5] hover:bg-[#FDE7F1]/60 dark:hover:bg-[#FF4D94]/10 disabled:opacity-35 disabled:pointer-events-none"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="text-right">
          <span className="block text-[11px] font-medium text-[#7A8190] dark:text-slate-400">
            {isEn ? 'Total Spent' : 'মোট খরচ'}
          </span>
          <span className="text-base font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
            {formatTaka(totalSpent, { lang })}
          </span>
        </div>
      </div>

      {/* Report & Month-End Summary Actions */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onOpenReportImage?.()}
            className="min-h-[46px] px-3 py-1.5 rounded-[14px] wallet-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 min-w-0"
          >
            <ImageIcon className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
            <span className="truncate">{isEn ? 'Create report image' : 'রিপোর্ট ছবি করুন'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenReportPdf?.()}
            className="min-h-[46px] px-3 py-1.5 rounded-[14px] wallet-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 min-w-0"
          >
            <FileText className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
            <span className="truncate">{isEn ? 'Create PDF' : 'PDF তৈরি করুন'}</span>
          </button>
        </div>
        <button
          type="button"
          onClick={() => setSummaryOpen(true)}
          className="w-full min-h-[46px] px-3 py-1.5 rounded-[14px] wallet-btn-primary text-xs font-bold flex items-center justify-center gap-1.5 min-w-0"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span className="truncate">{isEn ? 'Month Summary' : 'মাসের সারসংক্ষেপ'}</span>
        </button>
      </div>

      {/* Monthly Balance Flow Card (Automatic Carry-Forward) */}
      <section className="wallet-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Monthly Balance Flow (Opening → Closing)' : 'মাসিক ব্যালেন্স প্রবাহ (শুরু ও শেষ)'}
            </h2>
            <p className="text-xs text-[#7A8190] dark:text-slate-400">
              {isEn ? 'Automatic carry-forward of previous month balance' : 'আগের মাসের শেষ ব্যালেন্সই এ মাসের শুরু (অটোমেটিক)'}
            </p>
          </div>
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E2136E]/10 text-[#E2136E] dark:text-[#FF4D94]">
            {isEn ? 'Auto Carry-Forward' : 'অটো ক্যারি'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
          <div className="p-2 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <span className="text-[#7A8190] dark:text-slate-400 text-[11px] block">{isEn ? 'Opening' : 'শুরুতে'}</span>
            <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums text-sm">
              {formatTaka(monthBalances.totalOpening, { lang })}
            </span>
          </div>
          <div className="p-2 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <span className="text-[#7A8190] dark:text-slate-400 text-[11px] block">{isEn ? '+ Income' : '+ মোট আয়'}</span>
            <span className="font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums text-sm">
              +{formatTaka(monthBalances.totalIncome, { lang })}
            </span>
          </div>
          <div className="p-2 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <span className="text-[#7A8190] dark:text-slate-400 text-[11px] block">{isEn ? '- Expense' : '- মোট খরচ'}</span>
            <span className="font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums text-sm">
              -{formatTaka(monthBalances.totalExpense, { lang })}
            </span>
          </div>
          <div className="p-2 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
            <span className="text-[#7A8190] dark:text-slate-400 text-[11px] block">{isEn ? '± Movements' : '± নড়াচড়া'}</span>
            <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums text-sm">
              {formatTaka(monthBalances.totalTransfersNet + monthBalances.totalMovementsNet, { showSign: true, lang })}
            </span>
          </div>
          <div className="col-span-2 sm:col-span-1 p-2 rounded-xl bg-[#FDE7F1]/50 dark:bg-[#E2136E]/10 border border-[#E2136E]/20">
            <span className="text-[#B80F5A] dark:text-[#FF8EC3] text-[11px] block font-semibold">{isEn ? 'Closing' : 'শেষে'}</span>
            <span className="font-bold text-[#E2136E] dark:text-[#FF4D94] tabular-nums text-sm">
              {formatTaka(monthBalances.totalClosing, { lang })}
            </span>
          </div>
        </div>

        {/* Account breakdown row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-[#ECECF1] dark:border-[#2A2536] text-[11px]">
          {(['bkash', 'bank', 'cash'] as const).map((acc) => {
            const b = monthBalances.byAccount[acc];
            return (
              <div key={acc} className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#16131F] text-center space-y-0.5">
                <span className="text-[#7A8190] dark:text-slate-400 font-medium block">
                  {getAccountLabel(acc, lang)}
                </span>
                <span className="font-bold tabular-nums text-[#1F2430] dark:text-slate-200 block">
                  {formatTaka(b.opening, { lang })} → {formatTaka(b.closing, { lang })}
                </span>
              </div>
            );
          })}
          <div className="p-1.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/25 border border-teal-200/70 dark:border-teal-800/40 text-center space-y-0.5">
            <span className="text-teal-700 dark:text-teal-300 font-semibold block">
              {getAccountLabel('reserve', lang)}
            </span>
            <span className="font-bold tabular-nums text-teal-800 dark:text-teal-200 block">
              {formatTaka(monthBalances.reserveOpening, { lang })} → {formatTaka(monthBalances.reserveClosing, { lang })}
            </span>
          </div>
        </div>
        {(monthBalances.reserveOpening !== 0 || monthBalances.reserveClosing !== 0) && (
          <div className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] text-[#7A8190] dark:text-slate-400">
            <span>{isEn ? 'Total incl. Reserve (Open → Close)' : 'রিজার্ভসহ মোট (শুরু → শেষ)'}</span>
            <span className="font-bold tabular-nums text-[#1F2430] dark:text-[#F1EEF5]">
              {formatTaka(monthBalances.totalWithReserveOpening, { lang })} → {formatTaka(monthBalances.totalWithReserveClosing, { lang })}
            </span>
          </div>
        )}
      </section>

      {monthExpenses.length === 0 ? (
        <div className="wallet-card p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
            {isEn
              ? `No spending records for ${formatBengaliMonthYear(selectedMonth, lang)}`
              : `${formatBengaliMonthYear(selectedMonth, lang)}-এ কোনো খরচের তথ্য নেই`}
          </p>
          <p className="text-xs text-[#7A8190] dark:text-slate-400">
            {isEn
              ? 'Add expenses to see category pie chart, account breakdown, and daily bar chart.'
              : 'খরচ যোগ করলে এখানে ক্যাটাগরি পাই চার্ট, অ্যাকাউন্ট বিভাজন ও দৈনিক বার চার্ট দেখা যাবে।'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Pie Chart */}
            <section className="wallet-card p-4 sm:p-5 space-y-4">
              <div className="flex flex-col gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                    {chartLevel === 'category'
                      ? isEn
                        ? 'Spending by Category'
                        : 'ক্যাটাগরি অনুযায়ী খরচ'
                      : isEn
                        ? 'Spending by Sub-category'
                        : 'উপ-ক্যাটাগরি অনুযায়ী খরচ'}
                  </h2>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {isEn
                      ? 'Tap a slice or category to inspect details'
                      : 'কোন খাতে কত শতাংশ খরচ হয়েছে (অংশে ট্যাপ করুন)'}
                  </p>
                </div>

                {/* 44px Segmented Control */}
                <div className="h-[44px] p-1 rounded-[16px] bg-[#F6EEF3] dark:bg-[#19111B] border border-[#E2136E]/10 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setChartLevel('category');
                      setActiveCategory(null);
                    }}
                    className={`rounded-[12px] text-xs font-bold transition-all ${
                      chartLevel === 'category'
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white shadow-xs'
                        : 'text-[#7A8190] dark:text-slate-300 hover:text-[#1F2430]'
                    }`}
                  >
                    {isEn ? 'Category' : 'ক্যাটাগরি'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setChartLevel('subCategory');
                      setActiveCategory(null);
                    }}
                    className={`rounded-[12px] text-xs font-bold transition-all ${
                      chartLevel === 'subCategory'
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white shadow-xs'
                        : 'text-[#7A8190] dark:text-slate-300 hover:text-[#1F2430]'
                    }`}
                  >
                    {isEn ? 'Sub-category' : 'উপ-ক্যাটাগরি'}
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-5">
                <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
                  <svg
                    viewBox="0 0 180 180"
                    className="w-full h-full -rotate-90"
                    role="img"
                    aria-label={isEn ? 'Category donut chart' : 'ক্যাটাগরি ডোনাট চার্ট'}
                  >
                    <circle
                      cx="90"
                      cy="90"
                      r="70"
                      fill="none"
                      stroke="currentColor"
                      className="text-[#ECECF1] dark:text-[#2A2536]"
                      strokeWidth="22"
                    />
                    {pieSlices.map((slice) => {
                      const isFocused = inspectedCategory?.key === slice.key;
                      return (
                        <circle
                          key={slice.key}
                          cx="90"
                          cy="90"
                          r="70"
                          fill="none"
                          stroke={slice.color}
                          strokeWidth={isFocused ? 27 : 21}
                          strokeLinecap="round"
                          strokeDasharray={slice.dasharray}
                          strokeDashoffset={slice.dashoffset}
                          className="cursor-pointer transition-all duration-200"
                          onClick={() => setActiveCategory(slice.key)}
                        />
                      );
                    })}
                  </svg>
                  {inspectedCategory && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                      <span className="text-[11px] font-semibold text-[#7A8190] dark:text-slate-400 truncate max-w-[104px]">
                        {inspectedCategory.label}
                      </span>
                      <span className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums mt-0.5">
                        {formatTaka(inspectedCategory.amount, { lang })}
                      </span>
                      <span className="text-[11px] font-bold text-[#E2136E] dark:text-[#FF4D94] tabular-nums">
                        {formatPercent(inspectedCategory.percent, lang)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="w-full space-y-2 max-h-64 overflow-y-auto pr-1">
                  {activeChartData.map((d) => {
                    const selected = inspectedCategory?.key === d.key;
                    return (
                      <div
                        key={d.key}
                        className={`rounded-[14px] border transition-all ${
                          selected
                            ? 'bg-[#FDE7F1] dark:bg-[#FF4D94]/15 border-[#E2136E]/35 text-[#1F2430] dark:text-[#F1EEF5]'
                            : 'bg-[#F6F6F8] dark:bg-[#121018] border-transparent hover:border-[#ECECF1] dark:hover:border-[#2A2536]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveCategory(d.key)}
                          className="w-full min-h-[44px] px-2.5 py-2 flex items-center justify-between gap-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div
                              className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                              style={{ backgroundColor: `${d.color}20` }}
                            >
                              <CategoryIcon
                                categoryId={d.category}
                                subCategoryId={d.subCategory}
                                customCategories={data.customCategories}
                                customParentCategories={data.customParentCategories}
                                categoryOverrides={data.categoryOverrides}
                                className="w-3.5 h-3.5"
                              />
                            </div>
                            <div className="min-w-0 flex-1 text-left">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                                  {d.label}
                                </span>
                                {d.secondaryLabel && (
                                  <span className="text-[10px] font-medium text-[#7A8190] dark:text-slate-400 truncate shrink-0">
                                    · {d.secondaryLabel}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 h-1.5 w-full rounded-full bg-[#ECECF1] dark:bg-[#2A2536] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${Math.min(100, d.percent)}%`,
                                    backgroundColor: d.color,
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <span className="block font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                              {formatTaka(d.amount, { lang })}
                            </span>
                            <span className="block text-[10px] font-semibold text-[#7A8190] dark:text-slate-400">
                              {formatPercent(d.percent, lang)}
                            </span>
                          </div>
                        </button>
                        {chartLevel === 'category' && selected && d.subLines.length > 0 && (
                          <div className="px-3 pb-2.5 pt-0.5 space-y-1 border-t border-[#E2136E]/10">
                            {d.subLines.map((sub) => (
                              <div
                                key={sub.subCategory}
                                className="flex items-center justify-between gap-2 text-[11px] text-[#5B6270] dark:text-slate-300 pl-2"
                              >
                                <span className="truncate">
                                  ↳ {sub.emoji} {sub.label}
                                </span>
                                <span className="font-semibold tabular-nums shrink-0">
                                  {formatTaka(sub.amount, { lang })} ({formatPercent(sub.percent, lang)})
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Bar Chart */}
            <section className="wallet-card p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'Daily Spending Bar Chart' : 'দিন অনুযায়ী খরচের বার চার্ট'}
                  </h2>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {isEn
                      ? 'Tap any bar to view that day’s spending'
                      : 'যেকোনো দিনের বারে ট্যাপ করে খরচ দেখুন'}
                  </p>
                </div>
                {inspectedDay && (
                  <div className="text-right shrink-0">
                    <p className="text-xs text-[#7A8190] dark:text-slate-400">
                      {formatBengaliDate(
                        `${selectedMonth}-${String(inspectedDay.day).padStart(2, '0')}`,
                        false,
                        lang
                      )}
                    </p>
                    <p className="text-sm font-bold text-[#E2136E] dark:text-[#FF4D94] tabular-nums">
                      {formatTaka(inspectedDay.amount, { lang })}
                    </p>
                  </div>
                )}
              </div>

              <div className="pt-2 overflow-x-auto">
                <div className="w-full">
                  <div className="h-44 flex items-end gap-[2px] sm:gap-[3px] border-b border-[#ECECF1] dark:border-[#2A2536] pb-1">
                    {dailyData.map((d) => {
                      const isFocused = inspectedDay?.day === d.day;
                      const isPeak = peakDay.amount > 0 && peakDay.day === d.day;
                      return (
                        <button
                          key={d.day}
                          type="button"
                          onClick={() => setActiveDay(d.day)}
                          aria-label={`${formatDigits(d.day, lang)}: ${formatTaka(d.amount, { lang })}`}
                          className="flex-1 h-full flex flex-col justify-end items-center group focus:outline-none"
                        >
                          <div
                            className={`w-full rounded-t-sm transition-all ${
                              d.amount === 0
                                ? 'bg-[#ECECF1] dark:bg-[#2A2536] h-[3px]'
                                : isFocused
                                  ? 'bg-[#E2136E] dark:bg-[#FF4D94]'
                                  : isPeak
                                    ? 'bg-[#E8590C] dark:bg-[#FB923C]'
                                    : 'bg-[#E2136E]/70 dark:bg-[#FF4D94]/70 hover:bg-[#E2136E]'
                            }`}
                            style={
                              d.amount > 0
                                ? { height: `${Math.max(8, d.heightPct)}%` }
                                : undefined
                            }
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between pt-1.5 text-[10px] text-[#7A8190] dark:text-slate-400 tabular-nums">
                    <span>{formatDigits(1, lang)}</span>
                    <span>{formatDigits(Math.ceil(daysInMonth / 3), lang)}</span>
                    <span>{formatDigits(Math.ceil((daysInMonth * 2) / 3), lang)}</span>
                    <span>{formatDigits(daysInMonth, lang)}</span>
                  </div>
                </div>
              </div>

              {peakDay.amount > 0 && (
                <p className="text-xs text-[#7A8190] dark:text-slate-400 tabular-nums">
                  {isEn
                    ? `Highest spending day: ${formatDigits(peakDay.day, lang)} ${formatBengaliMonthYear(selectedMonth, lang)} (${formatTaka(peakDay.amount, { lang })})`
                    : `সর্বোচ্চ খরচের দিন: ${formatDigits(peakDay.day, lang)} ${formatBengaliMonthYear(selectedMonth, lang)} (${formatTaka(peakDay.amount, { lang })})`}
                </p>
              )}
            </section>
          </div>

          {/* Spending Breakdown by Account (including Loan) */}
          <section className="wallet-card p-4 sm:p-5 space-y-3.5">
            <div>
              <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Spending by Account' : 'অ্যাকাউন্ট অনুযায়ী খরচ'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn
                  ? 'Breakdown across bKash, Bank, Hand Cash, and Loan'
                  : 'বিকাশ, ব্যাংক, হাতে নগদ ও ঋণ থেকে খরচের হিসাব'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {accountBreakdown.map(({ account, amount, percent, color }) => (
                <div
                  key={account}
                  className="p-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span className="font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                        {getAccountLabel(account, lang)}
                      </span>
                    </div>
                    <span className="font-semibold text-[#7A8190] dark:text-slate-400 tabular-nums">
                      {formatPercent(percent, lang)}
                    </span>
                  </div>
                  <p className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                    {formatTaka(amount, { lang })}
                  </p>
                  <div className="h-2 w-full rounded-full bg-[#ECECF1] dark:bg-[#2A2536] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, percent)}%`,
                        backgroundColor: color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
          {/* No-Spend Calendar & Streak */}
          <section className="wallet-card p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#E6F8F0] dark:bg-[#1FA971]/15 flex items-center justify-center shrink-0">
                  <Flame className="w-4 h-4 text-[#1FA971] dark:text-[#34D399]" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn ? 'No-Spend Days Calendar' : 'খরচ ছাড়া দিনের ক্যালেন্ডার'}
                  </h2>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400">
                    {isEn
                      ? `${formatDigits(calendarCells.noSpendCount, lang)} no-spend day(s) this month · Current streak: ${formatDigits(noSpendStats.currentStreak, lang)}d (Best: ${formatDigits(noSpendStats.bestStreak, lang)}d)`
                      : `এই মাসে খরচ ছাড়া দিন: ${formatDigits(calendarCells.noSpendCount, lang)} দিন · বর্তমান ধারা: ${formatDigits(noSpendStats.currentStreak, lang)} দিন (সর্বোচ্চ: ${formatDigits(noSpendStats.bestStreak, lang)})`}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[#7A8190] dark:text-slate-400">
              {(isEn
                ? ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']
                : ['শনি', 'রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র']
              ).map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
              {calendarCells.cells.map((cell, i) => {
                if (!cell) return <div key={`empty-${i}`} />;
                const isNoSpend = cell.tracked && cell.spent === 0;
                const hasSpend = cell.spent > 0;
                const isToday = cell.iso === today;
                return (
                  <div
                    key={cell.iso}
                    title={
                      cell.spent > 0
                        ? formatTaka(cell.spent, { lang })
                        : isEn
                          ? 'No spend'
                          : 'খরচ ছাড়া'
                    }
                    className={`min-h-[36px] rounded-[10px] flex flex-col items-center justify-center text-xs font-bold tabular-nums border ${
                      isToday ? 'ring-2 ring-[#E2136E] dark:ring-[#FF4D94] ' : ''
                    }${
                      isNoSpend
                        ? 'bg-[#1FA971]/15 border-[#1FA971]/30 text-[#1FA971] dark:text-[#34D399]'
                        : hasSpend
                          ? 'bg-[#F6F6F8] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                          : 'bg-[#F6F6F8]/50 dark:bg-[#121018]/40 border-transparent text-[#7A8190]/60 dark:text-slate-600'
                    }`}
                  >
                    <span>{formatDigits(cell.day, lang)}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Income by Source */}
      {incomeSourceBreakdown.length > 0 && (
        <section className="wallet-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Income by Source' : 'আয়ের উৎস অনুযায়ী আয়'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Monthly total income:' : 'এই মাসে মোট আয়:'}{' '}
                <strong className="text-[#1FA971] dark:text-[#34D399] tabular-nums">
                  {formatTaka(totalIncome, { lang })}
                </strong>
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {incomeSourceBreakdown.map((item) => (
              <div key={item.source} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                      {item.label}
                    </span>
                  </div>
                  <span className="font-semibold text-[#7A8190] dark:text-slate-300 tabular-nums whitespace-nowrap">
                    {formatTaka(item.amount, { lang })} ({formatPercent(item.percent, lang)})
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#ECECF1] dark:bg-[#2A2536] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, item.percent)}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Family Expenses (Bazar + Errands) Monthly Summary */}
      {familyStats.hasAny && (
        <section className="wallet-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Family Expenses Summary' : 'ফ্যামিলি এক্সপেন্স সারসংক্ষেপ'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Bazar & Family Errands for this month' : 'এই মাসের বাজার ও ফ্যামিলি কাজের হিসাব'}
              </p>
            </div>
            <span className="text-base font-bold text-[#E2136E] dark:text-[#FF4D94] tabular-nums">
              {formatTaka(familyStats.totalFamily, { lang })}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <span className="text-[11px] text-[#7A8190] dark:text-slate-400 block">
                {isEn ? 'Bazar' : 'বাজার'}
              </span>
              <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums text-sm">
                {formatTaka(familyStats.bazarTotal, { lang })}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <span className="text-[11px] text-[#7A8190] dark:text-slate-400 block">
                {isEn ? 'Family Errands' : 'ফ্যামিলি কাজ'}
              </span>
              <span className="font-bold text-[#2B7BE4] dark:text-[#60A5FA] tabular-nums text-sm">
                {formatTaka(familyStats.errandTotal, { lang })}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <span className="text-[11px] text-[#7A8190] dark:text-slate-400 block">
                {isEn ? 'Home Budget' : 'বাড়ির টাকা'}
              </span>
              <span className="font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums text-sm">
                {formatTaka(familyStats.homeMoneySpent, { lang })}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <span className="text-[11px] text-[#7A8190] dark:text-slate-400 block">
                {familyStats.pendingDue > 0
                  ? isEn
                    ? 'Pending Due'
                    : 'বাকি পাওনা'
                  : isEn
                    ? 'Own Pocket'
                    : 'নিজের পকেট'}
              </span>
              <span
                className={`font-bold tabular-nums text-sm ${
                  familyStats.pendingDue > 0
                    ? 'text-[#E8590C] dark:text-[#FB923C]'
                    : 'text-[#1F2430] dark:text-[#F1EEF5]'
                }`}
              >
                {formatTaka(
                  familyStats.pendingDue > 0 ? familyStats.pendingDue : familyStats.ownMoneySpent,
                  { lang }
                )}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Loan Outstanding Summary */}
      {hasLoans && (
        <section className="wallet-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Loan Outstanding Summary' : 'বকেয়া ঋণের সারসংক্ষেপ'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn
                  ? 'Current outstanding loans, total borrowed, and total repaid'
                  : 'মোট গৃহীত ঋণ, পরিশোধিত পরিমাণ ও বর্তমানে বকেয়া'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-[14px] bg-[#7C5CFC]/10 dark:bg-[#7C5CFC]/15 border border-[#7C5CFC]/25">
              <p className="text-xs font-medium text-[#7C5CFC] dark:text-[#A78BFA]">
                {isEn ? 'Loan Outstanding' : 'মোট বকেয়া ঋণ'}
              </p>
              <p className="mt-1 text-xl font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                {formatTaka(loanStats.totalOutstanding, { lang })}
              </p>
            </div>
            <div className="p-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Total Borrowed' : 'মোট ঋণ নিয়েছেন'}
              </p>
              <p className="mt-1 text-xl font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                {formatTaka(loanStats.totalBorrowed, { lang })}
              </p>
            </div>
            <div className="p-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Total Repaid' : 'মোট পরিশোধিত'}
              </p>
              <p className="mt-1 text-xl font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                {formatTaka(loanStats.totalRepaid, { lang })}
              </p>
            </div>
          </div>

          {loanStats.summaries.length > 0 && (
            <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
              {loanStats.summaries.map(({ loan, totalBorrowed, remaining }) => {
                const due = loan.dueDate;
                const isOverdue = Boolean(due && remaining > 0 && due < today);
                const daysDiff = due
                  ? isOverdue
                    ? daysBetween(due, today)
                    : daysBetween(today, due)
                  : 0;
                return (
                  <div key={loan.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                        {loan.lenderName}
                      </p>
                      <p className="text-xs text-[#7A8190] dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                        <span>
                          {isEn ? 'Total: ' : 'মোট: '}
                          {formatTaka(totalBorrowed, { lang })}
                        </span>
                        {due && remaining > 0 && (
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              isOverdue
                                ? 'text-[#E8590C] dark:text-[#FB923C]'
                                : 'text-[#F5A524] dark:text-amber-400'
                            }`}
                          >
                            · <CalendarClock className="w-3 h-3" />
                            {isOverdue
                              ? isEn
                                ? `Overdue ${formatDigits(daysDiff, lang)}d`
                                : `${formatDigits(daysDiff, lang)} দিন পার`
                              : formatBengaliDate(due, false, lang)}
                          </span>
                        )}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-bold tabular-nums shrink-0 ${
                        remaining > 0
                          ? 'text-[#E8590C] dark:text-[#FB923C]'
                          : 'text-[#1FA971] dark:text-[#34D399]'
                      }`}
                    >
                      {remaining > 0
                        ? formatTaka(remaining, { lang })
                        : isEn
                          ? 'Paid'
                          : 'পরিশোধিত'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <MonthEndSummaryModal
        isOpen={summaryOpen}
        monthKey={selectedMonth}
        data={data}
        onClose={() => setSummaryOpen(false)}
        onToggleCloseMonth={onToggleCloseMonth}
        onNotify={onNotify}
      />
    </div>
  );
};
