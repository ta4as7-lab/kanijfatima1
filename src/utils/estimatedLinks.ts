import {
  AccountId,
  CashOrReserveAccountId,
  DebtTransaction,
  EstimatedExpenseItem,
  ExpenseEntry,
  HisabData,
  IncomeEntry,
  UpcomingItem,
} from '../types';
import {
  getDebtTxExpensePortion,
  isCashOrReserveAccount,
  normalizeCategoryId,
  roundMoney,
} from './bengali';
import {
  getCreditCancelledAmount,
  getCreditExpensePendingInfo,
} from './creditRecords';

export type EstimatedCompletionMode = 'created' | 'linked';
export type UpcomingCompletionMode = 'created' | 'linked';
export type LinkTargetKind = 'estimated' | 'upcoming';

export type LinkableExpenseKind =
  | 'normal'
  | 'loan_repayment'
  | 'store_credit_repayment'
  | 'debt_repayment';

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

export function getUpcomingLinkedExpenseIds(item: UpcomingItem): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(item.linkedExpenseIds)) {
    for (const id of item.linkedExpenseIds) {
      if (typeof id === 'string' && id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  if (item.convertedExpenseId && !seen.has(item.convertedExpenseId)) {
    seen.add(item.convertedExpenseId);
    out.push(item.convertedExpenseId);
  }
  return out;
}

export function getUpcomingLinkedDebtIds(item: UpcomingItem): string[] {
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
 * Determine completion mode of an UpcomingItem (Fixed Bill).
 * Legacy completed items without `completionMode` (and without multi-links / debt links)
 * are treated as `'created'`.
 */
export function getUpcomingCompletionMode(
  item: Pick<UpcomingItem, 'completionMode' | 'linkedExpenseIds' | 'linkedDebtTxIds'>
): UpcomingCompletionMode {
  if (item.completionMode === 'linked' || item.completionMode === 'created') {
    return item.completionMode;
  }
  if (
    (Array.isArray(item.linkedExpenseIds) && item.linkedExpenseIds.length > 1) ||
    (Array.isArray(item.linkedDebtTxIds) && item.linkedDebtTxIds.length > 0)
  ) {
    return 'linked';
  }
  return 'created';
}

export function isUpcomingLinkedFromExisting(
  item: Pick<UpcomingItem, 'completionMode' | 'linkedExpenseIds' | 'linkedDebtTxIds'>
): boolean {
  return getUpcomingCompletionMode(item) === 'linked';
}

export function classifyExpenseForLink(
  exp: ExpenseEntry,
  debtTxMap?: Map<string, DebtTransaction>
): LinkableExpenseKind {
  const metaIsStoreCredit =
    exp.noteMeta?.kind === 'loan_settlement' && Boolean(exp.noteMeta.isStoreCredit);
  const parentTx = exp.linkedDebtTxId ? debtTxMap?.get(exp.linkedDebtTxId) : undefined;
  if (parentTx?.isLoanExpense) {
    const isStore =
      Boolean(exp.isStoreCreditPayment) ||
      metaIsStoreCredit ||
      parentTx.creditKind === 'store_credit';
    return isStore ? 'store_credit_repayment' : 'loan_repayment';
  }
  if (
    parentTx?.type === 'repayment_paid' ||
    exp.subCategory === 'debt_repayment' ||
    exp.noteMeta?.kind === 'debt_repayment' ||
    normalizeCategoryId(exp.category) === 'debt_repayment'
  ) {
    return 'debt_repayment';
  }
  if (exp.linkedDebtSettlementId || exp.noteMeta?.kind === 'loan_settlement') {
    return exp.isStoreCreditPayment || metaIsStoreCredit
      ? 'store_credit_repayment'
      : 'loan_repayment';
  }
  if (
    exp.linkedLoanRepaymentId ||
    exp.linkedLoanId ||
    exp.subCategory === 'loan_repayment' ||
    normalizeCategoryId(exp.category) === 'loan_repayment'
  ) {
    return 'loan_repayment';
  }
  return 'normal';
}

export function isExpenseBaseEligibleForAnyLink(exp: ExpenseEntry): boolean {
  if (!exp) return false;
  if (exp.account === 'loan' || (exp.account as string) === 'credit') return false;
  if (exp.isBazarWriteoff || exp.isErrandWriteoff) return false;
  return true;
}

export function isDebtTxLinkedAsWholeRecord(
  txId: string,
  debtTxMap: Map<string, DebtTransaction>,
  estimatedItems: EstimatedExpenseItem[],
  upcomingItems: UpcomingItem[],
  excludeTarget?: { kind: LinkTargetKind; id: string }
): boolean {
  const tx = debtTxMap.get(txId);
  if (tx) {
    if (
      tx.linkedEstimatedId &&
      !(excludeTarget?.kind === 'estimated' && tx.linkedEstimatedId === excludeTarget.id)
    ) {
      return true;
    }
    if (
      tx.linkedUpcomingId &&
      !(excludeTarget?.kind === 'upcoming' && tx.linkedUpcomingId === excludeTarget.id)
    ) {
      return true;
    }
  }
  if (
    estimatedItems.some(
      (est) =>
        est.completed &&
        !(excludeTarget?.kind === 'estimated' && est.id === excludeTarget.id) &&
        est.linkedDebtTxIds?.includes(txId)
    )
  ) {
    return true;
  }
  if (
    upcomingItems.some(
      (up) =>
        up.completed &&
        !(excludeTarget?.kind === 'upcoming' && up.id === excludeTarget.id) &&
        up.linkedDebtTxIds?.includes(txId)
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Finds the parent loan/credit DebtTransaction (with isLoanExpense) for a settlement ExpenseEntry, if any.
 */
export function findParentCreditTxForExpense(
  exp: ExpenseEntry,
  debtTransactions: DebtTransaction[],
  debtTxMap?: Map<string, DebtTransaction>
): DebtTransaction | undefined {
  if (exp.linkedDebtTxId) {
    const direct = debtTxMap
      ? debtTxMap.get(exp.linkedDebtTxId)
      : debtTransactions.find((t) => t.id === exp.linkedDebtTxId);
    if (direct?.isLoanExpense) return direct;
  }
  if (exp.linkedDebtSettlementId) {
    return debtTransactions.find(
      (t) =>
        t.isLoanExpense &&
        (t.settlements || []).some(
          (s) => s.id === exp.linkedDebtSettlementId || s.linkedExpenseId === exp.id
        )
    );
  }
  return undefined;
}

export function isExpenseLockedByLinkedRecord(
  exp: ExpenseEntry,
  debtTransactions: DebtTransaction[],
  estimatedItems: EstimatedExpenseItem[],
  upcomingItems: UpcomingItem[],
  selectedDebtTxIdsSet?: Set<string>,
  debtTxMap?: Map<string, DebtTransaction>,
  excludeTarget?: { kind: LinkTargetKind; id: string }
): boolean {
  const parentTx = findParentCreditTxForExpense(exp, debtTransactions, debtTxMap);
  if (!parentTx) return false;
  if (selectedDebtTxIdsSet?.has(parentTx.id)) return true;
  const map = debtTxMap || new Map(debtTransactions.map((t) => [t.id, t]));
  return isDebtTxLinkedAsWholeRecord(
    parentTx.id,
    map,
    estimatedItems,
    upcomingItems,
    excludeTarget
  );
}

export function getSettlementExpensesForDebtTx(
  tx: DebtTransaction,
  expenses: ExpenseEntry[]
): ExpenseEntry[] {
  const settlementExpIds = new Set(
    (tx.settlements || [])
      .map((s) => s.linkedExpenseId)
      .filter((v): v is string => Boolean(v))
  );
  const settlementIds = new Set((tx.settlements || []).map((s) => s.id));
  return expenses.filter(
    (exp) =>
      isExpenseBaseEligibleForAnyLink(exp) &&
      (exp.linkedDebtTxId === tx.id ||
        settlementExpIds.has(exp.id) ||
        Boolean(exp.linkedDebtSettlementId && settlementIds.has(exp.linkedDebtSettlementId)))
  );
}

export function doesDebtTxHaveLinkedRepaymentExpense(
  tx: DebtTransaction,
  expenses: ExpenseEntry[],
  estimatedItems: EstimatedExpenseItem[],
  upcomingItems: UpcomingItem[],
  selectedExpenseIdsSet?: Set<string>
): boolean {
  const settlementExps = getSettlementExpensesForDebtTx(tx, expenses);
  if (settlementExps.length === 0) return false;

  const linkedExpIdsElsewhere = new Set<string>();
  for (const est of estimatedItems) {
    if (!est.completed) continue;
    for (const id of getEstimatedLinkedExpenseIds(est)) linkedExpIdsElsewhere.add(id);
  }
  for (const up of upcomingItems) {
    if (!up.completed) continue;
    for (const id of getUpcomingLinkedExpenseIds(up)) linkedExpIdsElsewhere.add(id);
  }

  return settlementExps.some(
    (exp) =>
      Boolean(selectedExpenseIdsSet?.has(exp.id)) ||
      Boolean(exp.linkedEstimatedId) ||
      Boolean(exp.linkedUpcomingId) ||
      linkedExpIdsElsewhere.has(exp.id)
  );
}

export function isExpenseEligibleForLink(
  exp: ExpenseEntry,
  targetKind: LinkTargetKind,
  targetId?: string,
  context?: {
    debtTransactions?: DebtTransaction[];
    estimatedItems?: EstimatedExpenseItem[];
    upcomingItems?: UpcomingItem[];
    selectedDebtTxIds?: Set<string>;
  }
): boolean {
  if (!isExpenseBaseEligibleForAnyLink(exp)) return false;

  if (targetKind === 'estimated') {
    if (exp.linkedEstimatedId && exp.linkedEstimatedId !== targetId) return false;
    if (exp.linkedUpcomingId) return false;
    if (
      context?.estimatedItems?.some(
        (est) =>
          est.completed &&
          est.id !== targetId &&
          getEstimatedLinkedExpenseIds(est).includes(exp.id)
      )
    ) {
      return false;
    }
    if (
      context?.upcomingItems?.some(
        (up) => up.completed && getUpcomingLinkedExpenseIds(up).includes(exp.id)
      )
    ) {
      return false;
    }
  } else {
    if (exp.linkedUpcomingId && exp.linkedUpcomingId !== targetId) return false;
    if (exp.linkedEstimatedId) return false;
    if (
      context?.upcomingItems?.some(
        (up) =>
          up.completed &&
          up.id !== targetId &&
          getUpcomingLinkedExpenseIds(up).includes(exp.id)
      )
    ) {
      return false;
    }
    if (
      context?.estimatedItems?.some(
        (est) => est.completed && getEstimatedLinkedExpenseIds(est).includes(exp.id)
      )
    ) {
      return false;
    }
  }

  if (context?.debtTransactions) {
    const exclude = targetId ? { kind: targetKind, id: targetId } : undefined;
    if (
      isExpenseLockedByLinkedRecord(
        exp,
        context.debtTransactions,
        context.estimatedItems || [],
        context.upcomingItems || [],
        context.selectedDebtTxIds,
        undefined,
        exclude
      )
    ) {
      return false;
    }
  }

  return true;
}

export function isExpenseEligibleForEstimatedLink(
  exp: ExpenseEntry,
  targetEstimatedId?: string,
  context?: {
    debtTransactions?: DebtTransaction[];
    estimatedItems?: EstimatedExpenseItem[];
    upcomingItems?: UpcomingItem[];
    selectedDebtTxIds?: Set<string>;
  }
): boolean {
  return isExpenseEligibleForLink(exp, 'estimated', targetEstimatedId, context);
}

export function isExpenseEligibleForUpcomingLink(
  exp: ExpenseEntry,
  targetUpcomingId?: string,
  context?: {
    debtTransactions?: DebtTransaction[];
    estimatedItems?: EstimatedExpenseItem[];
    upcomingItems?: UpcomingItem[];
    selectedDebtTxIds?: Set<string>;
  }
): boolean {
  return isExpenseEligibleForLink(exp, 'upcoming', targetUpcomingId, context);
}

export function isDebtTxBaseEligibleForLink(
  tx: DebtTransaction,
  existingExpenseIds: Set<string>
): boolean {
  if (!tx || !tx.isLoanExpense) return false;
  if (getCreditCancelledAmount(tx) > 0 || (tx.cancelledAmount ?? 0) > 0) return false;
  if (tx.isSplitExpenseDebt) return false;
  if (tx.linkedSplitExpenseId && existingExpenseIds.has(tx.linkedSplitExpenseId)) return false;
  if (tx.linkedExpenseId && existingExpenseIds.has(tx.linkedExpenseId)) return false;
  if (getDebtTxExpensePortion(tx) <= 0) return false;
  if (getCreditExpensePendingInfo(tx).remainingExpensePortion <= 0) return false;
  return true;
}

export function isDebtTxEligibleForLink(
  tx: DebtTransaction,
  existingExpenseIds: Set<string>,
  targetKind: LinkTargetKind,
  estimatedItems: EstimatedExpenseItem[],
  upcomingItems: UpcomingItem[],
  targetId?: string,
  allExpenses?: ExpenseEntry[],
  selectedExpenseIds?: Set<string>
): boolean {
  if (!isDebtTxBaseEligibleForLink(tx, existingExpenseIds)) return false;

  if (targetKind === 'estimated') {
    if (tx.linkedEstimatedId && tx.linkedEstimatedId !== targetId) return false;
    if (tx.linkedUpcomingId) return false;
    if (
      estimatedItems.some(
        (est) => est.id !== targetId && est.completed && est.linkedDebtTxIds?.includes(tx.id)
      )
    ) {
      return false;
    }
    if (upcomingItems.some((up) => up.completed && up.linkedDebtTxIds?.includes(tx.id))) {
      return false;
    }
  } else {
    if (tx.linkedUpcomingId && tx.linkedUpcomingId !== targetId) return false;
    if (tx.linkedEstimatedId) return false;
    if (
      upcomingItems.some(
        (up) => up.id !== targetId && up.completed && up.linkedDebtTxIds?.includes(tx.id)
      )
    ) {
      return false;
    }
    if (estimatedItems.some((est) => est.completed && est.linkedDebtTxIds?.includes(tx.id))) {
      return false;
    }
  }

  if (allExpenses) {
    if (
      doesDebtTxHaveLinkedRepaymentExpense(
        tx,
        allExpenses,
        estimatedItems,
        upcomingItems,
        selectedExpenseIds
      )
    ) {
      return false;
    }
  }

  return true;
}

export function isDebtTxEligibleForEstimatedLink(
  tx: DebtTransaction,
  existingExpenseIds: Set<string>,
  estimatedItems: EstimatedExpenseItem[],
  targetEstimatedId?: string,
  upcomingItems: UpcomingItem[] = [],
  allExpenses?: ExpenseEntry[],
  selectedExpenseIds?: Set<string>
): boolean {
  return isDebtTxEligibleForLink(
    tx,
    existingExpenseIds,
    'estimated',
    estimatedItems,
    upcomingItems,
    targetEstimatedId,
    allExpenses,
    selectedExpenseIds
  );
}

export function isDebtTxEligibleForUpcomingLink(
  tx: DebtTransaction,
  existingExpenseIds: Set<string>,
  upcomingItems: UpcomingItem[],
  estimatedItems: EstimatedExpenseItem[] = [],
  targetUpcomingId?: string,
  allExpenses?: ExpenseEntry[],
  selectedExpenseIds?: Set<string>
): boolean {
  return isDebtTxEligibleForLink(
    tx,
    existingExpenseIds,
    'upcoming',
    estimatedItems,
    upcomingItems,
    targetUpcomingId,
    allExpenses,
    selectedExpenseIds
  );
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

export function resetUpcomingToPending(
  item: UpcomingItem,
  clearNextRecurring = false
): UpcomingItem {
  return {
    ...item,
    completed: false,
    paidDate: undefined,
    paidAmount: undefined,
    paidAccount: undefined,
    ...(clearNextRecurring ? { nextRecurringItemId: undefined } : {}),
    convertedExpenseId: undefined,
    convertedDebtTxId: undefined,
    linkedExpenseIds: undefined,
    linkedDebtTxIds: undefined,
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
        isExpenseBaseEligibleForAnyLink(e) &&
        !e.linkedUpcomingId &&
        (!e.linkedEstimatedId || e.linkedEstimatedId === item.id) &&
        (e.linkedEstimatedId === item.id || (!e.linkedEstimatedId && knownExpIds.has(e.id)))
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

  const matchedDebts = debtTransactions
    .filter(
      (t) =>
        t.isLoanExpense &&
        !t.isSplitExpenseDebt &&
        !t.linkedUpcomingId &&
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
    paidAccount = isCashOrReserveAccount(firstAccRaw)
      ? firstAccRaw
      : (item.paidAccount as CashOrReserveAccountId) || 'cash';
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

export function pickLargestExpenseAccount(
  expenses: ExpenseEntry[],
  fallbackAccount: CashOrReserveAccountId = 'cash'
): CashOrReserveAccountId {
  if (expenses.length === 0) return fallbackAccount;
  const largest = expenses.reduce((best, cur) =>
    cur.amount > best.amount ? cur : best
  );
  if (largest.paymentSplit && largest.paymentSplit.length >= 2) {
    const cashPart = largest.paymentSplit
      .filter((p) => isCashOrReserveAccount(p.source))
      .sort((a, b) => b.amount - a.amount)[0];
    if (cashPart && isCashOrReserveAccount(cashPart.source)) {
      return cashPart.source;
    }
    return fallbackAccount;
  }
  return isCashOrReserveAccount(largest.account) ? largest.account : fallbackAccount;
}

export function recomputeUpcomingFromExpenses(
  item: UpcomingItem,
  expenses: ExpenseEntry[],
  debtTransactions: DebtTransaction[] = [],
  fallbackAccount: CashOrReserveAccountId = 'cash'
): UpcomingItem {
  const knownExpIds = new Set(getUpcomingLinkedExpenseIds(item));
  const knownDebtIds = new Set(getUpcomingLinkedDebtIds(item));
  const existingExpenseIds = new Set(expenses.map((e) => e.id));

  const matchedExpenses = expenses
    .filter(
      (e) =>
        isExpenseBaseEligibleForAnyLink(e) &&
        !e.linkedEstimatedId &&
        (!e.linkedUpcomingId || e.linkedUpcomingId === item.id) &&
        (e.linkedUpcomingId === item.id || (!e.linkedUpcomingId && knownExpIds.has(e.id)))
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

  const matchedDebts = debtTransactions
    .filter(
      (t) =>
        t.isLoanExpense &&
        !t.isSplitExpenseDebt &&
        !t.linkedEstimatedId &&
        !(t.linkedSplitExpenseId && existingExpenseIds.has(t.linkedSplitExpenseId)) &&
        !(t.linkedExpenseId && existingExpenseIds.has(t.linkedExpenseId)) &&
        getCreditCancelledAmount(t) <= 0 &&
        !(t.cancelledAmount && t.cancelledAmount > 0) &&
        getDebtTxExpensePortion(t) > 0 &&
        (t.linkedUpcomingId === item.id || (!t.linkedUpcomingId && knownDebtIds.has(t.id)))
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

  if (matchedExpenses.length === 0 && matchedDebts.length === 0) {
    if (item.convertedDebtTxId) {
      const convDebtExists = debtTransactions.some((t) => t.id === item.convertedDebtTxId);
      if (convDebtExists) return item;
    }
    return resetUpcomingToPending(item);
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

  const fallback = isCashOrReserveAccount(item.paidAccount)
    ? item.paidAccount
    : fallbackAccount;
  const paidAccount = pickLargestExpenseAccount(matchedExpenses, fallback);

  const expIds = matchedExpenses.map((e) => e.id);
  const debtIds = matchedDebts.map((t) => t.id);
  const existingMode =
    isUpcomingLinkedFromExisting(item) || expIds.length > 1 || debtIds.length > 0;

  return {
    ...item,
    completed: true,
    paidAmount: totalAmount,
    paidDate: latestDate,
    paidAccount,
    convertedExpenseId: expIds[0],
    linkedExpenseIds: existingMode && expIds.length > 0 ? expIds : item.linkedExpenseIds,
    linkedDebtTxIds: debtIds.length > 0 ? debtIds : undefined,
    completionMode: existingMode
      ? 'linked'
      : item.completionMode === 'created'
        ? 'created'
        : undefined,
  };
}

/**
 * Dev-only safety assertion for untick/delete of `'linked'` estimated/upcoming items:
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
      `[SAFETY] Linked item ${action} in 'linked' mode unexpectedly altered expenses, debt transactions, or balances!`,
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
