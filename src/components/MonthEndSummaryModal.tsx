import React, { useMemo, useState } from 'react';
import { Lock, LockOpen, Share2, TrendingDown, TrendingUp, X } from 'lucide-react';
import { HisabData } from '../types';
import {
  computeMonthSummary,
  formatBengaliDate,
  formatBengaliMonthYear,
  formatDigits,
  formatPercent,
  formatTaka,
  getAccountLabel,
} from '../utils/bengali';
import { getParentCategoryLabel, getSubCategoryLabel } from '../utils/categories';
import { emitSavedFileNotice } from '../utils/deviceSavedFiles';
import { exportMonthSummaryImage } from '../utils/exports';
import { computeMonthBalances } from '../utils/balanceCarryForward';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';
import { CategoryIcon } from './CategoryIcon';

interface MonthEndSummaryModalProps {
  isOpen: boolean;
  monthKey: string;
  data: HisabData;
  onClose: () => void;
  onNotify: (msg: string) => void;
  onToggleCloseMonth?: (monthKey: string) => void;
}

export const MonthEndSummaryModal: React.FC<MonthEndSummaryModalProps> = ({
  isOpen,
  monthKey,
  data,
  onClose,
  onNotify,
  onToggleCloseMonth,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const [sharing, setSharing] = useState(false);
  const [confirmLockOpen, setConfirmLockOpen] = useState(false);

  const summary = useMemo(
    () => computeMonthSummary(data, monthKey),
    [data, monthKey]
  );

  const balancesSummary = useMemo(
    () => computeMonthBalances(data, monthKey),
    [data, monthKey]
  );

  const isMonthClosed = Boolean(data.closedMonths?.[monthKey]);

  useDialogBackAndCooldown(isOpen, onClose);

  if (!isOpen) return null;

  const handleShareCard = async () => {
    setSharing(true);
    try {
      const res = await exportMonthSummaryImage(data, monthKey);
      if (res.status === 'saved' && res.location === 'app') {
        emitSavedFileNotice({
          path: res.path || `AmarHisab/reports/amar-hisab-summary-${monthKey}.png`,
          filename: res.filename || `amar-hisab-summary-${monthKey}.png`,
          category: 'reports',
          shareTitle: isEn
            ? `Amar Hisab Summary (${monthKey})`
            : `আমার হিসাব সারসংক্ষেপ (${monthKey})`,
        });
      } else if (res.status === 'saved') {
        const savedTarget = res.path || '';
        onNotify(
          isEn ? `Summary saved to ${savedTarget}` : `সারসংক্ষেপ সেভ হয়েছে — ${savedTarget}`
        );
      } else if (res.status === 'shared') {
        onNotify(
          isEn
            ? 'Summary card shared. Choose where to save it'
            : 'সারসংক্ষেপ শেয়ার মেনুতে দেওয়া হয়েছে, কোথায় সেভ করবেন বেছে নিন'
        );
      } else if (res.status === 'downloaded') {
        onNotify(isEn ? 'Summary image downloaded' : 'সারসংক্ষেপ ইমেজ ডাউনলোড হয়েছে');
      } else if (res.status === 'copied') {
        onNotify(isEn ? 'Summary text copied to clipboard' : 'সারসংক্ষেপ কপি হয়েছে');
      } else {
        onNotify(isEn ? 'Could not save or share summary' : 'সারসংক্ষেপ সেভ বা শেয়ার করা যায়নি');
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Month-End Summary' : 'মাস শেষের সারসংক্ষেপ'}
    >
      <div className="w-full sm:max-w-lg max-h-full flex flex-col rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] shadow-2xl overflow-hidden animate-wallet-in">
        <div className="p-5 pb-3 border-b border-[#ECECF1] dark:border-[#2A2536] flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-xs font-bold text-[#E2136E] dark:text-[#FF4D94]">
                {isEn ? 'Month-End Summary' : 'মাস শেষের সারসংক্ষেপ'}
              </p>
              {isMonthClosed && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                  <Lock className="w-3 h-3" />
                  <span>{isEn ? 'Closed & Locked' : 'মাস বন্ধ/লকড'}</span>
                </span>
              )}
            </div>
            <h2 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {formatBengaliMonthYear(monthKey, lang)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#FDE7F1]/70 hover:text-[#E2136E] dark:hover:bg-[#FF4D94]/15 dark:hover:text-[#FF4D94]"
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Monthly Opening & Closing Balance Flow Block */}
          <div className="rounded-[16px] bg-gradient-to-br from-[#FFF5F9] to-[#F6F6F8] dark:from-[#251522] dark:to-[#171320] border border-[#E2136E]/20 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#B80F5A] dark:text-[#FF8EC3]">
                {isEn ? 'Balance Flow & Automatic Carry-Forward' : 'ব্যালেন্স প্রবাহ ও অটো ক্যারি-ফরওয়ার্ড'}
              </h3>
              <span className="text-[11px] font-semibold text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Automatic' : 'স্বয়ংক্রিয়'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#1C1923]/80 border border-[#ECECF1] dark:border-[#2A2536]">
                <span className="text-[#7A8190] dark:text-slate-400 block text-[11px]">
                  {isEn ? 'Opening Balance' : 'শুরুর ব্যালেন্স'}
                </span>
                <span className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                  {formatTaka(balancesSummary.totalOpening, { lang })}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white/80 dark:bg-[#1C1923]/80 border border-[#ECECF1] dark:border-[#2A2536]">
                <span className="text-[#7A8190] dark:text-slate-400 block text-[11px]">
                  {isEn ? 'Closing Balance' : 'শেষ ব্যালেন্স'}
                </span>
                <span className="text-sm font-bold text-[#E2136E] dark:text-[#FF4D94] tabular-nums">
                  {formatTaka(balancesSummary.totalClosing, { lang })}
                </span>
              </div>
            </div>

            <div className="text-xs space-y-1.5 pt-1 border-t border-[#E2136E]/15">
              <div className="flex justify-between items-center text-[#7A8190] dark:text-slate-400">
                <span>{isEn ? '+ Total Income' : '+ মোট আয়'}</span>
                <span className="font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                  +{formatTaka(balancesSummary.totalIncome, { lang })}
                </span>
              </div>
              <div className="flex justify-between items-center text-[#7A8190] dark:text-slate-400">
                <span>{isEn ? '- Total Expense' : '- মোট খরচ'}</span>
                <span className="font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                  -{formatTaka(balancesSummary.totalExpense, { lang })}
                </span>
              </div>
              <div className="flex justify-between items-center text-[#7A8190] dark:text-slate-400">
                <span>{isEn ? '± Movements & Transfers' : '± ট্রান্সফার ও অন্যান্য নড়াচড়া'}</span>
                <span className="font-bold tabular-nums text-[#1F2430] dark:text-[#F1EEF5]">
                  {formatTaka(balancesSummary.totalTransfersNet + balancesSummary.totalMovementsNet, { showSign: true, lang })}
                </span>
              </div>
            </div>

            {/* Per-Account Breakdown */}
            <div className="pt-2 border-t border-[#E2136E]/15 space-y-1">
              <p className="text-[11px] font-bold text-[#1F2430] dark:text-slate-300">
                {isEn ? 'Account Breakdown (Start → End):' : 'অ্যাকাউন্টভিত্তিক (শুরু → শেষ):'}
              </p>
              {(['bkash', 'bank', 'cash'] as const).map((acc) => {
                const b = balancesSummary.byAccount[acc];
                return (
                  <div key={acc} className="flex items-center justify-between text-[11px] py-0.5">
                    <span className="text-[#7A8190] dark:text-slate-400">
                      {getAccountLabel(acc, lang)}
                    </span>
                    <span className="font-bold tabular-nums text-[#1F2430] dark:text-[#F1EEF5]">
                      {formatTaka(b.opening, { lang })} → {formatTaka(b.closing, { lang })}
                    </span>
                  </div>
                );
              })}
              <div className="flex items-center justify-between text-[11px] py-0.5 pt-1 border-t border-[#E2136E]/10">
                <span className="font-semibold text-[#0D9488] dark:text-[#2DD4BF]">
                  {getAccountLabel('reserve', lang)}
                </span>
                <span className="font-bold tabular-nums text-[#0D9488] dark:text-[#2DD4BF]">
                  {formatTaka(balancesSummary.reserveOpening, { lang })} →{' '}
                  {formatTaka(balancesSummary.reserveClosing, { lang })}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] py-0.5">
                <span className="font-semibold text-[#1F2430] dark:text-slate-300">
                  {isEn ? 'Total (Spendable + Reserve)' : 'মোট (খরচযোগ্য + রিজার্ভ)'}
                </span>
                <span className="font-extrabold tabular-nums text-[#1F2430] dark:text-[#F1EEF5]">
                  {formatTaka(balancesSummary.totalWithReserveOpening, { lang })} →{' '}
                  {formatTaka(balancesSummary.totalWithReserveClosing, { lang })}
                </span>
              </div>
            </div>
          </div>

          {/* Core 4 Metrics */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Total Income' : 'মোট আয়'}
              </p>
              <p className="mt-0.5 text-lg font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                {formatTaka(summary.totalIncome, { lang })}
              </p>
            </div>
            <div className="p-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Total Expense' : 'মোট খরচ'}
              </p>
              <p className="mt-0.5 text-lg font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                {formatTaka(summary.totalExpense, { lang })}
              </p>
            </div>
            <div className="p-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Net Savings' : 'নিট সঞ্চয়'}
              </p>
              <p className="mt-0.5 text-lg font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                {formatTaka(summary.netSavings, { lang })}
              </p>
            </div>
            <div className="p-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Net Balance Change' : 'নিট ব্যালেন্স পরিবর্তন'}
              </p>
              <p
                className={`mt-0.5 text-lg font-bold tabular-nums ${
                  summary.netBalanceChange < 0
                    ? 'text-[#E8590C] dark:text-[#FB923C]'
                    : 'text-[#1FA971] dark:text-[#34D399]'
                }`}
              >
                {formatTaka(summary.netBalanceChange, { showSign: true, lang })}
              </p>
            </div>
          </div>

          {/* Month Lock / Close Section */}
          <div className="p-3 rounded-[14px] bg-slate-50 dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Month Lock Status' : 'মাস বন্ধ/লক স্ট্যাটাস'}
                </p>
                <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
                  {isMonthClosed
                    ? (isEn ? 'This month is frozen for edits.' : 'এই মাসটি বন্ধ ও সুরক্ষিত আছে।')
                    : (isEn ? 'Freeze this month to protect records.' : 'হিসাব চূড়ান্ত হলে মাসটি বন্ধ করতে পারেন।')}
                </p>
              </div>
              {onToggleCloseMonth && !confirmLockOpen && (
                <button
                  type="button"
                  onClick={() => setConfirmLockOpen(true)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    isMonthClosed
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                      : 'bg-[#E2136E]/10 text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#E2136E]/20'
                  }`}
                >
                  {isMonthClosed ? <LockOpen className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{isMonthClosed ? (isEn ? 'Reopen Month' : 'মাস খুলুন') : (isEn ? 'Close Month' : 'মাস বন্ধ করুন')}</span>
                </button>
              )}
            </div>

            {confirmLockOpen && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  {isMonthClosed
                    ? (isEn ? 'Reopen this month for editing?' : 'এই মাসটি আবার এডিটের জন্য খুলতে চান?')
                    : (isEn ? 'Freeze this month? Editing transactions in this month will ask for confirmation.' : 'এই মাস বন্ধ করতে চান? বন্ধ মাসে এডিট বা ডিলিট করার সময় সতর্কতা চাওয়া হবে।')}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmLockOpen(false)}
                    className="flex-1 min-h-[36px] rounded-lg border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium"
                  >
                    {isEn ? 'Cancel' : 'বাতিল'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleCloseMonth?.(monthKey);
                      setConfirmLockOpen(false);
                    }}
                    className="flex-1 min-h-[36px] rounded-lg bg-[#E2136E] text-white text-xs font-bold"
                  >
                    {isEn ? 'Confirm' : 'নিশ্চিত করুন'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Highlights: Peak day, No-spend days, vs prev month */}
          <div className="rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#7A8190] dark:text-slate-400">
                {isEn ? 'No-Spend Days' : 'খরচ ছাড়া দিন'}
              </span>
              <span className="font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                {formatDigits(summary.noSpendDaysCount, lang)} /{' '}
                {formatDigits(summary.trackedDaysInMonth, lang)}
              </span>
            </div>
            {summary.highestSpendingDay && (
              <div className="flex items-center justify-between">
                <span className="text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'Highest Spending Day' : 'সর্বোচ্চ খরচের দিন'}
                </span>
                <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                  {formatBengaliDate(summary.highestSpendingDay.date, false, lang)} ·{' '}
                  {formatTaka(summary.highestSpendingDay.amount, { lang })}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-[#7A8190] dark:text-slate-400">
                {isEn
                  ? `vs ${formatBengaliMonthYear(summary.prevMonthKey, lang)}`
                  : `${formatBengaliMonthYear(summary.prevMonthKey, lang)}-এর তুলনায়`}
              </span>
              {summary.expenseChangePercent === null ? (
                <span className="text-[#7A8190]">
                  {isEn ? 'No prior data' : 'আগের মাসের তথ্য নেই'}
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1 font-bold tabular-nums ${
                    summary.expenseChangePercent > 0
                      ? 'text-[#E8590C] dark:text-[#FB923C]'
                      : 'text-[#1FA971] dark:text-[#34D399]'
                  }`}
                >
                  {summary.expenseChangePercent > 0 ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" />
                  )}
                  {summary.expenseChangePercent > 0 ? '+' : ''}
                  {formatPercent(summary.expenseChangePercent, lang)}
                </span>
              )}
            </div>
            {summary.totalDiscountsReceived > 0 && (
              <div className="flex items-center justify-between pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
                <span className="text-[#1FA971] dark:text-[#34D399] font-medium">
                  {isEn ? 'Discounts Received (info)' : 'পাওয়া ছাড় (তথ্যমূলক)'}
                </span>
                <span className="font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                  {formatTaka(summary.totalDiscountsReceived, { lang })}
                </span>
              </div>
            )}
            {summary.unsettledLoanDebtsCarriedOver > 0 && (
              <div className="flex items-center justify-between pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
                <span className="text-[#E8590C] dark:text-[#FB923C] font-medium">
                  {isEn ? 'Unsettled Loans Carried Over' : 'অপরিশোধিত ঋণের জের'}
                </span>
                <span className="font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                  {formatTaka(summary.unsettledLoanDebtsCarriedOver, { lang })}
                </span>
              </div>
            )}
          </div>

          {/* Top 3 Categories */}
          {summary.topCategories.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-[#1F2430] dark:text-slate-300">
                {isEn ? 'Top 3 Categories' : 'শীর্ষ ৩ খরচের খাত'}
              </h3>
              <div className="space-y-1.5">
                {summary.topCategories.map((cat) => (
                  <div
                    key={cat.categoryId}
                    className="p-2.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <CategoryIcon
                          categoryId={cat.categoryId}
                          customCategories={data.customCategories}
                          customParentCategories={data.customParentCategories}
                          categoryOverrides={data.categoryOverrides}
                          className="w-4 h-4"
                        />
                        <span className="font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                          {getParentCategoryLabel(
                            cat.categoryId,
                            lang,
                            data.customParentCategories,
                            data.categoryOverrides
                          )}
                        </span>
                      </div>
                      <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums shrink-0">
                        {formatTaka(cat.amount, { lang })} ({formatPercent(cat.percent, lang)})
                      </span>
                    </div>
                    {cat.subCategories && cat.subCategories.length > 0 && (
                      <div className="pl-6 space-y-0.5 text-[11px] text-[#5B6270] dark:text-slate-400">
                        {cat.subCategories.slice(0, 3).map((sub) => (
                          <div
                            key={sub.subCategoryId}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="truncate">
                              ↳{' '}
                              {getSubCategoryLabel(
                                cat.categoryId,
                                sub.subCategoryId,
                                lang,
                                data.customCategories,
                                data.customParentCategories,
                                data.categoryOverrides
                              )}
                            </span>
                            <span className="tabular-nums shrink-0">
                              {formatTaka(sub.amount, { lang })} ({formatPercent(sub.percent, lang)})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Category-by-Category Comparison vs Previous Month */}
          {summary.categoryComparisons.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-[#1F2430] dark:text-slate-300">
                {isEn ? 'Category Comparison vs Last Month' : 'গত মাসের সাথে খাতভিত্তিক তুলনা'}
              </h3>
              <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
                {summary.categoryComparisons.slice(0, 8).map((c) => (
                  <div key={c.categoryId} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#1F2430] dark:text-slate-300 truncate">
                      {getParentCategoryLabel(
                        c.categoryId,
                        lang,
                        data.customParentCategories,
                        data.categoryOverrides
                      )}
                    </span>
                    <div className="text-right tabular-nums shrink-0">
                      <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                        {formatTaka(c.currentAmount, { lang })}
                      </span>
                      {c.prevAmount > 0 && c.diffPercent !== null && (
                        <span
                          className={`ml-1.5 text-[11px] font-semibold ${
                            c.diffPercent > 0
                              ? 'text-[#E8590C] dark:text-[#FB923C]'
                              : 'text-[#1FA971] dark:text-[#34D399]'
                          }`}
                        >
                          ({c.diffPercent > 0 ? '+' : ''}
                          {formatPercent(c.diffPercent, lang)})
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[#ECECF1] dark:border-[#2A2536] flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 wallet-btn-secondary"
          >
            {isEn ? 'Close' : 'বন্ধ করুন'}
          </button>
          <button
            type="button"
            disabled={sharing}
            onClick={() => void handleShareCard()}
            className="flex-[2] wallet-btn-primary gap-2 disabled:opacity-60"
          >
            <Share2 className="w-4 h-4" />
            <span>
              {sharing
                ? isEn
                  ? 'Creating...'
                  : 'তৈরি হচ্ছে...'
                : isEn
                  ? 'Share / Save Card'
                  : 'শেয়ার / ইমেজ কার্ড'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
