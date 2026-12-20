import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  HisabData,
  LoanEntry,
  LoanRepayment,
  ReserveAccountId,
} from '../types';
import {
  computeLoanTotals,
  daysBetween,
  formatBengaliDate,
  formatDigits,
  formatTaka,
  getAccountLabel,
  getTodayISO,
  LoanSummary,
  parseNumericInput,
  isCashAccount,
} from '../utils/bengali';
import { AccountSelector } from './AccountSelector';
import { SmartTextBox } from './SmartTextBox';
import {
  DebtSmartParseResult,
  fixNoteSpelling,
  parseAmountAndDate,
  smartParseDebt,
} from '../utils/smartEntry';

interface LoansModalProps {
  isOpen: boolean;
  initialMode?: 'list' | 'add_loan' | 'repay';
  data: HisabData;
  balances: Record<AccountId | ReserveAccountId, number>;
  onClose: () => void;
  onSaveLoan: (
    loan: Omit<LoanEntry, 'id' | 'createdAt'>,
    editId?: string
  ) => void;
  onDeleteLoan: (loanId: string) => void;
  onSaveLoanRepayment: (
    repayment: Omit<LoanRepayment, 'id' | 'createdAt' | 'linkedExpenseId'>,
    editId?: string
  ) => void;
  onDeleteLoanRepayment: (repaymentId: string) => void;
}

export const LoansModal: React.FC<LoansModalProps> = ({
  isOpen,
  initialMode = 'list',
  data,
  balances,
  onClose,
  onSaveLoan,
  onDeleteLoan,
  onSaveLoanRepayment,
  onDeleteLoanRepayment,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const allowPayingFromReserve = Boolean(data.settings.allowPayingFromReserve);
  const today = getTodayISO();

  const loanStats = useMemo(() => computeLoanTotals(data), [data]);
  const sortedSummaries = useMemo(() => {
    return [...loanStats.summaries].sort((a, b) => {
      const aActive = a.remaining > 0 ? 0 : 1;
      const bActive = b.remaining > 0 ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return b.loan.date.localeCompare(a.loan.date) || b.loan.createdAt - a.loan.createdAt;
    });
  }, [loanStats.summaries]);

  const [view, setView] = useState<'list' | 'loan_form' | 'repay_form'>('list');
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  // Loan add/edit state
  const [editingLoan, setEditingLoan] = useState<LoanEntry | null>(null);
  const [lenderName, setLenderName] = useState('');
  const [loanAmount, setLoanAmount] = useState('');
  const [loanDate, setLoanDate] = useState(today);
  const [loanDueDate, setLoanDueDate] = useState('');
  const [loanNote, setLoanNote] = useState('');
  const [isReceivedIntoAccount, setIsReceivedIntoAccount] = useState(true);
  const [receivedAccount, setReceivedAccount] = useState<CashAccountId>(
    isCashAccount(data.settings.lastUsedAccount) ? data.settings.lastUsedAccount : 'cash'
  );
  const [loanError, setLoanError] = useState('');

  // Repayment add/edit state
  const [repayLoanSummary, setRepayLoanSummary] = useState<LoanSummary | null>(null);
  const [editingRepayment, setEditingRepayment] = useState<LoanRepayment | null>(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayDiscount, setRepayDiscount] = useState('');
  const [repayDiscountNote, setRepayDiscountNote] = useState('');
  const [repayAccount, setRepayAccount] = useState<CashOrReserveAccountId>(
    data.settings.lastUsedAccount || 'cash'
  );
  const [repayDate, setRepayDate] = useState(today);
  const [repayNote, setRepayNote] = useState('');
  const [repayError, setRepayError] = useState('');
  const [pendingDeleteLoanId, setPendingDeleteLoanId] = useState<string | null>(null);
  const [loanSmartSnapshot, setLoanSmartSnapshot] = useState<{
    lenderName: string;
    loanAmount: string;
    loanDate: string;
    loanDueDate: string;
    loanNote: string;
    isReceivedIntoAccount: boolean;
    receivedAccount: CashAccountId;
  } | null>(null);
  const [loanSmartHint, setLoanSmartHint] = useState('');
  const [repaySmartSnapshot, setRepaySmartSnapshot] = useState<{
    repayAmount: string;
    repayAccount: CashOrReserveAccountId;
    repayDate: string;
    repayNote: string;
  } | null>(null);
  const [repaySmartHint, setRepaySmartHint] = useState('');

  const resetLoanForm = (loan?: LoanEntry) => {
    if (loan) {
      setEditingLoan(loan);
      setLenderName(loan.lenderName);
      setLoanAmount(String(loan.amount));
      setLoanDate(loan.date);
      setLoanDueDate(loan.dueDate || '');
      setLoanNote(loan.note || '');
      const defCash: CashAccountId = isCashAccount(data.settings.lastUsedAccount)
        ? data.settings.lastUsedAccount
        : 'cash';
      setIsReceivedIntoAccount(Boolean(loan.receivedAccount));
      setReceivedAccount(loan.receivedAccount || defCash);
    } else {
      const defCash: CashAccountId = isCashAccount(data.settings.lastUsedAccount)
        ? data.settings.lastUsedAccount
        : 'cash';
      setEditingLoan(null);
      setLenderName('');
      setLoanAmount('');
      setLoanDate(today);
      setLoanDueDate('');
      setLoanNote('');
      setIsReceivedIntoAccount(true);
      setReceivedAccount(defCash);
    }
    setLoanError('');
    setLoanSmartSnapshot(null);
    setLoanSmartHint('');
    setView('loan_form');
  };

  const openRepayForm = (summary: LoanSummary, repayment?: LoanRepayment) => {
    setRepayLoanSummary(summary);
    if (repayment) {
      setEditingRepayment(repayment);
      setRepayAmount(String(repayment.amount));
      setRepayDiscount(
        repayment.discountAmount && repayment.discountAmount > 0
          ? String(repayment.discountAmount)
          : ''
      );
      setRepayDiscountNote(repayment.discountNote || '');
      setRepayAccount(repayment.fromAccount);
      setRepayDate(repayment.date);
      setRepayNote(repayment.note || '');
    } else {
      setEditingRepayment(null);
      setRepayAmount(summary.remaining > 0 ? String(summary.remaining) : '');
      setRepayDiscount('');
      setRepayDiscountNote('');
      setRepayAccount(data.settings.lastUsedAccount || 'cash');
      setRepayDate(today);
      setRepayNote('');
    }
    setRepayError('');
    setRepaySmartSnapshot(null);
    setRepaySmartHint('');
    setView('repay_form');
  };

  useEffect(() => {
    if (!isOpen) return;
    if (initialMode === 'add_loan') {
      resetLoanForm();
    } else if (initialMode === 'repay') {
      const firstActive = sortedSummaries.find((s) => s.remaining > 0);
      if (firstActive) {
        openRepayForm(firstActive);
      } else {
        setView('list');
      }
    } else {
      setView('list');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleSubmitLoan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lenderName.trim()) {
      setLoanError(isEn ? "Enter lender's name" : 'পাওনাদারের নাম লিখুন');
      return;
    }
    const parsed = parseNumericInput(loanAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setLoanError(isEn ? 'Enter a valid positive amount' : 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন');
      return;
    }
    if (!loanDate) {
      setLoanError(isEn ? 'Select a date' : 'তারিখ নির্বাচন করুন');
      return;
    }

    onSaveLoan(
      {
        lenderName: lenderName.trim(),
        amount: Math.round(parsed * 100) / 100,
        date: loanDate,
        dueDate: loanDueDate || undefined,
        note: loanNote.trim(),
        receivedAccount: editingLoan?.linkedExpenseId
          ? undefined
          : isReceivedIntoAccount
            ? receivedAccount
            : undefined,
        linkedExpenseId: editingLoan?.linkedExpenseId,
      },
      editingLoan?.id
    );
    setView('list');
    setEditingLoan(null);
  };

  const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
  const maxRepayDue = repayLoanSummary
    ? editingRepayment
      ? round2(
          repayLoanSummary.remaining +
            editingRepayment.amount +
            (editingRepayment.discountAmount || 0)
        )
      : round2(repayLoanSummary.remaining)
    : 0;

  const hasRepayAmtText = repayAmount.trim() !== '';
  const parsedRepayAmountRaw = hasRepayAmtText ? parseNumericInput(repayAmount) : 0;
  const repayAmountNegative =
    hasRepayAmtText && (!Number.isFinite(parsedRepayAmountRaw) || parsedRepayAmountRaw < 0);
  const repayCashAmt =
    Number.isFinite(parsedRepayAmountRaw) && parsedRepayAmountRaw >= 0
      ? round2(parsedRepayAmountRaw)
      : 0;

  const hasRepayDiscText = repayDiscount.trim() !== '';
  const parsedRepayDiscRaw = hasRepayDiscText ? parseNumericInput(repayDiscount) : 0;
  const repayDiscNegative =
    hasRepayDiscText && (!Number.isFinite(parsedRepayDiscRaw) || parsedRepayDiscRaw < 0);
  const repayDiscAmt =
    Number.isFinite(parsedRepayDiscRaw) && parsedRepayDiscRaw >= 0
      ? round2(parsedRepayDiscRaw)
      : 0;

  const repayClearedTotal = round2(repayCashAmt + repayDiscAmt);
  const repayRemainingAfter = Math.max(0, round2(maxRepayDue - repayClearedTotal));
  const repayExceedsDue =
    repayLoanSummary !== null && repayClearedTotal > maxRepayDue + 0.001;

  const availableForRepay =
    editingRepayment && editingRepayment.fromAccount === repayAccount
      ? balances[repayAccount] + editingRepayment.amount
      : balances[repayAccount];
  const repayExceedsBalance = repayCashAmt > 0 && repayCashAmt > availableForRepay;

  const handleSubmitRepay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayLoanSummary) return;
    if (repayAmountNegative) {
      setRepayError(
        isEn ? 'Paid amount cannot be negative' : 'পরিশোধের পরিমাণ ঋণাত্মক হতে পারবে না'
      );
      return;
    }
    if (repayDiscNegative) {
      setRepayError(
        isEn ? 'Discount cannot be negative' : 'ছাড়ের পরিমাণ ঋণাত্মক হতে পারবে না'
      );
      return;
    }
    if (repayCashAmt <= 0 && repayDiscAmt <= 0) {
      setRepayError(
        isEn ? 'Enter a payment amount or discount' : 'পরিশোধের পরিমাণ বা ছাড় লিখুন'
      );
      return;
    }
    if (repayClearedTotal > maxRepayDue + 0.001) {
      setRepayError(
        isEn
          ? `Paid + Discount cannot exceed remaining due ${formatTaka(maxRepayDue, { lang })}`
          : `পরিশোধ এবং ছাড় মিলিয়ে বাকি ${formatTaka(maxRepayDue, { lang })}-এর বেশি হতে পারবে না`
      );
      return;
    }
    if (!repayDate) {
      setRepayError(isEn ? 'Select a date' : 'তারিখ নির্বাচন করুন');
      return;
    }

    onSaveLoanRepayment(
      {
        loanId: repayLoanSummary.loan.id,
        amount: repayCashAmt,
        ...(repayDiscAmt > 0
          ? {
              discountAmount: repayDiscAmt,
              ...(repayDiscountNote.trim() ? { discountNote: repayDiscountNote.trim() } : {}),
            }
          : {}),
        fromAccount: repayAccount,
        date: repayDate,
        note: repayNote.trim(),
      },
      editingRepayment?.id
    );
    setView('list');
    setEditingRepayment(null);
  };

  const renderDueBadge = (dueDate: string, remaining: number) => {
    if (!dueDate || remaining <= 0) return null;
    if (dueDate < today) {
      const daysLate = daysBetween(dueDate, today);
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E8590C] dark:text-[#FB923C]">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isEn
              ? `Overdue by ${daysLate} day${daysLate === 1 ? '' : 's'} (${formatBengaliDate(dueDate, false, lang)})`
              : `${formatDigits(daysLate, lang)} দিন মেয়াদ পেরিয়েছে (${formatBengaliDate(dueDate, false, lang)})`}
          </span>
        </span>
      );
    }
    if (dueDate === today) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E8590C] dark:text-[#FB923C]">
          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
          <span>{isEn ? 'Due today!' : 'আজই পরিশোধের শেষ দিন!'}</span>
        </span>
      );
    }
    const daysLeft = daysBetween(today, dueDate);
    if (daysLeft <= 7) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D97706] dark:text-[#F5A524]">
          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isEn
              ? `Due in ${daysLeft} day${daysLeft === 1 ? '' : 's'} (${formatBengaliDate(dueDate, false, lang)})`
              : `পরিশোধের আর ${formatDigits(daysLeft, lang)} দিন বাকি (${formatBengaliDate(dueDate, false, lang)})`}
          </span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-[#7A8190] dark:text-slate-400">
        <CalendarClock className="w-3.5 h-3.5 shrink-0" />
        <span>
          {isEn ? 'Due: ' : 'পরিশোধের তারিখ: '}
          {formatBengaliDate(dueDate, false, lang)}
        </span>
      </span>
    );
  };

  return (
    <div
      className="fixed modal-above-nav z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Loans Management' : 'ঋণের হিসাব'}
    >
      <div className="w-full sm:max-w-lg max-h-full flex flex-col rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl animate-wallet-in">
        <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto mb-3 sm:hidden shrink-0" />

        <div className="flex items-center justify-between mb-3 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-[#1F2430] dark:text-[#F1EEF5]">
              {view === 'loan_form'
                ? editingLoan
                  ? isEn
                    ? 'Edit Loan'
                    : 'ঋণ সম্পাদনা'
                  : isEn
                    ? 'Add Loan / Loan Received'
                    : 'নতুন ঋণ / ঋণ গ্রহণ'
                : view === 'repay_form'
                  ? editingRepayment
                    ? isEn
                      ? 'Edit Repayment'
                      : 'পরিশোধ সম্পাদনা'
                    : isEn
                      ? 'Repay Loan'
                      : 'ঋণ পরিশোধ'
                  : isEn
                    ? 'Loans (ঋণ)'
                    : 'ঋণের হিসাব'}
            </h2>
            {view === 'list' && (
              <p className="text-xs text-[#7A8190] dark:text-slate-400 tabular-nums">
                {isEn ? 'Total Outstanding: ' : 'মোট বাকি ঋণ: '}
                <strong className="text-[#E8590C] dark:text-[#FB923C]">
                  {formatTaka(loanStats.totalOutstanding, { lang })}
                </strong>
              </p>
            )}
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

        {/* LIST VIEW */}
        {view === 'list' && (
          <div className="flex-1 overflow-y-auto space-y-3.5 pr-0.5">
            <div className="grid grid-cols-3 gap-2 p-3.5 rounded-[16px] bg-[#7C5CFC]/10 dark:bg-[#7C5CFC]/15 border border-[#7C5CFC]/25 text-xs">
              <div>
                <p className="text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'Outstanding' : 'বাকি ঋণ'}
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                  {formatTaka(loanStats.totalOutstanding, { lang })}
                </p>
              </div>
              <div>
                <p className="text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'Total Borrowed' : 'মোট ঋণ'}
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                  {formatTaka(loanStats.totalBorrowed, { lang })}
                </p>
              </div>
              <div>
                <p className="text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'Repaid' : 'পরিশোধিত'}
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                  {formatTaka(loanStats.totalRepaid, { lang })}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => resetLoanForm()}
              className="w-full min-h-[46px] rounded-[14px] bg-[#7C5CFC] hover:bg-[#6A48F0] text-sm font-semibold text-white flex items-center justify-center gap-1.5 shadow-sm transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{isEn ? 'New Loan / Loan Received' : 'নতুন ঋণ যোগ / ঋণ গ্রহণ'}</span>
            </button>

            {sortedSummaries.length === 0 && loanStats.unlinkedLoanExpenses.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'No loans recorded' : 'কোনো ঋণের হিসাব নেই'}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-slate-400">
                  {isEn
                    ? 'Add borrowed money or pay an expense using Loan to track repayments and due dates.'
                    : 'টাকা ধার নিলে বা ঋণ থেকে খরচ করলে এখানে প্রতিটি ঋণের বাকি ও পরিশোধের তারিখ দেখাবে।'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {sortedSummaries.map((summary) => {
                  const {
                    loan,
                    totalBorrowed,
                    totalRepaid,
                    totalDiscount,
                    remaining,
                    repayments,
                    linkedExpenses,
                  } = summary;
                  const pct =
                    totalBorrowed > 0
                      ? Math.min(100, ((totalRepaid + totalDiscount) / totalBorrowed) * 100)
                      : 0;
                  const isExpanded = expandedHistoryId === loan.id;

                  return (
                    <div
                      key={loan.id}
                      className="rounded-[16px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                              {loan.lenderName}
                            </p>
                            {remaining === 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-[#1FA971]/15 text-[#1FA971] dark:text-[#34D399] text-[10px] font-semibold">
                                {isEn ? 'Settled' : 'পরিশোধিত'}
                              </span>
                            )}
                            {totalDiscount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold tabular-nums">
                                {isEn
                                  ? `Discount ${formatTaka(totalDiscount, { lang })}`
                                  : `ছাড় ${formatTaka(totalDiscount, { lang })}`}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#7A8190] dark:text-slate-400">
                            {formatBengaliDate(loan.date, false, lang)}
                            {loan.receivedAccount &&
                              ` · ${
                                isEn
                                  ? `Received in ${getAccountLabel(loan.receivedAccount, lang)}`
                                  : `${getAccountLabel(loan.receivedAccount, lang)}-এ গৃহীত`
                              }`}
                            {loan.linkedExpenseId &&
                              ` · ${isEn ? 'From loan expense' : 'ঋণ খরচ থেকে'}`}
                          </p>
                          {loan.note && (
                            <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-0.5">
                              {loan.note}
                            </p>
                          )}
                          {loan.dueDate && (
                            <div className="mt-1">{renderDueBadge(loan.dueDate, remaining)}</div>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <p
                            className={`text-base font-bold tabular-nums ${
                              remaining > 0
                                ? 'text-[#E8590C] dark:text-[#FB923C]'
                                : 'text-[#1FA971] dark:text-[#34D399]'
                            }`}
                          >
                            {formatTaka(remaining, { lang })}
                          </p>
                          <p className="text-[11px] text-[#7A8190] dark:text-slate-400 tabular-nums">
                            {isEn ? 'of ' : 'মোট '}
                            {formatTaka(totalBorrowed, { lang })}
                          </p>
                        </div>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-[#ECECF1] dark:bg-[#2A2536] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1FA971] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-1.5">
                          {remaining > 0 && (
                            <button
                              type="button"
                              onClick={() => openRepayForm(summary)}
                              className="min-h-[36px] px-3 rounded-[12px] bg-[#1FA971] hover:bg-[#18905F] text-xs font-semibold text-white transition-colors"
                            >
                              {isEn ? 'Repay' : 'পরিশোধ করুন'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHistoryId(isExpanded ? null : loan.id)
                            }
                            className="min-h-[36px] px-2.5 rounded-[12px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-[#F1EEF5] flex items-center gap-1"
                          >
                            <span>{isEn ? 'History' : 'ইতিহাস'}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => resetLoanForm(loan)}
                            aria-label={isEn ? 'Edit loan' : 'ঋণ সম্পাদনা'}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E2136E] dark:hover:text-[#FF4D94] transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteLoanId(loan.id)}
                            aria-label={isEn ? 'Delete loan' : 'ঋণ মুছুন'}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7A8190] hover:text-[#E8590C] dark:hover:text-[#FB923C] transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-2 border-t border-[#ECECF1] dark:border-[#2A2536] space-y-1.5">
                          <div className="flex items-center justify-between text-xs py-1">
                            <div className="flex items-center gap-1.5 text-[#1F2430] dark:text-[#F1EEF5]">
                              <ArrowDownLeft className="w-3.5 h-3.5 text-[#E8590C] dark:text-[#FB923C] shrink-0" />
                              <span>
                                {isEn ? 'Initial Loan' : 'মূল ঋণ'} ·{' '}
                                {formatBengaliDate(loan.date, false, lang)}
                              </span>
                            </div>
                            <span className="font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                              +{formatTaka(loan.amount, { lang })}
                            </span>
                          </div>

                          {linkedExpenses
                            .filter((e) => e.id !== loan.linkedExpenseId)
                            .map((exp) => (
                              <div
                                key={exp.id}
                                className="flex items-center justify-between text-xs py-1"
                              >
                                <div className="flex items-center gap-1.5 text-[#1F2430] dark:text-[#F1EEF5] min-w-0">
                                  <ArrowDownLeft className="w-3.5 h-3.5 text-[#E8590C] dark:text-[#FB923C] shrink-0" />
                                  <span className="truncate">
                                    {exp.note || (isEn ? 'Loan expense' : 'ঋণ থেকে খরচ')} ·{' '}
                                    {formatBengaliDate(exp.date, false, lang)}
                                  </span>
                                </div>
                                <span className="font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums shrink-0">
                                  +{formatTaka(exp.amount, { lang })}
                                </span>
                              </div>
                            ))}

                          {repayments.length === 0 ? (
                            <p className="text-[11px] text-[#7A8190] dark:text-slate-400 py-1">
                              {isEn ? 'No repayments recorded yet.' : 'এখনো কোনো পরিশোধ করা হয়নি।'}
                            </p>
                          ) : (
                            repayments.map((rep) => {
                              const repDisc = rep.discountAmount || 0;
                              return (
                                <div
                                  key={rep.id}
                                  className="flex items-center justify-between gap-2 text-xs py-1"
                                >
                                  <div className="flex items-center gap-1.5 text-[#1F2430] dark:text-[#F1EEF5] min-w-0">
                                    <ArrowUpRight className="w-3.5 h-3.5 text-[#1FA971] dark:text-[#34D399] shrink-0" />
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <p className="truncate font-medium">
                                          {rep.amount > 0
                                            ? `${rep.note || (isEn ? 'Repayment' : 'পরিশোধ')} · ${getAccountLabel(rep.fromAccount, lang)}`
                                            : rep.note || (isEn ? 'Pure waiver' : 'সম্পূর্ণ ছাড়')}
                                        </p>
                                        {repDisc > 0 && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold tabular-nums">
                                            {isEn
                                              ? `Discount ${formatTaka(repDisc, { lang })}`
                                              : `ছাড় ${formatTaka(repDisc, { lang })}`}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[10px] text-[#7A8190] dark:text-slate-400 tabular-nums">
                                        {formatBengaliDate(rep.date, false, lang)}
                                        {repDisc > 0 && rep.amount > 0
                                          ? isEn
                                            ? ` · Paid ${formatTaka(rep.amount, { lang })} · Discount ${formatTaka(repDisc, { lang })}`
                                            : ` · পরিশোধ ${formatTaka(rep.amount, { lang })} · ছাড় ${formatTaka(repDisc, { lang })}`
                                          : ''}
                                        {rep.discountNote ? ` · ${rep.discountNote}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span className="font-bold text-[#1FA971] dark:text-[#34D399] tabular-nums">
                                      {rep.amount > 0
                                        ? `-${formatTaka(rep.amount, { lang })}`
                                        : formatTaka(0, { lang })}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => openRepayForm(summary, rep)}
                                      aria-label={isEn ? 'Edit repayment' : 'পরিশোধ সম্পাদনা'}
                                      className="p-1 text-[#7A8190] hover:text-[#E2136E] dark:hover:text-[#FF4D94] transition-colors"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteLoanRepayment(rep.id)}
                                      aria-label={isEn ? 'Delete repayment' : 'পরিশোধ মুছুন'}
                                      className="p-1 text-[#7A8190] hover:text-[#E8590C] dark:hover:text-[#FB923C] transition-colors"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ADD / EDIT LOAN FORM */}
        {view === 'loan_form' && (
          <form onSubmit={handleSubmitLoan} className="flex-1 overflow-y-auto space-y-3.5 pr-0.5">
            {!editingLoan && (
              <SmartTextBox<DebtSmartParseResult>
                lang={lang}
                placeholder={
                  isEn
                    ? 'e.g. Rahim theke 2000 loan nilam bank'
                    : 'যেমন: রহিম থেকে ২০০০ লোন নিলাম ব্যাংক'
                }
                onParse={async (raw) => {
                  const known = Array.from(
                    new Set([
                      ...(data.loans || []).map((l) => l.lenderName),
                      ...(data.friends || []).map((f) => f.name),
                    ])
                  );
                  const res = await smartParseDebt(raw, known);
                  return { values: res, usedAi: res.usedAi, aiError: res.aiError };
                }}
                onResult={(vals) => {
                  if (!loanSmartSnapshot) {
                    setLoanSmartSnapshot({
                      lenderName,
                      loanAmount,
                      loanDate,
                      loanDueDate,
                      loanNote,
                      isReceivedIntoAccount,
                      receivedAccount,
                    });
                  }
                  const parts: string[] = [];
                  if (vals.personName) {
                    setLenderName(vals.personName);
                    parts.push(vals.personName);
                  }
                  if (vals.amount && vals.amount > 0) {
                    setLoanAmount(String(vals.amount));
                    parts.push(formatTaka(vals.amount, { lang }));
                  }
                  if (vals.date) {
                    setLoanDate(vals.date);
                  }
                  if (vals.dueDate) {
                    setLoanDueDate(vals.dueDate);
                  }
                  if (vals.account) {
                    setIsReceivedIntoAccount(true);
                    setReceivedAccount(vals.account);
                    parts.push(getAccountLabel(vals.account, lang));
                  }
                  if (vals.note) {
                    setLoanNote(vals.note);
                  }
                  setLoanError('');
                  setLoanSmartHint(parts.join(' · '));
                }}
                canUndo={Boolean(loanSmartSnapshot)}
                onUndo={() => {
                  if (!loanSmartSnapshot) return;
                  setLenderName(loanSmartSnapshot.lenderName);
                  setLoanAmount(loanSmartSnapshot.loanAmount);
                  setLoanDate(loanSmartSnapshot.loanDate);
                  setLoanDueDate(loanSmartSnapshot.loanDueDate);
                  setLoanNote(loanSmartSnapshot.loanNote);
                  setIsReceivedIntoAccount(loanSmartSnapshot.isReceivedIntoAccount);
                  setReceivedAccount(loanSmartSnapshot.receivedAccount);
                  setLoanSmartSnapshot(null);
                  setLoanSmartHint('');
                }}
                statusLabel={loanSmartHint}
              />
            )}
            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                {isEn ? 'Lender Name' : 'পাওনাদার / ঋণদাতার নাম'}
              </label>
              <input
                type="text"
                autoFocus
                placeholder={isEn ? 'e.g. Rahim Bhai' : 'যেমন: রহিম ভাই'}
                value={lenderName}
                onChange={(e) => {
                  setLenderName(e.target.value);
                  setLoanError('');
                }}
                className="w-full min-h-[44px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                {isEn ? 'Loan Amount (৳)' : 'ঋণের পরিমাণ (৳)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder={isEn ? 'e.g. 5000' : 'যেমন: ৫০০০'}
                value={loanAmount}
                onChange={(e) => {
                  setLoanAmount(e.target.value);
                  setLoanError('');
                }}
                className="w-full min-h-[48px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xl font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
              />
            </div>

            {!editingLoan?.linkedExpenseId && (
              <div className="space-y-2.5 p-3.5 rounded-[16px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536]">
                <span className="block text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                  {isEn ? 'Did you receive this loan into an account?' : 'টাকা কি কোনো অ্যাকাউন্টে পেয়েছেন?'}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsReceivedIntoAccount(true)}
                    className={`min-h-[40px] px-2.5 rounded-[12px] text-xs font-semibold border transition-colors ${
                      isReceivedIntoAccount
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-sm'
                        : 'bg-white dark:bg-[#1C1923] text-[#1F2430] dark:text-[#F1EEF5] border-[#ECECF1] dark:border-[#2A2536]'
                    }`}
                  >
                    {isEn ? 'Yes — Loan Received' : 'হ্যাঁ — অ্যাকাউন্টে এসেছে'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsReceivedIntoAccount(false)}
                    className={`min-h-[40px] px-2.5 rounded-[12px] text-xs font-semibold border transition-colors ${
                      !isReceivedIntoAccount
                        ? 'bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-white border-transparent shadow-sm'
                        : 'bg-white dark:bg-[#1C1923] text-[#1F2430] dark:text-[#F1EEF5] border-[#ECECF1] dark:border-[#2A2536]'
                    }`}
                  >
                    {isEn ? 'No — Liability Only' : 'না — শুধু ঋণের হিসাব'}
                  </button>
                </div>

                {isReceivedIntoAccount && (
                  <>
                    <AccountSelector
                      value={receivedAccount}
                      onChange={(acc) => {
                        if (acc !== 'loan') setReceivedAccount(acc);
                      }}
                      balances={balances}
                      lang={lang}
                      includeLoan={false}
                      label={isEn ? 'Received Into Account' : 'কোন অ্যাকাউন্টে টাকা এসেছে'}
                    />
                    <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
                      {isEn
                        ? 'Increases the chosen account balance & total Loan (not counted as income).'
                        : 'নির্বাচিত অ্যাকাউন্ট ব্যালেন্স ও মোট ঋণ বাড়বে (আয় হিসেবে গণ্য হবে না)।'}
                    </p>
                  </>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Loan Date' : 'ঋণের তারিখ'}
                </label>
                <input
                  type="date"
                  value={loanDate}
                  onChange={(e) => setLoanDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Due Date (optional)' : 'পরিশোধের তারিখ (ঐচ্ছিক)'}
                </label>
                <input
                  type="date"
                  value={loanDueDate}
                  onChange={(e) => setLoanDueDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                {isEn ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
              </label>
              <input
                type="text"
                placeholder={isEn ? 'e.g. Medical emergency' : 'যেমন: জরুরি প্রয়োজন'}
                value={loanNote}
                onChange={(e) => setLoanNote(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
              />
            </div>

            {loanError && <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]">{loanError}</p>}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setView('list');
                  setEditingLoan(null);
                }}
                className="flex-1 min-h-[48px] wallet-btn-secondary text-sm"
              >
                {isEn ? 'Back' : 'পিছনে'}
              </button>
              <button
                type="submit"
                className="flex-[2] min-h-[48px] rounded-[14px] bg-[#7C5CFC] hover:bg-[#6A48F0] text-sm font-bold text-white shadow-sm transition-colors"
              >
                {editingLoan
                  ? isEn
                    ? 'Update Loan'
                    : 'আপডেট করুন'
                  : isEn
                    ? 'Save Loan'
                    : 'ঋণ সংরক্ষণ করুন'}
              </button>
            </div>
          </form>
        )}

        {/* REPAYMENT FORM */}
        {view === 'repay_form' && repayLoanSummary && (
          <form onSubmit={handleSubmitRepay} className="flex-1 overflow-y-auto space-y-3.5 pr-0.5">
            {!editingRepayment && (
              <SmartTextBox<{
                amount: number | null;
                date: string | null;
                account: CashAccountId | null;
                note: string;
              }>
                lang={lang}
                placeholder={
                  isEn
                    ? 'e.g. 500 bkash today'
                    : 'যেমন: ৫০০ বিকাশ আজ'
                }
                onParse={async (raw) => {
                  const p = parseAmountAndDate(raw);
                  return {
                    values: {
                      amount: p.amount,
                      date: p.date,
                      account: p.account,
                      note: fixNoteSpelling(p.remainder),
                    },
                    usedAi: false,
                  };
                }}
                onResult={(vals) => {
                  if (!repaySmartSnapshot) {
                    setRepaySmartSnapshot({
                      repayAmount,
                      repayAccount,
                      repayDate,
                      repayNote,
                    });
                  }
                  const parts: string[] = [];
                  if (vals.amount && vals.amount > 0) {
                    setRepayAmount(String(vals.amount));
                    parts.push(formatTaka(vals.amount, { lang }));
                  }
                  if (vals.date) setRepayDate(vals.date);
                  if (vals.account) {
                    setRepayAccount(vals.account);
                    parts.push(getAccountLabel(vals.account, lang));
                  }
                  if (vals.note) setRepayNote(vals.note);
                  setRepayError('');
                  setRepaySmartHint(parts.join(' · '));
                }}
                canUndo={Boolean(repaySmartSnapshot)}
                onUndo={() => {
                  if (!repaySmartSnapshot) return;
                  setRepayAmount(repaySmartSnapshot.repayAmount);
                  setRepayAccount(repaySmartSnapshot.repayAccount);
                  setRepayDate(repaySmartSnapshot.repayDate);
                  setRepayNote(repaySmartSnapshot.repayNote);
                  setRepaySmartSnapshot(null);
                  setRepaySmartHint('');
                }}
                statusLabel={repaySmartHint}
              />
            )}
            <div className="rounded-[16px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] p-3.5 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                  {repayLoanSummary.loan.lenderName}
                </p>
                <p className="text-xs text-[#7A8190] dark:text-slate-400">
                  {isEn ? 'Due loan balance' : 'বাকি ঋণের পরিমাণ'}
                </p>
              </div>
              <span className="text-base font-bold text-[#E8590C] dark:text-[#FB923C] tabular-nums">
                {formatTaka(maxRepayDue, { lang })}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Paid Amount (৳)' : 'পরিশোধ (৳)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  placeholder={isEn ? 'e.g. 500' : 'যেমন: ৫০০'}
                  value={repayAmount}
                  onChange={(e) => {
                    setRepayAmount(e.target.value);
                    setRepayError('');
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xl font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                  {isEn ? 'Discount / ছাড় (৳)' : 'ছাড় / Discount (৳)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={repayDiscount}
                  onChange={(e) => {
                    setRepayDiscount(e.target.value);
                    setRepayError('');
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-[14px] bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/30 text-xl font-bold text-emerald-800 dark:text-emerald-300 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="space-y-2 p-3 rounded-[14px] bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (repayDiscNegative || repayDiscAmt > maxRepayDue + 0.001) {
                      setRepayError(
                        isEn
                          ? `Discount cannot exceed remaining due ${formatTaka(maxRepayDue, { lang })}`
                          : `ছাড় বাকি ${formatTaka(maxRepayDue, { lang })}-এর বেশি হতে পারবে না`
                      );
                      return;
                    }
                    setRepayAmount(String(Math.max(0, round2(maxRepayDue - repayDiscAmt))));
                    setRepayError('');
                  }}
                  className="px-3 min-h-[38px] rounded-xl bg-emerald-100 dark:bg-emerald-900/40 hover:bg-emerald-200 dark:hover:bg-emerald-900/60 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap"
                >
                  {isEn ? 'Full settle with discount' : 'ছাড় সহ ফুল সেটেল'}
                </button>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {isEn
                    ? `Rem ${formatTaka(repayRemainingAfter, { lang })}`
                    : `বাকি থাকবে ${formatTaka(repayRemainingAfter, { lang })}`}
                </span>
              </div>
              <input
                type="text"
                placeholder={
                  isEn ? 'Discount reason / note (optional)' : 'ছাড়ের কারণ / নোট (ঐচ্ছিক)'
                }
                value={repayDiscountNote}
                onChange={(e) => setRepayDiscountNote(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#121018] border border-emerald-500/25 text-xs text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {!repayExceedsDue && (repayCashAmt > 0 || repayDiscAmt > 0) && (
                <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums">
                  {isEn
                    ? `Due ${formatTaka(maxRepayDue, { lang })} → Paying ${formatTaka(repayCashAmt, { lang })} + Discount ${formatTaka(repayDiscAmt, { lang })} = Cleared ${formatTaka(repayClearedTotal, { lang })}`
                    : `বাকি ${formatTaka(maxRepayDue, { lang })} → পরিশোধ ${formatTaka(repayCashAmt, { lang })} + ছাড় ${formatTaka(repayDiscAmt, { lang })} = সমন্বয় ${formatTaka(repayClearedTotal, { lang })}`}
                </p>
              )}
            </div>

            {repayCashAmt > 0 ? (
              <>
                <AccountSelector<CashOrReserveAccountId>
                  value={repayAccount}
                  onChange={(acc) => {
                    if (acc !== 'loan') setRepayAccount(acc as CashOrReserveAccountId);
                  }}
                  balances={balances}
                  lang={lang}
                  includeLoan={false}
                  includeReserve={allowPayingFromReserve || repayAccount === 'reserve'}
                  label={isEn ? 'Pay From Account' : 'কোন অ্যাকাউন্ট থেকে পরিশোধ করবেন'}
                />

                {repayExceedsBalance && (
                  <div className="rounded-[14px] bg-[#F5A524]/15 border border-[#F5A524]/30 px-3 py-2 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-[#F5A524] shrink-0 mt-0.5" />
                    <span>
                      {isEn
                        ? `Warning: ${getAccountLabel(repayAccount, lang)} only has ${formatTaka(availableForRepay, { lang })}.`
                        : `সতর্কতা: ${getAccountLabel(repayAccount, lang)} অ্যাকাউন্টে আছে ${formatTaka(availableForRepay, { lang })}।`}
                    </span>
                  </div>
                )}

                <p className="text-xs rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] px-3 py-2.5 text-[#7A8190] dark:text-slate-300">
                  {isEn
                    ? 'Only the paid cash leaves your account and counts under “Loan Repayment”. Discount does not reduce any account balance.'
                    : 'শুধুমাত্র নগদ পরিশোধ অ্যাকাউন্ট থেকে কমবে ও “ঋণ পরিশোধ” হিসেবে যুক্ত হবে। ছাড় কোনো অ্যাকাউন্ট ব্যালেন্স কমাবে না।'}
                </p>
              </>
            ) : (
              repayDiscAmt > 0 && (
                <p className="text-xs rounded-[14px] bg-emerald-500/10 border border-emerald-500/25 px-3 py-2.5 text-emerald-800 dark:text-emerald-300 font-medium">
                  {isEn
                    ? 'Pure waiver: ৳0 leaves your accounts and no expense entry will be created.'
                    : 'সম্পূর্ণ ছাড় (নগদ ৳০): কোনো অ্যাকাউন্ট থেকে টাকা কাটবে না এবং খরচের এন্ট্রি তৈরি হবে না।'}
                </p>
              )
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Date' : 'তারিখ'}
                </label>
                <input
                  type="date"
                  value={repayDate}
                  onChange={(e) => setRepayDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#7A8190] dark:text-slate-400 mb-1">
                  {isEn ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
                </label>
                <input
                  type="text"
                  placeholder={isEn ? 'e.g. Partial' : 'যেমন: আংশিক কিস্তি'}
                  value={repayNote}
                  onChange={(e) => setRepayNote(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                />
              </div>
            </div>

            {repayError && <p className="text-xs font-medium text-[#E8590C] dark:text-[#FB923C]">{repayError}</p>}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setView('list');
                  setEditingRepayment(null);
                }}
                className="flex-1 min-h-[48px] wallet-btn-secondary text-sm"
              >
                {isEn ? 'Back' : 'পিছনে'}
              </button>
              <button
                type="submit"
                className="flex-[2] min-h-[48px] rounded-[14px] bg-[#1FA971] hover:bg-[#18905F] text-sm font-bold text-white shadow-sm transition-colors"
              >
                {editingRepayment
                  ? isEn
                    ? 'Update Repayment'
                    : 'আপডেট করুন'
                  : isEn
                    ? 'Confirm Repayment'
                    : 'পরিশোধ নিশ্চিত করুন'}
              </button>
            </div>
          </form>
        )}
      </div>

      {pendingDeleteLoanId && (() => {
        const targetSummary = loanStats.summaries.find(
          (s) => s.loan.id === pendingDeleteLoanId
        );
        const targetLoan =
          targetSummary?.loan || (data.loans || []).find((l) => l.id === pendingDeleteLoanId);
        if (!targetLoan) return null;
        const repIds = new Set(
          (data.loanRepayments || [])
            .filter((r) => r.loanId === targetLoan.id)
            .map((r) => r.id)
        );
        const repCount = repIds.size;
        const expCount = data.expenses.filter(
          (e) =>
            e.id === targetLoan.linkedExpenseId ||
            e.linkedLoanId === targetLoan.id ||
            Boolean(e.linkedLoanRepaymentId && repIds.has(e.linkedLoanRepaymentId))
        ).length;
        const bnParts: string[] = ['১টি ঋণের হিসাব'];
        const enParts: string[] = ['1 loan'];
        if (repCount > 0) {
          bnParts.push(`${formatDigits(repCount, lang)}টি পরিশোধ`);
          enParts.push(`${repCount} repayment${repCount > 1 ? 's' : ''}`);
        }
        if (expCount > 0) {
          bnParts.push(`${formatDigits(expCount, lang)}টি যুক্ত খরচ`);
          enParts.push(`${expCount} linked expense${expCount > 1 ? 's' : ''}`);
        }
        const joinBn = (arr: string[]) =>
          arr.length <= 1 ? arr[0] : `${arr.slice(0, -1).join(', ')} ও ${arr[arr.length - 1]}`;
        const joinEn = (arr: string[]) =>
          arr.length <= 1 ? arr[0] : `${arr.slice(0, -1).join(', ')} and ${arr[arr.length - 1]}`;

        return (
          <div
            onClick={() => setPendingDeleteLoanId(null)}
            className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-red-500/15 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F1EEF5]">
                    {isEn
                      ? `Delete loan from ${targetLoan.lenderName}?`
                      : `${targetLoan.lenderName}-এর ঋণ মুছবেন?`}
                  </h3>
                  <p className="text-xs text-[#7A8190] dark:text-slate-400 leading-relaxed">
                    {isEn
                      ? `Deleting this will move ${joinEn(enParts)} to Trash. Everything can be restored from Trash for 30 days.`
                      : `এটি মুছলে ${joinBn(bnParts)} ট্র্যাশে যাবে। সবকিছু ট্র্যাশ থেকে ৩০ দিন পর্যন্ত ফেরত আনা যাবে।`}
                  </p>
                </div>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingDeleteLoanId(null)}
                  className="flex-1 min-h-[44px] wallet-btn-secondary text-xs"
                >
                  {isEn ? 'Cancel' : 'বাতিল'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteLoan(targetLoan.id);
                    setPendingDeleteLoanId(null);
                  }}
                  className="flex-1 min-h-[44px] rounded-[14px] bg-red-600 hover:bg-red-700 text-xs font-bold text-white"
                >
                  {isEn ? 'Move to Trash' : 'ট্র্যাশে নিন'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
