import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  CategoryGroupId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  DebtPaymentSplitPart,
  DebtSettlement,
  DebtTransaction,
  ExpenseCategory,
  Friend,
  Language,
  ReserveAccountId,
} from '../types';
import {
  formatBengaliDate,
  formatDigits,
  formatTaka,
  getAccountLabel,
  getDebtTxExpensePortion,
  getDebtTxExtraCash,
  getDebtTxRemaining,
  getDebtTxRemainingExpensePortion,
  getDebtTxSettledAmount,
  getTodayISO,
  parseNumericInput,
} from '../utils/bengali';
import {
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
  resolveTwoLevelCategory,
} from '../utils/categories';
import {
  getCreditDiscount,
  getCreditKind,
  getDueDateUrgency,
  roundMoney,
  SettlementReceiptSummary,
  summarizePartsByAccount,
} from '../utils/creditRecords';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';
import { formatDebtSplitSummary, resolveDisplayNote } from '../utils/systemNotes';
import { AccountSelector } from './AccountSelector';
import { CategoryPicker } from './CategoryPicker';
import {
  computeDebtSplitValidation,
  createInitialDebtSplitParts,
  DebtSplitPartDraft,
  DebtSplitPaymentInput,
  SplitPaymentToggle,
} from './DebtSplitPaymentInput';
import { SmartTextBox } from './SmartTextBox';
import {
  DebtSmartParseResult,
  fixNoteSpelling,
  parseAmountAndDate,
  smartParseDebt,
} from '../utils/smartEntry';

export type PendingSettledLoanConfirm =
  | { kind: 'delete'; tx: DebtTransaction }
  | {
      kind: 'edit';
      txId: string;
      payload: Omit<DebtTransaction, 'id' | 'createdAt' | 'linkedExpenseId' | 'linkedIncomeId'>;
    };

interface SettleLoanExpenseModalProps {
  tx: DebtTransaction | null;
  friends: Friend[];
  customCategories?: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  balances: Record<AccountId | ReserveAccountId, number>;
  defaultAccount: CashOrReserveAccountId;
  allowPayingFromReserve?: boolean;
  lang: Language;
  onClose: () => void;
  onConfirmSettle: (
    debtTxId: string,
    params: {
      amount: number;
      discountAmount?: number;
      discountNote?: string;
      account: CashOrReserveAccountId;
      paymentParts?: DebtPaymentSplitPart[];
      date: string;
    }
  ) => SettlementReceiptSummary | boolean | null | void;
}

export const SettleLoanExpenseModal: React.FC<SettleLoanExpenseModalProps> = ({
  tx,
  friends,
  customCategories = [],
  customParentCategories = [],
  categoryOverrides = {},
  balances,
  defaultAccount,
  allowPayingFromReserve = false,
  lang,
  onClose,
  onConfirmSettle,
}) => {
  const isEn = lang === 'en';
  const [amountStr, setAmountStr] = useState('');
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [discountStr, setDiscountStr] = useState('');
  const [discountNoteStr, setDiscountNoteStr] = useState('');
  const [account, setAccount] = useState<CashOrReserveAccountId>(defaultAccount || 'cash');
  const [isSplitPayment, setIsSplitPayment] = useState(false);
  const [splitParts, setSplitParts] = useState<DebtSplitPartDraft[]>(() =>
    createInitialDebtSplitParts(defaultAccount || 'cash')
  );
  const [date, setDate] = useState(() => getTodayISO());
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [settleSmartSnapshot, setSettleSmartSnapshot] = useState<{
    amountStr: string;
    discountStr: string;
    account: CashOrReserveAccountId;
    date: string;
  } | null>(null);
  const [settleSmartHint, setSettleSmartHint] = useState('');

  const openedTxIdRef = useRef<string | null>(null);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (!tx) {
      openedTxIdRef.current = null;
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setAmountStr('');
      setDiscountMode('amount');
      setDiscountStr('');
      setDiscountNoteStr('');
      setAccount(defaultAccount || 'cash');
      setIsSplitPayment(false);
      setSplitParts(createInitialDebtSplitParts(defaultAccount || 'cash'));
      setDate(getTodayISO());
      setError('');
      setSettleSmartSnapshot(null);
      setSettleSmartHint('');
      return;
    }

    if (openedTxIdRef.current !== tx.id) {
      openedTxIdRef.current = tx.id;
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      const rem = getDebtTxRemaining(tx);
      setAmountStr(rem > 0 ? String(rem) : '');
      setDiscountMode('amount');
      setDiscountStr('');
      setDiscountNoteStr('');
      setAccount(defaultAccount || 'cash');
      setIsSplitPayment(false);
      setSplitParts(createInitialDebtSplitParts(defaultAccount || 'cash'));
      setDate(getTodayISO());
      setError('');
      setSettleSmartSnapshot(null);
      setSettleSmartHint('');
    }
  }, [tx, defaultAccount]);

  useDialogBackAndCooldown(
    Boolean(tx),
    () => {
      if (!isSubmittingRef.current) onClose();
    },
    !isSubmitting
  );

  if (!tx) return null;

  const friendMap = new Map<string, Friend>(friends.map((f) => [f.id, f]));
  const isStoreCredit = getCreditKind(tx, friendMap) === 'store_credit';
  const friendName =
    friendMap.get(tx.friendId)?.name ||
    (isStoreCredit ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Friend' : 'বন্ধু');
  const maxRemaining = getDebtTxRemaining(tx);
  const disp = getTwoLevelCategoryDisplay(
    tx.expenseCategory || 'others',
    tx.expenseSubCategory,
    lang,
    customCategories,
    customParentCategories,
    categoryOverrides
  );
  const catDisplay = disp.isGeneral
    ? disp.categoryLabel
    : `${disp.categoryLabel} · ${disp.subCategoryLabel}`;
  const rawSettleNote = resolveDisplayNote(tx, lang, customCategories);
  const cleanSettleNote =
    rawSettleNote &&
    !isNoteSameAsCategoryName(
      rawSettleNote,
      disp.categoryId,
      disp.subCategoryId,
      customCategories,
      customParentCategories,
      categoryOverrides
    )
      ? rawSettleNote
      : '';
  const expPortion = getDebtTxExpensePortion(tx);
  const extraCash = getDebtTxExtraCash(tx);
  const remExpPortion = getDebtTxRemainingExpensePortion(tx);

  const rawDiscountInput = parseNumericInput(discountStr);
  const hasDiscountText = discountStr.trim() !== '';
  const discountNegative =
    hasDiscountText && (!Number.isFinite(rawDiscountInput) || rawDiscountInput < 0);
  const rawDiscountAmount =
    Number.isFinite(rawDiscountInput) && rawDiscountInput > 0
      ? discountMode === 'percent'
        ? roundMoney(maxRemaining * (rawDiscountInput / 100))
        : roundMoney(rawDiscountInput)
      : 0;
  const maxDiscountAllowed = maxRemaining;
  const discountExceedsRemaining = rawDiscountAmount > maxRemaining + 0.001;
  const validDiscount =
    !discountNegative && !discountExceedsRemaining
      ? Math.min(maxDiscountAllowed, rawDiscountAmount)
      : 0;
  const payWithDiscountAmount = Math.max(0, roundMoney(maxRemaining - validDiscount));

  const parsedAmount = parseNumericInput(amountStr);
  const hasAmountText = amountStr.trim() !== '';
  const amountNegative =
    hasAmountText && (!Number.isFinite(parsedAmount) || parsedAmount < 0);
  const isValidAmt =
    Number.isFinite(parsedAmount) && parsedAmount >= 0 && parsedAmount <= maxRemaining + 0.001;
  const clampedAmt = isValidAmt
    ? Math.min(maxRemaining, Math.round(parsedAmount * 100) / 100)
    : 0;
  const liveClearedTotal = roundMoney(clampedAmt + validDiscount);
  const liveRemainingDue = Math.max(0, roundMoney(maxRemaining - liveClearedTotal));
  const effectiveRemExp = Math.max(
    0,
    roundMoney(remExpPortion - Math.min(remExpPortion, validDiscount))
  );
  const expPortionPreview = Math.min(clampedAmt, effectiveRemExp);
  const extraCashPreview = Math.max(
    0,
    Math.round((clampedAmt - expPortionPreview) * 100) / 100
  );
  const exceedsBalance =
    !isSplitPayment &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount > balances[account];
  const splitValidation = computeDebtSplitValidation(splitParts, clampedAmt);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    if (amountNegative) {
      setError(isEn ? 'Payment amount cannot be negative' : 'পরিশোধের পরিমাণ ঋণাত্মক হতে পারবে না');
      return;
    }
    if (hasAmountText && parsedAmount > maxRemaining + 0.001) {
      setError(
        isEn
          ? `Payment cannot exceed remaining ${formatTaka(maxRemaining, { lang })}`
          : `পরিশোধ বাকি ${formatTaka(maxRemaining, { lang })}-এর বেশি হতে পারবে না`
      );
      return;
    }
    if (discountNegative) {
      setError(isEn ? 'Discount cannot be negative' : 'ছাড়ের পরিমাণ ঋণাত্মক হতে পারবে না');
      return;
    }
    if (discountExceedsRemaining) {
      setError(
        isEn
          ? `Discount (${formatTaka(rawDiscountAmount, { lang })}) cannot exceed remaining due ${formatTaka(maxRemaining, { lang })}`
          : `ছাড় (${formatTaka(rawDiscountAmount, { lang })}) বাকি ${formatTaka(maxRemaining, { lang })}-এর বেশি হতে পারবে না`
      );
      return;
    }

    const finalAmount =
      hasAmountText && Number.isFinite(parsedAmount)
        ? Math.min(maxRemaining, Math.round(parsedAmount * 100) / 100)
        : 0;
    const finalDiscount = validDiscount;
    const totalEffect = roundMoney(finalAmount + finalDiscount);

    if (totalEffect > maxRemaining + 0.001) {
      setError(
        isEn
          ? `Paid + discount cannot exceed remaining due ${formatTaka(maxRemaining, { lang })}`
          : `পরিশোধ এবং ছাড় মিলিয়ে বাকি ${formatTaka(maxRemaining, { lang })}-এর বেশি হতে পারবে না`
      );
      return;
    }
    if (finalAmount <= 0 && finalDiscount <= 0) {
      setError(
        isEn
          ? 'Enter a payment amount or discount'
          : 'পরিশোধের পরিমাণ বা ছাড় দিন'
      );
      return;
    }
    if (!date) {
      setError(isEn ? 'Select a settle date' : 'সেটেল তারিখ নির্বাচন করুন');
      return;
    }

    const submitSplit =
      isSplitPayment && finalAmount > 0
        ? computeDebtSplitValidation(splitParts, finalAmount)
        : null;
    if (isSplitPayment && finalAmount > 0 && (!submitSplit || !submitSplit.isExactMatch)) {
      setError(
        isEn
          ? 'Split payment parts must add up to the total payment.'
          : 'ভাগ করা অংশগুলোর যোগফল মোট পরিশোধের সমান হতে হবে।'
      );
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError('');

    try {
      const paymentParts =
        isSplitPayment && submitSplit ? submitSplit.parsedParts : undefined;
      const cleanDiscNote =
        finalDiscount > 0 && discountNoteStr.trim() ? discountNoteStr.trim() : undefined;
      const res = onConfirmSettle(tx.id, {
        amount: finalAmount,
        discountAmount: finalDiscount > 0 ? finalDiscount : undefined,
        ...(cleanDiscNote ? { discountNote: cleanDiscNote } : {}),
        account: paymentParts?.[0]?.account || account,
        ...(paymentParts ? { paymentParts } : {}),
        date,
      });

      if (res === null || res === false) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setError(
          isEn
            ? 'Unable to save settlement. Please verify the amount and try again.'
            : 'সেটেলমেন্ট সংরক্ষণ করা যায়নি। পরিমাণ যাচাই করে আবার চেষ্টা করুন।'
        );
        return;
      }

      onClose();
    } catch {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setError(
        isEn
          ? 'Something went wrong while saving settlement.'
          : 'সেটেলমেন্ট সংরক্ষণ করতে সমস্যা হয়েছে।'
      );
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          if (!isSubmittingRef.current) onClose();
        }
      }}
      className="fixed modal-above-nav z-[65] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={
        isStoreCredit
          ? isEn
            ? 'Settle Store Credit'
            : 'বাকিতে ক্রয় সেটেল করুন'
          : isEn
            ? 'Settle Borrowed Expense'
            : 'খরচের ধার সেটেল করুন'
      }
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5]">
              {isStoreCredit
                ? isEn
                  ? 'Settle Store Credit'
                  : 'বাকিতে ক্রয় সেটেল করুন'
                : isEn
                  ? 'Settle Loan Expense'
                  : 'ঋণের খরচ সেটেল করুন'}
            </h3>
            <p className="text-xs text-[#7A8190] dark:text-[#9CA3AF]">
              {friendName} · {catDisplay}
              {cleanSettleNote ? ` · ${cleanSettleNote}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <SmartTextBox<{
            amount: number | null;
            date: string | null;
            account: CashAccountId | null;
          }>
            lang={lang}
            placeholder={isEn ? 'e.g. 500 bkash today' : 'যেমন: ৫০০ বিকাশ আজ'}
            onParse={async (raw) => {
              const p = parseAmountAndDate(raw);
              return {
                values: { amount: p.amount, date: p.date, account: p.account },
                usedAi: false,
              };
            }}
            onResult={(vals) => {
              if (!settleSmartSnapshot) {
                setSettleSmartSnapshot({ amountStr, discountStr, account, date });
              }
              const parts: string[] = [];
              if (vals.amount && vals.amount > 0) {
                setAmountStr(String(Math.min(maxRemaining, vals.amount)));
                parts.push(formatTaka(Math.min(maxRemaining, vals.amount), { lang }));
              }
              if (vals.date) setDate(vals.date);
              if (vals.account) {
                setAccount(vals.account);
                parts.push(getAccountLabel(vals.account, lang));
              }
              setError('');
              setSettleSmartHint(parts.join(' · '));
            }}
            canUndo={Boolean(settleSmartSnapshot)}
            onUndo={() => {
              if (!settleSmartSnapshot) return;
              setAmountStr(settleSmartSnapshot.amountStr);
              setDiscountStr(settleSmartSnapshot.discountStr);
              setAccount(settleSmartSnapshot.account);
              setDate(settleSmartSnapshot.date);
              setSettleSmartSnapshot(null);
              setSettleSmartHint('');
            }}
            statusLabel={settleSmartHint}
          />
          <div className="wallet-receipt-card bg-[#F6F6F8] dark:bg-[#121018] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#7A8190] dark:text-[#9CA3AF]">
                {isEn ? 'Remaining to settle' : 'বাকি পরিশোধযোগ্য'}
              </span>
              <span className="text-lg font-extrabold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                {formatTaka(maxRemaining, { lang })}
              </span>
            </div>
            {extraCash > 0 && (
              <>
                <div className="wallet-receipt-divider" />
                <div className="flex items-center justify-between text-[11px] text-[#7A8190] dark:text-[#9CA3AF] tabular-nums">
                  <span>
                    {isEn ? 'Expense portion' : 'খরচের অংশ'}: {formatTaka(expPortion, { lang })}
                  </span>
                  <span>
                    {isEn ? 'Extra cash' : 'অতিরিক্ত নগদ'}: {formatTaka(extraCash, { lang })}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                {isEn ? 'Settle Amount (৳)' : 'পরিশোধের পরিমাণ (৳)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={amountStr}
                onChange={(e) => {
                  setAmountStr(e.target.value);
                  setError('');
                }}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                {isEn ? 'Settle Date' : 'সেটেল তারিখ'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
              />
            </div>
          </div>

          <div className="space-y-2 p-3.5 rounded-2xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {isEn ? 'Discount / ছাড় (optional)' : 'ছাড় / Discount (ঐচ্ছিক)'}
              </label>
              <div className="flex items-center gap-1 bg-white dark:bg-[#121018] p-0.5 rounded-lg border border-emerald-500/30 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setDiscountMode('amount');
                    setError('');
                  }}
                  className={`px-2 py-1 rounded font-medium transition-colors ${discountMode === 'amount' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-400'}`}
                >
                  ৳ {isEn ? 'amount' : 'টাকা'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDiscountMode('percent');
                    setError('');
                  }}
                  className={`px-2 py-1 rounded font-medium transition-colors ${discountMode === 'percent' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-400'}`}
                >
                  % {isEn ? 'percent' : 'শতাংশ'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="decimal"
                placeholder={discountMode === 'percent' ? 'e.g. 10' : 'e.g. 50'}
                value={discountStr}
                onChange={(e) => {
                  setDiscountStr(e.target.value);
                  setError('');
                }}
                className="flex-1 min-w-[110px] min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-emerald-500/30 text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  if (discountExceedsRemaining) {
                    setError(
                      isEn
                        ? `Discount (${formatTaka(rawDiscountAmount, { lang })}) cannot exceed remaining due ${formatTaka(maxRemaining, { lang })}`
                        : `ছাড় (${formatTaka(rawDiscountAmount, { lang })}) বাকি ${formatTaka(maxRemaining, { lang })}-এর বেশি হতে পারবে না`
                    );
                    return;
                  }
                  setAmountStr(String(payWithDiscountAmount));
                  setError('');
                }}
                className="px-3 min-h-[40px] text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/40 hover:bg-emerald-200 dark:hover:bg-emerald-900/60 rounded-xl transition-colors whitespace-nowrap"
              >
                {isEn ? 'Full settle with discount' : 'ছাড় সহ ফুল সেটেল'}
              </button>
            </div>

            <input
              type="text"
              placeholder={
                isEn ? 'Discount note (optional, e.g. Store waiver)' : 'ছাড়ের নোট (ঐচ্ছিক, যেমন: দোকান মওকুফ)'
              }
              value={discountNoteStr}
              onChange={(e) => setDiscountNoteStr(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-xl bg-white/90 dark:bg-[#121018] border border-emerald-500/20 text-xs text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />

            {discountExceedsRemaining && (
              <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 tabular-nums">
                {isEn
                  ? `Cannot exceed remaining due (${formatTaka(maxRemaining, { lang })})`
                  : `বাকি পাওনা (${formatTaka(maxRemaining, { lang })})-এর চেয়ে বেশি দেওয়া যাবে না`}
              </p>
            )}

            {(validDiscount > 0 || clampedAmt > 0) && !discountExceedsRemaining && (
              <div className="rounded-xl bg-white/75 dark:bg-[#121018]/75 border border-emerald-500/20 px-2.5 py-2 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums space-y-0.5">
                <p>
                  {isEn
                    ? `Due ${formatTaka(maxRemaining, { lang })} → Paying ${formatTaka(clampedAmt, { lang })} + Discount ${formatTaka(validDiscount, { lang })} = Cleared ${formatTaka(liveClearedTotal, { lang })}`
                    : `বাকি ${formatTaka(maxRemaining, { lang })} → পরিশোধ ${formatTaka(clampedAmt, { lang })} + ছাড় ${formatTaka(validDiscount, { lang })} = সমন্বয় ${formatTaka(liveClearedTotal, { lang })}`}
                </p>
                <p className="text-[10px] text-[#5B6270] dark:text-[#9CA3AF]">
                  {isEn
                    ? `Remaining due after this: ${formatTaka(liveRemainingDue, { lang })}`
                    : `এরপর বাকি থাকবে: ${formatTaka(liveRemainingDue, { lang })}`}
                </p>
              </div>
            )}
          </div>

          {clampedAmt > 0 && (
            <>
              <SplitPaymentToggle
                checked={isSplitPayment}
                disabled={isSubmitting}
                lang={lang}
                onChange={(checked) => {
                  setIsSplitPayment(checked);
                  if (checked) {
                    setSplitParts(createInitialDebtSplitParts(account));
                  }
                  setError('');
                }}
              />

              {isSplitPayment ? (
                <DebtSplitPaymentInput
                  parts={splitParts}
                  onChangeParts={(next) => {
                    setSplitParts(next);
                    setError('');
                  }}
                  totalAmount={clampedAmt}
                  balances={balances}
                  checkBalance={true}
                  includeReserve={allowPayingFromReserve}
                  lang={lang}
                  disabled={isSubmitting}
                  label={isEn ? 'Pay From Accounts' : 'কোন অ্যাকাউন্টগুলো থেকে দেবেন?'}
                />
              ) : (
                <>
                  <AccountSelector<CashOrReserveAccountId>
                    value={account}
                    onChange={(acc) => {
                      if (acc !== 'loan') setAccount(acc as CashOrReserveAccountId);
                    }}
                    balances={balances}
                    lang={lang}
                    includeLoan={false}
                    includeReserve={allowPayingFromReserve}
                    label={isEn ? 'Pay From Account' : 'কোন অ্যাকাউন্ট থেকে পরিশোধ করবেন?'}
                  />

                  {exceedsBalance && (
                    <div className="rounded-xl bg-amber-500/12 border border-amber-600/30 px-3 py-2 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        {isEn
                          ? `Warning: ${getAccountLabel(account, lang)} only has ${formatTaka(balances[account], { lang })}.`
                          : `সতর্কতা: ${getAccountLabel(account, lang)} অ্যাকাউন্টে আছে ${formatTaka(balances[account], { lang })}।`}
                      </span>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {(clampedAmt > 0 || validDiscount > 0) && (
            <div className="text-xs rounded-xl bg-[#FDE7F1]/50 dark:bg-[#E2136E]/10 border border-[#E2136E]/20 px-3 py-2.5 space-y-1 text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
              {validDiscount > 0 && (
                <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                  {clampedAmt === 0
                    ? isEn
                      ? `• Discount-only settlement of ${formatTaka(validDiscount, { lang })}: settles owed balance without any cash movement or expense entry.`
                      : `• শুধুমাত্র ${formatTaka(validDiscount, { lang })} ছাড়: কোনো নগদ লেনদেন বা খরচের এন্ট্রি ছাড়াই বাকি সমন্বয় হবে।`
                    : isEn
                      ? `• Store discount of ${formatTaka(validDiscount, { lang })} reduces the owed balance without any cash movement or expense entry.`
                      : `• ${formatTaka(validDiscount, { lang })} ছাড় নগদ বা খরচের এন্ট্রি ছাড়াই বাকি কমিয়ে দেবে।`}
                </p>
              )}
              {clampedAmt > 0 && (
                tx.isSplitExpenseDebt ? (
                  <p>
                    {isEn
                      ? `• Deducts ${formatTaka(clampedAmt, { lang })} from your account (full expense already logged in split payment on ${formatBengaliDate(tx.date, false, lang)}).`
                      : `• অ্যাকাউন্ট থেকে ${formatTaka(clampedAmt, { lang })} কমবে (মূল খরচটি ভাগ করা পেমেন্ট হিসেবে আগেই হিসাব করা হয়েছে)।`}
                  </p>
                ) : (
                  <>
                    {expPortionPreview > 0 && (
                      <p>
                        {isStoreCredit
                          ? isEn
                            ? `• Records ${formatTaka(expPortionPreview, { lang })} as “${catDisplay}” expense (tagged Buy on Credit) on ${date}.`
                            : `• “${catDisplay}” ক্যাটাগরিতে ${formatTaka(expPortionPreview, { lang })} খরচ যুক্ত হবে (ট্যাগ: বাকিতে ক্রয়)।`
                          : isEn
                            ? `• Records ${formatTaka(expPortionPreview, { lang })} as “${catDisplay}” expense (tagged Loan Repaid) on ${date}.`
                            : `• “${catDisplay}” ক্যাটাগরিতে ${formatTaka(expPortionPreview, { lang })} খরচ যুক্ত হবে (ট্যাগ: ঋণ পরিশোধ)।`}
                      </p>
                    )}
                    {extraCashPreview > 0 && (
                      <p>
                        {isEn
                          ? `• Returns ${formatTaka(extraCashPreview, { lang })} of extra borrowed cash (deducted from account, no expense entry created).`
                          : `• বাকি ${formatTaka(extraCashPreview, { lang })} অতিরিক্ত নগদ ফেরত হিসেবে শুধু অ্যাকাউন্ট থেকে কমবে (খরচ হিসেবে নয়)।`}
                      </p>
                    )}
                  </>
                )
              )}
            </div>
          )}

          {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 wallet-btn-secondary text-sm disabled:opacity-50"
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              disabled={
                isSubmitting ||
                (isSplitPayment && clampedAmt > 0 && !splitValidation.isExactMatch)
              }
              className="flex-[2] wallet-btn-primary text-sm disabled:opacity-60"
            >
              {isSubmitting
                ? isEn
                  ? 'Saving...'
                  : 'সংরক্ষণ হচ্ছে...'
                : isEn
                  ? 'Confirm Settle'
                  : 'সেটেল নিশ্চিত করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface LoanExpenseDetailModalProps {
  tx: DebtTransaction | null;
  friends: Friend[];
  customCategories?: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  allowPayingFromReserve?: boolean;
  lang: Language;
  onClose: () => void;
  onOpenSettle: (tx: DebtTransaction) => void;
  onOpenEdit?: (tx: DebtTransaction) => void;
  onRequestDelete?: (tx: DebtTransaction) => void;
  onUndoSettlement?: (debtTxId: string, settlementId: string) => void;
  onUndoSettlementBatch?: (batchId: string) => void;
  onUpdateSingleSettlement?: (
    debtTxId: string,
    settlementId: string,
    updates: {
      amount: number;
      discountAmount?: number;
      discountNote?: string;
      account: CashOrReserveAccountId;
      date: string;
    }
  ) => void;
}

export const LoanExpenseDetailModal: React.FC<LoanExpenseDetailModalProps> = ({
  tx,
  friends,
  customCategories = [],
  customParentCategories = [],
  categoryOverrides = {},
  allowPayingFromReserve = false,
  lang,
  onClose,
  onOpenSettle,
  onOpenEdit,
  onRequestDelete,
  onUndoSettlement,
  onUndoSettlementBatch,
  onUpdateSingleSettlement,
}) => {
  const [editingSt, setEditingSt] = useState<DebtSettlement | null>(null);
  const [editStAmt, setEditStAmt] = useState('');
  const [editStDiscount, setEditStDiscount] = useState('');
  const [editStDiscountNote, setEditStDiscountNote] = useState('');
  const [editStAcc, setEditStAcc] = useState<CashOrReserveAccountId>('cash');
  const [editStDate, setEditStDate] = useState('');
  const [editStError, setEditStError] = useState('');
  const [expandedSplitBatches, setExpandedSplitBatches] = useState<Record<string, boolean>>({});
  const [confirmBatchTarget, setConfirmBatchTarget] = useState<
    { kind: 'undo'; st: DebtSettlement } | { kind: 'edit'; st: DebtSettlement } | null
  >(null);

  useDialogBackAndCooldown(Boolean(tx), onClose, true);

  if (!tx) return null;
  const isEn = lang === 'en';
  const friendMap = new Map<string, Friend>(friends.map((f) => [f.id, f]));
  const isStoreCredit = getCreditKind(tx, friendMap) === 'store_credit';
  const friendName =
    friendMap.get(tx.friendId)?.name ||
    (isStoreCredit ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Friend' : 'বন্ধু');
  const today = getTodayISO();
  const urgency = getDueDateUrgency(tx.dueDate, today);
  const disp = getTwoLevelCategoryDisplay(
    tx.expenseCategory || 'others',
    tx.expenseSubCategory,
    lang,
    customCategories,
    customParentCategories,
    categoryOverrides
  );
  const rawDetailNote = resolveDisplayNote(tx, lang, customCategories);
  const cleanDetailNote =
    rawDetailNote &&
    !isNoteSameAsCategoryName(
      rawDetailNote,
      disp.categoryId,
      disp.subCategoryId,
      customCategories,
      customParentCategories,
      categoryOverrides
    )
      ? rawDetailNote
      : '';
  const expPortion = getDebtTxExpensePortion(tx);
  const extraCash = getDebtTxExtraCash(tx);
  const settledSum = getDebtTxSettledAmount(tx);
  const totalDiscount = getCreditDiscount(tx);
  const remaining = getDebtTxRemaining(tx);
  const isSettled = remaining === 0;
  const isPartial = (settledSum > 0 || totalDiscount > 0) && remaining > 0;
  const settlements = [...(tx.settlements || [])].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
  );

  const statusText = isSettled
    ? isEn
      ? 'Settled'
      : 'সেটেল হয়েছে'
    : isPartial
      ? isEn
        ? 'Partly Settled'
        : 'আংশিক সেটেল'
      : isEn
        ? 'Unpaid'
        : 'বাকি';

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          onClose();
        }
      }}
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Loan Expense Details' : 'ঋণে করা খরচের বিবরণ'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl space-y-4 animate-wallet-in"
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mb-1 sm:hidden" />

        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#7C5CFC] dark:text-[#A78BFA]">
              {isStoreCredit
                ? isEn
                  ? 'Buy on Credit'
                  : 'বাকিতে ক্রয়'
                : isEn
                  ? 'Borrowed for expense'
                  : 'খরচের জন্য ধার'}{' '}
              · {statusText}
            </p>
            <h3 className="text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5] mt-0.5 break-words">
              {disp.emoji} {disp.primaryLabel}
            </h3>
            <p className="text-xs text-[#7A8190] dark:text-[#9CA3AF] mt-0.5">
              {[
                friendName,
                !disp.isGeneral ? disp.categoryLabel : null,
                formatBengaliDate(tx.date, true, lang),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {cleanDetailNote && (
              <p className="text-xs font-medium text-[#5B6270] dark:text-[#C5BAC4] mt-1 break-words">
                {cleanDetailNote}
              </p>
            )}
            {tx.dueDate && !isSettled && (
              <p
                className={`text-[11px] font-bold mt-1 ${
                  urgency.state === 'overdue'
                    ? 'text-red-600 dark:text-red-400'
                    : urgency.state === 'due_soon'
                      ? 'text-[#E8590C] dark:text-[#FB923C]'
                      : 'text-[#7A8190] dark:text-[#9CA3AF]'
                }`}
              >
                {isEn ? 'Due' : 'পরিশোধের তারিখ'}: {formatBengaliDate(tx.dueDate, false, lang)}
                {urgency.state === 'overdue'
                  ? isEn
                    ? ' (Overdue)'
                    : ' (সময় পার হয়েছে)'
                  : urgency.state === 'due_soon'
                    ? isEn
                      ? ' (Due soon)'
                      : ' (কাছাকাছি)'
                    : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="wallet-receipt-card bg-[#F6F6F8] dark:bg-[#121018] p-4 space-y-2 text-xs tabular-nums">
          {tx.isSplitExpenseDebt ? (
            <div className="flex items-center justify-between">
              <span className="text-[#7A8190] dark:text-[#9CA3AF]">
                {isStoreCredit
                  ? isEn
                    ? 'Store credit portion'
                    : 'দোকানের বাকি অংশ'
                  : isEn
                    ? 'Borrowed portion'
                    : 'ধার নেওয়া অংশ'}
              </span>
              <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                {formatTaka(tx.amount, { lang })}
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[#7A8190] dark:text-[#9CA3AF]">
                  {isEn ? 'Expense Amount' : 'খরচের পরিমাণ'}
                </span>
                <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {formatTaka(expPortion, { lang })}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#7A8190] dark:text-[#9CA3AF]">
                  {isEn ? 'Total Loan Borrowed' : 'মোট ধার নিয়েছি'}
                </span>
                <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {formatTaka(tx.amount, { lang })}
                </span>
              </div>
              {extraCash > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-[#7A8190] dark:text-[#9CA3AF]">
                    {isEn ? 'Extra Cash Received' : 'হাতে পাওয়া অতিরিক্ত নগদ'}
                  </span>
                  <span className="font-bold text-[#1FA971] dark:text-[#34D399]">
                    +{formatTaka(extraCash, { lang })} →{' '}
                    {getAccountLabel(tx.extraCashAccount || 'cash', lang)}
                  </span>
                </div>
              )}
            </>
          )}

          <div className="wallet-receipt-divider" />

          <div className="flex items-center justify-between">
            <span className="text-[#7A8190] dark:text-[#9CA3AF]">
              {isEn ? 'Already Settled' : 'ইতিমধ্যে পরিশোধিত'}
            </span>
            <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {formatTaka(settledSum, { lang })}
            </span>
          </div>
          {totalDiscount > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-[#7A8190] dark:text-[#9CA3AF]">
                {isEn ? 'Discount Received' : 'পাওয়া ছাড়'}
              </span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                −{formatTaka(totalDiscount, { lang })}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn ? 'Remaining Unpaid' : 'বাকি আছে'}
            </span>
            <span
              className={`text-sm font-extrabold ${
                isSettled ? 'text-[#1FA971] dark:text-[#34D399]' : 'text-[#E8590C] dark:text-[#FB923C]'
              }`}
            >
              {formatTaka(remaining, { lang })}
            </span>
          </div>
          {isSettled && tx.settledDate && (
            <p className="text-[11px] font-bold text-[#1FA971] dark:text-[#34D399] pt-1">
              {isEn
                ? `Fully settled on ${formatBengaliDate(tx.settledDate, false, lang)}`
                : `সম্পূর্ণ সেটেল হয়েছে: ${formatBengaliDate(tx.settledDate, false, lang)}`}
            </p>
          )}
        </div>

        {/* Settle History */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
            {isEn ? 'Settle History' : 'সেটেল ইতিহাস'}
          </h4>
          {settlements.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-1">
              {isEn ? 'No payments recorded yet.' : 'এখনো কোনো পরিশোধ করা হয়নি।'}
            </p>
          ) : (
            <div className="space-y-1.5">
              {(() => {
                const batchCounts = new Map<string, DebtSettlement[]>();
                for (const st of settlements) {
                  if (st.batchId) {
                    const arr = batchCounts.get(st.batchId) || [];
                    arr.push(st);
                    batchCounts.set(st.batchId, arr);
                  }
                }
                const emittedBatches = new Set<string>();
                return settlements.map((st) => {
                  const batchSiblings = st.batchId ? batchCounts.get(st.batchId) || [] : [];
                  if (st.batchId && batchSiblings.length >= 2) {
                    if (emittedBatches.has(st.batchId)) return null;
                    emittedBatches.add(st.batchId);
                    const bId = st.batchId;
                    const groupTotal = roundMoney(
                      batchSiblings.reduce((s, item) => s + (Number(item.amount) || 0), 0)
                    );
                    const groupDiscount = roundMoney(
                      batchSiblings.reduce((s, item) => s + (Number(item.discountAmount) || 0), 0)
                    );
                    const breakdown = summarizePartsByAccount(
                      batchSiblings.map((item) => ({
                        account: item.account,
                        amount: item.amount,
                      }))
                    );
                    const isExp = Boolean(expandedSplitBatches[bId]);
                    return (
                      <div
                        key={`batch-${bId}`}
                        className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] px-3 py-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSplitBatches((prev) => ({ ...prev, [bId]: !prev[bId] }))
                            }
                            className="flex items-center gap-1.5 min-w-0 flex-1 text-left tabular-nums"
                          >
                            {isExp ? (
                              <ChevronUp className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-[#7A8190] shrink-0" />
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                                {groupTotal > 0
                                  ? `${isEn ? 'Paid' : 'শোধ'} ${formatTaka(groupTotal, { lang })} = ${formatDebtSplitSummary(breakdown, lang)}`
                                  : `${formatTaka(groupDiscount, { lang })} ${isEn ? 'Discount' : 'ছাড়'}`}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#7A8190] dark:text-[#9CA3AF] mt-0.5">
                                <span>{formatBengaliDate(st.date, false, lang)}</span>
                                {groupDiscount > 0 && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                    {isEn
                                      ? `Discount ${formatTaka(groupDiscount, { lang })}`
                                      : `ছাড় ${formatTaka(groupDiscount, { lang })}`}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                          {(onUndoSettlementBatch || onUndoSettlement) && (
                            <button
                              type="button"
                              onClick={() => {
                                if (onUndoSettlementBatch) {
                                  onUndoSettlementBatch(bId);
                                } else {
                                  onUndoSettlement?.(tx.id, st.id);
                                }
                              }}
                              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{isEn ? 'Undo' : 'পূর্বাবস্থায় ফেরান'}</span>
                            </button>
                          )}
                        </div>
                        {isExp && (
                          <div className="pl-5 border-l-2 border-[#E2136E]/25 space-y-1">
                            {batchSiblings.map((part) => (
                              <div
                                key={part.id}
                                className="flex items-center justify-between text-[11px] text-[#7A8190] dark:text-[#9CA3AF] tabular-nums"
                              >
                                <span>
                                  {getAccountLabel(part.account, lang)}
                                  {part.discountAmount && part.discountAmount > 0
                                    ? isEn
                                      ? ` · Discount ${formatTaka(part.discountAmount, { lang })}`
                                      : ` · ছাড় ${formatTaka(part.discountAmount, { lang })}`
                                    : ''}
                                  {part.discountNote ? ` (${part.discountNote})` : ''}
                                </span>
                                <span className="font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                                  {formatTaka(part.amount, { lang })}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const stDisc = Number(st.discountAmount) || 0;
                  return (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-2 text-xs bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] rounded-xl px-3 py-2"
                    >
                      <div className="min-w-0 tabular-nums">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                            {st.amount > 0
                              ? `${isEn ? 'Paid' : 'শোধ'} ${formatTaka(st.amount, { lang })} · ${getAccountLabel(st.account, lang)}`
                              : isEn
                                ? 'Pure waiver (৳0 cash)'
                                : 'শুধু ছাড় (৳০ নগদ)'}
                          </p>
                          {stDisc > 0 && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              {isEn
                                ? `Discount ${formatTaka(stDisc, { lang })}`
                                : `ছাড় ${formatTaka(stDisc, { lang })}`}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF] mt-0.5">
                          {formatBengaliDate(st.date, false, lang)}
                          {st.discountNote ? ` · ${st.discountNote}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {onUpdateSingleSettlement && (
                          <button
                            type="button"
                            onClick={() => {
                              if (st.batchId) {
                                setConfirmBatchTarget({ kind: 'edit', st });
                              } else {
                                setEditingSt(st);
                                setEditStAmt(String(st.amount));
                                setEditStDiscount(st.discountAmount ? String(st.discountAmount) : '');
                                setEditStDiscountNote(st.discountNote || '');
                                setEditStAcc(st.account);
                                setEditStDate(st.date);
                                setEditStError('');
                              }
                            }}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                            aria-label={isEn ? 'Edit settlement' : 'সম্পাদনা'}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onUndoSettlement && (
                          <button
                            type="button"
                            onClick={() => {
                              if (st.batchId) {
                                setConfirmBatchTarget({ kind: 'undo', st });
                              } else {
                                onUndoSettlement(tx.id, st.id);
                              }
                            }}
                            className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Undo' : 'পূর্বাবস্থায় ফেরান'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}

          {confirmBatchTarget && (
            <div className="rounded-xl bg-amber-500/12 border border-amber-500/35 p-3 space-y-2">
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                {confirmBatchTarget.kind === 'undo' && onUndoSettlementBatch
                  ? isEn
                    ? 'This payment is part of a group settlement. Undo the entire group?'
                    : 'এই পেমেন্টটি একটি গ্রুপ সেটেলমেন্টের অংশ। পুরো গ্রুপ পূর্বাবস্থায় ফেরাবেন?'
                  : isEn
                    ? 'This payment was part of a group settlement. Confirm changing this single record?'
                    : 'এই পেমেন্টটি একটি গ্রুপ সেটেলমেন্টের অংশ। শুধু এই রেকর্ডটি পরিবর্তন করতে চান?'}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmBatchTarget(null)}
                  className="flex-1 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  {isEn ? 'Cancel' : 'না'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = confirmBatchTarget;
                    setConfirmBatchTarget(null);
                    if (target.kind === 'undo') {
                      if (target.st.batchId && onUndoSettlementBatch) {
                        onUndoSettlementBatch(target.st.batchId);
                      } else {
                        onUndoSettlement?.(tx.id, target.st.id);
                      }
                    } else {
                      setEditingSt(target.st);
                      setEditStAmt(String(target.st.amount));
                      setEditStDiscount(
                        target.st.discountAmount ? String(target.st.discountAmount) : ''
                      );
                      setEditStDiscountNote(target.st.discountNote || '');
                      setEditStAcc(target.st.account);
                      setEditStDate(target.st.date);
                      setEditStError('');
                    }
                  }}
                  className="flex-1 min-h-[36px] rounded-lg bg-[#E2136E] text-white text-xs font-bold"
                >
                  {isEn ? 'Yes, Proceed' : 'হ্যাঁ, করুন'}
                </button>
              </div>
            </div>
          )}

          {editingSt && onUpdateSingleSettlement && (
            <div className="rounded-xl bg-[#FDE7F1]/50 dark:bg-[#E2136E]/10 border border-[#E2136E]/25 p-3 space-y-2.5">
              <p className="text-xs font-bold text-[#E2136E] dark:text-[#FF4D94]">
                {isEn ? 'Edit Settlement Payment' : 'পরিশোধ সম্পাদনা'}
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-0.5">
                    {isEn ? 'Paid (৳)' : 'পরিশোধ (৳)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editStAmt}
                    onChange={(e) => {
                      setEditStAmt(e.target.value);
                      setEditStError('');
                    }}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-emerald-700 dark:text-emerald-400 mb-0.5">
                    {isEn ? 'Discount (৳)' : 'ছাড় (৳)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editStDiscount}
                    onChange={(e) => {
                      setEditStDiscount(e.target.value);
                      setEditStError('');
                    }}
                    placeholder="0"
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#121018] border border-emerald-500/30 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-0.5">
                    {isEn ? 'Date' : 'তারিখ'}
                  </label>
                  <input
                    type="date"
                    value={editStDate}
                    onChange={(e) => {
                      setEditStDate(e.target.value);
                      setEditStError('');
                    }}
                    className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs"
                  />
                </div>
              </div>
              <input
                type="text"
                value={editStDiscountNote}
                onChange={(e) => setEditStDiscountNote(e.target.value)}
                placeholder={
                  isEn ? 'Discount note (optional)' : 'ছাড়ের নোট (ঐচ্ছিক)'
                }
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#121018] border border-emerald-500/20 text-xs"
              />
              <select
                value={editStAcc}
                onChange={(e) => setEditStAcc(e.target.value as CashOrReserveAccountId)}
                className="w-full min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-semibold"
              >
                <option value="bkash">{getAccountLabel('bkash', lang)}</option>
                <option value="bank">{getAccountLabel('bank', lang)}</option>
                <option value="cash">{getAccountLabel('cash', lang)}</option>
                {(allowPayingFromReserve || editStAcc === 'reserve') && (
                  <option value="reserve">{getAccountLabel('reserve', lang)}</option>
                )}
              </select>
              {editStError && (
                <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                  {editStError}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingSt(null);
                    setEditStError('');
                  }}
                  className="flex-1 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const amt = editStAmt.trim() === '' ? 0 : parseNumericInput(editStAmt);
                    const discRaw =
                      editStDiscount.trim() !== ''
                        ? parseNumericInput(editStDiscount)
                        : 0;
                    if (!Number.isFinite(amt) || amt < 0) {
                      setEditStError(isEn ? 'Enter a valid amount' : 'সঠিক পরিমাণ দিন');
                      return;
                    }
                    if (!Number.isFinite(discRaw) || discRaw < 0) {
                      setEditStError(isEn ? 'Enter a valid discount' : 'সঠিক ছাড় দিন');
                      return;
                    }
                    const cleanAmt = roundMoney(amt);
                    const cleanDisc = roundMoney(discRaw);
                    if (cleanAmt <= 0 && cleanDisc <= 0) {
                      setEditStError(
                        isEn ? 'Enter an amount or discount' : 'পরিমাণ অথবা ছাড় দিন'
                      );
                      return;
                    }
                    if (!editStDate) {
                      setEditStError(isEn ? 'Select a date' : 'তারিখ নির্বাচন করুন');
                      return;
                    }
                    const others = (tx.settlements || []).filter((s) => s.id !== editingSt.id);
                    const otherPaid = roundMoney(others.reduce((s, o) => s + (o.amount || 0), 0));
                    const otherDisc = roundMoney(
                      others.reduce((s, o) => s + (o.discountAmount || 0), 0)
                    );
                    const cancelled = tx.cancelledAmount || 0;
                    const maxTotalForThis = Math.max(
                      0,
                      roundMoney(tx.amount - otherPaid - otherDisc - cancelled)
                    );
                    if (cleanAmt + cleanDisc > maxTotalForThis + 0.001) {
                      setEditStError(
                        isEn
                          ? `Paid + discount cannot exceed ${formatTaka(maxTotalForThis, { lang })}`
                          : `পরিশোধ ও ছাড় মিলিয়ে ${formatTaka(maxTotalForThis, { lang })}-এর বেশি হতে পারবে না`
                      );
                      return;
                    }
                    onUpdateSingleSettlement(tx.id, editingSt.id, {
                      amount: cleanAmt,
                      discountAmount: cleanDisc,
                      discountNote: cleanDisc > 0 ? editStDiscountNote.trim() : '',
                      account: editStAcc,
                      date: editStDate,
                    });
                    setEditingSt(null);
                    setEditStError('');
                  }}
                  className="flex-1 min-h-[36px] rounded-lg bg-[#E2136E] text-white text-xs font-bold"
                >
                  {isEn ? 'Save' : 'সেভ'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2 pt-1">
          {!isSettled && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettle(tx);
              }}
              className="flex-1 min-w-[120px] min-h-[48px] px-4 rounded-[14px] bg-gradient-to-r from-[#E2136E] to-[#FF4D94] hover:brightness-105 text-sm font-bold text-white flex items-center justify-center gap-1.5 whitespace-nowrap shadow-sm"
            >
              <Check className="w-4 h-4" />
              <span>{isEn ? 'Settle' : 'সেটেল করুন'}</span>
            </button>
          )}
          {onOpenEdit && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenEdit(tx);
              }}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Pencil className="w-4 h-4" />
              <span>{isEn ? 'Edit' : 'সম্পাদনা'}</span>
            </button>
          )}
          {onRequestDelete && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestDelete(tx);
              }}
              className="min-h-[44px] px-4 rounded-xl border border-red-300 dark:border-red-800 text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" />
              <span>{isEn ? 'Delete' : 'মুছুন'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface EditLoanExpenseModalProps {
  tx: DebtTransaction | null;
  friends: Friend[];
  customCategories?: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  hiddenCategoryIds?: string[];
  categoryOrder?: Record<string, string[]>;
  onCreateCustomCategory?: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  balances: Record<AccountId | ReserveAccountId, number>;
  lang: Language;
  onClose: () => void;
  onSave: (
    payload: Omit<DebtTransaction, 'id' | 'createdAt' | 'linkedExpenseId' | 'linkedIncomeId'>,
    editId: string,
    hasSettlements: boolean
  ) => void;
}

export const EditLoanExpenseModal: React.FC<EditLoanExpenseModalProps> = ({
  tx,
  friends,
  customCategories = [],
  customParentCategories = [],
  categoryOverrides = {},
  hiddenCategoryIds = [],
  categoryOrder = {},
  onCreateCustomCategory,
  balances,
  lang,
  onClose,
  onSave,
}) => {
  const isEn = lang === 'en';
  const [friendId, setFriendId] = useState('');
  const [expenseAmountStr, setExpenseAmountStr] = useState('');
  const [loanAmountStr, setLoanAmountStr] = useState('');
  const [extraCashAccount, setExtraCashAccount] = useState<CashOrReserveAccountId>('cash');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [subCategory, setSubCategory] = useState<string>('general');
  const [date, setDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [editSmartSnapshot, setEditSmartSnapshot] = useState<{
    friendId: string;
    expenseAmountStr: string;
    loanAmountStr: string;
    date: string;
    dueDate: string;
    note: string;
  } | null>(null);
  const [editSmartHint, setEditSmartHint] = useState('');

  useEffect(() => {
    if (!tx) return;
    setFriendId(tx.friendId);
    setExpenseAmountStr(String(getDebtTxExpensePortion(tx)));
    setLoanAmountStr(String(tx.amount));
    setExtraCashAccount(tx.extraCashAccount || tx.account || 'cash');
    const resolved = resolveTwoLevelCategory(
      tx.expenseCategory || 'food',
      tx.expenseSubCategory,
      customCategories,
      customParentCategories
    );
    setCategory(resolved.category);
    setSubCategory(resolved.subCategory);
    setDate(tx.date);
    setDueDate(tx.dueDate || '');
    const rawNote = tx.note || '';
    setNote(
      rawNote &&
        !isNoteSameAsCategoryName(
          rawNote,
          resolved.category,
          resolved.subCategory,
          customCategories,
          customParentCategories,
          categoryOverrides
        )
        ? rawNote
        : ''
    );
    setError('');
    setEditSmartSnapshot(null);
    setEditSmartHint('');
  }, [tx, customCategories, customParentCategories, categoryOverrides]);

  useDialogBackAndCooldown(Boolean(tx), onClose, true);

  if (!tx) return null;

  const isSplitDebt = Boolean(tx.isSplitExpenseDebt);
  const friendMap = new Map<string, Friend>(friends.map((f) => [f.id, f]));
  const isStoreCredit = getCreditKind(tx, friendMap) === 'store_credit';
  const parsedExp = parseNumericInput(expenseAmountStr);
  const parsedLoan = parseNumericInput(loanAmountStr);
  const extraCash =
    !isSplitDebt &&
    Number.isFinite(parsedExp) &&
    Number.isFinite(parsedLoan) &&
    parsedLoan > parsedExp
      ? Math.round((parsedLoan - parsedExp) * 100) / 100
      : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendId) {
      setError(
        isStoreCredit
          ? isEn
            ? 'Select a store'
            : 'দোকান নির্বাচন করুন'
          : isEn
            ? 'Select a lender'
            : 'ধারদাতা নির্বাচন করুন'
      );
      return;
    }
    if (!isSplitDebt && (!Number.isFinite(parsedExp) || parsedExp <= 0)) {
      setError(isEn ? 'Enter a valid expense amount' : 'সঠিক খরচের পরিমাণ লিখুন');
      return;
    }
    if (!Number.isFinite(parsedLoan) || parsedLoan <= 0) {
      setError(isEn ? 'Enter a valid loan amount' : 'সঠিক ধারের পরিমাণ লিখুন');
      return;
    }
    if (!isSplitDebt && parsedLoan < parsedExp) {
      setError(
        isEn
          ? 'Loan amount cannot be less than expense amount'
          : 'ধার নেওয়ার পরিমাণ খরচের চেয়ে কম হতে পারবে না'
      );
      return;
    }
    if (!date) {
      setError(isEn ? 'Select a date' : 'তারিখ নির্বাচন করুন');
      return;
    }

    const roundedLoan = Math.round(parsedLoan * 100) / 100;
    const roundedExp = isSplitDebt ? 0 : Math.round(parsedExp * 100) / 100;
    const roundedExtra = isSplitDebt
      ? 0
      : Math.max(0, Math.round((roundedLoan - roundedExp) * 100) / 100);

    const resolvedCat = resolveTwoLevelCategory(
      category,
      subCategory,
      customCategories,
      customParentCategories
    );

    const payload: Omit<DebtTransaction, 'id' | 'createdAt' | 'linkedExpenseId' | 'linkedIncomeId'> = {
      friendId,
      type: 'took',
      creditKind: isStoreCredit ? 'store_credit' : 'person_loan',
      amount: roundedLoan,
      account: tx.account || 'cash',
      date,
      dueDate: dueDate.trim() || undefined,
      note: note.trim(),
      isLoanExpense: true,
      isSplitExpenseDebt: isSplitDebt || undefined,
      linkedSplitExpenseId: isSplitDebt ? tx.linkedSplitExpenseId : undefined,
      expenseCategory: resolvedCat.category,
      expenseSubCategory: resolvedCat.subCategory,
      expensePortion: roundedExp,
      extraCashAmount: roundedExtra,
      extraCashAccount: !isSplitDebt && roundedExtra > 0 ? extraCashAccount : undefined,
      settlements: tx.settlements,
      settledDate: tx.settledDate,
    };

    onSave(payload, tx.id, (tx.settlements?.length || 0) > 0);
    onClose();
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          onClose();
        }
      }}
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Edit Loan Expense' : 'ঋণে করা খরচ সম্পাদনা'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5]">
            {isEn ? 'Edit Loan Expense' : 'ঋণে করা খরচ সম্পাদনা'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <SmartTextBox<DebtSmartParseResult>
            lang={lang}
            placeholder={
              isStoreCredit
                ? isEn
                  ? 'e.g. Daraz theke 1500 credit e Attar kinlam'
                  : 'যেমন: দারাজ থেকে ১৫০০ বাকিতে আতর কিনলাম'
                : isEn
                  ? 'e.g. Rahim theke 1000 loan nilam'
                  : 'যেমন: রহিম থেকে ১০০০ ধার নিলাম'
            }
            onParse={async (raw) => {
              const known = friends.map((f) => f.name);
              const res = await smartParseDebt(raw, known);
              return { values: res, usedAi: res.usedAi, aiError: res.aiError };
            }}
            onResult={(vals) => {
              if (!editSmartSnapshot) {
                setEditSmartSnapshot({
                  friendId,
                  expenseAmountStr,
                  loanAmountStr,
                  date,
                  dueDate,
                  note,
                });
              }
              const parts: string[] = [];
              if (vals.personName) {
                const match = friends.find(
                  (f) => f.name.toLowerCase() === vals.personName!.toLowerCase()
                );
                if (match) {
                  setFriendId(match.id);
                  parts.push(match.name);
                }
              }
              if (vals.amount && vals.amount > 0) {
                setLoanAmountStr(String(vals.amount));
                if (!isSplitDebt) setExpenseAmountStr(String(vals.amount));
                parts.push(formatTaka(vals.amount, { lang }));
              }
              if (vals.date) setDate(vals.date);
              if (vals.dueDate) setDueDate(vals.dueDate);
              if (vals.note) setNote(fixNoteSpelling(vals.note));
              setError('');
              setEditSmartHint(parts.join(' · '));
            }}
            canUndo={Boolean(editSmartSnapshot)}
            onUndo={() => {
              if (!editSmartSnapshot) return;
              setFriendId(editSmartSnapshot.friendId);
              setExpenseAmountStr(editSmartSnapshot.expenseAmountStr);
              setLoanAmountStr(editSmartSnapshot.loanAmountStr);
              setDate(editSmartSnapshot.date);
              setDueDate(editSmartSnapshot.dueDate);
              setNote(editSmartSnapshot.note);
              setEditSmartSnapshot(null);
              setEditSmartHint('');
            }}
            statusLabel={editSmartHint}
          />
          <div>
            <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
              {isEn ? 'Borrowed From' : 'কার কাছ থেকে নিলেন?'}
            </label>
            <select
              value={friendId}
              onChange={(e) => setFriendId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
            >
              {friends.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          {isSplitDebt ? (
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                {isStoreCredit
                  ? isEn
                    ? 'Store Credit Amount (৳)'
                    : 'দোকানের বাকি (৳)'
                  : isEn
                    ? 'Loan Amount (৳)'
                    : 'ধার নিয়েছি (৳)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={loanAmountStr}
                onChange={(e) => {
                  setLoanAmountStr(e.target.value);
                  setError('');
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                  {isEn ? 'Expense Amount (৳)' : 'খরচ (৳)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={expenseAmountStr}
                  onChange={(e) => {
                    setExpenseAmountStr(e.target.value);
                    setError('');
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                  {isEn ? 'Loan Amount (৳)' : 'ধার নিয়েছি (৳)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={loanAmountStr}
                  onChange={(e) => {
                    setLoanAmountStr(e.target.value);
                    setError('');
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-base font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                />
              </div>
            </div>
          )}

          {!isSplitDebt && extraCash > 0 && (
            <AccountSelector
              value={extraCashAccount}
              onChange={(acc) => {
                if (acc !== 'loan') setExtraCashAccount(acc);
              }}
              balances={balances}
              lang={lang}
              includeLoan={false}
              label={
                isEn
                  ? `Which account received extra ${formatTaka(extraCash, { lang })}?`
                  : `বাকি ${formatTaka(extraCash, { lang })} কোন অ্যাকাউন্টে রাখলেন?`
              }
            />
          )}

          <CategoryPicker
            value={category}
            subCategoryValue={subCategory}
            onChange={setCategory}
            onChangePair={(c, sc) => {
              setCategory(c);
              setSubCategory(sc);
            }}
            customCategories={customCategories}
            customParentCategories={customParentCategories}
            categoryOverrides={categoryOverrides}
            hiddenCategoryIds={hiddenCategoryIds}
            categoryOrder={categoryOrder}
            onCreateCustomCategory={onCreateCustomCategory}
            lang={lang}
            label={isEn ? 'Category' : 'ক্যাটাগরি'}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                {isEn ? 'Date' : 'তারিখ'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                {isEn ? 'Due Date' : 'পরিশোধের তারিখ'}
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                {isEn ? 'Note' : 'নোট'}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
              />
            </div>
          </div>

          {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 wallet-btn-secondary text-sm"
            >
              {isEn ? 'Cancel' : 'বাতিল'}
            </button>
            <button
              type="submit"
              className="flex-[2] wallet-btn-primary text-sm"
            >
              {isEn ? 'Save Changes' : 'আপডেট করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ConfirmSettledLoanActionModalProps {
  pendingConfirm: PendingSettledLoanConfirm | null;
  lang: Language;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmSettledLoanActionModal: React.FC<ConfirmSettledLoanActionModalProps> = ({
  pendingConfirm,
  lang,
  onCancel,
  onConfirm,
}) => {
  useDialogBackAndCooldown(Boolean(pendingConfirm), onCancel, true);

  if (!pendingConfirm) return null;
  const isEn = lang === 'en';

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          onCancel();
        }
      }}
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Confirm Action' : 'নিশ্চিত করুন'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-sm max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl space-y-4 animate-wallet-in"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-500/15 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {pendingConfirm.kind === 'delete'
                ? isEn
                  ? 'Delete Settled Debt?'
                  : 'সেটেল করা ধার মুছবেন?'
                : isEn
                  ? 'Update Settled Debt?'
                  : 'সেটেল করা ধার আপডেট করবেন?'}
            </h3>
            <p className="text-xs text-[#7A8190] dark:text-[#9CA3AF] mt-1 leading-relaxed">
              {pendingConfirm.kind === 'delete'
                ? (() => {
                    const linkedExpIds = new Set<string>();
                    if (pendingConfirm.tx.linkedExpenseId) {
                      linkedExpIds.add(pendingConfirm.tx.linkedExpenseId);
                    }
                    for (const s of pendingConfirm.tx.settlements || []) {
                      if (s.linkedExpenseId) linkedExpIds.add(s.linkedExpenseId);
                    }
                    for (const r of pendingConfirm.tx.bazarResolutions || []) {
                      if (r.linkedExpenseId) linkedExpIds.add(r.linkedExpenseId);
                    }
                    const linkedExpCount = linkedExpIds.size;
                    return isEn
                      ? `This will move 1 settled debt transaction${linkedExpCount > 0 ? ` and ${linkedExpCount} linked expense${linkedExpCount > 1 ? 's' : ''}` : ''} to Trash and revert balances. Everything can be restored from Trash for 30 days.`
                      : `এটি মুছলে ১টি লেনদেন${linkedExpCount > 0 ? ` ও ${formatDigits(linkedExpCount, lang)}টি যুক্ত খরচ` : ''} ট্র্যাশে যাবে এবং ব্যালেন্স আগের অবস্থায় ফিরবে। সবকিছু ট্র্যাশ থেকে ৩০ দিন পর্যন্ত ফেরত আনা যাবে।`;
                  })()
                : isEn
                  ? 'This item already has settle payments. Saving changes will update or recalculate linked expense entries and balances accordingly.'
                  : 'এই ধারটির আংশিক বা সম্পূর্ণ পরিশোধ হয়েছে। পরিবর্তন করলে যুক্ত খরচের এন্ট্রি ও হিসাব সেই অনুযায়ী আপডেট হবে।'}
            </p>
          </div>
        </div>

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 wallet-btn-secondary text-sm"
          >
            {isEn ? 'Cancel' : 'বাতিল'}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`flex-1 min-h-[48px] rounded-[14px] text-sm font-bold text-white ${
              pendingConfirm.kind === 'delete'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] hover:brightness-105'
            }`}
          >
            {pendingConfirm.kind === 'delete'
              ? isEn
                ? 'Delete All'
                : 'মুছে ফেলুন'
              : isEn
                ? 'Update'
                : 'আপডেট করুন'}
          </button>
        </div>
      </div>
    </div>
  );
};
