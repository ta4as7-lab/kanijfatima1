import React from 'react';
import {
  AccountId,
  CashOrReserveAccountId,
  ExpensePaymentSource,
  Language,
  ReserveAccountId,
} from '../types';
import {
  CASH_ACCOUNTS,
  formatTaka,
  getAccountLabel,
} from '../utils/bengali';
import { getAccountEmoji } from '../utils/emoji';

type AccountSelectorChangeArg<T extends ExpensePaymentSource> =
  'credit' extends T
    ? ExpensePaymentSource
    : 'reserve' extends T
      ? AccountId | ReserveAccountId
      : AccountId;

interface AccountSelectorProps<T extends ExpensePaymentSource = AccountId> {
  value: T;
  onChange: (account: AccountSelectorChangeArg<T>) => void;
  balances?: Partial<Record<AccountId | ReserveAccountId, number>>;
  lang: Language;
  label?: string;
  includeLoan?: boolean;
  includeCredit?: boolean;
  includeReserve?: boolean;
  includeSplit?: boolean;
  splitSelected?: boolean;
  onSelectSplit?: () => void;
}

export function AccountSelector<T extends ExpensePaymentSource = AccountId>({
  value,
  onChange,
  balances,
  lang,
  label,
  includeLoan = false,
  includeCredit = false,
  includeReserve = false,
  includeSplit = false,
  splitSelected = false,
  onSelectSplit,
}: AccountSelectorProps<T>) {
  const options: ExpensePaymentSource[] = [...CASH_ACCOUNTS];
  if (includeReserve) {
    options.push('reserve');
  }
  if (includeLoan) {
    options.push('loan');
  }
  if (includeCredit) {
    options.push('credit');
  }

  const showSplitCard = Boolean(includeSplit && onSelectSplit);
  const totalCards = options.length + (showSplitCard ? 1 : 0);
  const gridColsClass =
    totalCards === 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : 'grid-cols-3';

  return (
    <div>
      {label && (
        <span className="block text-xs font-medium text-[#7A8190] dark:text-[#A496A4] mb-1.5">
          {label}
        </span>
      )}
      <div className={`grid gap-2 ${gridColsClass}`}>
        {options.map((acc) => {
          const selected = !splitSelected && value === acc;
          const isLoan = acc === 'loan';
          const isCredit = acc === 'credit';
          const isReserve = acc === 'reserve';
          const optionLabel = isCredit
            ? lang === 'en'
              ? 'Buy on Credit'
              : 'বাকিতে ক্রয়'
            : getAccountLabel(acc as AccountId | CashOrReserveAccountId, lang);
          const emoji = getAccountEmoji(acc);
          const balVal = balances?.[acc as AccountId | ReserveAccountId] ?? 0;

          return (
            <button
              key={acc}
              type="button"
              onClick={() => onChange(acc as unknown as AccountSelectorChangeArg<T>)}
              className={`min-h-[48px] px-1.5 sm:px-2 py-1.5 rounded-[14px] border text-center flex flex-col items-center justify-center transition-colors ${
                selected
                  ? isLoan
                    ? 'bg-[#7C5CFC] text-white border-[#7C5CFC] shadow-xs'
                    : isCredit
                      ? 'bg-[#E8590C] text-white border-[#E8590C] shadow-xs'
                      : isReserve
                        ? 'bg-[#0D9488] text-white border-[#0D9488] shadow-xs'
                        : 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                  : 'bg-white dark:bg-[#211421] text-[#1F2430] dark:text-[#F5EFF4] border-[rgba(226,19,110,0.12)] dark:border-[rgba(255,77,148,0.14)] hover:bg-[#FFF4F9] dark:hover:bg-[#2A1A29]'
              }`}
            >
              <span className="flex items-center justify-center gap-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap max-w-full">
                <span className="text-sm leading-none shrink-0" aria-hidden="true">
                  {emoji}
                </span>
                <span className="truncate">{optionLabel}</span>
              </span>
              {balances && !isCredit && (
                <span
                  className={`text-[11px] tabular-nums mt-0.5 ${
                    selected
                      ? 'text-white/90'
                      : isLoan || balVal < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-[#7A8190] dark:text-[#A496A4]'
                  }`}
                >
                  {formatTaka(balVal, { lang })}
                </span>
              )}
              {isCredit && (
                <span
                  className={`text-[10px] mt-0.5 ${
                    selected ? 'text-white/90' : 'text-[#7A8190] dark:text-[#A496A4]'
                  }`}
                >
                  {lang === 'en' ? 'Store due' : 'দোকান বাকি'}
                </span>
              )}
            </button>
          );
        })}

        {showSplitCard && (
          <button
            type="button"
            onClick={onSelectSplit}
            aria-pressed={splitSelected}
            className={`min-h-[48px] px-1.5 sm:px-2 py-1.5 rounded-[14px] border text-center flex flex-col items-center justify-center transition-colors ${
              splitSelected
                ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-xs'
                : 'bg-white dark:bg-[#211421] text-[#1F2430] dark:text-[#F5EFF4] border-[rgba(226,19,110,0.12)] dark:border-[rgba(255,77,148,0.14)] hover:bg-[#FFF4F9] dark:hover:bg-[#2A1A29]'
            }`}
          >
            <span className="flex items-center justify-center gap-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap max-w-full">
              <span className="text-sm leading-none shrink-0" aria-hidden="true">
                {getAccountEmoji('split')}
              </span>
              <span className="truncate">
                {lang === 'en' ? 'Split payment' : 'ভাগ করে পরিশোধ'}
              </span>
            </span>
            <span
              className={`text-[10px] mt-0.5 ${
                splitSelected ? 'text-white/90' : 'text-[#7A8190] dark:text-[#A496A4]'
              }`}
            >
              {lang === 'en' ? 'Multiple sources' : 'একাধিক মাধ্যম'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
