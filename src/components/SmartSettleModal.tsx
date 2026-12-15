import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  ListChecks,
  Receipt,
  Sparkles,
  Store,
  User,
  X,
} from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  DebtPaymentSplitPart,
  DebtTransaction,
  Friend,
  Language,
  ReserveAccountId,
} from '../types';
import {
  formatShortBengaliDate,
  formatTaka,
  getAccountLabel,
  getDebtTxRemainingExpensePortion,
  getTodayISO,
  parseNumericInput,
} from '../utils/bengali';
import {
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
} from '../utils/categories';
import {
  getCreditKind,
  getCreditRemaining,
  roundMoney,
  SettlementReceiptSummary,
  sortOpenCreditRecords,
} from '../utils/creditRecords';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';
import { formatDebtSplitSummary, resolveDisplayNote } from '../utils/systemNotes';
import { AccountSelector } from './AccountSelector';
import {
  computeDebtSplitValidation,
  createInitialDebtSplitParts,
  DebtSplitPartDraft,
  DebtSplitPaymentInput,
  SplitPaymentToggle,
} from './DebtSplitPaymentInput';

export type SmartSettleMode = 'all' | 'amount' | 'select';

interface SettlementReceiptViewProps {
  receipt: SettlementReceiptSummary;
  customCategories: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  lang: Language;
  onClose: () => void;
}

export const SettlementReceiptView: React.FC<SettlementReceiptViewProps> = ({
  receipt,
  customCategories,
  customParentCategories = [],
  categoryOverrides = {},
  lang,
  onClose,
}) => {
  const isEn = lang === 'en';
  return (
    <div className="space-y-4 py-1 animate-wallet-success">
      <div className="text-center space-y-1.5">
        <div className="mx-auto w-14 h-14 rounded-full bg-[#E8F8F1] dark:bg-[#1FA971]/20 flex items-center justify-center text-[#1FA971]">
          <CheckCircle2 className="w-8 h-8 stroke-[2.2]" />
        </div>
        <h3 className="text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5]">
          {isEn ? 'Settlement Receipt' : 'পরিশোধের রসিদ'}
        </h3>
        <p className="text-xs text-[#7A8190] dark:text-[#9CA3AF]">
          {receipt.partyName} ·{' '}
          {receipt.paymentParts && receipt.paymentParts.length > 1
            ? formatDebtSplitSummary(receipt.paymentParts, lang)
            : getAccountLabel(receipt.account, lang)}{' '}
          · {formatShortBengaliDate(receipt.date, lang)}
        </p>
      </div>

      <div className="wallet-receipt-card bg-[#F6F6F8] dark:bg-[#121018] p-4 space-y-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#7A8190] dark:text-[#9CA3AF]">
              {isEn ? 'Total Paid' : 'মোট পরিশোধ'}
            </span>
            <span className="text-2xl font-extrabold text-[#1FA971] dark:text-[#34D399] tabular-nums">
              {formatTaka(receipt.totalPaid, { lang })}
            </span>
          </div>
          {(receipt.totalDiscount || 0) > 0 && (
            <div className="flex items-center justify-between text-xs pt-0.5">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {isEn ? 'Discount Received' : 'পাওয়া ছাড়'}
              </span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatTaka(receipt.totalDiscount || 0, { lang })}
              </span>
            </div>
          )}
          {receipt.paymentParts && receipt.paymentParts.length > 1 && (
            <p className="text-[11px] font-semibold text-[#7A8190] dark:text-[#9CA3AF] text-right tabular-nums">
              {formatTaka(receipt.totalPaid, { lang })} ={' '}
              {formatDebtSplitSummary(receipt.paymentParts, lang)}
            </p>
          )}
        </div>

        <div className="wallet-receipt-divider" />

        <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
          {receipt.items.map((item) => {
            const disp = getTwoLevelCategoryDisplay(
              item.category,
              (item as { subCategory?: string }).subCategory,
              lang,
              customCategories,
              customParentCategories,
              categoryOverrides
            );
            const cleanNote =
              item.note &&
              !isNoteSameAsCategoryName(
                item.note,
                disp.categoryId,
                disp.subCategoryId,
                customCategories,
                customParentCategories,
                categoryOverrides
              )
                ? item.note.trim()
                : '';
            const label = cleanNote ? `${disp.primaryLabel} · ${cleanNote}` : disp.primaryLabel;
            return (
              <div
                key={item.debtTxId}
                className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] rounded-xl px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                    {formatShortBengaliDate(item.date, lang)} · {label}
                  </p>
                  <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF] tabular-nums">
                    {isEn ? 'Was' : 'ছিল'} {formatTaka(item.prevRemaining, { lang })} →{' '}
                    {item.settledFull ? (
                      <span className="text-[#1FA971] dark:text-[#34D399] font-bold">
                        {isEn ? 'Settled' : 'সেটেল হয়েছে'}
                      </span>
                    ) : (
                      <span className="text-[#E8590C] dark:text-[#FB923C] font-bold">
                        {isEn ? 'Remaining' : 'বাকি'}{' '}
                        {formatTaka(item.newRemaining, { lang })}
                      </span>
                    )}
                    {item.discountAmount && item.discountAmount > 0 ? (
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {' '}
                        ·{' '}
                        {isEn
                          ? `Discount ${formatTaka(item.discountAmount, { lang })}`
                          : `ছাড় ${formatTaka(item.discountAmount, { lang })}`}
                      </span>
                    ) : null}
                  </p>
                </div>
                <span className="font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums shrink-0">
                  {formatTaka(item.paidAmount, { lang })}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <button type="button" onClick={onClose} className="w-full wallet-btn-primary text-sm">
        {isEn ? 'Done' : 'ঠিক আছে'}
      </button>
    </div>
  );
};

interface SettlementReceiptModalProps {
  receipt: SettlementReceiptSummary | null;
  customCategories?: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  lang: Language;
  onClose: () => void;
}

export const SettlementReceiptModal: React.FC<SettlementReceiptModalProps> = ({
  receipt,
  customCategories = [],
  customParentCategories = [],
  categoryOverrides = {},
  lang,
  onClose,
}) => {
  useDialogBackAndCooldown(Boolean(receipt), onClose, true);
  if (!receipt) return null;
  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          onClose();
        }
      }}
      className="fixed modal-above-nav z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Settlement Receipt' : 'পরিশোধের রসিদ'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-full overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl"
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
        <SettlementReceiptView
          receipt={receipt}
          customCategories={customCategories}
          customParentCategories={customParentCategories}
          categoryOverrides={categoryOverrides}
          lang={lang}
          onClose={onClose}
        />
      </div>
    </div>
  );
};

interface SmartSettleModalProps {
  isOpen: boolean;
  party: Friend | null;
  openRecords: DebtTransaction[];
  customCategories?: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  balances: Record<AccountId | ReserveAccountId, number>;
  defaultAccount: CashOrReserveAccountId;
  allowPayingFromReserve?: boolean;
  lang: Language;
  initialMode?: SmartSettleMode;
  onClose: () => void;
  onConfirmBatch: (params: {
    allocations: {
      debtTxId: string;
      amount: number;
      discountAmount?: number;
      discountNote?: string;
    }[];
    account: CashOrReserveAccountId;
    paymentParts?: DebtPaymentSplitPart[];
    date: string;
    discountNote?: string;
  }) => SettlementReceiptSummary | null;
}

export const SmartSettleModal: React.FC<SmartSettleModalProps> = ({
  isOpen,
  party,
  openRecords,
  customCategories = [],
  customParentCategories = [],
  categoryOverrides = {},
  balances,
  defaultAccount,
  allowPayingFromReserve = false,
  lang,
  initialMode = 'all',
  onClose,
  onConfirmBatch,
}) => {
  const isEn = lang === 'en';
  const sortedOpen = useMemo(() => sortOpenCreditRecords(openRecords, 'fifo'), [openRecords]);
  const totalRemaining = useMemo(
    () => roundMoney(sortedOpen.reduce((s, r) => s + getCreditRemaining(r), 0)),
    [sortedOpen]
  );

  const [mode, setMode] = useState<SmartSettleMode>(initialMode);
  const [account, setAccount] = useState<CashOrReserveAccountId>(defaultAccount || 'cash');
  const [isSplitPayment, setIsSplitPayment] = useState(false);
  const [splitParts, setSplitParts] = useState<DebtSplitPartDraft[]>(() =>
    createInitialDebtSplitParts(defaultAccount || 'cash')
  );
  const [date, setDate] = useState<string>(getTodayISO());
  const [amountInput, setAmountInput] = useState<string>('');
  const [order, setOrder] = useState<'fifo' | 'lifo'>('fifo');
  const [customAllocOverrides, setCustomAllocOverrides] = useState<Record<string, string>>({});
  const [hasEditedAllocations, setHasEditedAllocations] = useState(false);

  // Mode 3 ("select")
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [selectedAmounts, setSelectedAmounts] = useState<Record<string, string>>({});

  // Batch discount
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [batchDiscountStr, setBatchDiscountStr] = useState<string>('');
  const [batchDiscountNote, setBatchDiscountNote] = useState<string>('');
  const [customDiscountOverrides, setCustomDiscountOverrides] = useState<Record<string, string>>({});
  const [hasEditedDiscounts, setHasEditedDiscounts] = useState(false);
  const [showAllRecordDiscounts, setShowAllRecordDiscounts] = useState(false);

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const wasOpenRef = useRef(false);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setMode(initialMode);
        setAccount(defaultAccount || 'cash');
        setIsSplitPayment(false);
        setSplitParts(createInitialDebtSplitParts(defaultAccount || 'cash'));
        setDate(getTodayISO());
        setAmountInput('');
        setOrder('fifo');
        setCustomAllocOverrides({});
        setHasEditedAllocations(false);
        setSelectedIds({});
        setSelectedAmounts({});
        setDiscountMode('amount');
        setBatchDiscountStr('');
        setBatchDiscountNote('');
        setCustomDiscountOverrides({});
        setHasEditedDiscounts(false);
        setShowAllRecordDiscounts(false);
        setError('');
      }
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setMode(initialMode);
      setAccount(defaultAccount || 'cash');
      setIsSplitPayment(false);
      setSplitParts(createInitialDebtSplitParts(defaultAccount || 'cash'));
      setDate(getTodayISO());
      setAmountInput(totalRemaining > 0 ? String(totalRemaining) : '');
      setOrder('fifo');
      setCustomAllocOverrides({});
      setHasEditedAllocations(false);
      const selInit: Record<string, boolean> = {};
      const amtInit: Record<string, string> = {};
      sortedOpen.forEach((r, idx) => {
        selInit[r.id] = idx === 0;
        amtInit[r.id] = String(getCreditRemaining(r));
      });
      setSelectedIds(selInit);
      setSelectedAmounts(amtInit);
      setDiscountMode('amount');
      setBatchDiscountStr('');
      setBatchDiscountNote('');
      setCustomDiscountOverrides({});
      setHasEditedDiscounts(false);
      setShowAllRecordDiscounts(false);
      setError('');
    }
  }, [isOpen, initialMode, defaultAccount, totalRemaining, sortedOpen]);

  const partyMap = useMemo(
    () => (party ? new Map<string, Friend>([[party.id, party]]) : new Map<string, Friend>()),
    [party]
  );

  const isStore = useMemo(
    () =>
      Boolean(
        party &&
          (party.partyType === 'store' ||
            sortedOpen.some((tx) => getCreditKind(tx, partyMap) === 'store_credit'))
      ),
    [party, sortedOpen, partyMap]
  );

  const activeRecords = useMemo(
    () => (mode === 'select' ? sortedOpen.filter((r) => selectedIds[r.id]) : sortedOpen),
    [mode, sortedOpen, selectedIds]
  );

  const activeRemaining = useMemo(
    () => roundMoney(activeRecords.reduce((s, r) => s + getCreditRemaining(r), 0)),
    [activeRecords]
  );

  const maxDiscountById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of sortedOpen) {
      map[r.id] = getCreditRemaining(r);
    }
    return map;
  }, [sortedOpen]);

  const totalMaxDiscount = useMemo(
    () => roundMoney(activeRecords.reduce((s, r) => s + (maxDiscountById[r.id] || 0), 0)),
    [activeRecords, maxDiscountById]
  );

  const rawBatchDiscInput = parseNumericInput(batchDiscountStr);
  const hasBatchDiscText = batchDiscountStr.trim() !== '';
  const batchDiscNegative =
    hasBatchDiscText && (!Number.isFinite(rawBatchDiscInput) || rawBatchDiscInput < 0);
  const rawBatchDiscount =
    Number.isFinite(rawBatchDiscInput) && rawBatchDiscInput > 0
      ? discountMode === 'percent'
        ? roundMoney(activeRemaining * (rawBatchDiscInput / 100))
        : roundMoney(rawBatchDiscInput)
      : 0;
  const batchDiscountExceedsRemaining =
    !hasEditedDiscounts && rawBatchDiscount > totalMaxDiscount + 0.001;

  // Always distribute batch discount oldest-first (`activeRecords` is already oldest-first)
  const autoDiscountById = useMemo(() => {
    const map: Record<string, number> = {};
    if (batchDiscNegative || rawBatchDiscount <= 0) return map;
    let remDisc = Math.min(totalMaxDiscount, rawBatchDiscount);
    for (const r of activeRecords) {
      if (remDisc <= 0) break;
      const cap = maxDiscountById[r.id] || 0;
      if (cap <= 0) continue;
      const take = Math.min(cap, remDisc);
      if (take > 0) {
        map[r.id] = roundMoney(take);
        remDisc = roundMoney(remDisc - take);
      }
    }
    return map;
  }, [batchDiscNegative, rawBatchDiscount, totalMaxDiscount, activeRecords, maxDiscountById]);

  const rawDiscountById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of activeRecords) {
      if ((maxDiscountById[r.id] || 0) <= 0) {
        map[r.id] = 0;
      } else if (hasEditedDiscounts) {
        const raw = customDiscountOverrides[r.id] ?? '0';
        const v = raw.trim() === '' ? 0 : parseNumericInput(raw);
        map[r.id] = Number.isFinite(v) ? roundMoney(v) : NaN;
      } else {
        map[r.id] = autoDiscountById[r.id] || 0;
      }
    }
    return map;
  }, [activeRecords, maxDiscountById, hasEditedDiscounts, customDiscountOverrides, autoDiscountById]);

  const validDiscountById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of activeRecords) {
      const raw = rawDiscountById[r.id] || 0;
      const cap = maxDiscountById[r.id] || 0;
      map[r.id] =
        Number.isFinite(raw) && raw > 0 && raw <= cap + 0.001 ? Math.min(cap, raw) : 0;
    }
    return map;
  }, [activeRecords, rawDiscountById, maxDiscountById]);

  const hasPerRecordDiscountError = useMemo(() => {
    for (const r of activeRecords) {
      const raw = rawDiscountById[r.id];
      const cap = maxDiscountById[r.id] || 0;
      if (!Number.isFinite(raw) || raw < 0 || raw > cap + 0.001) return true;
    }
    return false;
  }, [activeRecords, rawDiscountById, maxDiscountById]);

  const totalValidDiscount = useMemo(
    () => roundMoney(activeRecords.reduce((s, r) => s + (validDiscountById[r.id] || 0), 0)),
    [activeRecords, validDiscountById]
  );

  const parsedMode2Amount = parseNumericInput(amountInput);

  // Auto-plan cash distribution after per-record discounts
  const autoPlan = useMemo(() => {
    const ordered = sortOpenCreditRecords(openRecords, order);
    const totalRemainingAvailable = roundMoney(
      ordered.reduce(
        (s, r) => s + Math.max(0, roundMoney(getCreditRemaining(r) - (validDiscountById[r.id] || 0))),
        0
      )
    );
    const validAmt =
      Number.isFinite(parsedMode2Amount) && parsedMode2Amount > 0 ? parsedMode2Amount : 0;
    let remainingToDistribute = Math.max(0, Math.min(roundMoney(validAmt), totalRemainingAvailable));

    const allocations = ordered.map((tx) => {
      const prevRemaining = getCreditRemaining(tx);
      const disc = validDiscountById[tx.id] || 0;
      const postDiscRemaining = Math.max(0, roundMoney(prevRemaining - disc));
      const allocateAmount =
        remainingToDistribute > 0
          ? Math.min(postDiscRemaining, roundMoney(remainingToDistribute))
          : 0;
      const newRemaining = Math.max(0, roundMoney(postDiscRemaining - allocateAmount));
      remainingToDistribute = Math.max(0, roundMoney(remainingToDistribute - allocateAmount));
      return {
        debtTxId: tx.id,
        tx,
        prevRemaining,
        discountAmount: disc,
        postDiscRemaining,
        allocateAmount: roundMoney(allocateAmount),
        newRemaining,
        willSettleFull: (allocateAmount > 0 || disc > 0) && newRemaining === 0,
      };
    });

    const totalAllocated = roundMoney(allocations.reduce((s, a) => s + a.allocateAmount, 0));
    const leftoverUnsettled = Math.max(0, roundMoney(totalRemainingAvailable - totalAllocated));
    return {
      allocations,
      totalAllocated,
      totalRemainingAvailable,
      leftoverUnsettled,
    };
  }, [openRecords, order, parsedMode2Amount, validDiscountById]);

  useEffect(() => {
    if (mode !== 'amount' || hasEditedAllocations) return;
    const nextMap: Record<string, string> = {};
    for (const item of autoPlan.allocations) {
      nextMap[item.debtTxId] = item.allocateAmount > 0 ? String(item.allocateAmount) : '0';
    }
    setCustomAllocOverrides(nextMap);
  }, [mode, hasEditedAllocations, autoPlan]);

  const shouldRender = Boolean(isOpen && party && sortedOpen.length > 0);
  useDialogBackAndCooldown(
    shouldRender,
    () => {
      if (!isSubmittingRef.current) onClose();
    },
    !isSubmitting
  );

  if (!shouldRender || !party) return null;

  const computedTotalPay = (() => {
    if (mode === 'all') {
      return Math.max(0, roundMoney(totalRemaining - totalValidDiscount));
    }
    if (mode === 'amount') {
      if (hasEditedAllocations) {
        return roundMoney(
          autoPlan.allocations.reduce((s, a) => {
            const v = parseNumericInput(customAllocOverrides[a.debtTxId] || '0');
            return s + (Number.isFinite(v) && v > 0 ? v : 0);
          }, 0)
        );
      }
      return autoPlan.totalAllocated;
    }
    // mode === 'select'
    return roundMoney(
      sortedOpen.reduce((s, r) => {
        if (!selectedIds[r.id]) return s;
        const v = parseNumericInput(selectedAmounts[r.id] || '0');
        return s + (Number.isFinite(v) && v > 0 ? v : 0);
      }, 0)
    );
  })();

  const payInFullAfterDiscount = Math.max(0, roundMoney(activeRemaining - totalValidDiscount));

  const handlePayInFullWithDiscount = () => {
    if (batchDiscNegative) {
      setError(isEn ? 'Discount cannot be negative' : 'ছাড়ের পরিমাণ ঋণাত্মক হতে পারবে না');
      return;
    }
    if (batchDiscountExceedsRemaining) {
      setError(
        isEn
          ? `Discount (${formatTaka(rawBatchDiscount, { lang })}) cannot exceed remaining due (${formatTaka(totalMaxDiscount, { lang })})`
          : `ছাড় (${formatTaka(rawBatchDiscount, { lang })}) বাকি পাওনা (${formatTaka(totalMaxDiscount, { lang })})-এর বেশি হতে পারবে না`
      );
      return;
    }
    if (hasPerRecordDiscountError) {
      setError(
        isEn
          ? 'One or more record discounts exceed their remaining due.'
          : 'এক বা একাধিক রেকর্ডের ছাড় তার বাকি পাওনার চেয়ে বেশি হয়েছে।'
      );
      return;
    }
    if (mode === 'amount') {
      setAmountInput(String(payInFullAfterDiscount));
      setHasEditedAllocations(false);
    } else if (mode === 'select') {
      const nextAmts: Record<string, string> = { ...selectedAmounts };
      for (const r of sortedOpen) {
        if (!selectedIds[r.id]) continue;
        const rem = getCreditRemaining(r);
        const disc = validDiscountById[r.id] || 0;
        nextAmts[r.id] = String(Math.max(0, roundMoney(rem - disc)));
      }
      setSelectedAmounts(nextAmts);
    }
    setError('');
  };

  const updatePerRecordDiscount = (debtTxId: string, val: string) => {
    if (!hasEditedDiscounts) {
      const seed: Record<string, string> = {};
      for (const r of activeRecords) {
        seed[r.id] =
          r.id === debtTxId ? val : autoDiscountById[r.id] ? String(autoDiscountById[r.id]) : '0';
      }
      setCustomDiscountOverrides(seed);
      setHasEditedDiscounts(true);
    } else {
      setCustomDiscountOverrides((prev) => ({ ...prev, [debtTxId]: val }));
    }
    setError('');
  };

  const exceedsBalance =
    !isSplitPayment && computedTotalPay > 0 && computedTotalPay > balances[account];
  const splitValidation = computeDebtSplitValidation(splitParts, computedTotalPay);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;

    if (!date) {
      setError(isEn ? 'Select a settle date' : 'সেটেল তারিখ নির্বাচন করুন');
      return;
    }

    if (batchDiscNegative) {
      setError(isEn ? 'Discount cannot be negative' : 'ছাড়ের পরিমাণ ঋণাত্মক হতে পারবে না');
      return;
    }
    if (batchDiscountExceedsRemaining) {
      setError(
        isEn
          ? `Discount (${formatTaka(rawBatchDiscount, { lang })}) cannot exceed remaining due (${formatTaka(totalMaxDiscount, { lang })})`
          : `ছাড় (${formatTaka(rawBatchDiscount, { lang })}) বাকি পাওনা (${formatTaka(totalMaxDiscount, { lang })})-এর বেশি হতে পারবে না`
      );
      return;
    }
    for (const r of activeRecords) {
      const rawD = rawDiscountById[r.id];
      const cap = maxDiscountById[r.id] || 0;
      if (!Number.isFinite(rawD) || rawD < 0) {
        setError(isEn ? 'Enter valid discount amounts' : 'সঠিক ছাড়ের পরিমাণ দিন');
        return;
      }
      if (rawD > cap + 0.001) {
        setError(
          isEn
            ? `Discount (${formatTaka(rawD, { lang })}) exceeds a record's remaining due (${formatTaka(cap, { lang })})`
            : `ছাড় (${formatTaka(rawD, { lang })}) একটি রেকর্ডের বাকি (${formatTaka(cap, { lang })})-এর বেশি হয়েছে`
        );
        return;
      }
    }

    let finalAllocations: { debtTxId: string; amount: number; discountAmount?: number }[] = [];

    if (mode === 'all') {
      finalAllocations = sortedOpen
        .map((r) => {
          const rem = getCreditRemaining(r);
          const disc = validDiscountById[r.id] || 0;
          const cashAmt = Math.max(0, roundMoney(rem - disc));
          return {
            debtTxId: r.id,
            amount: cashAmt,
            ...(disc > 0 ? { discountAmount: disc } : {}),
          };
        })
        .filter((a) => a.amount > 0 || (a.discountAmount || 0) > 0);
    } else if (mode === 'amount') {
      const hasMode2Text = amountInput.trim() !== '';
      const mode2Cash = hasMode2Text ? parsedMode2Amount : 0;
      if (hasMode2Text && (!Number.isFinite(mode2Cash) || mode2Cash < 0)) {
        setError(isEn ? 'Enter a valid amount' : 'সঠিক টাকার পরিমাণ লিখুন');
        return;
      }
      if (mode2Cash <= 0 && totalValidDiscount <= 0) {
        setError(
          isEn ? 'Enter a payment amount or discount' : 'পরিশোধের পরিমাণ বা ছাড় লিখুন'
        );
        return;
      }
      const maxCashAfterDisc = Math.max(0, roundMoney(totalRemaining - totalValidDiscount));
      if (mode2Cash > maxCashAfterDisc + 0.001) {
        setError(
          isEn
            ? `Amount cannot exceed remaining after discount ${formatTaka(maxCashAfterDisc, { lang })}`
            : `ছাড়ের পর বাকি ${formatTaka(maxCashAfterDisc, { lang })}-এর বেশি পরিশোধ করা যাবে না`
        );
        return;
      }

      const targetTotal = Math.min(maxCashAfterDisc, roundMoney(mode2Cash));
      if (hasEditedAllocations) {
        let sum = 0;
        const picked: { debtTxId: string; amount: number; discountAmount?: number }[] = [];
        for (const item of autoPlan.allocations) {
          const val = parseNumericInput(customAllocOverrides[item.debtTxId] || '0');
          const clean = Number.isFinite(val) ? roundMoney(val) : 0;
          const disc = validDiscountById[item.debtTxId] || 0;
          if (clean < 0) {
            setError(isEn ? 'Amounts cannot be negative' : 'টাকার পরিমাণ ঋণাত্মক হতে পারবে না');
            return;
          }
          if (clean + disc > item.prevRemaining + 0.001) {
            setError(
              isEn
                ? `Payment + discount for a record exceeds its remaining ${formatTaka(item.prevRemaining, { lang })}`
                : `একটি রেকর্ডে পরিশোধ ও ছাড় মিলিয়ে বাকি ${formatTaka(item.prevRemaining, { lang })}-এর বেশি হয়েছে`
            );
            return;
          }
          if (clean > 0 || disc > 0) {
            picked.push({
              debtTxId: item.debtTxId,
              amount: Math.min(item.postDiscRemaining, clean),
              ...(disc > 0 ? { discountAmount: disc } : {}),
            });
            sum = roundMoney(sum + Math.min(item.postDiscRemaining, clean));
          }
        }
        if (Math.abs(sum - targetTotal) > 0.02) {
          setError(
            isEn
              ? `Split sum (${formatTaka(sum, { lang })}) must equal entered amount (${formatTaka(targetTotal, { lang })})`
              : `ভাগের যোগফল (${formatTaka(sum, { lang })}) মোট পরিশোধ (${formatTaka(targetTotal, { lang })})-এর সমান হতে হবে`
          );
          return;
        }
        finalAllocations = picked;
      } else {
        finalAllocations = autoPlan.allocations
          .filter((a) => a.allocateAmount > 0 || a.discountAmount > 0)
          .map((a) => ({
            debtTxId: a.debtTxId,
            amount: a.allocateAmount,
            ...(a.discountAmount > 0 ? { discountAmount: a.discountAmount } : {}),
          }));
      }
    } else {
      // mode === 'select'
      const picked: { debtTxId: string; amount: number; discountAmount?: number }[] = [];
      for (const r of sortedOpen) {
        if (!selectedIds[r.id]) continue;
        const rem = getCreditRemaining(r);
        const disc = validDiscountById[r.id] || 0;
        const rawAmtStr = selectedAmounts[r.id] ?? '';
        const val = rawAmtStr.trim() === '' ? 0 : parseNumericInput(rawAmtStr);
        if (!Number.isFinite(val) || val < 0) {
          setError(
            isEn
              ? 'Enter valid amounts for all checked records'
              : 'নির্বাচিত প্রতিটি রেকর্ডের জন্য সঠিক পরিমাণ লিখুন'
          );
          return;
        }
        if (val <= 0 && disc <= 0) {
          setError(
            isEn
              ? 'Enter a payment or discount for every checked record'
              : 'নির্বাচিত প্রতিটি রেকর্ডে পরিশোধ বা ছাড় দিন'
          );
          return;
        }
        if (roundMoney(val + disc) > rem + 0.001) {
          setError(
            isEn
              ? `Payment + discount cannot exceed ${formatTaka(rem, { lang })} for a selected record`
              : `একটি রেকর্ডে পরিশোধ ও ছাড় মিলিয়ে বাকি ${formatTaka(rem, { lang })}-এর বেশি দেওয়া যাবে না`
          );
          return;
        }
        picked.push({
          debtTxId: r.id,
          amount: Math.min(Math.max(0, roundMoney(rem - disc)), roundMoney(val)),
          ...(disc > 0 ? { discountAmount: disc } : {}),
        });
      }
      if (picked.length === 0) {
        setError(
          isEn ? 'Select at least one record' : 'অন্তত একটি রেকর্ড নির্বাচন করুন'
        );
        return;
      }
      finalAllocations = picked;
    }

    const finalTotal = roundMoney(
      finalAllocations.reduce((s, a) => s + a.amount, 0)
    );
    const submitSplitValidation =
      isSplitPayment && finalTotal > 0
        ? computeDebtSplitValidation(splitParts, finalTotal)
        : null;

    if (isSplitPayment && finalTotal > 0 && (!submitSplitValidation || !submitSplitValidation.isExactMatch)) {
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
        isSplitPayment && submitSplitValidation
          ? submitSplitValidation.parsedParts
          : undefined;
      const cleanBatchDiscNote =
        totalValidDiscount > 0 && batchDiscountNote.trim()
          ? batchDiscountNote.trim()
          : undefined;
      const res = onConfirmBatch({
        allocations: finalAllocations,
        account: paymentParts?.[0]?.account || account,
        ...(paymentParts ? { paymentParts } : {}),
        ...(cleanBatchDiscNote ? { discountNote: cleanBatchDiscNote } : {}),
        date,
      });
      if (!res) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setError(
          isEn
            ? 'Unable to save settlement. Please check the amounts and try again.'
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

  const livePreviewSentence = (() => {
    if (mode !== 'amount') return '';
    const cashNum = Number.isFinite(parsedMode2Amount) && parsedMode2Amount > 0 ? parsedMode2Amount : 0;
    if (cashNum <= 0 && totalValidDiscount <= 0) return '';
    const parts = autoPlan.allocations
      .map((a) => {
        const rawAmt = hasEditedAllocations
          ? parseNumericInput(customAllocOverrides[a.debtTxId] || '0')
          : a.allocateAmount;
        const amt = Number.isFinite(rawAmt) ? Math.max(0, roundMoney(rawAmt)) : 0;
        const disc = a.discountAmount || 0;
        if (amt <= 0 && disc <= 0) return null;
        const newRem = Math.max(0, roundMoney(a.prevRemaining - amt - disc));
        const dLabel = formatShortBengaliDate(a.tx.date, lang);
        const discPart = disc > 0 ? (isEn ? ` + ${formatTaka(disc, { lang })} disc` : ` + ${formatTaka(disc, { lang })} ছাড়`) : '';
        if (newRem === 0) {
          return isEn
            ? `${dLabel}: ${formatTaka(amt, { lang })}${discPart} full settle`
            : `${dLabel}: ${formatTaka(amt, { lang })}${discPart} পুরো সেটেল`;
        }
        return isEn
          ? `${dLabel}: ${formatTaka(amt, { lang })}${discPart} partial`
          : `${dLabel}: ${formatTaka(amt, { lang })}${discPart} আংশিক`;
      })
      .filter(Boolean);

    const paidTotal = hasEditedAllocations
      ? roundMoney(
          autoPlan.allocations.reduce((s, a) => {
            const v = parseNumericInput(customAllocOverrides[a.debtTxId] || '0');
            return s + (Number.isFinite(v) && v > 0 ? v : 0);
          }, 0)
        )
      : autoPlan.totalAllocated;
    const leftover = Math.max(0, roundMoney(totalRemaining - paidTotal - totalValidDiscount));
    const remSuffix = isEn
      ? `remaining ${formatTaka(leftover, { lang })}`
      : `বাকি ${formatTaka(leftover, { lang })}`;
    return parts.length > 0 ? `${parts.join(', ')}, ${remSuffix}` : '';
  })();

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
      aria-label={isEn ? 'How would you like to settle?' : 'কীভাবে সেটেল করবেন?'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in"
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />

        <form onSubmit={handleConfirm} className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#E2136E] dark:text-[#FF4D94]">
                  {isStore ? <Store className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
                  <span>
                    {party.name} ·{' '}
                    {isEn
                      ? `${sortedOpen.length} open records`
                      : `${sortedOpen.length}টি বাকি রেকর্ড`}
                  </span>
                </div>
                <h3 className="text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5] mt-0.5">
                  {isEn ? 'How would you like to settle?' : 'কীভাবে সেটেল করবেন?'}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#7A8190] hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#FDE7F1]/60 dark:bg-[#E2136E]/15 border border-[#E2136E]/25 px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-xs font-bold text-[#B80F5A] dark:text-[#FF8EC3]">
                {isEn ? 'Total Open Remaining' : 'মোট বাকি আছে'}
              </span>
              <span className="text-lg font-extrabold text-[#E2136E] dark:text-[#FF4D94] tabular-nums">
                {formatTaka(totalRemaining, { lang })}
              </span>
            </div>

            {/* Mode selector */}
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('all');
                  setError('');
                }}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  mode === 'all'
                    ? 'bg-[#FDE7F1]/70 dark:bg-[#E2136E]/15 border-[#E2136E] text-[#1F2430] dark:text-[#F1EEF5]'
                    : 'bg-[#F6F6F8] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-extrabold">
                    <Sparkles className="w-4 h-4 text-[#E2136E]" />
                    <span>{isEn ? 'All Together (Full Settle)' : 'সব একসাথে (ফুল সেটেল)'}</span>
                  </span>
                  <span className="text-xs font-extrabold text-[#E2136E] tabular-nums">
                    {formatTaka(
                      Math.max(0, roundMoney(totalRemaining - totalValidDiscount)),
                      { lang }
                    )}
                  </span>
                </div>
                <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF] mt-1 pl-6">
                  {isEn
                    ? 'Settles all open records in full at once.'
                    : 'একসাথে সব বাকি রেকর্ড পুরো সেটেল হয়ে যাবে।'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('amount');
                  setError('');
                }}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  mode === 'amount'
                    ? 'bg-[#FDE7F1]/70 dark:bg-[#E2136E]/15 border-[#E2136E] text-[#1F2430] dark:text-[#F1EEF5]'
                    : 'bg-[#F6F6F8] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-extrabold">
                  <ArrowDownUp className="w-4 h-4 text-[#7C5CFC]" />
                  <span>
                    {isEn
                      ? 'By Amount (Oldest First)'
                      : 'টাকার পরিমাণ দিয়ে (আগেরটা আগে)'}
                  </span>
                </div>
                <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF] mt-1 pl-6">
                  {isEn
                    ? 'Enter a custom amount to distribute across records (editable split).'
                    : 'নির্দিষ্ট টাকা দিলে আগের বা নতুন রেকর্ড অনুযায়ী ভাগ হয়ে যাবে (সম্পাদনাযোগ্য)।'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('select');
                  setError('');
                }}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  mode === 'select'
                    ? 'bg-[#FDE7F1]/70 dark:bg-[#E2136E]/15 border-[#E2136E] text-[#1F2430] dark:text-[#F1EEF5]'
                    : 'bg-[#F6F6F8] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536] text-[#1F2430] dark:text-[#F1EEF5]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-extrabold">
                  <ListChecks className="w-4 h-4 text-[#1FA971]" />
                  <span>
                    {isEn ? 'Choose Specific Records' : 'নির্দিষ্ট রেকর্ড বেছে নিন'}
                  </span>
                </div>
                <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF] mt-1 pl-6">
                  {isEn
                    ? 'Pick one or more records and enter full or partial payments.'
                    : 'নিজে বেছে নিন কোন কোন রেকর্ডে কত টাকা দেবেন।'}
                </p>
              </button>
            </div>

            {activeRecords.length > 0 && (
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
                        setHasEditedDiscounts(false);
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
                        setHasEditedDiscounts(false);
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
                    value={batchDiscountStr}
                    onChange={(e) => {
                      setBatchDiscountStr(e.target.value);
                      setHasEditedDiscounts(false);
                      setHasEditedAllocations(false);
                      setError('');
                    }}
                    className="flex-1 min-w-[110px] min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-emerald-500/30 text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
                  />
                  {mode !== 'all' && (
                    <button
                      type="button"
                      onClick={handlePayInFullWithDiscount}
                      className="px-3 min-h-[40px] text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/40 hover:bg-emerald-200 dark:hover:bg-emerald-900/60 rounded-xl transition-colors whitespace-nowrap"
                    >
                      {isEn ? 'Full settle with discount' : 'ছাড় সহ ফুল সেটেল'}
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  placeholder={
                    isEn ? 'Discount note (optional)' : 'ছাড়ের নোট (ঐচ্ছিক)'
                  }
                  value={batchDiscountNote}
                  onChange={(e) => setBatchDiscountNote(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-white/90 dark:bg-[#121018] border border-emerald-500/20 text-xs text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />

                {batchDiscountExceedsRemaining && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 tabular-nums">
                    {isEn
                      ? `Discount (${formatTaka(rawBatchDiscount, { lang })}) exceeds remaining due (${formatTaka(totalMaxDiscount, { lang })})`
                      : `ছাড় (${formatTaka(rawBatchDiscount, { lang })}) বাকি পাওনা (${formatTaka(totalMaxDiscount, { lang })})-এর বেশি হতে পারবে না`}
                  </p>
                )}

                {totalValidDiscount > 0 && !batchDiscountExceedsRemaining && (
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {isEn
                      ? `Due ${formatTaka(activeRemaining, { lang })} → Paying ${formatTaka(payInFullAfterDiscount, { lang })} + Discount ${formatTaka(totalValidDiscount, { lang })} = Cleared ${formatTaka(activeRemaining, { lang })}`
                      : `বাকি ${formatTaka(activeRemaining, { lang })} → পরিশোধ ${formatTaka(payInFullAfterDiscount, { lang })} + ছাড় ${formatTaka(totalValidDiscount, { lang })} = সমন্বয় ${formatTaka(activeRemaining, { lang })}`}
                  </p>
                )}

                {mode === 'all' && (
                  <div className="pt-1 space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowAllRecordDiscounts((prev) => !prev)}
                      className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 underline"
                    >
                      {showAllRecordDiscounts
                        ? isEn
                          ? 'Hide per-record discount overrides'
                          : 'প্রতিটি রেকর্ডের ছাড় লুকান'
                        : isEn
                          ? 'Customize discount per record (oldest-first auto split)'
                          : 'প্রতিটি রেকর্ডের ছাড় আলাদাভাবে ঠিক করুন'}
                    </button>
                    {showAllRecordDiscounts && (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
                        {sortedOpen.map((r) => {
                          const rem = getCreditRemaining(r);
                          const cap = maxDiscountById[r.id] || 0;
                          const rawD = rawDiscountById[r.id];
                          const overCap = Number.isFinite(rawD) && rawD > cap + 0.001;
                          return (
                            <div
                              key={`disc-all-${r.id}`}
                              className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-[#1C1923] border border-emerald-500/20 rounded-xl px-2.5 py-1.5"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                                  {formatShortBengaliDate(r.date, lang)} ·{' '}
                                  {isEn ? 'Rem' : 'বাকি'} {formatTaka(rem, { lang })}
                                </p>
                                <p className="text-[10px] text-[#7A8190] dark:text-[#9CA3AF] tabular-nums">
                                  {isEn ? 'Max disc' : 'সর্বোচ্চ ছাড়'}: {formatTaka(cap, { lang })}
                                </p>
                              </div>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={
                                  hasEditedDiscounts
                                    ? customDiscountOverrides[r.id] ?? '0'
                                    : String(autoDiscountById[r.id] || 0)
                                }
                                onChange={(e) => updatePerRecordDiscount(r.id, e.target.value)}
                                disabled={cap <= 0}
                                className={`w-20 min-h-[34px] px-2 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border text-right font-bold tabular-nums ${
                                  overCap
                                    ? 'border-red-500 text-red-600'
                                    : 'border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                }`}
                                aria-label={isEn ? 'Record discount' : 'রেকর্ডের ছাড়'}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Mode 2 controls */}
            {mode === 'amount' && (
              <div className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3.5 space-y-3">
                <div className="flex items-end justify-between gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                      {isEn ? 'Amount Paying (৳)' : 'কত টাকা দিচ্ছেন (৳)'}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={amountInput}
                      onChange={(e) => {
                        setAmountInput(e.target.value);
                        setHasEditedAllocations(false);
                        setError('');
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-lg font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOrder((o) => (o === 'fifo' ? 'lifo' : 'fifo'));
                      setHasEditedAllocations(false);
                      setError('');
                    }}
                    className="min-h-[44px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-bold text-[#7C5CFC] dark:text-[#A78BFA] whitespace-nowrap"
                  >
                    {order === 'fifo'
                      ? isEn
                        ? 'Order: Oldest First'
                        : 'আগেরটা আগে'
                      : isEn
                        ? 'Order: Newest First'
                        : 'নতুনটা আগে'}
                  </button>
                </div>

                {livePreviewSentence && (
                  <p className="text-xs font-semibold text-[#1FA971] dark:text-[#34D399] bg-[#E8F8F1] dark:bg-[#1FA971]/15 rounded-lg px-2.5 py-2 leading-relaxed tabular-nums">
                    {livePreviewSentence}
                  </p>
                )}

                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {autoPlan.allocations.map((a) => {
                    const disp = getTwoLevelCategoryDisplay(
                      a.tx.expenseCategory || 'others',
                      a.tx.expenseSubCategory,
                      lang,
                      customCategories,
                      customParentCategories,
                      categoryOverrides
                    );
                    const rawNote = resolveDisplayNote(a.tx, lang, customCategories);
                    const cleanNote =
                      rawNote &&
                      !isNoteSameAsCategoryName(
                        rawNote,
                        disp.categoryId,
                        disp.subCategoryId,
                        customCategories,
                        customParentCategories,
                        categoryOverrides
                      )
                        ? rawNote
                        : '';
                    const label = cleanNote
                      ? `${disp.primaryLabel} · ${cleanNote}`
                      : disp.primaryLabel;
                    const disc = validDiscountById[a.debtTxId] || 0;
                    const maxCap = maxDiscountById[a.debtTxId] || 0;
                    const rawD = rawDiscountById[a.debtTxId];
                    const overCap = Number.isFinite(rawD) && rawD > maxCap + 0.001;
                    return (
                      <div
                        key={a.debtTxId}
                        className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] rounded-xl px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                            {formatShortBengaliDate(a.tx.date, lang)} · {label}
                          </p>
                          <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF] tabular-nums">
                            {!disp.isGeneral ? `${disp.categoryLabel} · ` : ''}
                            {isEn ? 'Remaining' : 'বাকি'}: {formatTaka(a.prevRemaining, { lang })}
                            {disc > 0
                              ? isEn
                                ? ` · Disc ${formatTaka(disc, { lang })}`
                                : ` · ছাড় ${formatTaka(disc, { lang })}`
                              : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {maxCap > 0 && (
                            <div className="flex flex-col items-end">
                              <span className="text-[9px] font-semibold text-emerald-700 dark:text-emerald-400">
                                {isEn ? 'Disc ৳' : 'ছাড় ৳'}
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={
                                  hasEditedDiscounts
                                    ? customDiscountOverrides[a.debtTxId] ?? '0'
                                    : String(autoDiscountById[a.debtTxId] || 0)
                                }
                                onChange={(e) => {
                                  updatePerRecordDiscount(a.debtTxId, e.target.value);
                                  setHasEditedAllocations(false);
                                }}
                                className={`w-16 min-h-[34px] px-1.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border text-right font-bold tabular-nums ${
                                  overCap
                                    ? 'border-red-500 text-red-600'
                                    : 'border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                }`}
                                aria-label={isEn ? 'Record discount' : 'রেকর্ডের ছাড়'}
                              />
                            </div>
                          )}
                          <div className="flex flex-col items-end">
                            <span className="text-[9px] font-semibold text-[#7A8190] dark:text-[#9CA3AF]">
                              {isEn ? 'Pay ৳' : 'পরিশোধ ৳'}
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={
                                hasEditedAllocations
                                  ? customAllocOverrides[a.debtTxId] ?? '0'
                                  : String(a.allocateAmount)
                              }
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                if (!hasEditedAllocations) {
                                  const seed: Record<string, string> = {};
                                  for (const row of autoPlan.allocations) {
                                    seed[row.debtTxId] =
                                      row.debtTxId === a.debtTxId
                                        ? nextVal
                                        : String(row.allocateAmount);
                                  }
                                  setCustomAllocOverrides(seed);
                                  setHasEditedAllocations(true);
                                } else {
                                  setCustomAllocOverrides((prev) => ({
                                    ...prev,
                                    [a.debtTxId]: nextVal,
                                  }));
                                }
                                setError('');
                              }}
                              className="w-20 min-h-[34px] px-2 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-right font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                              aria-label={isEn ? 'Allocated amount' : 'ভাগ করা পরিমাণ'}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Mode 3 controls */}
            {mode === 'select' && (
              <div className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3 space-y-2 max-h-56 overflow-y-auto">
                {sortedOpen.map((r) => {
                  const rem = getCreditRemaining(r);
                  const checked = Boolean(selectedIds[r.id]);
                  const disp = getTwoLevelCategoryDisplay(
                    r.expenseCategory || 'others',
                    r.expenseSubCategory,
                    lang,
                    customCategories,
                    customParentCategories,
                    categoryOverrides
                  );
                  const rawNote = resolveDisplayNote(r, lang, customCategories);
                  const cleanNote =
                    rawNote &&
                    !isNoteSameAsCategoryName(
                      rawNote,
                      disp.categoryId,
                      disp.subCategoryId,
                      customCategories,
                      customParentCategories,
                      categoryOverrides
                    )
                      ? rawNote
                      : '';
                  const label = cleanNote
                    ? `${disp.primaryLabel} · ${cleanNote}`
                    : disp.primaryLabel;
                  const maxCap = maxDiscountById[r.id] || 0;
                  const rawD = rawDiscountById[r.id];
                  const overCap = Number.isFinite(rawD) && rawD > maxCap + 0.001;
                  return (
                    <div
                      key={r.id}
                      className={`flex items-center justify-between gap-2 text-xs rounded-xl px-2.5 py-2 border transition-colors ${
                        checked
                          ? 'bg-white dark:bg-[#1C1923] border-[#E2136E]/50'
                          : 'bg-white/60 dark:bg-[#1C1923]/60 border-[#ECECF1] dark:border-[#2A2536]'
                      }`}
                    >
                      <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const nextChecked = e.target.checked;
                            setSelectedIds((prev) => ({ ...prev, [r.id]: nextChecked }));
                            setHasEditedDiscounts(false);
                            setError('');
                          }}
                          className="w-4 h-4 accent-[#E2136E] rounded shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                            {formatShortBengaliDate(r.date, lang)} · {label}
                          </p>
                          <p className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF] tabular-nums">
                            {!disp.isGeneral ? `${disp.categoryLabel} · ` : ''}
                            {isEn ? 'Remaining' : 'বাকি'}: {formatTaka(rem, { lang })}
                          </p>
                        </div>
                      </label>
                      {checked && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {maxCap > 0 && (
                            <div className="flex flex-col items-end">
                              <span className="text-[9px] font-semibold text-emerald-700 dark:text-emerald-400">
                                {isEn ? 'Disc ৳' : 'ছাড় ৳'}
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={
                                  hasEditedDiscounts
                                    ? customDiscountOverrides[r.id] ?? '0'
                                    : String(autoDiscountById[r.id] || 0)
                                }
                                onChange={(e) => updatePerRecordDiscount(r.id, e.target.value)}
                                className={`w-16 min-h-[34px] px-1.5 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border text-right font-bold tabular-nums ${
                                  overCap
                                    ? 'border-red-500 text-red-600'
                                    : 'border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                }`}
                                aria-label={isEn ? 'Record discount' : 'রেকর্ডের ছাড়'}
                              />
                            </div>
                          )}
                          <div className="flex flex-col items-end">
                            <span className="text-[9px] font-semibold text-[#7A8190] dark:text-[#9CA3AF]">
                              {isEn ? 'Pay ৳' : 'পরিশোধ ৳'}
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={selectedAmounts[r.id] ?? String(rem)}
                              onChange={(e) => {
                                setSelectedAmounts((prev) => ({
                                  ...prev,
                                  [r.id]: e.target.value,
                                }));
                                setError('');
                              }}
                              className="w-20 min-h-[34px] px-2 rounded-lg bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-right font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {computedTotalPay > 0 ? (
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
                    totalAmount={computedTotalPay}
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
            ) : (
              totalValidDiscount > 0 && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  {isEn
                    ? 'Discount-only settlement: ৳0 cash movement and no expense entry will be created.'
                    : 'শুধুমাত্র ছাড়: কোনো নগদ লেনদেন হবে না এবং কোনো খরচের এন্ট্রি তৈরি হবে না।'}
                </div>
              )
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-[#9CA3AF] mb-1">
                  {isEn ? 'Settle Date' : 'সেটেল তারিখ'}
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                />
              </div>
              <div className="rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] px-3 py-2 flex flex-col justify-center">
                <span className="text-[11px] text-[#7A8190] dark:text-[#9CA3AF]">
                  {isEn ? 'Total Paying' : 'মোট পরিশোধ'}
                </span>
                <span className="text-base font-extrabold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                  {formatTaka(computedTotalPay, { lang })}
                </span>
                {totalValidDiscount > 0 && (
                  <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {isEn
                      ? `Discount: ${formatTaka(totalValidDiscount, { lang })}`
                      : `ছাড়: ${formatTaka(totalValidDiscount, { lang })}`}
                  </span>
                )}
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                {error}
              </p>
            )}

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
                  (isSplitPayment && computedTotalPay > 0 && !splitValidation.isExactMatch)
                }
                className="flex-[2] wallet-btn-primary text-sm flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Receipt className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? isEn
                      ? 'Saving...'
                      : 'সংরক্ষণ হচ্ছে...'
                    : isEn
                      ? 'Confirm Settle'
                      : 'সেটেল নিশ্চিত করুন'}
                </span>
              </button>
            </div>
          </form>
      </div>
    </div>
  );
};
