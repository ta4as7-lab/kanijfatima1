import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Home, ShieldAlert, Wallet, X } from 'lucide-react';
import { HisabData, Language } from '../types';
import {
  formatCurrency,
  getCurrentMonthKey,
  getMonthLabel,
  getNextMonthKey,
  getPrevMonthKey,
  roundMoney,
} from '../utils/bengali';

interface MyRealCostModalProps {
  isOpen: boolean;
  data: HisabData;
  lang: Language;
  initialMonthKey?: string;
  onClose: () => void;
}

export const MyRealCostModal: React.FC<MyRealCostModalProps> = ({
  isOpen,
  data,
  lang,
  initialMonthKey,
  onClose,
}) => {
  const isEn = lang === 'en';
  const [monthKey, setMonthKey] = useState(initialMonthKey || getCurrentMonthKey());

  const stats = useMemo(() => {
    const expensesInMonth = (data.expenses || []).filter((e) => e.date.startsWith(monthKey));

    const ownBazarExpenses = roundMoney(
      expensesInMonth
        .filter((e) => Boolean(e.linkedBazarTripId) && !e.isBazarWriteoff)
        .reduce((s, e) => s + e.amount, 0)
    );
    const writeoffBazar = roundMoney(
      expensesInMonth.filter((e) => e.isBazarWriteoff).reduce((s, e) => s + e.amount, 0)
    );
    const ownErrandExpenses = roundMoney(
      expensesInMonth
        .filter((e) => Boolean(e.linkedErrandId) && !e.isErrandWriteoff)
        .reduce((s, e) => s + e.amount, 0)
    );
    const writeoffErrand = roundMoney(
      expensesInMonth.filter((e) => e.isErrandWriteoff).reduce((s, e) => s + e.amount, 0)
    );
    const personalDaily = roundMoney(
      expensesInMonth
        .filter(
          (e) =>
            !e.linkedBazarTripId &&
            !e.linkedErrandId &&
            !e.isBazarWriteoff &&
            !e.isErrandWriteoff
        )
        .reduce((s, e) => s + e.amount, 0)
    );

    const familyOwnCost = roundMoney(
      ownBazarExpenses + writeoffBazar + ownErrandExpenses + writeoffErrand
    );
    const totalRealCost = roundMoney(personalDaily + familyOwnCost);

    const homeBazarSpent = roundMoney(
      (data.bazarHistory || [])
        .filter((t) => t.date.startsWith(monthKey) && t.sourceType !== 'own_money')
        .reduce((s, t) => s + t.totalSpent, 0)
    );
    const homeErrandSpent = roundMoney(
      (data.errands || []).reduce(
        (sum, err) =>
          sum +
          err.lines
            .filter((l) => l.date.startsWith(monthKey) && l.paidFrom === 'home_budget')
            .reduce((ls, l) => ls + l.amount, 0),
        0
      )
    );

    return {
      personalDaily,
      ownBazarExpenses,
      writeoffBazar,
      ownErrandExpenses,
      writeoffErrand,
      familyOwnCost,
      totalRealCost,
      homeTotalSpent: roundMoney(homeBazarSpent + homeErrandSpent),
    };
  }, [data, monthKey]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed modal-above-nav z-[90] flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'My Real Cost' : 'আমার আসল খরচ'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[28px] sm:rounded-[24px] bg-white dark:bg-[#211421] border-t sm:border border-[rgba(226,19,110,0.12)] p-4 sm:p-5 shadow-2xl animate-wallet-in space-y-4">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-[#E8F7F0] dark:bg-[#1FA971]/20 text-[#1FA971] flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'My Real Cost' : 'আমার আসল খরচ'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-[#A496A4]">
                {isEn
                  ? 'Personal expenses + own money spent on Family'
                  : 'ব্যক্তিগত খরচ + পরিবারে নিজের পকেট থেকে দেওয়া টাকা'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#7A8190] hover:bg-pink-50 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Month Selector */}
        <div className="flex items-center justify-between rounded-2xl bg-[#FFF4F9] dark:bg-[#150B14] border border-[rgba(226,19,110,0.12)] px-3 py-2">
          <button
            type="button"
            onClick={() => setMonthKey(getPrevMonthKey(monthKey))}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#1F2430] dark:text-[#F5EFF4] hover:bg-white dark:hover:bg-white/10"
            aria-label={isEn ? 'Previous month' : 'আগের মাস'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-bold text-[#1F2430] dark:text-[#F5EFF4]">
            {getMonthLabel(monthKey, lang)}
          </span>
          <button
            type="button"
            onClick={() => setMonthKey(getNextMonthKey(monthKey))}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#1F2430] dark:text-[#F5EFF4] hover:bg-white dark:hover:bg-white/10"
            aria-label={isEn ? 'Next month' : 'পরের মাস'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Total Hero Card */}
        <div className="rounded-3xl bg-gradient-to-br from-[#4A0A33] to-[#B5155F] text-white p-4 space-y-1.5 shadow-md">
          <p className="text-xs font-medium text-pink-100">
            {isEn ? 'Total Personal Outflow This Month' : 'এই মাসে নিজের মোট আসল খরচ'}
          </p>
          <p className="text-3xl font-extrabold tabular-nums">
            {formatCurrency(stats.totalRealCost, lang)}
          </p>
          <p className="text-[11px] text-pink-100/90">
            {isEn
              ? `Daily ${formatCurrency(stats.personalDaily, lang)} + Family Own ${formatCurrency(stats.familyOwnCost, lang)}`
              : `দৈনিক ${formatCurrency(stats.personalDaily, lang)} + পরিবারে নিজের ${formatCurrency(stats.familyOwnCost, lang)}`}
          </p>
        </div>

        {/* Detailed Breakdown */}
        <div className="rounded-2xl border border-[rgba(226,19,110,0.10)] bg-[#FFF4F9]/40 dark:bg-[#150B14] p-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'Daily Personal Expenses' : 'দৈনিক ব্যক্তিগত খরচ'}
            </span>
            <span className="font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
              {formatCurrency(stats.personalDaily, lang)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'Own Money on Bazar' : 'বাজারে নিজের টাকা'}
            </span>
            <span className="font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
              {formatCurrency(roundMoney(stats.ownBazarExpenses + stats.writeoffBazar), lang)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#7A8190] dark:text-[#A496A4]">
              {isEn ? 'Own Money on Family Errands' : 'ফ্যামিলি কাজে নিজের টাকা'}
            </span>
            <span className="font-bold text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
              {formatCurrency(roundMoney(stats.ownErrandExpenses + stats.writeoffErrand), lang)}
            </span>
          </div>
          {(stats.writeoffBazar > 0 || stats.writeoffErrand > 0) && (
            <div className="pt-2 border-t border-[rgba(226,19,110,0.10)] flex items-center gap-1.5 text-[11px] text-[#E8590C]">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isEn
                  ? `Includes ${formatCurrency(roundMoney(stats.writeoffBazar + stats.writeoffErrand), lang)} forgiven from Family extra`
                  : `এর মধ্যে মাফ করা বাড়তি খরচ ${formatCurrency(roundMoney(stats.writeoffBazar + stats.writeoffErrand), lang)} অন্তর্ভুক্ত`}
              </span>
            </div>
          )}
        </div>

        {/* Home Money Comparison */}
        <div className="rounded-2xl border border-[#2B7BE4]/20 bg-[#EAF2FD]/60 dark:bg-[#2B7BE4]/12 p-3.5 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Home className="w-4 h-4 text-[#2B7BE4] shrink-0" />
            <span className="text-[#1F2430] dark:text-[#F5EFF4] font-medium">
              {isEn ? 'Spent from Home Budget (Excluded above)' : 'বাড়ির টাকায় খরচ (উপরে যোগ হয়নি)'}
            </span>
          </div>
          <span className="font-extrabold text-[#2B7BE4] tabular-nums shrink-0">
            {formatCurrency(stats.homeTotalSpent, lang)}
          </span>
        </div>
      </div>
    </div>
  );
};
