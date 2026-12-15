import React from 'react';
import { AlertTriangle, Plus, X } from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  DebtPaymentSplitPart,
  Language,
} from '../types';
import {
  CASH_ACCOUNTS,
  CASH_AND_RESERVE_ACCOUNTS,
  formatDigits,
  formatTaka,
  getAccountLabel,
  parseNumericInput,
} from '../utils/bengali';
import { roundMoney } from '../utils/creditRecords';

export interface DebtSplitPartDraft {
  id: string;
  account: CashOrReserveAccountId;
  amountStr: string;
}

export function createDebtSplitRowId(): string {
  return Math.random().toString(36).substring(2, 10);
}

export function createInitialDebtSplitParts(
  defaultAccount: CashOrReserveAccountId = 'cash'
): DebtSplitPartDraft[] {
  const safeAcc: CashOrReserveAccountId =
    defaultAccount === 'bkash' ||
    defaultAccount === 'bank' ||
    defaultAccount === 'cash' ||
    defaultAccount === 'reserve'
      ? defaultAccount
      : 'cash';
  return [
    {
      id: createDebtSplitRowId(),
      account: safeAcc,
      amountStr: '',
    },
  ];
}

export function draftsFromDebtSplitParts(
  parts: DebtPaymentSplitPart[]
): DebtSplitPartDraft[] {
  if (!parts || parts.length === 0) {
    return createInitialDebtSplitParts('cash');
  }
  return parts.map((p) => ({
    id: createDebtSplitRowId(),
    account: p.account,
    amountStr: String(roundMoney(p.amount)),
  }));
}

export interface DebtSplitValidationResult {
  roundedTotal: number;
  partsSum: number;
  remaining: number;
  allRowsValid: boolean;
  hasDuplicateAccount: boolean;
  isExactMatch: boolean;
  parsedParts: DebtPaymentSplitPart[];
}

export function computeDebtSplitValidation(
  parts: DebtSplitPartDraft[],
  totalAmount: number
): DebtSplitValidationResult {
  const roundedTotal =
    Number.isFinite(totalAmount) && totalAmount > 0 ? roundMoney(totalAmount) : 0;
  const seenAccounts = new Set<CashOrReserveAccountId>();
  let hasDuplicateAccount = false;
  let allRowsValid = parts.length > 0;
  let partsSum = 0;
  const parsedParts: DebtPaymentSplitPart[] = [];

  for (const row of parts) {
    if (seenAccounts.has(row.account)) {
      hasDuplicateAccount = true;
    }
    seenAccounts.add(row.account);
    const val = parseNumericInput(row.amountStr);
    const clean = Number.isFinite(val) ? roundMoney(val) : 0;
    if (clean <= 0) {
      allRowsValid = false;
    } else {
      partsSum = roundMoney(partsSum + clean);
      parsedParts.push({ account: row.account, amount: clean });
    }
  }

  const remaining = roundMoney(roundedTotal - partsSum);
  const isExactMatch =
    roundedTotal > 0 &&
    allRowsValid &&
    !hasDuplicateAccount &&
    Math.abs(remaining) <= 0.001;

  return {
    roundedTotal,
    partsSum,
    remaining,
    allRowsValid,
    hasDuplicateAccount,
    isExactMatch,
    parsedParts: isExactMatch ? parsedParts : [],
  };
}

interface SplitPaymentToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  lang: Language;
  disabled?: boolean;
}

export const SplitPaymentToggle: React.FC<SplitPaymentToggleProps> = ({
  checked,
  onChange,
  lang,
  disabled = false,
}) => {
  const isEn = lang === 'en';
  const label = isEn ? 'Split payment' : 'ভাগ করে পরিশোধ';
  return (
    <div
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`min-h-[44px] flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] ${
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <span className="text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) onChange(!checked);
        }}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#E2136E] disabled:cursor-not-allowed ${
          checked ? 'bg-[#E2136E]' : 'bg-[#E5E7EB] dark:bg-[#332B3D]'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
};

interface DebtSplitPaymentInputProps {
  parts: DebtSplitPartDraft[];
  onChangeParts: (next: DebtSplitPartDraft[]) => void;
  totalAmount: number;
  balances: Partial<Record<CashOrReserveAccountId | AccountId, number>>;
  extraAvailableByAccount?: Partial<Record<CashOrReserveAccountId, number>>;
  includeReserve?: boolean;
  checkBalance?: boolean;
  lang: Language;
  disabled?: boolean;
  label?: string;
}

export const DebtSplitPaymentInput: React.FC<DebtSplitPaymentInputProps> = ({
  parts,
  onChangeParts,
  totalAmount,
  balances,
  extraAvailableByAccount,
  includeReserve = false,
  checkBalance = true,
  lang,
  disabled = false,
  label,
}) => {
  const isEn = lang === 'en';
  const validation = computeDebtSplitValidation(parts, totalAmount);
  const availableAccounts: CashOrReserveAccountId[] = includeReserve
    ? CASH_AND_RESERVE_ACCOUNTS
    : CASH_ACCOUNTS;

  const getEffectiveBalance = (acc: CashOrReserveAccountId): number =>
    roundMoney((balances[acc] || 0) + (extraAvailableByAccount?.[acc] || 0));

  const usedAccounts = new Set(parts.map((p) => p.account));
  const nextUnusedAccount = availableAccounts.find((a) => !usedAccounts.has(a));

  const handleAddSource = () => {
    if (!nextUnusedAccount || disabled) return;
    const autoFill = validation.remaining > 0 ? String(validation.remaining) : '';
    onChangeParts([
      ...parts,
      {
        id: createDebtSplitRowId(),
        account: nextUnusedAccount,
        amountStr: autoFill,
      },
    ]);
  };

  return (
    <div className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5]">
          {label || (isEn ? 'Payment Sources' : 'পরিশোধের মাধ্যমসমূহ')}
        </span>
        <span
          className={`text-xs font-extrabold tabular-nums ${
            validation.roundedTotal > 0 && Math.abs(validation.remaining) <= 0.001
              ? 'text-[#1FA971] dark:text-[#34D399]'
              : 'text-[#E8590C] dark:text-[#FB923C]'
          }`}
        >
          {isEn ? 'Remaining: ' : 'বাকি: '}
          {validation.remaining < 0 ? '-' : ''}
          {formatTaka(Math.abs(validation.remaining), { lang })}
        </span>
      </div>

      <div className="space-y-2">
        {parts.map((part) => {
          const otherUsed = new Set(
            parts.filter((other) => other.id !== part.id).map((other) => other.account)
          );
          const rawAmt = parseNumericInput(part.amountStr);
          const partAmt = Number.isFinite(rawAmt) && rawAmt > 0 ? roundMoney(rawAmt) : 0;
          const effBal = getEffectiveBalance(part.account);
          const exceedsBal = checkBalance && partAmt > 0 && partAmt > effBal;

          return (
            <div
              key={part.id}
              className="p-2.5 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] space-y-2"
            >
              <div className="flex items-center gap-2">
                <select
                  aria-label={isEn ? 'Payment source account' : 'পরিশোধের অ্যাকাউন্ট'}
                  value={part.account}
                  disabled={disabled}
                  onChange={(e) => {
                    const nextAcc = e.target.value as CashOrReserveAccountId;
                    onChangeParts(
                      parts.map((p) => (p.id === part.id ? { ...p, account: nextAcc } : p))
                    );
                  }}
                  className="flex-1 min-w-0 min-h-[44px] px-2.5 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
                >
                  {availableAccounts.map((acc) => (
                    <option key={acc} value={acc} disabled={otherUsed.has(acc)}>
                      {getAccountLabel(acc, lang)} ({formatTaka(getEffectiveBalance(acc), { lang })})
                    </option>
                  ))}
                  {!availableAccounts.includes(part.account) && (
                    <option value={part.account}>
                      {getAccountLabel(part.account, lang)} ({formatTaka(getEffectiveBalance(part.account), { lang })})
                    </option>
                  )}
                </select>

                <div className="relative w-28 sm:w-32 shrink-0">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    ৳
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={disabled}
                    aria-label={isEn ? 'Part amount' : 'অংশের পরিমাণ'}
                    placeholder={formatDigits('0', lang)}
                    value={part.amountStr}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChangeParts(
                        parts.map((p) => (p.id === part.id ? { ...p, amountStr: val } : p))
                      );
                    }}
                    className="w-full min-h-[44px] pl-6 pr-2 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                  />
                </div>

                {parts.length > 1 && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onChangeParts(parts.filter((p) => p.id !== part.id))}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E8590C] hover:bg-[#F6F6F8] dark:hover:bg-[#121018] shrink-0"
                    aria-label={isEn ? 'Remove source' : 'মাধ্যম মুছুন'}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {exceedsBal && (
                <div
                  role="alert"
                  className="rounded-xl bg-amber-500/12 border border-amber-600/30 px-2.5 py-2 flex items-start gap-1.5 text-[11px] text-amber-800 dark:text-amber-200"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {isEn
                      ? `Warning: ${getAccountLabel(part.account, lang)} only has ${formatTaka(effBal, { lang })}.`
                      : `সতর্কতা: ${getAccountLabel(part.account, lang)} অ্যাকাউন্টে আছে ${formatTaka(effBal, { lang })}।`}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {nextUnusedAccount && (
        <button
          type="button"
          disabled={disabled}
          onClick={handleAddSource}
          className="w-full min-h-[44px] px-3 rounded-xl border border-dashed border-[#E2136E]/45 bg-white/70 dark:bg-[#1C1923] text-xs font-bold text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#FDE7F1]/50 dark:hover:bg-[#E2136E]/10 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{isEn ? '+ Add another source' : '+ আরেকটি মাধ্যম যোগ করুন'}</span>
        </button>
      )}
    </div>
  );
};
