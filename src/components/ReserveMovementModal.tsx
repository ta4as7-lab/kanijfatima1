import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Shield,
  X,
} from 'lucide-react';
import {
  CashAccountId,
  HisabData,
  SavingsTransaction,
} from '../types';
import {
  AccountBalances,
  computeReserveSummary,
  formatDigits,
  formatTaka,
  getAccountLabel,
  getTodayISO,
  parseNumericInput,
  roundMoney,
  isCashAccount,
} from '../utils/bengali';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';
import { AccountSelector } from './AccountSelector';

interface ReserveMovementModalProps {
  isOpen: boolean;
  initialMode: 'deposit' | 'withdraw';
  initialGoalId?: string;
  data: HisabData;
  balances: AccountBalances;
  onClose: () => void;
  onSubmit: (tx: Omit<SavingsTransaction, 'id' | 'createdAt'>) => void;
}

export const ReserveMovementModal: React.FC<ReserveMovementModalProps> = ({
  isOpen,
  initialMode,
  initialGoalId,
  data,
  balances,
  onClose,
  onSubmit,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const today = getTodayISO();

  const [mode, setMode] = useState<'deposit' | 'withdraw'>(initialMode);
  const [account, setAccount] = useState<CashAccountId>(
    isCashAccount(data.settings.lastUsedAccount) ? data.settings.lastUsedAccount : 'cash'
  );
  const [goalId, setGoalId] = useState<string>(initialGoalId || '');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setAccount(
      isCashAccount(data.settings.lastUsedAccount) ? data.settings.lastUsedAccount : 'cash'
    );
    setGoalId(initialGoalId || '');
    setAmountStr('');
    setDate(getTodayISO());
    setNote('');
    setError('');
  }, [isOpen, initialMode, initialGoalId, data.settings.lastUsedAccount]);

  useDialogBackAndCooldown(isOpen, onClose, true);

  const reserveSummary = useMemo(() => computeReserveSummary(data), [data]);
  const goals = data.savingsGoals || [];
  const selectedGoal = useMemo(
    () => (goalId ? goals.find((g) => g.id === goalId) : undefined),
    [goals, goalId]
  );
  const selectedGoalSaved = selectedGoal
    ? reserveSummary.savedByGoal[selectedGoal.id] || 0
    : 0;

  const parsedAmount = parseNumericInput(amountStr);
  const cleanAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? roundMoney(parsedAmount) : 0;

  const liveBlockingReason = useMemo(() => {
    if (cleanAmount <= 0) return '';
    if (mode === 'deposit') {
      const avail = balances[account] || 0;
      if (cleanAmount > avail) {
        return isEn
          ? `Cannot exceed ${getAccountLabel(account, lang)} balance (${formatTaka(avail, { lang })}).`
          : `${getAccountLabel(account, lang)} অ্যাকাউন্টের ব্যালেন্স (${formatTaka(avail, { lang })})-এর বেশি রাখা যাবে না।`;
      }
    } else {
      const reserveAvail = balances.reserve || 0;
      if (cleanAmount > reserveAvail) {
        return isEn
          ? `Cannot exceed Reserve balance (${formatTaka(reserveAvail, { lang })}).`
          : `রিজার্ভের মোট ব্যালেন্স (${formatTaka(reserveAvail, { lang })})-এর বেশি নেওয়া যাবে না।`;
      }
      if (selectedGoal && cleanAmount > selectedGoalSaved) {
        return isEn
          ? `Cannot exceed "${selectedGoal.name}" balance (${formatTaka(selectedGoalSaved, { lang })}).`
          : `"${selectedGoal.name}" লক্ষ্যের সঞ্চিত অর্থের (${formatTaka(selectedGoalSaved, { lang })}) বেশি নেওয়া যাবে না।`;
      }
    }
    return '';
  }, [cleanAmount, mode, balances, account, selectedGoal, selectedGoalSaved, isEn, lang]);

  if (!isOpen) return null;

  const maxAvailable =
    mode === 'deposit'
      ? Math.max(0, roundMoney(balances[account] || 0))
      : selectedGoal
        ? Math.max(0, roundMoney(Math.min(balances.reserve || 0, selectedGoalSaved)))
        : Math.max(0, roundMoney(balances.reserve || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError(
        isEn ? 'Enter a valid positive amount.' : 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন।'
      );
      return;
    }
    if (!date) {
      setError(isEn ? 'Please select a date.' : 'তারিখ নির্বাচন করুন।');
      return;
    }
    if (liveBlockingReason) {
      setError(liveBlockingReason);
      return;
    }

    const defaultNote =
      mode === 'deposit'
        ? selectedGoal
          ? isEn
            ? `Reserve in · ${selectedGoal.name}`
            : `রিজার্ভে জমা · ${selectedGoal.name}`
          : isEn
            ? 'Moved into Reserve'
            : 'রিজার্ভে রাখা হয়েছে'
        : selectedGoal
          ? isEn
            ? `Reserve out · ${selectedGoal.name}`
            : `রিজার্ভ থেকে উত্তোলন · ${selectedGoal.name}`
          : isEn
            ? 'Moved out of Reserve'
            : 'রিজার্ভ থেকে নেওয়া হয়েছে';

    onSubmit({
      goalId: selectedGoal ? selectedGoal.id : undefined,
      type: mode,
      amount: cleanAmount,
      account,
      date,
      note: note.trim() || defaultNote,
    });
    onClose();
  };

  return (
    <div
      className="fixed modal-above-nav z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === 'deposit'
          ? isEn
            ? 'Move into Reserve'
            : 'রিজার্ভে রাখুন'
          : isEn
            ? 'Move out of Reserve'
            : 'রিজার্ভ থেকে নিন'
      }
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden" />

        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#0D9488]/12 dark:bg-[#14B8A6]/15 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                {mode === 'deposit'
                  ? isEn
                    ? 'Move into Reserve'
                    : 'রিজার্ভে রাখুন'
                  : isEn
                    ? 'Move out of Reserve'
                    : 'রিজার্ভ থেকে নিন'}
              </h3>
              <p className="text-[11px] text-[#7A8190] dark:text-slate-400 tabular-nums">
                {isEn ? 'Current Reserve: ' : 'বর্তমান রিজার্ভ: '}
                <strong className="text-[#0D9488] dark:text-[#2DD4BF]">
                  {formatTaka(balances.reserve || 0, { lang })}
                </strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full text-[#7A8190] hover:bg-[#F6F6F8] dark:hover:bg-[#2A2536] transition-colors"
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode toggle */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] mb-3.5">
          <button
            type="button"
            onClick={() => {
              setMode('deposit');
              setError('');
            }}
            className={`min-h-[40px] px-2.5 rounded-[10px] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              mode === 'deposit'
                ? 'bg-[#0D9488] text-white shadow-xs'
                : 'text-[#7A8190] dark:text-slate-400 hover:text-[#1F2430] dark:hover:text-white'
            }`}
          >
            <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
            <span>{isEn ? 'Move in' : 'রিজার্ভে রাখুন'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('withdraw');
              setError('');
            }}
            className={`min-h-[40px] px-2.5 rounded-[10px] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              mode === 'withdraw'
                ? 'bg-[#0284C7] text-white shadow-xs'
                : 'text-[#7A8190] dark:text-slate-400 hover:text-[#1F2430] dark:hover:text-white'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            <span>{isEn ? 'Move out' : 'রিজার্ভ থেকে নিন'}</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <AccountSelector
            value={account}
            onChange={(acc) => {
              if (acc === 'bkash' || acc === 'bank' || acc === 'cash') {
                setAccount(acc);
                setError('');
              }
            }}
            balances={balances}
            lang={lang}
            includeLoan={false}
            label={
              mode === 'deposit'
                ? isEn
                  ? 'From Cash Account'
                  : 'কোন অ্যাকাউন্ট থেকে রাখবেন?'
                : isEn
                  ? 'To Cash Account'
                  : 'কোন অ্যাকাউন্টে নেবেন?'
            }
          />

          {/* Optional Goal / Purpose selector */}
          <div>
            <label
              htmlFor="reserve-purpose-select"
              className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1"
            >
              {isEn ? 'Purpose (optional)' : 'উদ্দেশ্য (ঐচ্ছিক)'}
            </label>
            <select
              id="reserve-purpose-select"
              value={goalId}
              onChange={(e) => {
                setGoalId(e.target.value);
                setError('');
              }}
              className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-medium text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            >
              <option value="">
                {isEn
                  ? `General Reserve (Unassigned · ${formatTaka(Math.max(0, reserveSummary.unassignedReserve), { lang })})`
                  : `সাধারণ রিজার্ভ (কোনো লক্ষ্য নয় · ${formatTaka(Math.max(0, reserveSummary.unassignedReserve), { lang })})`}
              </option>
              {goals.map((g) => {
                const gSaved = reserveSummary.savedByGoal[g.id] || 0;
                return (
                  <option key={g.id} value={g.id}>
                    {g.name} ({formatTaka(gSaved, { lang })} / {formatTaka(g.targetAmount, { lang })})
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-xs font-medium text-[#7A8190] dark:text-slate-400">
                {isEn ? 'Amount (৳)' : 'টাকার পরিমাণ (৳)'}
              </label>
              {maxAvailable > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setAmountStr(String(maxAvailable));
                    setError('');
                  }}
                  className="text-[11px] font-semibold text-[#0D9488] dark:text-[#2DD4BF] hover:underline tabular-nums"
                >
                  {isEn ? 'Max: ' : 'সর্বোচ্চ: '}
                  {formatTaka(maxAvailable, { lang })}
                </button>
              )}
            </div>
            <input
              type="text"
              inputMode="decimal"
              autoFocus
              placeholder={formatDigits('500', lang)}
              value={amountStr}
              onChange={(e) => {
                setAmountStr(e.target.value);
                setError('');
              }}
              className="w-full min-h-[48px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xl font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            />
          </div>

          {liveBlockingReason && (
            <div
              role="alert"
              className="rounded-[14px] bg-[#E8590C]/10 border border-[#E8590C]/35 px-3 py-2.5 flex items-start gap-2 text-xs font-medium text-[#C2410C] dark:text-[#FB923C]"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{liveBlockingReason}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                {isEn ? 'Date' : 'তারিখ'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                {isEn ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
              </label>
              <input
                type="text"
                placeholder={
                  mode === 'deposit'
                    ? isEn
                      ? 'e.g. Monthly saving'
                      : 'যেমন: মাসিক সঞ্চয়'
                    : isEn
                      ? 'e.g. Emergency need'
                      : 'যেমন: জরুরি প্রয়োজন'
                }
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              />
            </div>
          </div>

          {error && !liveBlockingReason && (
            <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]" role="alert">
              {error}
            </p>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[48px] wallet-btn-secondary text-sm"
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              disabled={Boolean(liveBlockingReason)}
              className={`flex-[2] min-h-[48px] rounded-[14px] text-sm font-bold text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                mode === 'deposit'
                  ? 'bg-[#0D9488] hover:bg-[#0F766E]'
                  : 'bg-[#0284C7] hover:bg-[#0369A1]'
              }`}
            >
              {mode === 'deposit'
                ? isEn
                  ? 'Move into Reserve'
                  : 'রিজার্ভে রাখুন'
                : isEn
                  ? 'Move out of Reserve'
                  : 'রিজার্ভ থেকে নিন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
