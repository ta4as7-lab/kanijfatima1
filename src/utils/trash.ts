import {
  BazarFinishedTrip,
  BazarPurchaseRecord,
  BazarSavedTemplate,
  DebtTransaction,
  ErrandTemplate,
  EstimatedExpenseItem,
  ExpenseEntry,
  ExpenseTemplate,
  FamilyErrand,
  Friend,
  HisabData,
  IncomeEntry,
  Language,
  LoanEntry,
  LoanRepayment,
  RecurringTemplate,
  SavingsGoal,
  SavingsTransaction,
  TransferEntry,
  TrashEntry,
  TrashEntryKind,
  TrashModifiedSnapshots,
  TrashTemplateSubKind,
  UpcomingItem,
} from '../types';
import { formatDigits } from './bengali';
import {
  isEstimatedLinkedFromExisting,
  isUpcomingLinkedFromExisting,
} from './estimatedLinks';

export const TRASH_RETENTION_DAYS = 30;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const TRASH_SIZE_WARNING_BYTES = 20 * 1024 * 1024; // 20 MB

export interface TrashRemovedRecords {
  subKind?: TrashTemplateSubKind | 'savings_tx' | 'loan_repayment';
  emoji?: string;
  amount?: number;
  partyOrSubject?: string;
  friends?: Friend[];
  debtTransactions?: DebtTransaction[];
  expenses?: ExpenseEntry[];
  incomes?: IncomeEntry[];
  transfers?: TransferEntry[];
  upcoming?: UpcomingItem[];
  estimatedExpenses?: EstimatedExpenseItem[];
  bazarHistory?: BazarFinishedTrip[];
  bazarPurchaseLog?: BazarPurchaseRecord[];
  expenseTemplates?: ExpenseTemplate[];
  bazarTemplates?: BazarSavedTemplate[];
  errandTemplates?: ErrandTemplate[];
  recurringTemplates?: RecurringTemplate[];
  savingsGoals?: SavingsGoal[];
  savingsTransactions?: SavingsTransaction[];
  loans?: LoanEntry[];
  loanRepayments?: LoanRepayment[];
  restoredUpcomingIds?: string[];
  errands?: FamilyErrand[];
  modifiedBefore?: TrashModifiedSnapshots;
}

export function buildTrashEntry(
  id: string,
  kind: TrashEntryKind,
  labelBn: string,
  labelEn: string,
  removedRecords: TrashRemovedRecords,
  now = Date.now()
): TrashEntry {
  return {
    id,
    deletedAt: now,
    expiresAt: now + TRASH_RETENTION_MS,
    kind,
    ...(removedRecords.subKind ? { subKind: removedRecords.subKind } : {}),
    labelBn,
    labelEn,
    ...(removedRecords.emoji ? { emoji: removedRecords.emoji } : {}),
    ...(typeof removedRecords.amount === 'number' && Number.isFinite(removedRecords.amount)
      ? { amount: removedRecords.amount }
      : {}),
    ...(removedRecords.partyOrSubject
      ? { partyOrSubject: removedRecords.partyOrSubject }
      : {}),
    friends: removedRecords.friends || [],
    debtTransactions: removedRecords.debtTransactions || [],
    expenses: removedRecords.expenses || [],
    incomes: removedRecords.incomes || [],
    ...(removedRecords.transfers?.length ? { transfers: removedRecords.transfers } : {}),
    ...(removedRecords.upcoming?.length ? { upcoming: removedRecords.upcoming } : {}),
    ...(removedRecords.estimatedExpenses?.length
      ? { estimatedExpenses: removedRecords.estimatedExpenses }
      : {}),
    ...(removedRecords.bazarHistory?.length
      ? { bazarHistory: removedRecords.bazarHistory }
      : {}),
    ...(removedRecords.bazarPurchaseLog?.length
      ? { bazarPurchaseLog: removedRecords.bazarPurchaseLog }
      : {}),
    ...(removedRecords.expenseTemplates?.length
      ? { expenseTemplates: removedRecords.expenseTemplates }
      : {}),
    ...(removedRecords.bazarTemplates?.length
      ? { bazarTemplates: removedRecords.bazarTemplates }
      : {}),
    ...(removedRecords.errandTemplates?.length
      ? { errandTemplates: removedRecords.errandTemplates }
      : {}),
    ...(removedRecords.recurringTemplates?.length
      ? { recurringTemplates: removedRecords.recurringTemplates }
      : {}),
    ...(removedRecords.savingsGoals?.length
      ? { savingsGoals: removedRecords.savingsGoals }
      : {}),
    ...(removedRecords.savingsTransactions?.length
      ? { savingsTransactions: removedRecords.savingsTransactions }
      : {}),
    ...(removedRecords.loans?.length ? { loans: removedRecords.loans } : {}),
    ...(removedRecords.loanRepayments?.length
      ? { loanRepayments: removedRecords.loanRepayments }
      : {}),
    ...(removedRecords.restoredUpcomingIds?.length
      ? { restoredUpcomingIds: removedRecords.restoredUpcomingIds }
      : {}),
    ...(removedRecords.errands?.length ? { errands: removedRecords.errands } : {}),
    ...(removedRecords.modifiedBefore
      ? { modifiedBefore: removedRecords.modifiedBefore }
      : {}),
  };
}

export function computeTrashSizeBytes(trash: TrashEntry[] | undefined): number {
  if (!trash || trash.length === 0) return 0;
  try {
    const json = JSON.stringify(trash);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(json).length;
    }
    return json.length * 2;
  } catch {
    return 0;
  }
}

export function getTrashDaysLeft(entry: TrashEntry, now = Date.now()): number {
  const diff = entry.expiresAt - now;
  if (diff <= 0) return 0;
  return Math.max(1, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

export function getTrashDefaultEmoji(entry: TrashEntry): string {
  if (entry.emoji) return entry.emoji;
  switch (entry.kind) {
    case 'expense':
      return '💸';
    case 'income':
      return '💰';
    case 'transfer':
      return '🔁';
    case 'debt_tx':
    case 'debt_batch':
      return '🤝';
    case 'party_bundle':
      return entry.friends?.[0]?.partyType === 'store' ? '🏪' : '👤';
    case 'upcoming':
      return '📅';
    case 'estimated':
      return '📝';
    case 'bazar_trip':
      return '🛒';
    case 'template':
      return entry.subKind === 'bazar_template'
        ? '🛒'
        : entry.subKind === 'errand_template'
          ? '📋'
          : entry.subKind === 'recurring_template'
            ? '🔄'
            : '⚡';
    case 'savings_goal':
      return entry.subKind === 'savings_tx' ? '💰' : '🐷';
    case 'loan':
      return entry.subKind === 'loan_repayment' ? '💸' : '🏦';
    case 'errand':
      return '🧾';
    default:
      return '🗑️';
  }
}

export function getTrashPrimaryAmount(entry: TrashEntry): number | undefined {
  if (typeof entry.amount === 'number' && Number.isFinite(entry.amount)) {
    return entry.amount;
  }
  if (entry.kind === 'errand' && entry.errands?.[0]) {
    const er = entry.errands[0];
    return er.lines.reduce((s, l) => s + l.amount, 0) || er.budgetReceived;
  }
  if (entry.kind === 'debt_tx' && entry.debtTransactions?.[0]) {
    return entry.debtTransactions[0].amount;
  }
  if (entry.expenses?.length === 1 && entry.kind === 'expense') {
    return entry.expenses[0].amount;
  }
  if (entry.incomes?.length === 1 && entry.kind === 'income') {
    return entry.incomes[0].amount;
  }
  return undefined;
}

export function getTrashItemBreakdown(entry: TrashEntry, lang: Language): string[] {
  const isEn = lang === 'en';
  const parts: string[] = [];
  const fmt = (n: number, bn: string, en: string) =>
    isEn ? `${n} ${en}` : `${formatDigits(n, lang)}টি ${bn}`;

  if (entry.friends?.length > 0 && entry.kind !== 'party_bundle') {
    parts.push(fmt(entry.friends.length, 'বন্ধু/দোকান', 'party'));
  }
  if (entry.debtTransactions?.length > 0) {
    parts.push(fmt(entry.debtTransactions.length, 'লেনদেন', 'debt tx'));
  }
  if (entry.expenses?.length > 0 && (entry.kind !== 'expense' || entry.expenses.length > 1)) {
    parts.push(fmt(entry.expenses.length, 'খরচ', 'expense'));
  }
  if (entry.incomes?.length > 0 && (entry.kind !== 'income' || entry.incomes.length > 1)) {
    parts.push(fmt(entry.incomes.length, 'আয়', 'income'));
  }
  if (entry.transfers?.length && (entry.kind !== 'transfer' || entry.transfers.length > 1)) {
    parts.push(fmt(entry.transfers.length, 'ট্রান্সফার', 'transfer'));
  }
  if (entry.bazarPurchaseLog?.length) {
    parts.push(fmt(entry.bazarPurchaseLog.length, 'ক্রয় আইটেম', 'purchase log'));
  }
  if (entry.savingsTransactions?.length && entry.kind === 'savings_goal' && entry.subKind !== 'savings_tx') {
    parts.push(fmt(entry.savingsTransactions.length, 'সঞ্চয় লেনদেন', 'savings tx'));
  }
  if (entry.loanRepayments?.length && entry.kind === 'loan' && entry.subKind !== 'loan_repayment') {
    parts.push(fmt(entry.loanRepayments.length, 'পরিশোধ', 'repayment'));
  }
  if (entry.errands?.[0]?.lines?.length) {
    parts.push(fmt(entry.errands[0].lines.length, 'খরচের লাইন', 'spending line'));
  }
  return parts;
}

export function getTrashSearchText(entry: TrashEntry): string {
  const tokens: string[] = [
    entry.labelBn,
    entry.labelEn,
    entry.partyOrSubject || '',
    entry.kind,
    entry.subKind || '',
    ...(entry.friends || []).map((f) => f.name),
    ...(entry.expenses || []).map((e) => e.note || ''),
    ...(entry.incomes || []).map((i) => i.note || ''),
    ...(entry.transfers || []).map((t) => t.note || ''),
    ...(entry.debtTransactions || []).map((d) => d.note || ''),
    ...(entry.upcoming || []).map((u) => `${u.name} ${u.note || ''}`),
    ...(entry.estimatedExpenses || []).map((e) => `${e.name} ${e.note || ''}`),
    ...(entry.bazarHistory || []).map((b) => `${b.note || ''} ${b.fromWhom || ''}`),
    ...(entry.expenseTemplates || []).map((t) => t.name),
    ...(entry.bazarTemplates || []).map((t) => t.name),
    ...(entry.errandTemplates || []).map((t) => `${t.titleBn} ${t.titleEn}`),
    ...(entry.recurringTemplates || []).map((t) => t.name),
    ...(entry.savingsGoals || []).map((g) => g.name),
    ...(entry.savingsTransactions || []).map((s) => s.note || ''),
    ...(entry.loans || []).map((l) => `${l.lenderName} ${l.note || ''}`),
    ...(entry.loanRepayments || []).map((r) => r.note || ''),
    ...(entry.errands || []).map((e) => `${e.title} ${e.fromWhom} ${e.note || ''}`),
  ];
  return tokens.join(' ').toLowerCase();
}

export interface TrashRestoreAnalysis {
  hasConflict: boolean;
  canPartialRestore: boolean;
  reasonBn: string;
  reasonEn: string;
  restorableSummaryBn: string;
  restorableSummaryEn: string;
  duplicateIdCount: number;
  skippedMissingParentCount: number;
  unlinkedCount: number;
  validFriends: Friend[];
  validExpenses: ExpenseEntry[];
  validIncomes: IncomeEntry[];
  validTransfers: TransferEntry[];
  validUpcoming: UpcomingItem[];
  validEstimated: EstimatedExpenseItem[];
  validBazarHistory: BazarFinishedTrip[];
  validBazarPurchaseLog: BazarPurchaseRecord[];
  validExpenseTemplates: ExpenseTemplate[];
  validBazarTemplates: BazarSavedTemplate[];
  validErrandTemplates: ErrandTemplate[];
  validRecurringTemplates: RecurringTemplate[];
  validSavingsGoals: SavingsGoal[];
  validLoans: LoanEntry[];
  validErrands: FamilyErrand[];
  validDebtTransactions: DebtTransaction[];
  validSavingsTransactions: SavingsTransaction[];
  validLoanRepayments: LoanRepayment[];
  stripExpenseDebtLinks: Set<string>;
  stripExpenseUpcomingLinks: Set<string>;
  stripExpenseEstimatedLinks: Set<string>;
  stripExpenseLoanLinks: Set<string>;
  stripDebtEstimatedLinks: Set<string>;
  stripDebtUpcomingLinks: Set<string>;
  applicableModifiedDebtIds: Set<string>;
  applicableModifiedUpcomingIds: Set<string>;
  applicableModifiedEstimatedIds: Set<string>;
  applicableModifiedSplitExpenseIds: Set<string>;
}

function dedupeById<T extends { id: string }>(items: T[] | undefined, existingIds: Set<string>): {
  fresh: T[];
  dups: number;
} {
  const fresh: T[] = [];
  let dups = 0;
  const seen = new Set<string>();
  for (const item of items || []) {
    if (!item?.id) continue;
    if (existingIds.has(item.id) || seen.has(item.id)) {
      dups++;
      continue;
    }
    seen.add(item.id);
    fresh.push(item);
  }
  return { fresh, dups };
}

export function analyzeTrashRestore(
  entry: TrashEntry,
  data: HisabData
): TrashRestoreAnalysis {
  const existingFriendIds = new Set(data.friends.map((f) => f.id));
  const existingExpIds = new Set(data.expenses.map((e) => e.id));
  const existingIncIds = new Set(data.incomes.map((i) => i.id));
  const existingTransferIds = new Set((data.transfers || []).map((t) => t.id));
  const existingDebtIds = new Set(data.debtTransactions.map((d) => d.id));
  const existingUpcomingIds = new Set(data.upcoming.map((u) => u.id));
  const existingEstimatedIds = new Set((data.estimatedExpenses || []).map((e) => e.id));
  const existingBazarTripIds = new Set((data.bazarHistory || []).map((b) => b.id));
  const existingBazarLogIds = new Set((data.bazarPurchaseLog || []).map((r) => r.id));
  const existingExpTplIds = new Set((data.expenseTemplates || []).map((t) => t.id));
  const existingBazarTplIds = new Set((data.bazarTemplates || []).map((t) => t.id));
  const existingErrandTplIds = new Set((data.errandTemplates || []).map((t) => t.id));
  const existingRecTplIds = new Set((data.recurringTemplates || []).map((t) => t.id));
  const existingGoalIds = new Set((data.savingsGoals || []).map((g) => g.id));
  const existingSavingsTxIds = new Set((data.savingsTransactions || []).map((s) => s.id));
  const existingLoanIds = new Set((data.loans || []).map((l) => l.id));
  const existingRepayIds = new Set((data.loanRepayments || []).map((r) => r.id));
  const existingErrandIds = new Set((data.errands || []).map((e) => e.id));

  let duplicateIdCount = 0;
  let skippedMissingParentCount = 0;
  let unlinkedCount = 0;
  const reasonsBn: string[] = [];
  const reasonsEn: string[] = [];

  const friendsRes = dedupeById(entry.friends, existingFriendIds);
  duplicateIdCount += friendsRes.dups;

  const goalsRes = dedupeById(entry.savingsGoals, existingGoalIds);
  duplicateIdCount += goalsRes.dups;

  const loansRes = dedupeById(entry.loans, existingLoanIds);
  duplicateIdCount += loansRes.dups;

  const expRes = dedupeById(entry.expenses, existingExpIds);
  duplicateIdCount += expRes.dups;

  const incRes = dedupeById(entry.incomes, existingIncIds);
  duplicateIdCount += incRes.dups;

  const transferRes = dedupeById(entry.transfers, existingTransferIds);
  duplicateIdCount += transferRes.dups;

  const upcomingRes = dedupeById(entry.upcoming, existingUpcomingIds);
  duplicateIdCount += upcomingRes.dups;

  const estimatedRes = dedupeById(entry.estimatedExpenses, existingEstimatedIds);
  duplicateIdCount += estimatedRes.dups;

  const bazarHistRes = dedupeById(entry.bazarHistory, existingBazarTripIds);
  duplicateIdCount += bazarHistRes.dups;

  const bazarLogRes = dedupeById(entry.bazarPurchaseLog, existingBazarLogIds);
  duplicateIdCount += bazarLogRes.dups;

  const expTplRes = dedupeById(entry.expenseTemplates, existingExpTplIds);
  duplicateIdCount += expTplRes.dups;

  const bazarTplRes = dedupeById(entry.bazarTemplates, existingBazarTplIds);
  duplicateIdCount += bazarTplRes.dups;

  const errandTplRes = dedupeById(entry.errandTemplates, existingErrandTplIds);
  duplicateIdCount += errandTplRes.dups;

  const recTplRes = dedupeById(entry.recurringTemplates, existingRecTplIds);
  duplicateIdCount += recTplRes.dups;

  const errandsRes = dedupeById(entry.errands, existingErrandIds);
  duplicateIdCount += errandsRes.dups;

  // Parent checks for debtTransactions
  const availableFriendIds = new Set([
    ...existingFriendIds,
    ...friendsRes.fresh.map((f) => f.id),
  ]);
  const debtRes = dedupeById(entry.debtTransactions, existingDebtIds);
  duplicateIdCount += debtRes.dups;
  const validDebtTransactions: DebtTransaction[] = [];
  for (const tx of debtRes.fresh) {
    if (!availableFriendIds.has(tx.friendId)) {
      skippedMissingParentCount++;
      reasonsBn.push('সংশ্লিষ্ট বন্ধু বা দোকানটি এখন আর তালিকায় নেই, তাই শুধু যেসব অংশ ফেরত আনা সম্ভব সেগুলো আনা যাবে।');
      reasonsEn.push('The friend or store for this record is missing, so only independent parts can be restored.');
      continue;
    }
    validDebtTransactions.push(tx);
  }

  // Parent checks for savingsTransactions
  const availableGoalIds = new Set([
    ...existingGoalIds,
    ...goalsRes.fresh.map((g) => g.id),
  ]);
  const stxRes = dedupeById(entry.savingsTransactions, existingSavingsTxIds);
  duplicateIdCount += stxRes.dups;
  const validSavingsTransactions: SavingsTransaction[] = [];
  for (const stx of stxRes.fresh) {
    if (stx.goalId && !availableGoalIds.has(stx.goalId)) {
      skippedMissingParentCount++;
      reasonsBn.push('এই সঞ্চয় লেনদেনের মূল সঞ্চয় লক্ষ্যটি মুছে ফেলা হয়েছে।');
      reasonsEn.push('The parent savings goal for this transaction no longer exists.');
      continue;
    }
    validSavingsTransactions.push(stx);
  }

  // Parent checks for loanRepayments
  const availableLoanIds = new Set([
    ...existingLoanIds,
    ...loansRes.fresh.map((l) => l.id),
  ]);
  const repRes = dedupeById(entry.loanRepayments, existingRepayIds);
  duplicateIdCount += repRes.dups;
  const validLoanRepayments: LoanRepayment[] = [];
  for (const rep of repRes.fresh) {
    if (!availableLoanIds.has(rep.loanId)) {
      skippedMissingParentCount++;
      reasonsBn.push('এই পরিশোধের মূল ঋণের হিসাবটি মুছে ফেলা হয়েছে।');
      reasonsEn.push('The parent loan for this repayment no longer exists.');
      continue;
    }
    validLoanRepayments.push(rep);
  }

  // Available debtTx IDs after restore
  const availableDebtIds = new Set([
    ...existingDebtIds,
    ...validDebtTransactions.map((d) => d.id),
  ]);

  // Check modifiedBefore snapshots
  const applicableModifiedDebtIds = new Set<string>();
  const modDebtSnapshots = entry.modifiedBefore?.debtTransactions || [];
  for (const snap of modDebtSnapshots) {
    if (existingDebtIds.has(snap.id)) {
      applicableModifiedDebtIds.add(snap.id);
    } else {
      unlinkedCount++;
      reasonsBn.push('যুক্ত দেনা-পাওনার রেকর্ডটি এখন আর নেই, তাই খরচটি সাধারণ খরচ হিসেবে ফেরত আনা যাবে।');
      reasonsEn.push('The linked debt record no longer exists, so the expense can be restored without the debt link.');
    }
  }

  const applicableModifiedUpcomingIds = new Set<string>();
  for (const snap of entry.modifiedBefore?.upcoming || []) {
    const cur = data.upcoming.find((u) => u.id === snap.id);
    if (cur && (!cur.completed || isUpcomingLinkedFromExisting(cur))) {
      applicableModifiedUpcomingIds.add(snap.id);
    } else {
      unlinkedCount++;
      reasonsBn.push('যুক্ত আপকামিং আইটেমটি বদলে গেছে বা মুছে ফেলা হয়েছে, তাই শুধু খরচটি ফেরত আনা যাবে।');
      reasonsEn.push('The linked upcoming item was removed or already completed, so only the expense can be restored.');
    }
  }

  const applicableModifiedEstimatedIds = new Set<string>();
  for (const snap of entry.modifiedBefore?.estimatedExpenses || []) {
    const cur = (data.estimatedExpenses || []).find((e) => e.id === snap.id);
    if (cur && (!cur.completed || isEstimatedLinkedFromExisting(cur))) {
      applicableModifiedEstimatedIds.add(snap.id);
    } else {
      unlinkedCount++;
      reasonsBn.push('যুক্ত সম্ভাব্য খরচটি বদলে গেছে বা মুছে ফেলা হয়েছে, তাই শুধু খরচটি ফেরত আনা যাবে।');
      reasonsEn.push('The linked estimated item was removed or already completed, so only the expense can be restored.');
    }
  }

  const applicableModifiedSplitExpenseIds = new Set<string>();
  for (const snap of entry.modifiedBefore?.expenses || []) {
    if (existingExpIds.has(snap.id)) {
      applicableModifiedSplitExpenseIds.add(snap.id);
    }
  }

  // Check dangling references on restored expenses
  const stripExpenseDebtLinks = new Set<string>();
  const stripExpenseUpcomingLinks = new Set<string>();
  const stripExpenseEstimatedLinks = new Set<string>();
  const stripExpenseLoanLinks = new Set<string>();

  for (const exp of expRes.fresh) {
    if (exp.linkedDebtTxId && !availableDebtIds.has(exp.linkedDebtTxId)) {
      stripExpenseDebtLinks.add(exp.id);
      if (modDebtSnapshots.every((s) => s.id !== exp.linkedDebtTxId)) {
        unlinkedCount++;
        reasonsBn.push('খরচটির সাথে যুক্ত দেনা-পাওনার হিসাবটি না থাকায় লিংক ছাড়াই খরচটি ফেরত আনা যাবে।');
        reasonsEn.push('The debt record linked to this expense is missing, so it can be restored as a standalone expense.');
      }
    }
    if (
      exp.linkedUpcomingId &&
      !existingUpcomingIds.has(exp.linkedUpcomingId) &&
      !upcomingRes.fresh.some((u) => u.id === exp.linkedUpcomingId)
    ) {
      stripExpenseUpcomingLinks.add(exp.id);
    }
    if (
      exp.linkedEstimatedId &&
      !existingEstimatedIds.has(exp.linkedEstimatedId) &&
      !estimatedRes.fresh.some((e) => e.id === exp.linkedEstimatedId)
    ) {
      stripExpenseEstimatedLinks.add(exp.id);
    }
    if (exp.linkedLoanId && !availableLoanIds.has(exp.linkedLoanId)) {
      stripExpenseLoanLinks.add(exp.id);
      unlinkedCount++;
      reasonsBn.push('যুক্ত ঋণের হিসাবটি মুছে যাওয়ায় খরচটি লিংক ছাড়াই ফেরত আনা যাবে।');
      reasonsEn.push('The linked loan is missing, so the expense can be restored without the loan link.');
    }
  }

  const stripDebtEstimatedLinks = new Set<string>();
  const stripDebtUpcomingLinks = new Set<string>();
  for (const dt of validDebtTransactions) {
    if (
      dt.linkedEstimatedId &&
      !existingEstimatedIds.has(dt.linkedEstimatedId) &&
      !estimatedRes.fresh.some((e) => e.id === dt.linkedEstimatedId)
    ) {
      stripDebtEstimatedLinks.add(dt.id);
    }
    if (
      dt.linkedUpcomingId &&
      !existingUpcomingIds.has(dt.linkedUpcomingId) &&
      !upcomingRes.fresh.some((u) => u.id === dt.linkedUpcomingId)
    ) {
      stripDebtUpcomingLinks.add(dt.id);
    }
  }

  if (duplicateIdCount > 0) {
    reasonsBn.push('একই আইডি-র কিছু রেকর্ড আগে থেকেই আছে, তাই ডুপ্লিকেট বাদ দিয়ে শুধু বাকি অংশ ফেরত আনা যাবে।');
    reasonsEn.push('Some records with the same ID already exist, so duplicates will be skipped.');
  }

  const totalRestorable =
    friendsRes.fresh.length +
    validDebtTransactions.length +
    expRes.fresh.length +
    incRes.fresh.length +
    transferRes.fresh.length +
    upcomingRes.fresh.length +
    estimatedRes.fresh.length +
    bazarHistRes.fresh.length +
    bazarLogRes.fresh.length +
    expTplRes.fresh.length +
    bazarTplRes.fresh.length +
    errandTplRes.fresh.length +
    recTplRes.fresh.length +
    goalsRes.fresh.length +
    validSavingsTransactions.length +
    loansRes.fresh.length +
    validLoanRepayments.length +
    errandsRes.fresh.length;

  const hasConflict =
    duplicateIdCount > 0 || skippedMissingParentCount > 0 || unlinkedCount > 0;
  const canPartialRestore = totalRestorable > 0;

  const restorablePartsBn: string[] = [];
  const restorablePartsEn: string[] = [];
  if (friendsRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(friendsRes.fresh.length, 'bn')}টি বন্ধু/দোকান`);
    restorablePartsEn.push(`${friendsRes.fresh.length} party`);
  }
  if (validDebtTransactions.length) {
    restorablePartsBn.push(`${formatDigits(validDebtTransactions.length, 'bn')}টি লেনদেন`);
    restorablePartsEn.push(`${validDebtTransactions.length} debt tx`);
  }
  if (expRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(expRes.fresh.length, 'bn')}টি খরচ`);
    restorablePartsEn.push(`${expRes.fresh.length} expense(s)`);
  }
  if (incRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(incRes.fresh.length, 'bn')}টি আয়`);
    restorablePartsEn.push(`${incRes.fresh.length} income(s)`);
  }
  if (transferRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(transferRes.fresh.length, 'bn')}টি ট্রান্সফার`);
    restorablePartsEn.push(`${transferRes.fresh.length} transfer(s)`);
  }
  if (upcomingRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(upcomingRes.fresh.length, 'bn')}টি আপকামিং`);
    restorablePartsEn.push(`${upcomingRes.fresh.length} upcoming`);
  }
  if (estimatedRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(estimatedRes.fresh.length, 'bn')}টি সম্ভাব্য খরচ`);
    restorablePartsEn.push(`${estimatedRes.fresh.length} estimated`);
  }
  if (bazarHistRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(bazarHistRes.fresh.length, 'bn')}টি বাজার`);
    restorablePartsEn.push(`${bazarHistRes.fresh.length} bazar trip(s)`);
  }
  if (goalsRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(goalsRes.fresh.length, 'bn')}টি সঞ্চয় লক্ষ্য`);
    restorablePartsEn.push(`${goalsRes.fresh.length} savings goal(s)`);
  }
  if (validSavingsTransactions.length) {
    restorablePartsBn.push(`${formatDigits(validSavingsTransactions.length, 'bn')}টি সঞ্চয় লেনদেন`);
    restorablePartsEn.push(`${validSavingsTransactions.length} savings tx`);
  }
  if (loansRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(loansRes.fresh.length, 'bn')}টি ঋণ`);
    restorablePartsEn.push(`${loansRes.fresh.length} loan(s)`);
  }
  if (validLoanRepayments.length) {
    restorablePartsBn.push(`${formatDigits(validLoanRepayments.length, 'bn')}টি পরিশোধ`);
    restorablePartsEn.push(`${validLoanRepayments.length} repayment(s)`);
  }
  if (errandsRes.fresh.length) {
    restorablePartsBn.push(`${formatDigits(errandsRes.fresh.length, 'bn')}টি কাজ`);
    restorablePartsEn.push(`${errandsRes.fresh.length} errand(s)`);
  }
  const tplCount =
    expTplRes.fresh.length +
    bazarTplRes.fresh.length +
    errandTplRes.fresh.length +
    recTplRes.fresh.length;
  if (tplCount > 0) {
    restorablePartsBn.push(`${formatDigits(tplCount, 'bn')}টি টেমপ্লেট`);
    restorablePartsEn.push(`${tplCount} template(s)`);
  }

  return {
    hasConflict,
    canPartialRestore,
    reasonBn:
      reasonsBn[0] ||
      'এই হিসাবটি ফেরত আনার সময় কিছু সংযুক্ত তথ্যের অমিল পাওয়া গেছে।',
    reasonEn:
      reasonsEn[0] ||
      'Some linked data has changed or is missing, so only compatible parts can be restored.',
    restorableSummaryBn: restorablePartsBn.join(', '),
    restorableSummaryEn: restorablePartsEn.join(', '),
    duplicateIdCount,
    skippedMissingParentCount,
    unlinkedCount,
    validFriends: friendsRes.fresh,
    validExpenses: expRes.fresh,
    validIncomes: incRes.fresh,
    validTransfers: transferRes.fresh,
    validUpcoming: upcomingRes.fresh,
    validEstimated: estimatedRes.fresh,
    validBazarHistory: bazarHistRes.fresh,
    validBazarPurchaseLog: bazarLogRes.fresh,
    validExpenseTemplates: expTplRes.fresh,
    validBazarTemplates: bazarTplRes.fresh,
    validErrandTemplates: errandTplRes.fresh,
    validRecurringTemplates: recTplRes.fresh,
    validSavingsGoals: goalsRes.fresh,
    validLoans: loansRes.fresh,
    validErrands: errandsRes.fresh,
    validDebtTransactions,
    validSavingsTransactions,
    validLoanRepayments,
    stripExpenseDebtLinks,
    stripExpenseUpcomingLinks,
    stripExpenseEstimatedLinks,
    stripExpenseLoanLinks,
    stripDebtEstimatedLinks,
    stripDebtUpcomingLinks,
    applicableModifiedDebtIds,
    applicableModifiedUpcomingIds,
    applicableModifiedEstimatedIds,
    applicableModifiedSplitExpenseIds,
  };
}
