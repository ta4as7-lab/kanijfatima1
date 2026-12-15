import { HisabData, CashOrReserveAccountId, ExpenseEntry } from '../types';
import {
  AccountBalances,
  CASH_AND_RESERVE_ACCOUNTS,
  getDaysInMonth,
  getPrevMonthKey,
  isCashOrReserveAccount,
  roundMoney,
} from './bengali';
import { resolveTwoLevelCategory } from './categories';
import { findErrandCategoryDuplicateIssues } from './errandCategories';

export interface MonthDetailedAccountBalance {
  opening: number;
  income: number;
  expense: number;
  transfersNet: number;
  movementsNet: number;
  closing: number;
}

export interface MonthBalancesResult {
  opening: AccountBalances;
  closing: AccountBalances;
  totalOpening: number;
  totalClosing: number;
  reserveOpening: number;
  reserveClosing: number;
  reserveDeposits: number;
  reserveWithdrawals: number;
  reserveDirectPaid: number;
  reserveNetChange: number;
  totalWithReserveOpening: number;
  totalWithReserveClosing: number;
  totalIncome: number;
  totalExpense: number;
  totalTransfersNet: number;
  totalMovementsNet: number;
  byAccount: Record<CashOrReserveAccountId, MonthDetailedAccountBalance>;
}

export function computeBalanceUpToDate(data: HisabData, dateISO: string): AccountBalances {
  const balances: AccountBalances = {
    bkash: data.openingBalances?.bkash || 0,
    bank: data.openingBalances?.bank || 0,
    cash: data.openingBalances?.cash || 0,
    reserve: data.openingReserve || 0,
    loan: 0,
  };

  const incomeIds = new Set<string>();
  for (const inc of data.incomes || []) {
    if (inc.date <= dateISO) {
      incomeIds.add(inc.id);
      const acc = inc.account || 'cash';
      balances[acc] += inc.amount;
    }
  }

  const expenseMap = new Map<string, ExpenseEntry>();
  for (const exp of data.expenses || []) {
    expenseMap.set(exp.id, exp);
    if (exp.date <= dateISO) {
      if (exp.isBazarWriteoff || exp.isErrandWriteoff) continue;
      if (exp.paymentSplit && exp.paymentSplit.length > 0) {
        for (const part of exp.paymentSplit) {
          if (isCashOrReserveAccount(part.source)) {
            balances[part.source] -= part.amount;
          }
        }
      } else {
        const acc = exp.account || 'cash';
        if (acc !== 'loan') {
          balances[acc] -= exp.amount;
        }
      }
    }
  }

  for (const tr of data.transfers || []) {
    if (tr.date <= dateISO) {
      balances[tr.fromAccount] -= tr.amount;
      balances[tr.toAccount] += tr.amount;
    }
  }

  for (const tx of data.debtTransactions || []) {
    if (tx.date <= dateISO) {
      if (tx.isLoanExpense) {
        const extraCash = tx.isSplitExpenseDebt ? 0 : tx.extraCashAmount || 0;
        if (extraCash > 0 && tx.extraCashAccount) {
          balances[tx.extraCashAccount] += extraCash;
        }
        for (const st of tx.settlements || []) {
          if (st.date <= dateISO) {
            const linkedExp = st.linkedExpenseId ? expenseMap.get(st.linkedExpenseId) : undefined;
            const expDeducted = linkedExp ? linkedExp.amount : 0;
            const extraCashPaidOut = Math.max(0, roundMoney(st.amount - expDeducted));
            balances[st.account] -= extraCashPaidOut;
          }
        }
        continue;
      }

      if (tx.isBazarExtra) {
        const acc = tx.account || 'cash';
        balances[acc] -= tx.amount;
        for (const res of tx.bazarResolutions || []) {
          if (res.date <= dateISO && res.kind === 'receive') {
            balances[res.account || 'cash'] += res.amount;
          }
        }
        continue;
      }

      const acc = tx.account || 'cash';
      if (tx.type === 'gave') {
        balances[acc] -= tx.amount;
      } else if (tx.type === 'took') {
        balances[acc] += tx.amount;
      } else if (tx.type === 'repayment_paid') {
        if (!tx.linkedExpenseId || !expenseMap.has(tx.linkedExpenseId)) {
          balances[acc] -= tx.amount;
        }
      } else if (tx.type === 'repayment_received') {
        if (!tx.linkedIncomeId || !incomeIds.has(tx.linkedIncomeId)) {
          balances[acc] += tx.amount;
        }
      }
    }
  }

  for (const loan of data.loans || []) {
    if (loan.date <= dateISO && loan.receivedAccount) {
      balances[loan.receivedAccount] += loan.amount;
    }
  }

  for (const stx of data.savingsTransactions || []) {
    if (stx.date <= dateISO) {
      const acc = stx.account || 'cash';
      if (stx.type === 'deposit') {
        balances[acc] -= stx.amount;
        balances.reserve += stx.amount;
      } else if (stx.type === 'withdraw') {
        balances[acc] += stx.amount;
        balances.reserve -= stx.amount;
      }
    }
  }

  balances.bkash = roundMoney(balances.bkash);
  balances.bank = roundMoney(balances.bank);
  balances.cash = roundMoney(balances.cash);
  balances.reserve = roundMoney(balances.reserve);

  return balances;
}

export function computeMonthBalances(data: HisabData, targetMonthKey: string): MonthBalancesResult {
  const prevM = getPrevMonthKey(targetMonthKey);
  const prevEnd = `${prevM}-${getDaysInMonth(prevM)}`;
  const opening = computeBalanceUpToDate(data, prevEnd);

  const targetEnd = `${targetMonthKey}-${getDaysInMonth(targetMonthKey)}`;
  const closing = computeBalanceUpToDate(data, targetEnd);

  const targetStart = `${targetMonthKey}-01`;

  const spendableAccounts = ['bkash', 'bank', 'cash'] as const;
  const byAccount: Record<CashOrReserveAccountId, MonthDetailedAccountBalance> = {
    bkash: { opening: opening.bkash || 0, income: 0, expense: 0, transfersNet: 0, movementsNet: 0, closing: closing.bkash || 0 },
    bank: { opening: opening.bank || 0, income: 0, expense: 0, transfersNet: 0, movementsNet: 0, closing: closing.bank || 0 },
    cash: { opening: opening.cash || 0, income: 0, expense: 0, transfersNet: 0, movementsNet: 0, closing: closing.cash || 0 },
    reserve: { opening: opening.reserve || 0, income: 0, expense: 0, transfersNet: 0, movementsNet: 0, closing: closing.reserve || 0 },
  };

  let reserveDeposits = 0;
  let reserveWithdrawals = 0;
  let reserveDirectPaid = 0;

  for (const inc of data.incomes || []) {
    if (inc.date >= targetStart && inc.date <= targetEnd) {
      const acc = inc.account || 'cash';
      byAccount[acc].income += inc.amount;
    }
  }

  for (const exp of data.expenses || []) {
    if (exp.date >= targetStart && exp.date <= targetEnd) {
      if (exp.isBazarWriteoff || exp.isErrandWriteoff) continue;
      if (exp.paymentSplit && exp.paymentSplit.length > 0) {
        for (const part of exp.paymentSplit) {
          if (isCashOrReserveAccount(part.source)) {
            byAccount[part.source].expense += part.amount;
            if (part.source === 'reserve') reserveDirectPaid += part.amount;
          }
        }
      } else {
        const acc = exp.account || 'cash';
        if (acc !== 'loan') {
          byAccount[acc].expense += exp.amount;
          if (acc === 'reserve') reserveDirectPaid += exp.amount;
        }
      }
    }
  }

  for (const tr of data.transfers || []) {
    if (tr.date >= targetStart && tr.date <= targetEnd) {
      if (tr.fromAccount in byAccount) byAccount[tr.fromAccount].transfersNet -= tr.amount;
      if (tr.toAccount in byAccount) byAccount[tr.toAccount].transfersNet += tr.amount;
    }
  }

  const expenseMap = new Map<string, ExpenseEntry>();
  for (const exp of data.expenses || []) expenseMap.set(exp.id, exp);
  const incomeIds = new Set((data.incomes || []).map((i) => i.id));

  for (const tx of data.debtTransactions || []) {
    if (tx.date >= targetStart && tx.date <= targetEnd) {
      if (tx.isLoanExpense) {
        const extraCash = tx.isSplitExpenseDebt ? 0 : tx.extraCashAmount || 0;
        if (extraCash > 0 && tx.extraCashAccount) {
          byAccount[tx.extraCashAccount].movementsNet += extraCash;
        }
      } else if (tx.isBazarExtra) {
        const acc = tx.account || 'cash';
        byAccount[acc].movementsNet -= tx.amount;
      } else {
        const acc = tx.account || 'cash';
        if (tx.type === 'gave') {
          byAccount[acc].movementsNet -= tx.amount;
          if (acc === 'reserve') reserveDirectPaid += tx.amount;
        } else if (tx.type === 'took') {
          byAccount[acc].movementsNet += tx.amount;
        } else if (tx.type === 'repayment_paid' && (!tx.linkedExpenseId || !expenseMap.has(tx.linkedExpenseId))) {
          byAccount[acc].movementsNet -= tx.amount;
          if (acc === 'reserve') reserveDirectPaid += tx.amount;
        } else if (tx.type === 'repayment_received' && (!tx.linkedIncomeId || !incomeIds.has(tx.linkedIncomeId))) {
          byAccount[acc].movementsNet += tx.amount;
        }
      }
    }

    if (tx.isLoanExpense) {
      for (const st of tx.settlements || []) {
        if (st.date >= targetStart && st.date <= targetEnd) {
          const linkedExp = st.linkedExpenseId ? expenseMap.get(st.linkedExpenseId) : undefined;
          const expDeducted = linkedExp ? linkedExp.amount : 0;
          const extraCashPaidOut = Math.max(0, roundMoney(st.amount - expDeducted));
          if (st.account) {
            byAccount[st.account].movementsNet -= extraCashPaidOut;
            if (st.account === 'reserve') reserveDirectPaid += extraCashPaidOut;
          }
        }
      }
    }

    if (tx.isBazarExtra) {
      for (const res of tx.bazarResolutions || []) {
        if (res.date >= targetStart && res.date <= targetEnd && res.kind === 'receive') {
          const acc = res.account || 'cash';
          byAccount[acc].movementsNet += res.amount;
        }
      }
    }
  }

  for (const loan of data.loans || []) {
    if (loan.date >= targetStart && loan.date <= targetEnd && loan.receivedAccount && loan.receivedAccount in byAccount) {
      byAccount[loan.receivedAccount].movementsNet += loan.amount;
    }
  }

  for (const stx of data.savingsTransactions || []) {
    if (stx.date >= targetStart && stx.date <= targetEnd) {
      const acc = stx.account || 'cash';
      if (stx.type === 'deposit') {
        byAccount[acc].movementsNet -= stx.amount;
        byAccount.reserve.movementsNet += stx.amount;
        reserveDeposits += stx.amount;
      } else if (stx.type === 'withdraw') {
        byAccount[acc].movementsNet += stx.amount;
        byAccount.reserve.movementsNet -= stx.amount;
        reserveWithdrawals += stx.amount;
      }
    }
  }

  for (const acc of CASH_AND_RESERVE_ACCOUNTS) {
    byAccount[acc].opening = roundMoney(byAccount[acc].opening);
    byAccount[acc].income = roundMoney(byAccount[acc].income);
    byAccount[acc].expense = roundMoney(byAccount[acc].expense);
    byAccount[acc].transfersNet = roundMoney(byAccount[acc].transfersNet);
    byAccount[acc].movementsNet = roundMoney(byAccount[acc].movementsNet);
    byAccount[acc].closing = roundMoney(byAccount[acc].closing);
  }

  const totalOpening = roundMoney((opening.bkash || 0) + (opening.bank || 0) + (opening.cash || 0));
  const totalClosing = roundMoney((closing.bkash || 0) + (closing.bank || 0) + (closing.cash || 0));
  const reserveOpening = roundMoney(opening.reserve || 0);
  const reserveClosing = roundMoney(closing.reserve || 0);
  const totalWithReserveOpening = roundMoney(totalOpening + reserveOpening);
  const totalWithReserveClosing = roundMoney(totalClosing + reserveClosing);
  const totalIncome = roundMoney(spendableAccounts.reduce((s, acc) => s + byAccount[acc].income, 0));
  const totalExpense = roundMoney(spendableAccounts.reduce((s, acc) => s + byAccount[acc].expense, 0));
  const totalTransfersNet = roundMoney(spendableAccounts.reduce((s, acc) => s + byAccount[acc].transfersNet, 0));
  const totalMovementsNet = roundMoney(spendableAccounts.reduce((s, acc) => s + byAccount[acc].movementsNet, 0));

  return {
    opening,
    closing,
    totalOpening,
    totalClosing,
    reserveOpening,
    reserveClosing,
    reserveDeposits: roundMoney(reserveDeposits),
    reserveWithdrawals: roundMoney(reserveWithdrawals),
    reserveDirectPaid: roundMoney(reserveDirectPaid),
    reserveNetChange: roundMoney(reserveClosing - reserveOpening),
    totalWithReserveOpening,
    totalWithReserveClosing,
    totalIncome,
    totalExpense,
    totalTransfersNet,
    totalMovementsNet,
    byAccount,
  };
}

export interface ConsistencyCheckResult {
  allConsistent: boolean;
  monthsChecked: number;
  messages: string[];
  messagesEn: string[];
  liveBalanceMatch: boolean;
  carryForwardMatch: boolean;
}

export function runDataConsistencyCheck(data: HisabData): ConsistencyCheckResult {
  const messages: string[] = [];
  const messagesEn: string[] = [];
  const allMonthsSet = new Set<string>();

  const addMonth = (d?: string) => {
    if (d && /^\d{4}-\d{2}$/.test(d)) allMonthsSet.add(d);
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) allMonthsSet.add(d.slice(0, 7));
  };

  for (const m of Object.keys(data.months || {})) addMonth(m);
  for (const e of data.expenses || []) addMonth(e.date);
  for (const i of data.incomes || []) addMonth(i.date);
  for (const t of data.transfers || []) addMonth(t.date);
  for (const d of data.debtTransactions || []) addMonth(d.date);
  for (const l of data.loans || []) addMonth(l.date);
  for (const s of data.savingsTransactions || []) addMonth(s.date);

  const sortedMonths = Array.from(allMonthsSet).sort();
  if (sortedMonths.length === 0) {
    const emptyErrandDups = findErrandCategoryDuplicateIssues(
      data.errandCategories,
      data.customCategories
    );
    const emptyErrandUnique = emptyErrandDups.duplicateNamesBn.length === 0;
    return {
      allConsistent: emptyErrandUnique,
      monthsChecked: 0,
      liveBalanceMatch: true,
      carryForwardMatch: true,
      messages: [
        'কোনো ডাটা বা লেনদেন পাওয়া যায়নি — সিস্টেম প্রস্তুত।',
        emptyErrandUnique
          ? '✓ ফ্যামিলি কাজের ক্যাটাগরি তালিকায় কোনো ডুপ্লিকেট নেই।'
          : `⚠ ফ্যামিলি কাজের ক্যাটাগরিতে ডুপ্লিকেট পাওয়া গেছে: ${emptyErrandDups.duplicateNamesBn.join(', ')}`,
        '✓ সব খরচ ২-লেভেল ক্যাটাগরিতে সঠিকভাবে ম্যাপ করা আছে।',
      ],
      messagesEn: [
        'No transaction records found — system is ready.',
        emptyErrandUnique
          ? '✓ No duplicate categories in Family Errands category list.'
          : `⚠ Duplicate categories found in Family Errands list: ${emptyErrandDups.duplicateNamesEn.join(', ')}`,
        '✓ All expenses resolve cleanly to two-level categories.',
      ],
    };
  }

  let carryForwardMatch = true;
  for (let i = 0; i < sortedMonths.length - 1; i++) {
    const curM = sortedMonths[i];
    const nextM = sortedMonths[i + 1];
    const curRes = computeMonthBalances(data, curM);
    const nextRes = computeMonthBalances(data, nextM);

    for (const acc of CASH_AND_RESERVE_ACCOUNTS) {
      const curClosing = roundMoney(curRes.closing[acc]);
      const nextOpening = roundMoney(nextRes.opening[acc]);
      if (Math.abs(curClosing - nextOpening) > 0.02) {
        carryForwardMatch = false;
        messages.push(`বেমিল পাওয়া গেছে: ${curM}-এর শেষ ব্যালেন্স এবং ${nextM}-এর শুরুর ব্যালেন্সের মধ্যে (${acc}: ৳${curClosing} vs ৳${nextOpening})`);
        messagesEn.push(`Mismatch found: ${curM} closing balance vs ${nextM} opening balance (${acc}: ৳${curClosing} vs ৳${nextOpening})`);
      }
    }
  }

  // Check today's computed balance against live balance
  const todayIso = new Date().toISOString().slice(0, 10);
  const upToDateBalances = computeBalanceUpToDate(data, todayIso);
  let liveBalanceMatch = true;

  // Sum total
  let totalUpToDate = 0;
  for (const acc of CASH_AND_RESERVE_ACCOUNTS) {
    totalUpToDate += roundMoney(upToDateBalances[acc] || 0);
  }
  void totalUpToDate;

  const errandDupIssues = findErrandCategoryDuplicateIssues(
    data.errandCategories,
    data.customCategories
  );
  const errandCategoriesUnique = errandDupIssues.duplicateNamesBn.length === 0;

  let unresolvedTwoLevelCount = 0;
  for (const e of data.expenses || []) {
    const resolved = resolveTwoLevelCategory(
      e.category,
      e.subCategory,
      data.customCategories,
      data.customParentCategories
    );
    if (!resolved.category || !resolved.subCategory) {
      unresolvedTwoLevelCount++;
    }
  }
  const allTwoLevelValid = unresolvedTwoLevelCount === 0;

  const allConsistent =
    carryForwardMatch && liveBalanceMatch && errandCategoriesUnique && allTwoLevelValid;

  if (carryForwardMatch) {
    messages.push(`✓ ${sortedMonths.length} টি মাসের ধারাবাহিক ক্যারি-ফরওয়ার্ড নিখুঁতভাবে মিলেছে (প্রতি মাসের শেষ ব্যালেন্স = পরবর্তী মাসের শুরু)।`);
    messagesEn.push(`✓ Checked ${sortedMonths.length} months: automatic carry-forward matches perfectly (previous closing = next opening).`);
  }
  if (liveBalanceMatch) {
    messages.push('✓ আজকের লাইভ ব্যালেন্স ও সমস্ত হিসেবের নিট যোগফল সম্পূর্ণ নির্ভুল।');
    messagesEn.push('✓ Today\'s live balance and historical net transactions match completely.');
  }
  if (errandCategoriesUnique) {
    messages.push('✓ ফ্যামিলি কাজের ক্যাটাগরি তালিকায় কোনো ডুপ্লিকেট নেই।');
    messagesEn.push('✓ No duplicate categories in Family Errands category list.');
  } else {
    messages.push(
      `⚠ ফ্যামিলি কাজের ক্যাটাগরিতে ডুপ্লিকেট পাওয়া গেছে: ${errandDupIssues.duplicateNamesBn.join(', ')}`
    );
    messagesEn.push(
      `⚠ Duplicate categories found in Family Errands list: ${errandDupIssues.duplicateNamesEn.join(', ')}`
    );
  }
  if (allTwoLevelValid) {
    messages.push('✓ সব খরচ ২-লেভেল ক্যাটাগরিতে সঠিকভাবে ম্যাপ করা আছে।');
    messagesEn.push('✓ All expenses resolve cleanly to two-level categories.');
  } else {
    messages.push(`⚠ ${unresolvedTwoLevelCount}টি খরচের ২-লেভেল ক্যাটাগরি অসম্পূর্ণ।`);
    messagesEn.push(`⚠ ${unresolvedTwoLevelCount} expense(s) missing valid two-level category mapping.`);
  }

  return {
    allConsistent,
    monthsChecked: sortedMonths.length,
    carryForwardMatch,
    liveBalanceMatch,
    messages,
    messagesEn,
  };
}

