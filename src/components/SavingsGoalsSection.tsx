import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Pencil,
  Plus,
  Shield,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { HisabData, SavingsGoal, SavingsTransaction } from '../types';
import {
  computeAccountBalances,
  computeReserveSummary,
  computeSpendableTotal,
  computeTotalWithReserve,
  formatBengaliDate,
  formatDigits,
  formatPercent,
  formatTaka,
  getAccountLabel,
  getTodayISO,
  parseNumericInput,
  roundMoney,
} from '../utils/bengali';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';
import { ReserveMovementModal } from './ReserveMovementModal';

interface SavingsGoalsSectionProps {
  data: HisabData;
  variant: 'compact' | 'full';
  onSaveGoal: (goal: Omit<SavingsGoal, 'id' | 'createdAt'>, editId?: string) => void;
  onDeleteGoal: (goalId: string) => void;
  onAddSavingsTransaction: (tx: Omit<SavingsTransaction, 'id' | 'createdAt'>) => void;
  onDeleteSavingsTransaction?: (txId: string) => void;
  onUpdateOpeningReserve?: (amount: number) => void;
}

function computeMonthsLeft(targetDate: string, todayIso: string): number {
  if (!targetDate || targetDate <= todayIso) return 1;
  const [ty, tm] = targetDate.split('-').map(Number);
  const [cy, cm] = todayIso.split('-').map(Number);
  const diff = (ty - cy) * 12 + (tm - cm);
  return Math.max(1, diff + 1);
}

export const SavingsGoalsSection: React.FC<SavingsGoalsSectionProps> = ({
  data,
  variant,
  onSaveGoal,
  onDeleteGoal,
  onAddSavingsTransaction,
  onDeleteSavingsTransaction,
  onUpdateOpeningReserve,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const today = getTodayISO();

  const balances = useMemo(() => computeAccountBalances(data), [data]);
  const spendableTotal = computeSpendableTotal(balances);
  const totalWithReserve = computeTotalWithReserve(balances);
  const reserveSummary = useMemo(() => computeReserveSummary(data), [data]);
  const {
    openingReserve,
    totalDeposits: totalMovedIn,
    totalWithdrawals: totalMovedOut,
    paidFromReserve: totalDirectPaid,
    reserveBalance,
    savedByGoal,
    totalGoalSaved,
    unassignedReserve,
  } = reserveSummary;

  const goals = data.savingsGoals || [];
  const [showAllCompact, setShowAllCompact] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);

  // Goal create/edit modal
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | undefined>(undefined);
  const [goalName, setGoalName] = useState('');
  const [goalTargetStr, setGoalTargetStr] = useState('');
  const [goalDate, setGoalDate] = useState('');
  const [goalError, setGoalError] = useState('');

  // Opening Reserve modal
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [openingStr, setOpeningStr] = useState('');
  const [openingError, setOpeningError] = useState('');

  // Unified Reserve Movement Modal
  const [moveModal, setMoveModal] = useState<{
    open: boolean;
    mode: 'deposit' | 'withdraw';
    goalId?: string;
  }>({ open: false, mode: 'deposit' });

  useDialogBackAndCooldown(goalModalOpen, () => setGoalModalOpen(false));
  useDialogBackAndCooldown(openingModalOpen, () => setOpeningModalOpen(false));

  const openNewGoal = () => {
    setEditingGoalId(undefined);
    setGoalName('');
    setGoalTargetStr('');
    setGoalDate('');
    setGoalError('');
    setGoalModalOpen(true);
  };

  const openEditGoal = (goal: SavingsGoal) => {
    setEditingGoalId(goal.id);
    setGoalName(goal.name);
    setGoalTargetStr(String(goal.targetAmount));
    setGoalDate(goal.targetDate || '');
    setGoalError('');
    setGoalModalOpen(true);
  };

  const openOpeningEditor = () => {
    setOpeningStr(String(openingReserve || 0));
    setOpeningError('');
    setOpeningModalOpen(true);
  };

  const handleSaveOpeningForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateOpeningReserve) return;
    const val = openingStr.trim() === '' ? 0 : parseNumericInput(openingStr);
    if (!Number.isFinite(val) || val < 0) {
      setOpeningError(isEn ? 'Enter 0 or a positive amount' : '০ বা ধনাত্মক সংখ্যা দিন');
      return;
    }
    onUpdateOpeningReserve(roundMoney(val));
    setOpeningModalOpen(false);
  };

  const openMoveModal = (mode: 'deposit' | 'withdraw', goalId?: string) => {
    setMoveModal({ open: true, mode, goalId });
  };

  const handleSaveGoalForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalName.trim()) {
      setGoalError(isEn ? 'Enter a goal name' : 'লক্ষ্যের নাম লিখুন');
      return;
    }
    const num = parseNumericInput(goalTargetStr);
    if (!Number.isFinite(num) || num <= 0) {
      setGoalError(isEn ? 'Enter a positive target amount' : 'সঠিক লক্ষ্য পরিমাণ লিখুন');
      return;
    }
    onSaveGoal(
      {
        name: goalName.trim(),
        targetAmount: Math.round(num * 100) / 100,
        targetDate: goalDate || undefined,
      },
      editingGoalId
    );
    setGoalModalOpen(false);
  };

  const recentSavingsTxs = useMemo(
    () =>
      [...(data.savingsTransactions || [])].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
      ),
    [data.savingsTransactions]
  );

  const visibleGoals =
    variant === 'compact' && !showAllCompact ? goals.slice(0, 3) : goals;
  const visibleHistory = showAllHistory
    ? recentSavingsTxs
    : recentSavingsTxs.slice(0, 15);

  return (
    <div className="space-y-4">
      {/* Full-mode Reserve Account Summary Card */}
      {variant === 'full' && (
        <section className="wallet-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-[14px] bg-[#E6F8F7] dark:bg-[#0D9488]/20 text-[#0D9488] dark:text-[#2DD4BF] flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'Reserve Balance' : 'রিজার্ভ ব্যালেন্স'}
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold text-[#0D9488] dark:text-[#2DD4BF] tabular-nums">
                  {formatTaka(reserveBalance, { lang })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openMoveModal('deposit')}
                className="min-h-[42px] px-3.5 rounded-[12px] bg-[#0D9488] hover:bg-[#0F766E] text-xs font-bold text-white flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>{isEn ? 'Move in' : 'রিজার্ভে রাখুন'}</span>
              </button>
              <button
                type="button"
                onClick={() => openMoveModal('withdraw')}
                disabled={reserveBalance <= 0}
                className="min-h-[42px] px-3.5 rounded-[12px] wallet-btn-secondary text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-45"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>{isEn ? 'Move out' : 'রিজার্ভ থেকে নিন'}</span>
              </button>
            </div>
          </div>

          {/* Breakdown Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <p className="text-[11px] font-medium text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Goals Assigned' : 'লক্ষ্যে বরাদ্দ'}
              </p>
              <p className="text-sm font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums mt-0.5">
                {formatTaka(totalGoalSaved, { lang })}
              </p>
            </div>

            <div className="p-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
              <p className="text-[11px] font-medium text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Unassigned' : 'সাধারণ রিজার্ভ'}
              </p>
              <p
                className={`text-sm font-bold tabular-nums mt-0.5 ${
                  unassignedReserve < 0
                    ? 'text-[#E8590C] dark:text-[#FB923C]'
                    : 'text-[#1F2430] dark:text-[#F1EEF5]'
                }`}
              >
                {formatTaka(unassignedReserve, { lang })}
              </p>
            </div>

            <div className="col-span-2 sm:col-span-1 p-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'Opening Reserve' : 'শুরুর রিজার্ভ'}
                </p>
                <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums mt-0.5">
                  {formatTaka(openingReserve, { lang })}
                </p>
              </div>
              {onUpdateOpeningReserve && (
                <button
                  type="button"
                  onClick={openOpeningEditor}
                  aria-label={isEn ? 'Edit opening reserve' : 'শুরুর রিজার্ভ এডিট'}
                  className="min-h-[34px] min-w-[34px] rounded-[10px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-center text-[#7A8190] hover:text-[#0D9488] transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Activity + Spendable/Total context */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#7A8190] dark:text-slate-400 tabular-nums">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                {isEn ? 'Moved in: ' : 'মোট জমা: '}
                <strong className="text-[#1FA971] dark:text-[#34D399]">
                  {formatTaka(totalMovedIn, { lang })}
                </strong>
              </span>
              <span>
                {isEn ? 'Moved out: ' : 'মোট উত্তোলন: '}
                <strong className="text-[#F5A524] dark:text-amber-400">
                  {formatTaka(totalMovedOut, { lang })}
                </strong>
              </span>
              {totalDirectPaid > 0 && (
                <span>
                  {isEn ? 'Paid directly: ' : 'সরাসরি পরিশোধ: '}
                  <strong className="text-[#E8590C] dark:text-[#FB923C]">
                    {formatTaka(totalDirectPaid, { lang })}
                  </strong>
                </span>
              )}
            </div>
            <div>
              {isEn ? 'Spendable: ' : 'খরচযোগ্য: '}
              <strong className="text-[#1F2430] dark:text-[#F1EEF5]">
                {formatTaka(spendableTotal, { lang })}
              </strong>
              {' · '}
              {isEn ? 'Total: ' : 'মোট: '}
              <strong className="text-[#1F2430] dark:text-[#F1EEF5]">
                {formatTaka(totalWithReserve, { lang })}
              </strong>
            </div>
          </div>
        </section>
      )}

      {/* Goals inside Reserve Section */}
      <section className="wallet-card p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#E6F8F7] dark:bg-[#0D9488]/15 flex items-center justify-center shrink-0">
              <Target className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {variant === 'full'
                  ? isEn
                    ? 'Goals inside Reserve'
                    : 'রিজার্ভের ভেতরের লক্ষ্য'
                  : isEn
                    ? 'Reserve & Goals'
                    : 'রিজার্ভ ও লক্ষ্য'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-slate-400 tabular-nums">
                {variant === 'full' ? (
                  <>
                    {isEn ? 'Assigned to goals: ' : 'লক্ষ্যে বরাদ্দ: '}
                    <strong className="text-[#0D9488] dark:text-[#2DD4BF]">
                      {formatTaka(totalGoalSaved, { lang })}
                    </strong>
                  </>
                ) : (
                  <>
                    {isEn ? 'Reserve Balance: ' : 'রিজার্ভ ব্যালেন্স: '}
                    <strong className="text-[#0D9488] dark:text-[#2DD4BF]">
                      {formatTaka(reserveBalance, { lang })}
                    </strong>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {variant === 'compact' && goals.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllCompact((p) => !p)}
                className="min-h-[36px] px-2 text-xs font-semibold text-[#E2136E] dark:text-[#FF4D94] hover:underline whitespace-nowrap"
              >
                {showAllCompact
                  ? isEn
                    ? 'Show less'
                    : 'কম দেখুন'
                  : isEn
                    ? 'See all'
                    : 'সব দেখুন'}
              </button>
            )}
            <button
              type="button"
              onClick={openNewGoal}
              className="min-h-[38px] px-3 rounded-[12px] bg-[#0D9488] hover:bg-[#0F766E] text-xs font-semibold text-white flex items-center gap-1 whitespace-nowrap shadow-xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isEn ? 'New Goal' : 'নতুন লক্ষ্য'}</span>
            </button>
          </div>
        </div>

        {goals.length === 0 ? (
          <p className="text-xs text-[#7A8190] dark:text-slate-400 py-2">
            {isEn
              ? 'Goals are optional purposes inside your Reserve (e.g. Emergency Fund, Laptop, Trip). You can also move money in or out without selecting a goal.'
              : 'রিজার্ভের টাকা আলাদা লক্ষ্যে (যেমন: জরুরি তহবিল, ল্যাপটপ, ভ্রমণ) ভাগ করে রাখতে পারেন, অথবা লক্ষ্য ছাড়াও সাধারণ রিজার্ভে রাখতে পারেন।'}
          </p>
        ) : (
          <div className="space-y-3">
            {visibleGoals.map((goal) => {
              const saved = Math.max(0, savedByGoal[goal.id] || 0);
              const remaining = Math.max(0, Math.round((goal.targetAmount - saved) * 100) / 100);
              const pct = goal.targetAmount > 0 ? Math.min(100, (saved / goal.targetAmount) * 100) : 0;
              const monthsLeft = goal.targetDate ? computeMonthsLeft(goal.targetDate, today) : 0;
              const monthlyNeeded =
                goal.targetDate && remaining > 0 ? Math.ceil(remaining / monthsLeft) : 0;

              return (
                <div
                  key={goal.id}
                  className="p-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                        {goal.name}
                      </p>
                      <p className="text-xs text-[#7A8190] dark:text-slate-400 tabular-nums">
                        {isEn ? 'Saved ' : 'জমা '}
                        <strong className="text-[#0D9488] dark:text-[#2DD4BF]">
                          {formatTaka(saved, { lang })}
                        </strong>{' '}
                        / {formatTaka(goal.targetAmount, { lang })} ({formatPercent(pct, lang)})
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openMoveModal('deposit', goal.id)}
                        className="min-h-[36px] px-2.5 rounded-[10px] bg-[#0D9488] hover:bg-[#0F766E] text-xs font-semibold text-white flex items-center gap-1 whitespace-nowrap transition-colors"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Move in' : 'রাখুন'}</span>
                      </button>
                      {saved > 0 && reserveBalance > 0 && (
                        <button
                          type="button"
                          onClick={() => openMoveModal('withdraw', goal.id)}
                          className="min-h-[36px] px-2.5 rounded-[10px] wallet-btn-secondary text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Move out' : 'তুলুন'}</span>
                        </button>
                      )}
                      {variant === 'full' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditGoal(goal)}
                            aria-label={isEn ? 'Edit goal' : 'লক্ষ্য এডিট'}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#0D9488]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteGoal(goal.id)}
                            aria-label={isEn ? 'Delete goal' : 'লক্ষ্য মুছুন'}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E8590C]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="h-2 w-full rounded-full bg-[#ECECF1] dark:bg-[#2A2536] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0D9488] dark:bg-[#2DD4BF] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[#7A8190] dark:text-slate-400 tabular-nums">
                    <span>
                      {remaining === 0
                        ? isEn
                          ? 'Goal completed!'
                          : 'লক্ষ্য পূরণ হয়েছে!'
                        : isEn
                          ? `Remaining: ${formatTaka(remaining, { lang })}`
                          : `বাকি: ${formatTaka(remaining, { lang })}`}
                    </span>
                    {goal.targetDate && remaining > 0 && (
                      <span>
                        {isEn
                          ? `${formatTaka(monthlyNeeded, { lang })}/mo needed (${formatDigits(monthsLeft, lang)} mo)`
                          : `মাসে প্রয়োজন ${formatTaka(monthlyNeeded, { lang })} (${formatBengaliDate(goal.targetDate, false, lang)})`}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Reserve Movement History (full mode) */}
      {variant === 'full' && (
        <section className="wallet-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Reserve Movement History' : 'রিজার্ভ লেনদেনের ইতিহাস'}
              </h2>
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn
                  ? 'Transfers into and out of Reserve (do not affect income or expense)'
                  : 'রিজার্ভে জমা ও উত্তোলনের হিসাব (আয় বা খরচে গণনা হয় না)'}
              </p>
            </div>
            {recentSavingsTxs.length > 0 && (
              <span className="text-xs font-semibold text-[#7A8190] dark:text-slate-400 tabular-nums">
                {formatDigits(recentSavingsTxs.length, lang)}
              </span>
            )}
          </div>

          {recentSavingsTxs.length === 0 ? (
            <p className="text-xs text-[#7A8190] dark:text-slate-400 py-3 text-center">
              {isEn
                ? 'No Reserve movements yet. Use Move in to set money aside.'
                : 'এখনো রিজার্ভে কোনো লেনদেন হয়নি। “রিজার্ভে রাখুন” ব্যবহার করুন।'}
            </p>
          ) : (
            <div className="divide-y divide-[#ECECF1] dark:divide-[#2A2536]">
              {visibleHistory.map((stx) => {
                const goalName = stx.goalId
                  ? goals.find((g) => g.id === stx.goalId)?.name
                  : undefined;
                const purposeLabel = goalName || (isEn ? 'General' : 'সাধারণ');
                const isDep = stx.type === 'deposit';
                const acctLabel = getAccountLabel(stx.account, lang);

                return (
                  <div key={stx.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${
                          isDep
                            ? 'bg-[#E6F8F7] text-[#0D9488] dark:bg-[#0D9488]/20 dark:text-[#2DD4BF]'
                            : 'bg-[#FEF6E9] text-[#D97706] dark:bg-[#F5A524]/20 dark:text-[#FFB340]'
                        }`}
                      >
                        {isDep ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                            {isDep
                              ? isEn
                                ? `${acctLabel} → Reserve`
                                : `${acctLabel} → রিজার্ভ`
                              : isEn
                                ? `Reserve → ${acctLabel}`
                                : `রিজার্ভ → ${acctLabel}`}
                          </p>
                          <span className="px-2 py-0.5 rounded-[8px] text-[10px] font-semibold bg-[#F6F6F8] dark:bg-[#121018] text-[#7A8190] dark:text-slate-300 border border-[#ECECF1] dark:border-[#2A2536]">
                            {purposeLabel}
                          </span>
                        </div>
                        <p className="text-[#7A8190] dark:text-slate-400 truncate mt-0.5">
                          {formatBengaliDate(stx.date, true, lang)}
                          {stx.note ? ` · ${stx.note}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`font-bold tabular-nums text-sm ${
                          isDep
                            ? 'text-[#0D9488] dark:text-[#2DD4BF]'
                            : 'text-[#F5A524] dark:text-amber-400'
                        }`}
                      >
                        {isDep ? '+' : '-'}
                        {formatTaka(stx.amount, { lang })}
                      </span>
                      {onDeleteSavingsTransaction && (
                        <button
                          type="button"
                          onClick={() => onDeleteSavingsTransaction(stx.id)}
                          aria-label={isEn ? 'Delete movement' : 'লেনদেন মুছুন'}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E8590C]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {recentSavingsTxs.length > 15 && (
            <button
              type="button"
              onClick={() => setShowAllHistory((p) => !p)}
              className="w-full min-h-[40px] rounded-[12px] wallet-btn-secondary text-xs font-semibold"
            >
              {showAllHistory
                ? isEn
                  ? 'Show recent 15'
                  : 'সাম্প্রতিক ১৫টি দেখুন'
                : isEn
                  ? `Show all ${recentSavingsTxs.length} movements`
                  : `সব ${formatDigits(recentSavingsTxs.length, lang)}টি লেনদেন দেখুন`}
            </button>
          )}
        </section>
      )}

      {/* Create / Edit Goal Modal */}
      {goalModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setGoalModalOpen(false);
          }}
          className="fixed modal-above-nav z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={
            editingGoalId
              ? isEn
                ? 'Edit Goal'
                : 'লক্ষ্য এডিট'
              : isEn
                ? 'New Reserve Goal'
                : 'নতুন রিজার্ভ লক্ষ্য'
          }
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {editingGoalId
                  ? isEn
                    ? 'Edit Reserve Goal'
                    : 'লক্ষ্য এডিট করুন'
                  : isEn
                    ? 'Create Reserve Goal'
                    : 'নতুন রিজার্ভ লক্ষ্য'}
              </h3>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGoalForm} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Goal Name' : 'লক্ষ্যের নাম'}
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder={isEn ? 'e.g. Emergency Fund, Laptop' : 'যেমন: জরুরি তহবিল, ল্যাপটপ'}
                  value={goalName}
                  onChange={(e) => {
                    setGoalName(e.target.value);
                    setGoalError('');
                  }}
                  className="w-full min-h-[46px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Target Amount (৳)' : 'লক্ষ্য পরিমাণ (৳)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={isEn ? 'e.g. 10000' : 'যেমন: ১০০০০'}
                    value={goalTargetStr}
                    onChange={(e) => {
                      setGoalTargetStr(e.target.value);
                      setGoalError('');
                    }}
                    className="w-full min-h-[46px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                    {isEn ? 'Target Date (Optional)' : 'লক্ষ্যের তারিখ (ঐচ্ছিক)'}
                  </label>
                  <input
                    type="date"
                    value={goalDate}
                    onChange={(e) => setGoalDate(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
              </div>

              {goalError && (
                <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]">{goalError}</p>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
                  className="flex-1 min-h-[48px] rounded-[14px] wallet-btn-secondary text-sm font-semibold"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  className="flex-[2] min-h-[48px] rounded-[14px] bg-[#0D9488] hover:bg-[#0F766E] text-sm font-bold text-white transition-colors"
                >
                  {editingGoalId
                    ? isEn
                      ? 'Save Changes'
                      : 'সংরক্ষণ করুন'
                    : isEn
                      ? 'Create Goal'
                      : 'তৈরি করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Opening Reserve Edit Modal */}
      {openingModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpeningModalOpen(false);
          }}
          className="fixed modal-above-nav z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Opening Reserve' : 'শুরুর রিজার্ভ'}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
          >
            <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {isEn ? 'Edit Opening Reserve' : 'শুরুর রিজার্ভ ব্যালেন্স'}
              </h3>
              <button
                type="button"
                onClick={() => setOpeningModalOpen(false)}
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536]"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveOpeningForm} className="space-y-3.5">
              <p className="text-xs text-[#7A8190] dark:text-slate-400">
                {isEn
                  ? 'Initial Reserve balance you already had before starting in this app.'
                  : 'অ্যাপ ব্যবহার শুরু করার আগে থেকেই আপনার রিজার্ভে যে পরিমাণ টাকা ছিল।'}
              </p>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={openingStr}
                onChange={(e) => {
                  setOpeningStr(e.target.value);
                  setOpeningError('');
                }}
                className="w-full min-h-[48px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xl font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
              {openingError && (
                <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]">{openingError}</p>
              )}
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setOpeningModalOpen(false)}
                  className="flex-1 min-h-[46px] rounded-[14px] wallet-btn-secondary text-sm font-semibold"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="submit"
                  className="flex-[2] min-h-[46px] rounded-[14px] bg-[#0D9488] hover:bg-[#0F766E] text-sm font-bold text-white transition-colors"
                >
                  {isEn ? 'Save' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Move In / Move Out Reserve Modal */}
      <ReserveMovementModal
        isOpen={moveModal.open}
        initialMode={moveModal.mode}
        initialGoalId={moveModal.goalId}
        data={data}
        balances={balances}
        onClose={() => setMoveModal((prev) => ({ ...prev, open: false }))}
        onSubmit={onAddSavingsTransaction}
      />
    </div>
  );
};
