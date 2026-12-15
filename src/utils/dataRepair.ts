import {
  DebtSettlement,
  DebtTransaction,
  EstimatedExpenseItem,
  ExpenseEntry,
  Friend,
  HisabData,
  Language,
  UpcomingItem,
} from '../types';
import { normalizeCategoryId, resolveTwoLevelCategory } from './categories';
import { getCreditKind, getCreditRemaining, roundMoney } from './creditRecords';
import {
  getEstimatedLinkedExpenseIds,
  getUpcomingLinkedExpenseIds,
  isEstimatedLinkedFromExisting,
  isUpcomingLinkedFromExisting,
  recomputeEstimatedFromExpenses,
  recomputeUpcomingFromExpenses,
  resetEstimatedToPending,
  resetUpcomingToPending,
} from './estimatedLinks';

export interface DataRepairStats {
  mergedDuplicates: number;
  cleanedOrphanExpenses: number;
  syncedSettlements: number;
  migratedGasItems: number;
}

export interface DataRepairResult {
  data: HisabData;
  stats: DataRepairStats;
  totalFixes: number;
  summaryBn: string;
  summaryEn: string;
}

function normText(s: string | undefined): string {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function generateSafeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function formatSettlementExpenseNote(
  rawNote: string,
  partyName: string,
  isStoreCredit: boolean,
  lang: Language
): string {
  const clean = (rawNote || '').trim();
  if (isStoreCredit) {
    if (clean) return clean;
    return partyName || '';
  }
  if (clean && partyName) {
    return `${clean} · ${partyName}`;
  }
  if (partyName) {
    return partyName;
  }
  return clean || (lang === 'en' ? 'Loan expense settled' : 'ঋণের খরচ পরিশোধ');
}

function extractFriendNameFromLoanNote(note: string | undefined): string {
  const clean = (note || '').trim();
  if (!clean) return '';
  const suffixes = ['-এর কাছ থেকে ধার', 'এর কাছ থেকে ধার', '(ধার)', 'ধার'];
  for (const s of suffixes) {
    if (clean.endsWith(s)) {
      return clean.slice(0, clean.length - s.length).trim();
    }
  }
  // e.g. "নাস্তা, রাহিম-এর কাছ থেকে ধার"
  const m = clean.match(/,\s*([^,]+?)-?এর কাছ থেকে ধার$/);
  if (m && m[1]) return m[1].trim();
  return clean;
}

function matchGasCatalogId(name: string): string | undefined {
  const t = normText(name);
  if (!t) return undefined;
  if (t.includes('নতুন সিলিন্ডার') || t.includes('new cylinder')) return 'gas_new_cylinder';
  if (t.includes('রেগুলেটর') || t.includes('regulator')) return 'gas_regulator';
  if (t.includes('পাইপ') || t.includes('hose') || t.includes('pipe')) return 'gas_pipe';
  if (t.includes('লাইটার') || t.includes('lighter')) return 'gas_lighter';
  if (t.includes('দিয়াশলাই') || t.includes('ম্যাচ') || t.includes('match')) return 'gas_match';
  if (t.includes('কেরোসিন') || t.includes('kerosene')) return 'gas_kerosene';
  if (t.includes('কয়লা') || t.includes('charcoal')) return 'gas_charcoal';
  if (
    t.includes('গ্যাস') ||
    t.includes('gas') ||
    t.includes('gash') ||
    t.includes('সিলিন্ডার') ||
    t.includes('cylinder') ||
    t.includes('silindar') ||
    t.includes('lpg')
  ) {
    return 'gas_lpg_refill';
  }
  return undefined;
}

function isLegacyGasItem(
  l1Id: string | undefined,
  l2Id: string | undefined,
  name: string | undefined,
  catalogId?: string
): boolean {
  if (l2Id === 'svc_gas_fuel') return false;
  if (l1Id && l1Id !== 'services') return false;
  if (catalogId && catalogId.startsWith('gas_')) return true;
  return Boolean(matchGasCatalogId(name || ''));
}

export function repairDuplicateData(raw: HisabData): DataRepairResult {
  const stats: DataRepairStats = {
    mergedDuplicates: 0,
    cleanedOrphanExpenses: 0,
    syncedSettlements: 0,
    migratedGasItems: 0,
  };

  let friends: Friend[] = (raw.friends || []).map((f) => ({ ...f }));
  let expenses: ExpenseEntry[] = (raw.expenses || []).map((e) => ({ ...e }));
  let loans = (raw.loans || []).map((l) => ({ ...l }));
  let loanRepayments = (raw.loanRepayments || []).map((r) => ({ ...r }));
  let debtTransactions: DebtTransaction[] = (raw.debtTransactions || []).map((t) => ({
    ...t,
    settlements: t.settlements ? t.settlements.map((s) => ({ ...s })) : undefined,
    bazarResolutions: t.bazarResolutions
      ? t.bazarResolutions.map((r) => ({ ...r }))
      : undefined,
  }));

  const friendById = new Map<string, Friend>();
  for (const f of friends) friendById.set(f.id, f);

  const ensureFriendByName = (nameRaw: string, partyType?: 'friend' | 'store'): Friend => {
    const clean = nameRaw.trim() || 'বন্ধু';
    const key = normText(clean);
    const existing = friends.find((f) => normText(f.name) === key);
    if (existing) {
      if (partyType === 'store' && existing.partyType !== 'store') {
        existing.partyType = 'store';
      }
      return existing;
    }
    const created: Friend = {
      id: generateSafeId('fr'),
      name: clean,
      partyType,
      createdAt: Date.now(),
    };
    friends.push(created);
    friendById.set(created.id, created);
    return created;
  };

  // -------------------------------------------------------------------------
  // 1. Convert any legacy ExpenseEntry(account === 'loan') + auto-linked LoanEntry
  //    into ONE single DebtTransaction(isLoanExpense: true), deduplicating against
  //    existing DebtTransactions if one already exists.
  // -------------------------------------------------------------------------
  const legacyLoanExpenses = expenses.filter((e) => e.account === 'loan');
  const loanIdsToRemove = new Set<string>();
  const expenseIdsToRemove = new Set<string>();
  const repaymentIdsToRemove = new Set<string>();

  for (const lexp of legacyLoanExpenses) {
    const linkedLoan = loans.find(
      (l) => l.id === lexp.linkedLoanId || l.linkedExpenseId === lexp.id
    );
    const linkedRepayments = linkedLoan
      ? loanRepayments.filter((r) => r.loanId === linkedLoan.id)
      : [];

    const inferredName =
      linkedLoan?.lenderName ||
      extractFriendNameFromLoanNote(lexp.note) ||
      (raw.settings.language === 'en' ? 'Loan Lender' : 'ঋণদাতা');

    // Check if a matching DebtTransaction(isLoanExpense) already exists
    const lexpNoteNorm = normText(lexp.note);
    const lexpNameNorm = normText(inferredName);
    const matchingCreditTx = debtTransactions.find((tx) => {
      if (!tx.isLoanExpense) return false;
      const frName = normText(friendById.get(tx.friendId)?.name);
      const sameAmount =
        Math.abs(tx.amount - lexp.amount) < 0.01 ||
        Math.abs((tx.expensePortion ?? tx.amount) - lexp.amount) < 0.01;
      const sameDate = tx.date === lexp.date;
      const sameCategory =
        normalizeCategoryId(tx.expenseCategory || 'others') ===
        normalizeCategoryId(lexp.category);
      const txNoteNorm = normText(tx.note);
      const nameMatch = !lexpNameNorm || !frName || frName === lexpNameNorm || lexpNoteNorm.includes(frName);
      const noteMatch =
        !lexpNoteNorm ||
        !txNoteNorm ||
        txNoteNorm === lexpNoteNorm ||
        lexpNoteNorm.includes(txNoteNorm) ||
        txNoteNorm.includes(lexpNoteNorm);
      return sameAmount && sameDate && (sameCategory || noteMatch) && nameMatch;
    });

    if (matchingCreditTx) {
      // Absorb any loanRepayments that were not yet synced into matchingCreditTx.settlements
      const existingSigs = new Set(
        (matchingCreditTx.settlements || []).map(
          (s) => `${s.date}|${roundMoney(s.amount)}|${s.account}`
        )
      );
      if (!matchingCreditTx.settlements) matchingCreditTx.settlements = [];
      for (const rep of linkedRepayments) {
        const sig = `${rep.date}|${roundMoney(rep.amount)}|${rep.fromAccount}`;
        if (!existingSigs.has(sig)) {
          matchingCreditTx.settlements.push({
            id: generateSafeId('st'),
            amount: rep.amount,
            ...(rep.discountAmount && rep.discountAmount > 0
              ? {
                  discountAmount: rep.discountAmount,
                  ...(rep.discountNote ? { discountNote: rep.discountNote } : {}),
                }
              : {}),
            account: rep.fromAccount,
            date: rep.date,
            linkedExpenseId: rep.linkedExpenseId,
            createdAt: rep.createdAt || Date.now(),
          });
          existingSigs.add(sig);
        }
        repaymentIdsToRemove.add(rep.id);
        // If repayment created a linked 'loan_repayment' ExpenseEntry, mark its note/category or let reconciliation update it
      }
      if (linkedLoan) loanIdsToRemove.add(linkedLoan.id);
      expenseIdsToRemove.add(lexp.id);
      stats.mergedDuplicates++;
      stats.cleanedOrphanExpenses++;
    } else {
      // Convert orphan ExpenseEntry(account==='loan') (+ optional LoanEntry) into ONE DebtTransaction credit record
      const friend = ensureFriendByName(inferredName, 'friend');
      const totalLoanAmt = linkedLoan
        ? Math.max(lexp.amount, linkedLoan.amount)
        : lexp.amount;
      const settlements: DebtSettlement[] = linkedRepayments.map((rep) => {
        repaymentIdsToRemove.add(rep.id);
        return {
          id: generateSafeId('st'),
          amount: rep.amount,
          ...(rep.discountAmount && rep.discountAmount > 0
            ? {
                discountAmount: rep.discountAmount,
                ...(rep.discountNote ? { discountNote: rep.discountNote } : {}),
              }
            : {}),
          account: rep.fromAccount,
          date: rep.date,
          linkedExpenseId: rep.linkedExpenseId,
          createdAt: rep.createdAt || Date.now(),
        };
      });
      const newTx: DebtTransaction = {
        id: generateSafeId('dtx'),
        friendId: friend.id,
        type: 'took',
        creditKind: 'person_loan',
        amount: totalLoanAmt,
        account: linkedLoan?.receivedAccount || 'cash',
        date: lexp.date,
        dueDate: linkedLoan?.dueDate,
        note: lexp.note || linkedLoan?.note || '',
        createdAt: lexp.createdAt || Date.now(),
        isLoanExpense: true,
        expenseCategory: resolveTwoLevelCategory(lexp.category, lexp.subCategory, raw.customCategories, raw.customParentCategories).category,
        expenseSubCategory: resolveTwoLevelCategory(lexp.category, lexp.subCategory, raw.customCategories, raw.customParentCategories).subCategory,
        expensePortion: lexp.amount,
        extraCashAmount: Math.max(0, roundMoney(totalLoanAmt - lexp.amount)),
        extraCashAccount:
          totalLoanAmt > lexp.amount
            ? linkedLoan?.receivedAccount || 'cash'
            : undefined,
        settlements,
      };
      debtTransactions.push(newTx);
      if (linkedLoan) loanIdsToRemove.add(linkedLoan.id);
      expenseIdsToRemove.add(lexp.id);
      stats.cleanedOrphanExpenses++;
    }
  }

  // Also check any LoanEntry marked isAutoFromLoanExpense that didn't match an existing lexp
  for (const loan of loans) {
    if (loan.isAutoFromLoanExpense && !loanIdsToRemove.has(loan.id)) {
      loanIdsToRemove.add(loan.id);
      for (const rep of loanRepayments) {
        if (rep.loanId === loan.id) repaymentIdsToRemove.add(rep.id);
      }
      stats.mergedDuplicates++;
    }
  }

  if (expenseIdsToRemove.size > 0) {
    expenses = expenses.filter((e) => !expenseIdsToRemove.has(e.id));
  }
  if (loanIdsToRemove.size > 0) {
    loans = loans.filter((l) => !loanIdsToRemove.has(l.id));
  }
  if (repaymentIdsToRemove.size > 0) {
    loanRepayments = loanRepayments.filter((r) => !repaymentIdsToRemove.has(r.id));
  }

  // -------------------------------------------------------------------------
  // 2. Deduplicate twin DebtTransaction(isLoanExpense === true) records
  //    (same friendId, date, amount, category/note)
  // -------------------------------------------------------------------------
  const creditTwinsMap = new Map<string, DebtTransaction>();
  const dedupedDebtTxs: DebtTransaction[] = [];
  const mergedTxIdRemap = new Map<string, string>();

  // Sort oldest-created first so primary record is deterministic
  const sortedTxs = [...debtTransactions].sort(
    (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
  );

  for (const tx of sortedTxs) {
    if (!tx.isLoanExpense) {
      dedupedDebtTxs.push(tx);
      continue;
    }

    const kind = getCreditKind(tx, friendById);
    tx.creditKind = kind;
    const key = [
      tx.friendId,
      kind,
      tx.date,
      roundMoney(tx.amount).toFixed(2),
      roundMoney(tx.isSplitExpenseDebt ? 0 : tx.expensePortion ?? tx.amount).toFixed(2),
      normalizeCategoryId(tx.expenseCategory || 'others'),
      normText(tx.note),
      tx.isSplitExpenseDebt ? `split:${tx.linkedSplitExpenseId || tx.id}` : '',
    ].join('||');

    const survivor = creditTwinsMap.get(key);
    if (!survivor) {
      creditTwinsMap.set(key, tx);
      dedupedDebtTxs.push(tx);
    } else {
      // Merge settlements from duplicate twin into survivor without exceeding amount
      if (!survivor.settlements) survivor.settlements = [];
      const existingIds = new Set(survivor.settlements.map((s) => s.id));
      const existingSigs = new Set(
        survivor.settlements.map(
          (s) => `${s.date}|${roundMoney(s.amount)}|${roundMoney(s.discountAmount || 0)}|${s.account}`
        )
      );
      for (const st of tx.settlements || []) {
        const sig = `${st.date}|${roundMoney(st.amount)}|${roundMoney(st.discountAmount || 0)}|${st.account}`;
        if (!existingIds.has(st.id) && !existingSigs.has(sig)) {
          survivor.settlements.push(st);
          existingIds.add(st.id);
          existingSigs.add(sig);
        }
      }
      if (!survivor.dueDate && tx.dueDate) survivor.dueDate = tx.dueDate;
      mergedTxIdRemap.set(tx.id, survivor.id);
      stats.mergedDuplicates++;
    }
  }

  debtTransactions = dedupedDebtTxs;
  if (mergedTxIdRemap.size > 0) {
    expenses = expenses.map((e) => {
      const nextLinkedDebtTxId =
        e.linkedDebtTxId && mergedTxIdRemap.has(e.linkedDebtTxId)
          ? mergedTxIdRemap.get(e.linkedDebtTxId)
          : e.linkedDebtTxId;
      const nextSplit = e.paymentSplit?.map((p) =>
        p.debtTxId && mergedTxIdRemap.has(p.debtTxId)
          ? { ...p, debtTxId: mergedTxIdRemap.get(p.debtTxId) }
          : p
      );
      if (nextLinkedDebtTxId !== e.linkedDebtTxId || nextSplit) {
        return {
          ...e,
          linkedDebtTxId: nextLinkedDebtTxId,
          ...(nextSplit ? { paymentSplit: nextSplit } : {}),
        };
      }
      return e;
    });
  }

  // -------------------------------------------------------------------------
  // 3. Handle split settled-vs-open twin: if a friend has surplus 'repayment_paid'
  //    transactions (beyond ordinary cash 'took' debts) whose amount & date match
  //    an open credit record, merge that payment into the credit record so both
  //    views agree cleanly.
  // -------------------------------------------------------------------------
  const debtTxsToDrop = new Set<string>();
  for (const friend of friends) {
    const ordinaryTook = debtTransactions
      .filter((t) => t.friendId === friend.id && !t.isLoanExpense && !t.isBazarExtra && t.type === 'took')
      .reduce((s, t) => s + t.amount, 0);
    const repays = debtTransactions
      .filter((t) => t.friendId === friend.id && !t.isLoanExpense && !t.isBazarExtra && t.type === 'repayment_paid')
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
    const totalRepayPaid = repays.reduce(
      (s, t) => s + t.amount + (t.discountAmount || 0),
      0
    );

    let excessRepay = roundMoney(totalRepayPaid - ordinaryTook);
    if (excessRepay > 0.01) {
      const openCredits = debtTransactions.filter(
        (t) =>
          t.friendId === friend.id &&
          t.isLoanExpense &&
          getCreditRemaining(t) > 0
      );
      for (const rep of [...repays].reverse()) {
        if (excessRepay <= 0.01) break;
        const repCleared = roundMoney(rep.amount + (rep.discountAmount || 0));
        const target = openCredits.find(
          (c) =>
            !debtTxsToDrop.has(rep.id) &&
            c.date <= rep.date &&
            Math.abs(getCreditRemaining(c) - repCleared) < 0.01
        );
        if (target) {
          if (!target.settlements) target.settlements = [];
          target.settlements.push({
            id: generateSafeId('st'),
            amount: rep.amount,
            ...(rep.discountAmount && rep.discountAmount > 0
              ? {
                  discountAmount: rep.discountAmount,
                  ...(rep.discountNote ? { discountNote: rep.discountNote } : {}),
                }
              : {}),
            account: rep.account,
            date: rep.date,
            linkedExpenseId: rep.linkedExpenseId,
            createdAt: rep.createdAt || Date.now(),
          });
          debtTxsToDrop.add(rep.id);
          excessRepay = roundMoney(excessRepay - repCleared);
          stats.mergedDuplicates++;
        }
      }
    }
  }
  if (debtTxsToDrop.size > 0) {
    debtTransactions = debtTransactions.filter((t) => !debtTxsToDrop.has(t.id));
  }

  // -------------------------------------------------------------------------
  // 4. Sanitize settlements per credit record (cap at tx.amount, deduplicate
  //    settlement entries & linked ExpenseEntry twins, recompute settledDate)
  // -------------------------------------------------------------------------
  const seenExpenseSettlementIds = new Set<string>();
  const cleanedExpenses: ExpenseEntry[] = [];
  for (const exp of expenses) {
    if (exp.linkedDebtSettlementId) {
      if (seenExpenseSettlementIds.has(exp.linkedDebtSettlementId)) {
        stats.cleanedOrphanExpenses++;
        continue;
      }
      seenExpenseSettlementIds.add(exp.linkedDebtSettlementId);
    }
    cleanedExpenses.push(exp);
  }
  expenses = cleanedExpenses;

  const expenseMap = new Map<string, ExpenseEntry>();
  for (const exp of expenses) expenseMap.set(exp.id, exp);

  const validSettlementIds = new Set<string>();
  for (const tx of debtTransactions) {
    if (!tx.isLoanExpense) continue;
    const friend = friendById.get(tx.friendId);
    const kind = getCreditKind(tx, friendById);
    tx.creditKind = kind;
    if (kind === 'store_credit' && friend && friend.partyType !== 'store') {
      friend.partyType = 'store';
    }

    const expPortion = tx.isSplitExpenseDebt
      ? 0
      : typeof tx.expensePortion === 'number' && Number.isFinite(tx.expensePortion)
        ? Math.max(0, Math.min(tx.amount, roundMoney(tx.expensePortion)))
        : tx.amount;
    tx.expensePortion = expPortion;
    tx.extraCashAmount = tx.isSplitExpenseDebt ? 0 : Math.max(0, roundMoney(tx.amount - expPortion));
    if (tx.isSplitExpenseDebt) {
      tx.extraCashAccount = undefined;
    }
    const resolvedPair = resolveTwoLevelCategory(
      tx.expenseCategory || 'others',
      tx.expenseSubCategory,
      raw.customCategories,
      raw.customParentCategories
    );
    const savedCategory = resolvedPair.category;
    const savedSubCategory = resolvedPair.subCategory;
    tx.expenseCategory = savedCategory;
    tx.expenseSubCategory = savedSubCategory;

    const rawSettlements = tx.settlements || [];
    const seenStIds = new Set<string>();
    const keptSettlements: DebtSettlement[] = [];
    let runningSettledTotal = 0;
    let runningExpPortionPaid = 0;

    for (const st of rawSettlements) {
      if (seenStIds.has(st.id)) {
        stats.syncedSettlements++;
        continue;
      }
      seenStIds.add(st.id);
      const avail = Math.max(0, roundMoney(tx.amount - runningSettledTotal));
      if (avail <= 0) {
        if (st.linkedExpenseId) {
          expenseIdsToRemove.add(st.linkedExpenseId);
          expenses = expenses.filter((e) => e.id !== st.linkedExpenseId);
        }
        stats.syncedSettlements++;
        continue;
      }
      const remExpBeforeDisc = Math.max(0, roundMoney(expPortion - runningExpPortionPaid));
      const rawDisc = Math.max(0, roundMoney(Number(st.discountAmount) || 0));
      const disc = Math.min(avail, rawDisc);
      const expDisc = Math.min(remExpBeforeDisc, disc);
      const availAfterDisc = Math.max(0, roundMoney(avail - disc));
      const clampedAmt = Math.min(availAfterDisc, Math.max(0, roundMoney(Number(st.amount) || 0)));
      if (clampedAmt <= 0 && disc <= 0) {
        if (st.linkedExpenseId) {
          expenseIdsToRemove.add(st.linkedExpenseId);
          expenses = expenses.filter((e) => e.id !== st.linkedExpenseId);
        }
        stats.syncedSettlements++;
        continue;
      }
      const remExpPortion = Math.max(0, roundMoney(remExpBeforeDisc - expDisc));
      const expPaidHere = Math.min(clampedAmt, remExpPortion);
      const extraPaidHere = Math.max(0, roundMoney(clampedAmt - expPaidHere));

      let linkedExp = st.linkedExpenseId ? expenseMap.get(st.linkedExpenseId) : undefined;
      if (expPaidHere > 0 && !linkedExp) {
        // Recover missing linkedExpenseId or search matching expense
        linkedExp = expenses.find(
          (e) => e.linkedDebtSettlementId === st.id && e.linkedDebtTxId === tx.id
        );
      }

      if (expPaidHere > 0) {
        const expectedNote = formatSettlementExpenseNote(
          tx.note,
          friend?.name || '',
          kind === 'store_credit',
          raw.settings.language
        );
        if (linkedExp) {
          linkedExp.amount = expPaidHere;
          linkedExp.category = savedCategory;
          linkedExp.subCategory = savedSubCategory;
          linkedExp.account = st.account;
          linkedExp.date = st.date;
          linkedExp.note = expectedNote;
          linkedExp.linkedDebtTxId = tx.id;
          linkedExp.linkedDebtSettlementId = st.id;
          linkedExp.linkedBatchId = st.batchId;
          linkedExp.isStoreCreditPayment = kind === 'store_credit';
        } else {
          const newExpId = st.linkedExpenseId || generateSafeId('exp');
          const createdExp: ExpenseEntry = {
            id: newExpId,
            amount: expPaidHere,
            category: savedCategory,
            subCategory: savedSubCategory,
            account: st.account,
            date: st.date,
            note: expectedNote,
            createdAt: st.createdAt || Date.now(),
            linkedDebtTxId: tx.id,
            linkedDebtSettlementId: st.id,
            linkedBatchId: st.batchId,
            isStoreCreditPayment: kind === 'store_credit',
          };
          expenses.push(createdExp);
          expenseMap.set(createdExp.id, createdExp);
          linkedExp = createdExp;
          stats.syncedSettlements++;
        }
      } else if (linkedExp) {
        expenses = expenses.filter((e) => e.id !== linkedExp!.id);
        expenseMap.delete(linkedExp.id);
        linkedExp = undefined;
        stats.syncedSettlements++;
      }

      runningSettledTotal = roundMoney(runningSettledTotal + clampedAmt + disc);
      runningExpPortionPaid = roundMoney(runningExpPortionPaid + expPaidHere + expDisc);
      validSettlementIds.add(st.id);

      const nextSt: DebtSettlement = {
        ...st,
        amount: clampedAmt,
        linkedExpenseId: linkedExp?.id,
        expensePortionPaid: expPaidHere,
        extraCashPortionPaid: extraPaidHere,
      };
      if (disc > 0) {
        nextSt.discountAmount = disc;
        const cleanDiscNote =
          typeof st.discountNote === 'string' && st.discountNote.trim()
            ? st.discountNote.trim()
            : undefined;
        if (cleanDiscNote) {
          nextSt.discountNote = cleanDiscNote;
        } else {
          delete nextSt.discountNote;
        }
      } else {
        delete nextSt.discountAmount;
        delete nextSt.discountNote;
      }
      keptSettlements.push(nextSt);
    }

    tx.settlements = keptSettlements;
    const rem = getCreditRemaining(tx);
    if (rem > 0) {
      if (tx.settledDate) {
        tx.settledDate = undefined;
        stats.syncedSettlements++;
      }
    } else if (keptSettlements.length > 0) {
      const latestDate = keptSettlements
        .map((s) => s.date)
        .sort()
        .slice(-1)[0];
      tx.settledDate = latestDate;
    }
  }

  // Remove any orphan linked settlement expenses pointing to deleted settlements
  const beforeOrphanFilter = expenses.length;
  expenses = expenses.filter(
    (e) =>
      !e.linkedDebtSettlementId ||
      validSettlementIds.has(e.linkedDebtSettlementId)
  );
  if (expenses.length < beforeOrphanFilter) {
    stats.cleanedOrphanExpenses += beforeOrphanFilter - expenses.length;
  }

  // -------------------------------------------------------------------------
  // 5. Migrate legacy Bazar gas cylinder items under services -> svc_gas_fuel
  //    without losing purchase history or price tracking metadata
  // -------------------------------------------------------------------------
  const bazarItemMeta = { ...(raw.bazarItemMeta || {}) };
  const migrateKey = (
    oldKey: string | undefined,
    newL2Id: string,
    newCatalogId: string | undefined,
    name: string
  ): string | undefined => {
    const newKey = `${newCatalogId ? `cat:${newCatalogId}` : `name:${normText(name)}`}`;
    if (oldKey && oldKey !== newKey && bazarItemMeta[oldKey]) {
      const prevMeta = bazarItemMeta[oldKey];
      const targetMeta = bazarItemMeta[newKey];
      if (!targetMeta) {
        bazarItemMeta[newKey] = prevMeta;
      } else {
        const totalCount = (targetMeta.count || 0) + (prevMeta.count || 0);
        const totalCost =
          (targetMeta.avgPrice || 0) * (targetMeta.count || 0) +
          (prevMeta.avgPrice || 0) * (prevMeta.count || 0);
        bazarItemMeta[newKey] = {
          ...prevMeta,
          ...targetMeta,
          count: totalCount,
          avgPrice: totalCount > 0 ? roundMoney(totalCost / totalCount) : targetMeta.avgPrice,
          lastPrice: targetMeta.lastPrice || prevMeta.lastPrice,
          shopName: targetMeta.shopName || prevMeta.shopName,
        };
      }
    }
    void newL2Id;
    return newKey;
  };

  const bazarList = (raw.bazarList || []).map((it) => {
    if (!isLegacyGasItem(it.l1Id, it.l2Id, it.name, it.catalogId)) return it;
    const matchedCat = matchGasCatalogId(it.name) || it.catalogId || 'gas_lpg_refill';
    stats.migratedGasItems++;
    return {
      ...it,
      l1Id: 'services',
      l2Id: 'svc_gas_fuel',
      catalogId: matchedCat,
      unit: it.unit || ('pcs' as const),
    };
  });

  const bazarPurchaseLog = (raw.bazarPurchaseLog || []).map((rec) => {
    if (!isLegacyGasItem(rec.l1Id, rec.l2Id, rec.name)) return rec;
    const matchedCat = matchGasCatalogId(rec.name) || 'gas_lpg_refill';
    const nextKey = migrateKey(rec.itemKey, 'svc_gas_fuel', matchedCat, rec.name);
    stats.migratedGasItems++;
    return {
      ...rec,
      l1Id: 'services',
      l2Id: 'svc_gas_fuel',
      itemKey: nextKey || rec.itemKey,
    };
  });

  const bazarHistory = (raw.bazarHistory || []).map((trip) => ({
    ...trip,
    items: (trip.items || []).map((it) => {
      if (!isLegacyGasItem(it.l1Id, it.l2Id, it.name)) return it;
      stats.migratedGasItems++;
      return {
        ...it,
        l1Id: 'services',
        l2Id: 'svc_gas_fuel',
      };
    }),
  }));

  const bazarTemplates = (raw.bazarTemplates || []).map((tpl) => ({
    ...tpl,
    items: (tpl.items || []).map((it) => {
      if (!isLegacyGasItem(it.l1Id, it.l2Id, it.name, it.catalogId)) return it;
      const matchedCat = matchGasCatalogId(it.name) || it.catalogId || 'gas_lpg_refill';
      stats.migratedGasItems++;
      return {
        ...it,
        l1Id: 'services',
        l2Id: 'svc_gas_fuel',
        catalogId: matchedCat,
      };
    }),
  }));

  // -------------------------------------------------------------------------
  // 6. Reconcile EstimatedExpenseItem & UpcomingItem <-> ExpenseEntry & DebtTransaction links
  // -------------------------------------------------------------------------
  let estimatedExpenses: EstimatedExpenseItem[] = (raw.estimatedExpenses || []).map((est) => ({
    ...est,
    ...(est.linkedEstimatedIds ? { linkedEstimatedIds: [...est.linkedEstimatedIds] } : {}),
    ...(est.linkedDebtTxIds ? { linkedDebtTxIds: [...est.linkedDebtTxIds] } : {}),
  }));
  const estById = new Map<string, EstimatedExpenseItem>();
  for (const est of estimatedExpenses) estById.set(est.id, est);

  let upcoming: UpcomingItem[] = (raw.upcoming || []).map((up) => ({
    ...up,
    ...(up.linkedExpenseIds ? { linkedExpenseIds: [...up.linkedExpenseIds] } : {}),
    ...(up.linkedDebtTxIds ? { linkedDebtTxIds: [...up.linkedDebtTxIds] } : {}),
  }));
  const upById = new Map<string, UpcomingItem>();
  for (const up of upcoming) upById.set(up.id, up);

  // Clear dangling linkedEstimatedId / linkedUpcomingId on expenses pointing to deleted or pending items
  expenses = expenses.map((e) => {
    let next = e;
    if (e.linkedEstimatedId) {
      const est = estById.get(e.linkedEstimatedId);
      if (!est || !est.completed) {
        stats.syncedSettlements++;
        next = { ...next, linkedEstimatedId: undefined };
      }
    }
    if (next.linkedUpcomingId) {
      const up = upById.get(next.linkedUpcomingId);
      if (!up || !up.completed) {
        stats.syncedSettlements++;
        next = { ...next, linkedUpcomingId: undefined };
      }
    }
    return next;
  });

  // Clear dangling linkedEstimatedId / linkedUpcomingId on debtTransactions pointing to deleted or pending items
  for (let i = 0; i < debtTransactions.length; i++) {
    let dt = debtTransactions[i];
    if (dt.linkedEstimatedId) {
      const est = estById.get(dt.linkedEstimatedId);
      if (!est || !est.completed) {
        stats.syncedSettlements++;
        dt = { ...dt, linkedEstimatedId: undefined };
        debtTransactions[i] = dt;
      }
    }
    if (dt.linkedUpcomingId) {
      const up = upById.get(dt.linkedUpcomingId);
      if (!up || !up.completed) {
        stats.syncedSettlements++;
        dt = { ...dt, linkedUpcomingId: undefined };
        debtTransactions[i] = dt;
      }
    }
  }

  // Sync completed estimated items that were linked to existing expenses or loan/credit debt records
  estimatedExpenses = estimatedExpenses.map((est) => {
    if (!est.completed) return est;
    if (isEstimatedLinkedFromExisting(est)) {
      const nextEst = recomputeEstimatedFromExpenses(est, expenses, debtTransactions);
      if (
        nextEst.completed !== est.completed ||
        nextEst.actualAmount !== est.actualAmount ||
        (nextEst.linkedEstimatedIds?.length || 0) !== (est.linkedEstimatedIds?.length || 0) ||
        (nextEst.linkedDebtTxIds?.length || 0) !== (est.linkedDebtTxIds?.length || 0)
      ) {
        stats.syncedSettlements++;
      }
      return nextEst;
    }
    const linkedIds = getEstimatedLinkedExpenseIds(est);
    const hasLinked = expenses.some(
      (e) =>
        e.account !== 'loan' &&
        (e.account as string) !== 'credit' &&
        (e.linkedEstimatedId === est.id || linkedIds.includes(e.id))
    );
    if (!hasLinked && (est.linkedExpenseId || (est.linkedEstimatedIds?.length || 0) > 0)) {
      stats.syncedSettlements++;
      return resetEstimatedToPending(est);
    }
    return est;
  });

  // Sync completed Fixed Bills (UpcomingItem) that were linked to existing expenses or loan/credit debt records
  const repairFallbackAccount = raw.settings?.lastUsedAccount || 'cash';
  upcoming = upcoming.map((up) => {
    if (!up.completed) return up;
    if (isUpcomingLinkedFromExisting(up)) {
      const nextUp = recomputeUpcomingFromExpenses(
        up,
        expenses,
        debtTransactions,
        repairFallbackAccount
      );
      if (
        nextUp.completed !== up.completed ||
        nextUp.paidAmount !== up.paidAmount ||
        (nextUp.linkedExpenseIds?.length || 0) !== (up.linkedExpenseIds?.length || 0) ||
        (nextUp.linkedDebtTxIds?.length || 0) !== (up.linkedDebtTxIds?.length || 0)
      ) {
        stats.syncedSettlements++;
      }
      return nextUp;
    }
    const linkedIds = getUpcomingLinkedExpenseIds(up);
    const hasLinked = expenses.some(
      (e) =>
        e.account !== 'loan' &&
        (e.account as string) !== 'credit' &&
        (e.linkedUpcomingId === up.id || linkedIds.includes(e.id))
    );
    const hasConvDebt =
      Boolean(up.convertedDebtTxId) &&
      debtTransactions.some((t) => t.id === up.convertedDebtTxId);
    if (
      !hasLinked &&
      !hasConvDebt &&
      (up.convertedExpenseId ||
        up.convertedDebtTxId ||
        (up.linkedExpenseIds?.length || 0) > 0)
    ) {
      stats.syncedSettlements++;
      return resetUpcomingToPending(up);
    }
    return up;
  });

  const repairedData: HisabData = {
    ...raw,
    friends,
    expenses,
    upcoming,
    estimatedExpenses,
    loans,
    loanRepayments,
    debtTransactions,
    bazarList,
    bazarPurchaseLog,
    bazarHistory,
    bazarTemplates,
    bazarItemMeta,
  };

  const totalFixes =
    stats.mergedDuplicates +
    stats.cleanedOrphanExpenses +
    stats.syncedSettlements +
    stats.migratedGasItems;

  const summaryBn =
    stats.mergedDuplicates > 0
      ? `${stats.mergedDuplicates}টি ডুপ্লিকেট একত্র করা হয়েছে`
      : totalFixes > 0
        ? `মোট ${totalFixes}টি রেকর্ড ঠিক করা হয়েছে`
        : 'কোনো ডুপ্লিকেট পাওয়া যায়নি';

  const summaryEn =
    stats.mergedDuplicates > 0
      ? `${stats.mergedDuplicates} duplicate(s) merged`
      : totalFixes > 0
        ? `${totalFixes} record(s) repaired`
        : 'No duplicates found';

  return {
    data: repairedData,
    stats,
    totalFixes,
    summaryBn,
    summaryEn,
  };
}
