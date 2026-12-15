import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  ErrandBudgetSourceType,
  ErrandCategory,
  ErrandTripBudget,
  Language,
} from '../types';
import { parseNumericInput } from '../utils/bengali';
import { AccountSelector } from './AccountSelector';

interface ErrandBudgetModalProps {
  isOpen: boolean;
  lang: Language;
  currentMonth: string;
  budget: ErrandTripBudget;
  monthlyBudget: number;
  balances: Record<AccountId, number>;
  errandCategories: ErrandCategory[];
  onClose: () => void;
  onSave: (
    nextTripBudget: ErrandTripBudget,
    nextMonthlyBudget: number
  ) => void;
}

export const ErrandBudgetModal: React.FC<ErrandBudgetModalProps> = ({
  isOpen,
  lang,
  budget,
  monthlyBudget,
  balances,
  errandCategories,
  onClose,
  onSave,
}) => {
  const isEn = lang === 'en';
  const [tripBudgetStr, setTripBudgetStr] = useState(
    budget.tripBudget > 0 ? String(budget.tripBudget) : ''
  );
  const [note, setNote] = useState(budget.note || '');
  const [sourceType, setSourceType] = useState<ErrandBudgetSourceType>(
    budget.sourceType || 'home_budget'
  );
  const [fromWhom, setFromWhom] = useState(budget.fromWhom || (isEn ? 'Home' : 'বাড়ি'));
  const [account, setAccount] = useState<CashAccountId>(budget.account || 'cash');
  const [monthlyStr, setMonthlyStr] = useState(
    monthlyBudget > 0 ? String(monthlyBudget) : ''
  );
  const [catBudgetsStr, setCatBudgetsStr] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const c of errandCategories) {
      const v = budget.categoryBudgets?.[c.id] || 0;
      out[c.id] = v > 0 ? String(v) : '';
    }
    return out;
  });
  const [showCatLimits, setShowCatLimits] = useState(false);

  if (!isOpen) return null;

  const quickSources = isEn
    ? ['Home', 'Mom', 'Dad', 'Family']
    : ['বাড়ি', 'আম্মু', 'আব্বু', 'বাসা থেকে'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTrip = tripBudgetStr.trim() ? parseNumericInput(tripBudgetStr) : 0;
    const parsedMonthly = monthlyStr.trim() ? parseNumericInput(monthlyStr) : 0;
    const nextCatBudgets: Record<string, number> = {};
    for (const c of errandCategories) {
      const v = parseNumericInput(catBudgetsStr[c.id] || '');
      if (Number.isFinite(v) && v > 0) nextCatBudgets[c.id] = Math.round(v);
    }
    const cleanTrip =
      Number.isFinite(parsedTrip) && parsedTrip > 0 ? Math.round(parsedTrip) : 0;
    onSave(
      {
        tripBudget: cleanTrip,
        note: note.trim(),
        account,
        sourceType,
        fromWhom: fromWhom.trim() || (isEn ? 'Home' : 'বাড়ি'),
        categoryBudgets: nextCatBudgets,
      },
      Number.isFinite(parsedMonthly) && parsedMonthly > 0 ? Math.round(parsedMonthly) : 0
    );
    onClose();
  };

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Errand Budget' : 'কাজের বাজেট'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 space-y-4 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isEn ? 'Errand Budget' : 'কাজের বাজেট'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Default Money Source Switch */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {isEn ? 'Default Money Source for New Errands' : 'নতুন কাজের জন্য ডিফল্ট টাকার উৎস'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSourceType('home_budget')}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  sourceType === 'home_budget'
                    ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94]'
                    : 'border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-slate-300'
                }`}
              >
                {isEn ? 'Home Budget' : 'বাড়ির বাজেট'}
              </button>
              <button
                type="button"
                onClick={() => setSourceType('own_money')}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  sourceType === 'own_money'
                    ? 'border-[#E2136E] bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[#B80F5A] dark:text-[#FF4D94]'
                    : 'border-[#ECECF1] dark:border-[#2A2536] text-[#7A8190] dark:text-slate-300'
                }`}
              >
                {isEn ? 'Own Money' : 'নিজের টাকায়'}
              </button>
            </div>
            {sourceType === 'home_budget' ? (
              <p className="text-[11px] text-[#1FA971] dark:text-[#34D399] mt-1.5 leading-relaxed">
                {isEn
                  ? 'Funded from home/sender budget. Spending tracks against errand allowance.'
                  : 'বাড়ি বা অভিভাবকের দেওয়া বাজেট থেকে খরচ হয়।'}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                {isEn
                  ? 'Paid from your personal account (bKash/Bank/Cash) when errand spending lines are saved.'
                  : 'নিজের অ্যাকাউন্ট (বিকাশ/ব্যাংক/নগদ) থেকে খরচ হবে।'}
              </p>
            )}
          </div>

          {sourceType === 'home_budget' ? (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {isEn ? 'Default Sender ("From Whom")' : 'ডিফল্ট দাতা ("কার কাছ থেকে")'}
              </label>
              <input
                type="text"
                value={fromWhom}
                onChange={(e) => setFromWhom(e.target.value)}
                placeholder={isEn ? 'e.g. Home' : 'যেমন: বাড়ি'}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-slate-900 dark:text-slate-100"
              />
              <div className="flex flex-wrap gap-1 pt-1">
                {quickSources.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setFromWhom(s)}
                    className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-medium transition-colors ${
                      fromWhom === s
                        ? 'bg-[#E2136E] border-[#E2136E] text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-[#ECECF1] dark:border-[#2A2536] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {isEn ? 'Default Account' : 'ডিফল্ট অ্যাকাউন্ট'}
              </label>
              <AccountSelector<CashAccountId>
                value={account}
                balances={balances}
                lang={lang}
                onChange={(acc) => {
                  if (acc !== 'loan') setAccount(acc);
                }}
              />
            </div>
          )}

          {/* Monthly Total Errands Budget */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {isEn ? 'Monthly Total Errands Budget (৳)' : 'মাসের মোট কাজের বাজেট (৳)'}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={monthlyStr}
              onChange={(e) => setMonthlyStr(e.target.value)}
              placeholder={isEn ? 'e.g. 3000' : 'যেমন: ৩০০০'}
              className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Sets the monthly spending ceiling for all errands combined in this month.'
                : 'এই মাসের সব কাজের সম্মিলিত খরচের সর্বোচ্চ সীমা নির্ধারণ করে।'}
            </p>
          </div>

          {/* Default Errand Budget / Fallback */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {isEn ? 'Default Errand Budget Received (৳)' : 'নতুন কাজে ডিফল্ট প্রাপ্ত টাকা (৳)'}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={tripBudgetStr}
              onChange={(e) => setTripBudgetStr(e.target.value)}
              placeholder={isEn ? 'e.g. 500' : 'যেমন: ৫০০'}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>

          {/* Per-Category Monthly Limits Collapsible */}
          <div className="border border-[#ECECF1] dark:border-[#2A2536] rounded-xl p-3 space-y-3 bg-slate-50 dark:bg-[#121018]">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {isEn ? 'Per-Category Monthly Limits' : 'খাতওয়ারী মাসিক বাজেট সীমা'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Optional limit for each errand category' : 'নির্দিষ্ট খাতে খরচের সর্বোচ্চ সীমা'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCatLimits((v) => !v)}
                className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {showCatLimits ? (isEn ? 'Hide' : 'লুকান') : (isEn ? 'Configure' : 'সেট করুন')}
              </button>
            </div>

            {showCatLimits && (
              <div className="max-h-56 overflow-y-auto space-y-2 pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
                {errandCategories.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                      {c.emoji || '📋'} {isEn ? c.nameEn || c.nameBn : c.nameBn || c.nameEn}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={catBudgetsStr[c.id] || ''}
                      onChange={(e) =>
                        setCatBudgetsStr((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                      placeholder={isEn ? '৳ Unlimited' : '৳ সীমাহীন'}
                      className="w-28 min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-bold text-right tabular-nums"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[44px] rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white shadow-md"
            >
              {isEn ? 'Save Budget' : 'বাজেট সেভ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
