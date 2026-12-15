import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  DebtTransaction,
  EstimatedExpenseItem,
  ExpenseEntry,
  HisabData,
  IncomeEntry,
} from '../types';
import { getDebtTxExpensePortion, normalizeCategoryId, roundMoney } from './bengali';
import { getCreditCancelledAmount } from './creditRecords';

export type EstimatedCompletionMode = 'created' | 'linked';

export function getEstimatedLinkedExpenseIds(item: EstimatedExpenseItem): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(item.linkedEstimatedIds)) {
    for (const id of item.linkedEstimatedIds) {
      if (typeof id === 'string' && id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  if (item.linkedExpenseId && !seen.has(item.linkedExpenseId)) {
    seen.add(item.linkedExpenseId);
    out.push(item.linkedExpenseId);
  }
  return out;
}

export function getEstimatedLinkedDebtIds(item: EstimatedExpenseItem): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(item.linkedDebtTxIds)) {
    for (const id of item.linkedDebtTxIds) {
      if (typeof id === 'string' && id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

/**
 * Determine completion mode of an EstimatedExpenseItem.
 * Legacy completed items without `completionMode` (and without `linkedFromExisting` / multi-links / debt links)
 * are treated as `'created'` (Record new expense mode).
 */
export function getEstimatedCompletionMode(
  item: Pick<
    EstimatedExpenseItem,
    'completionMode' | 'linkedFromExisting' | 'linkedEstimatedIds' | 'linkedDebtTxIds'
  >
): EstimatedCompletionMode {
  if (item.completionMode === 'linked' || item.completionMode === 'created') {
    return item.completionMode;
  }
  if (
    item.linkedFromExisting ||
    (Array.isArray(item.linkedEstimatedIds) && item.linkedEstimatedIds.length > 1) ||
    (Array.isArray(item.linkedDebtTxIds) && item.linkedDebtTxIds.length > 0)
  ) {
    return 'linked';
  }
  return 'created';
}

export function isEstimatedLinkedFromExisting(
  item: Pick<
    EstimatedExpenseItem,
    'completionMode' | 'linkedFromExisting' | 'linkedEstimatedIds' | 'linkedDebtTxIds'
  >
): boolean {
  return getEstimatedCompletionMode(item) === 'linked';
}

export function isExpenseEligibleForEstimatedLink(
  exp: ExpenseEntry,
  targetEstimatedId?: string
): boolean {
  if (!exp) return false;
  if (exp.linkedEstimatedId && exp.linkedEstimatedId !== targetEstimatedId) return false;
  if (exp.linkedUpcomingId) return false;
  if (exp.account === 'loan' || (exp.account as string) === 'credit') return false;
  // Never allow settlement-created repayment ExpenseEntries or debt/loan repayment entries
  // so repayments cannot double-count alongside linked loan/credit records.
  if (
    exp.linkedDebtTxId ||
    exp.linkedDebtSettlementId ||
    exp.linkedLoanId ||
    exp.linkedLoanRepaymentId ||
    exp.isBazarWriteoff ||
    exp.isErrandWriteoff ||
    exp.isStoreCreditPayment
  ) {
    return false;
  }
  const normCat = normalizeCategoryId(exp.category);
  if (
    normCat === 'debt_repayment' ||
    normCat === 'loan_repayment' ||
    exp.subCategory === 'debt_repayment' ||
    exp.subCategory === 'loan_repayment'
  ) {
    return false;
  }
  return true;
}

export function isDebtTxEligibleForEstimatedLink(
  tx: DebtTransaction,
  existingExpenseIds: Set<string>,
  estimatedItems: EstimatedExpenseItem[],
  targetEstimatedId?: string
): boolean {
  if (!tx || !tx.isLoanExpense) return false;
  if (getCreditCancelledAmount(tx) > 0 || (tx.cancelledAmount ?? 0) > 0) return false;
  // Skip debt records created by a Split payment that already has its own ExpenseEntry
  if (tx.isSplitExpenseDebt) return false;
  if (tx.linkedSplitExpenseId && existingExpenseIds.has(tx.linkedSplitExpenseId)) return false;
  if (tx.linkedExpenseId && existingExpenseIds.has(tx.linkedExpenseId)) return false;
  if (getDebtTxExpensePortion(tx) <= 0) return false;
  if (tx.linkedEstimatedId && tx.linkedEstimatedId !== targetEstimatedId) return false;
  if (
    estimatedItems.some(
      (est) =>
        est.id !== targetEstimatedId &&
        est.completed &&
        est.linkedDebtTxIds?.includes(tx.id)
    )
  ) {
    return false;
  }
  return true;
}

export function resetEstimatedToPending(item: EstimatedExpenseItem): EstimatedExpenseItem {
  return {
    ...item,
    completed: false,
    actualAmount: undefined,
    paidDate: undefined,
    paidAccount: undefined,
    linkedExpenseId: undefined,
    linkedEstimatedIds: undefined,
    linkedDebtTxIds: undefined,
    linkedFromExisting: undefined,
    completionMode: undefined,
  };
}

export function recomputeEstimatedFromExpenses(
  item: EstimatedExpenseItem,
  expenses: ExpenseEntry[],
  debtTransactions: DebtTransaction[] = []
): EstimatedExpenseItem {
  const knownExpIds = new Set(getEstimatedLinkedExpenseIds(item));
  const knownDebtIds = new Set(getEstimatedLinkedDebtIds(item));
  const existingExpenseIds = new Set(expenses.map((e) => e.id));

  const matchedExpenses = expenses
    .filter(
      (e) =>
        isExpenseEligibleForEstimatedLink(e, item.id) &&
        (e.linkedEstimatedId === item.id || (!e.linkedEstimatedId && knownExpIds.has(e.id)))
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

  const matchedDebts = debtTransactions
    .filter(
      (t) =>
        t.isLoanExpense &&
        !t.isSplitExpenseDebt &&
        !(t.linkedSplitExpenseId && existingExpenseIds.has(t.linkedSplitExpenseId)) &&
        !(t.linkedExpenseId && existingExpenseIds.has(t.linkedExpenseId)) &&
        getCreditCancelledAmount(t) <= 0 &&
        !(t.cancelledAmount && t.cancelledAmount > 0) &&
        getDebtTxExpensePortion(t) > 0 &&
        (t.linkedEstimatedId === item.id || (!t.linkedEstimatedId && knownDebtIds.has(t.id)))
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

  if (matchedExpenses.length === 0 && matchedDebts.length === 0) {
    return resetEstimatedToPending(item);
  }

  const totalAmount = roundMoney(
    matchedExpenses.reduce((sum, e) => sum + e.amount, 0) +
      matchedDebts.reduce((sum, t) => sum + getDebtTxExpensePortion(t), 0)
  );
  const allDates = [
    ...matchedExpenses.map((e) => e.date),
    ...matchedDebts.map((t) => t.date),
  ].sort();
  const latestDate = allDates[allDates.length - 1] || item.paidDate;

  let paidAccount: CashOrReserveAccountId | undefined;
  if (matchedExpenses.length > 0) {
    const firstAccRaw = matchedExpenses[0].account;
    paidAccount = firstAccRaw && firstAccRaw !== 'loan' ? (firstAccRaw as CashOrReserveAccountId) : (item.paidAccount as CashOrReserveAccountId) || 'cash';
  }

  const expIds = matchedExpenses.map((e) => e.id);
  const debtIds = matchedDebts.map((t) => t.id);
  const existingMode =
    isEstimatedLinkedFromExisting(item) || expIds.length > 1 || debtIds.length > 0;

  return {
    ...item,
    completed: true,
    actualAmount: totalAmount,
    paidDate: latestDate,
    paidAccount,
    linkedExpenseId: expIds[0],
    linkedEstimatedIds: existingMode && expIds.length > 0 ? expIds : item.linkedEstimatedIds,
    linkedDebtTxIds: debtIds.length > 0 ? debtIds : undefined,
    linkedFromExisting: existingMode ? true : item.linkedFromExisting,
    completionMode: existingMode
      ? 'linked'
      : item.completionMode === 'created'
        ? 'created'
        : undefined,
  };
}

/**
 * Dev-only safety assertion for untick/delete of `'linked'` estimated items:
 * verifies neither expense/debt count nor any account balance changed.
 */
export function assertLinkedModeUnchangedInDev(
  action: 'untick' | 'delete',
  beforeState: HisabData,
  afterState: HisabData,
  computeBalances: (data: HisabData) => Record<AccountId, number>
): void {
  if (!import.meta.env.DEV) return;
  const beforeExpCount = beforeState.expenses.length;
  const afterExpCount = afterState.expenses.length;
  const beforeDebtCount = beforeState.debtTransactions.length;
  const afterDebtCount = afterState.debtTransactions.length;
  const beforeBal = computeBalances(beforeState);
  const afterBal = computeBalances(afterState);
  const balancesDiffer = (['bkash', 'bank', 'cash', 'loan'] as const).some(
    (acc) => Math.abs((beforeBal[acc] || 0) - (afterBal[acc] || 0)) > 0.001
  );
  if (
    beforeExpCount !== afterExpCount ||
    beforeDebtCount !== afterDebtCount ||
    balancesDiffer
  ) {
    console.error(
      `[SAFETY] Estimated item ${action} in 'linked' mode unexpectedly altered expenses, debt transactions, or balances!`,
      {
        beforeExpenseCount: beforeExpCount,
        afterExpenseCount: afterExpCount,
        beforeDebtCount,
        afterDebtCount,
        beforeBalances: beforeBal,
        afterBalances: afterBal,
      }
    );
  }
}

export function getIncomeSystemLinkInfo(
  inc: IncomeEntry,
  data: Pick<HisabData, 'bazarHistory' | 'errands' | 'debtTransactions'>
): {
  linked: boolean;
  reasonBn: string;
  reasonEn: string;
} {
  if (
    inc.linkedBazarTripId ||
    (data.bazarHistory || []).some((t) => t.linkedIncomeId === inc.id)
  ) {
    return {
      linked: true,
      reasonBn: 'এই আয়টি বাজারের হিসাবের সাথে যুক্ত — বাজার ট্যাব থেকে পরিবর্তন করুন।',
      reasonEn: 'Linked to a Bazar trip — edit or reopen the trip in Bazar.',
    };
  }
  if (
    inc.linkedErrandId ||
    (data.errands || []).some((e) => e.linkedIncomeId === inc.id)
  ) {
    return {
      linked: true,
      reasonBn: 'এই আয়টি কাজের হিসাবের সাথে যুক্ত — কাজ ট্যাব থেকে পরিবর্তন করুন।',
      reasonEn: 'Linked to an Errand — edit or reopen it in Errands.',
    };
  }
  if (
    inc.linkedDebtTxId ||
    (data.debtTransactions || []).some((d) => d.linkedIncomeId === inc.id)
  ) {
    return {
      linked: true,
      reasonBn: 'এই আয়টি দেনা-পাওনার সাথে যুক্ত — দেনা-পাওনা ট্যাব থেকে পরিবর্তন করুন।',
      reasonEn: 'Linked to a Debt repayment — edit it in Debts.',
    };
  }
  return { linked: false, reasonBn: '', reasonEn: '' };
}
