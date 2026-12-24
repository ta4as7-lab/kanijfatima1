import {
  AccountId,
  CashAccountId,
  CashOrReserveAccountId,
  DebtTransaction,
  HisabData,
  Language,
  ReserveAccountId,
} from '../types';
import { computeBalanceUpToDate, computeMonthBalances } from './balanceCarryForward';
import {
  ACCOUNT_COLORS,
  computeLoanTotals,
  computeMonthSummary,
  computeReserveSummary,
  daysBetween,
  formatBengaliDate,
  formatBengaliMonthYear,
  formatDigits,
  formatPercent,
  formatShortBengaliDate,
  formatTaka,
  getAccountLabel,
  getBazarExtraDebtSummary,
  getDaysInMonth,
  getDebtTxExpensePortion,
  getDebtTxExtraCash,
  getDebtTxRemaining,
  getMonthKeyFromDate,
  getPrevMonthKey,
  getTodayISO,
  isCashOrReserveAccount,
  roundMoney,
} from './bengali';
import {
  getIncomeSourceLabel,
  getParentCategoryLabel,
  getSubCategoryLabel,
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
  normalizeParentCategoryId,
  resolveTwoLevelCategory,
} from './categories';
import {
  getCreditCancelledAmount,
  getCreditDiscount,
  getCreditKind,
  getCreditPaid,
  getCreditRemaining,
  getCreditStatus,
  getCreditStatusLabel,
  isCreditRecord,
} from './creditRecords';
import { getTwoLevelCategoryEmoji } from './emoji';
import { matchesExpenseCategoryFilter } from './exports';
import {
  ALL_CASH_ACCOUNTS,
  addDaysISO,
  escapeHtml,
  formatCountUnit,
  getBazarDebtStatusMeta,
  renderCategoryBreakdownHtml,
  renderFooterHtml,
  renderHeaderHtml,
  renderLineTrendSvg,
  renderSummaryCardsHtml,
  resolveCatMapColor,
  resolveCatMapLabel,
  resolveReportTagBadgeHtml,
  resolveSubCatMapLabel,
  roundPercentsLargestRemainder,
  sanitizeFileSlug,
} from './reportHtmlPrimitives';
import {
  AccountReportPayload,
  BalanceReportPayload,
  CategoryReportPayload,
  CompactBalanceMovementRow,
  CompactCreditRecordRow,
  CompactDebtPersonSummary,
  CompactDirectLoanRow,
  CompactExpenseRow,
  CompactFamilyExtraDebtRow,
  CompactResolvedCategory,
  CompactUpcomingReportRow,
  DebtsReportPayload,
  LoansCreditReportPayload,
  MonthEndReportPayload,
  RealCostReportPayload,
  SavingsReportPayload,
  UpcomingReportPayload,
} from './reportPayload';
import { formatExpensePaymentSplitSummary, resolveDisplayNote } from './systemNotes';

/* ============================================================================
   OPTION TYPES FOR NEW REPORTS (E - M)
   ============================================================================ */

export interface BalanceReportOptions {
  mode: 'month' | 'range';
  monthKey?: string;
  fromDate?: string;
  toDate?: string;
  accountFilter?: CashOrReserveAccountId | 'all';
  lang: Language;
  includeCharts: boolean;
  includeNotes: boolean;
}

export interface DebtsReportOptions {
  mode: 'open' | 'range';
  fromDate?: string;
  toDate?: string;
  personFilter?: string;
  lang: Language;
  includeCharts: boolean;
  includeNotes: boolean;
}

export interface LoansCreditReportOptions {
  mode: 'all' | 'month' | 'range';
  monthKey?: string;
  fromDate?: string;
  toDate?: string;
  status: 'all' | 'unsettled' | 'settled';
  partyFilter?: string;
  lang: Language;
  includeCharts: boolean;
  includeNotes: boolean;
}

export interface UpcomingReportOptions {
  monthKey: string;
  part: 'both' | 'fixed' | 'estimated';
  status: 'all' | 'pending' | 'paid';
  lang: Language;
  includeCharts: boolean;
  includeNotes: boolean;
}

export interface SavingsReportOptions {
  goalFilter?: string;
  lang: Language;
  includeCharts: boolean;
  includeNotes: boolean;
}

export interface MonthEndReportOptions {
  monthKey: string;
  lang: Language;
  includeCharts: boolean;
  includeNotes: boolean;
}

export interface CategoryReportOptions {
  mode: 'month' | 'range';
  monthKey?: string;
  fromDate?: string;
  toDate?: string;
  categoryIds: string[];
  lang: Language;
  includeCharts: boolean;
  includeNotes: boolean;
}

export interface AccountReportOptions {
  account: CashOrReserveAccountId;
  mode: 'month' | 'range';
  monthKey?: string;
  fromDate?: string;
  toDate?: string;
  lang: Language;
  includeCharts: boolean;
  includeNotes: boolean;
}

export interface RealCostReportOptions {
  monthKey: string;
  lang: Language;
  includeCharts: boolean;
  includeNotes: boolean;
}

export interface BuiltHtmlReportShape {
  hasData: boolean;
  title: string;
  periodLabel: string;
  documentTitle: string;
  filenameBase: string;
  bodyHtml: string;
  lang: Language;
}

function makePartLabelSuffix(
  part: { i: number; n: number; label?: string } | undefined,
  lang: Language
): string {
  if (!part) return '';
  return ` (${
    lang === 'en'
      ? `Part ${part.i}/${part.n}`
      : `অংশ ${formatDigits(part.i, lang)}/${formatDigits(part.n, lang)}`
  })`;
}

/* ============================================================================
   SHARED LEDGER COLLECTION (mirrors AccountHistoryModal & balanceCarryForward)
   ============================================================================ */

interface LedgerMovementItem {
  d: string;
  ts: number;
  dir: 'in' | 'out';
  acc: CashOrReserveAccountId;
  kind: 'income' | 'expense' | 'transfer' | 'debt' | 'loan' | 'savings';
  title: string;
  sub: string;
  amt: number;
  n?: string;
}

function collectCashMovementsInRange(
  data: HisabData,
  from: string,
  to: string,
  accFilter: CashOrReserveAccountId | 'all',
  lang: Language,
  includeNotes: boolean
): LedgerMovementItem[] {
  const isEn = lang === 'en';
  const friendMap = new Map(data.friends.map((f) => [f.id, f.name]));
  const friendObjMap = new Map(data.friends.map((f) => [f.id, f]));
  const loanMap = new Map((data.loans || []).map((l) => [l.id, l]));
  const expenseMap = new Map(data.expenses.map((e) => [e.id, e]));
  const incomeIds = new Set(data.incomes.map((i) => i.id));
  const goalMap = new Map((data.savingsGoals || []).map((g) => [g.id, g.name]));
  const items: LedgerMovementItem[] = [];

  // Note: when accFilter === 'all', collect spendable accounts ('bkash' | 'bank' | 'cash')
  // so totals/daily series track spendable cash without mixing internal Reserve transfers.
  const accMatches = (acc: AccountId | ReserveAccountId): acc is CashOrReserveAccountId => {
    if (acc === 'loan') return false;
    if (accFilter === 'all') return acc !== 'reserve';
    return acc === accFilter;
  };

  for (const inc of data.incomes || []) {
    if (inc.date < from || inc.date > to) continue;
    const acc = (inc.account || 'cash') as CashAccountId;
    if (!accMatches(acc)) continue;
    const srcLabel = getIncomeSourceLabel(inc.source, lang);
    items.push({
      d: inc.date,
      ts: inc.createdAt,
      dir: 'in',
      acc,
      kind: 'income',
      title: inc.note?.trim() || srcLabel,
      sub: `${srcLabel} · ${getAccountLabel(acc, lang)}`,
      amt: inc.amount,
      ...(includeNotes && inc.note?.trim() ? { n: inc.note.trim() } : {}),
    });
  }

  for (const exp of data.expenses || []) {
    if (exp.date < from || exp.date > to) continue;
    if (exp.isBazarWriteoff || exp.isErrandWriteoff) continue;
    const disp = getTwoLevelCategoryDisplay(
      exp.category,
      exp.subCategory,
      lang,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );
    const rawNote = resolveDisplayNote(exp, lang, data.customCategories);
    const cleanNote =
      rawNote &&
      !isNoteSameAsCategoryName(
        rawNote,
        disp.categoryId,
        disp.subCategoryId,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      )
        ? rawNote
        : '';

    if (exp.paymentSplit && exp.paymentSplit.length > 0) {
      for (const part of exp.paymentSplit) {
        if (isCashOrReserveAccount(part.source)) {
          if (!accMatches(part.source)) continue;
          items.push({
            d: exp.date,
            ts: exp.createdAt,
            dir: 'out',
            acc: part.source,
            kind: 'expense',
            title: disp.primaryLabel,
            sub: [!disp.isGeneral ? disp.categoryLabel : null, getAccountLabel(part.source, lang)]
              .filter(Boolean)
              .join(' · '),
            amt: part.amount,
            ...(includeNotes && cleanNote ? { n: cleanNote } : {}),
          });
        }
      }
    } else {
      const acc = exp.account || 'cash';
      if (!accMatches(acc)) continue;
      items.push({
        d: exp.date,
        ts: exp.createdAt,
        dir: 'out',
        acc,
        kind: 'expense',
        title: disp.primaryLabel,
        sub: [!disp.isGeneral ? disp.categoryLabel : null, getAccountLabel(acc, lang)]
          .filter(Boolean)
          .join(' · '),
        amt: exp.amount,
        ...(includeNotes && cleanNote ? { n: cleanNote } : {}),
      });
    }
  }

  for (const tr of data.transfers || []) {
    if (tr.date < from || tr.date > to) continue;
    if (accMatches(tr.fromAccount)) {
      items.push({
        d: tr.date,
        ts: tr.createdAt,
        dir: 'out',
        acc: tr.fromAccount,
        kind: 'transfer',
        title:
          tr.note ||
          `${getAccountLabel(tr.fromAccount, lang)} → ${getAccountLabel(tr.toAccount, lang)}`,
        sub: `${isEn ? 'Transfer Out' : 'ট্রান্সফার গেছে'} → ${getAccountLabel(tr.toAccount, lang)}`,
        amt: tr.amount,
        ...(includeNotes && tr.note ? { n: tr.note } : {}),
      });
    }
    if (accMatches(tr.toAccount)) {
      items.push({
        d: tr.date,
        ts: tr.createdAt + 1,
        dir: 'in',
        acc: tr.toAccount,
        kind: 'transfer',
        title:
          tr.note ||
          `${getAccountLabel(tr.fromAccount, lang)} → ${getAccountLabel(tr.toAccount, lang)}`,
        sub: `${isEn ? 'Transfer In' : 'ট্রান্সফার এসেছে'} ← ${getAccountLabel(tr.fromAccount, lang)}`,
        amt: tr.amount,
        ...(includeNotes && tr.note ? { n: tr.note } : {}),
      });
    }
  }

  for (const stx of data.savingsTransactions || []) {
    if (stx.date < from || stx.date > to) continue;
    const acc = (stx.account || 'cash') as CashAccountId;
    const goalName = stx.goalId
      ? goalMap.get(stx.goalId) || (isEn ? 'Goal' : 'লক্ষ্য')
      : isEn
        ? 'General Reserve'
        : 'সাধারণ রিজার্ভ';
    const isDeposit = stx.type === 'deposit';
    if (accFilter === 'reserve') {
      items.push({
        d: stx.date,
        ts: stx.createdAt,
        dir: isDeposit ? 'in' : 'out',
        acc: 'reserve',
        kind: 'savings',
        title: goalName,
        sub: `${
          isDeposit
            ? isEn
              ? 'Moved into Reserve ←'
              : 'রিজার্ভে এসেছে ←'
            : isEn
              ? 'Moved out of Reserve →'
              : 'রিজার্ভ থেকে গেছে →'
        } ${getAccountLabel(acc, lang)}`,
        amt: stx.amount,
        ...(includeNotes && stx.note ? { n: stx.note } : {}),
      });
      continue;
    }
    if (!accMatches(acc)) continue;
    items.push({
      d: stx.date,
      ts: stx.createdAt,
      dir: isDeposit ? 'out' : 'in',
      acc,
      kind: 'savings',
      title: goalName,
      sub: `${isDeposit ? (isEn ? 'Moved to Reserve' : 'রিজার্ভে রাখা') : isEn ? 'Moved from Reserve' : 'রিজার্ভ থেকে নেওয়া'} · ${getAccountLabel(acc, lang)}`,
      amt: stx.amount,
      ...(includeNotes && stx.note ? { n: stx.note } : {}),
    });
  }

  for (const loan of data.loans || []) {
    if (loan.date < from || loan.date > to) continue;
    if (loan.receivedAccount && accMatches(loan.receivedAccount)) {
      items.push({
        d: loan.date,
        ts: loan.createdAt,
        dir: 'in',
        acc: loan.receivedAccount,
        kind: 'loan',
        title: loan.lenderName,
        sub: `${isEn ? 'Loan Received' : 'ঋণ গ্রহণ'} · ${getAccountLabel(loan.receivedAccount, lang)}`,
        amt: loan.amount,
        ...(includeNotes && loan.note ? { n: loan.note } : {}),
      });
    }
  }

  for (const rep of data.loanRepayments || []) {
    if (rep.date < from || rep.date > to) continue;
    if (rep.linkedExpenseId && expenseMap.has(rep.linkedExpenseId)) continue;
    if (!accMatches(rep.fromAccount)) continue;
    const lender = loanMap.get(rep.loanId)?.lenderName || (isEn ? 'Loan' : 'ঋণ');
    items.push({
      d: rep.date,
      ts: rep.createdAt,
      dir: 'out',
      acc: rep.fromAccount,
      kind: 'loan',
      title: lender,
      sub: `${isEn ? 'Loan Repayment' : 'ঋণ পরিশোধ'} · ${getAccountLabel(rep.fromAccount, lang)}`,
      amt: rep.amount,
      ...(includeNotes && rep.note ? { n: rep.note } : {}),
    });
  }

  for (const tx of data.debtTransactions || []) {
    const fname = friendMap.get(tx.friendId) || (isEn ? 'Friend' : 'বন্ধু');
    if (tx.isLoanExpense) {
      if (tx.date >= from && tx.date <= to) {
        const extraCash = tx.isSplitExpenseDebt ? 0 : tx.extraCashAmount || 0;
        if (extraCash > 0 && tx.extraCashAccount && accMatches(tx.extraCashAccount)) {
          items.push({
            d: tx.date,
            ts: tx.createdAt,
            dir: 'in',
            acc: tx.extraCashAccount,
            kind: 'loan',
            title: fname,
            sub: `${isEn ? 'Extra cash from loan' : 'ঋণ থেকে হাতে পাওয়া নগদ'} · ${getAccountLabel(tx.extraCashAccount, lang)}`,
            amt: extraCash,
            ...(includeNotes && tx.note ? { n: tx.note } : {}),
          });
        }
      }
      for (const st of tx.settlements || []) {
        if (st.date < from || st.date > to) continue;
        if (!accMatches(st.account)) continue;
        const linkedExp = st.linkedExpenseId ? expenseMap.get(st.linkedExpenseId) : undefined;
        const expDeducted = linkedExp ? linkedExp.amount : 0;
        const extraOut = Math.max(0, roundMoney(st.amount - expDeducted));
        if (extraOut > 0) {
          const isStoreCreditTx = getCreditKind(tx, friendObjMap) === 'store_credit';
          const settleLabel = tx.isSplitExpenseDebt
            ? isStoreCreditTx
              ? isEn
                ? 'Store credit settled'
                : 'দোকানের বাকি পরিশোধ'
              : isEn
                ? 'Loan settled'
                : 'খরচের ধার পরিশোধ'
            : isEn
              ? 'Borrowed extra cash repaid'
              : 'অতিরিক্ত ধার ফেরত';
          items.push({
            d: st.date,
            ts: st.createdAt,
            dir: 'out',
            acc: st.account,
            kind: 'loan',
            title: fname,
            sub: `${settleLabel} · ${getAccountLabel(st.account, lang)}`,
            amt: extraOut,
            ...(includeNotes && tx.note ? { n: tx.note } : {}),
          });
        }
      }
      continue;
    }

    if (tx.isBazarExtra) {
      const acc = (tx.account || 'cash') as CashOrReserveAccountId;
      if (tx.date >= from && tx.date <= to && accMatches(acc)) {
        const lbl = tx.isErrandExtra
          ? isEn
            ? 'Family Errand Extra'
            : 'ফ্যামিলি কাজের বাড়তি খরচ'
          : isEn
            ? 'Extra Bazar expense'
            : 'বাজারের বাড়তি খরচ';
        items.push({
          d: tx.date,
          ts: tx.createdAt,
          dir: 'out',
          acc,
          kind: 'debt',
          title: fname,
          sub: `${lbl} · ${getAccountLabel(acc, lang)}`,
          amt: tx.amount,
          ...(includeNotes && tx.note ? { n: tx.note } : {}),
        });
      }
      for (const res of tx.bazarResolutions || []) {
        if (res.date < from || res.date > to || res.kind !== 'receive') continue;
        const racc = (res.account || 'cash') as CashAccountId;
        if (!accMatches(racc)) continue;
        items.push({
          d: res.date,
          ts: res.createdAt,
          dir: 'in',
          acc: racc,
          kind: 'debt',
          title: fname,
          sub: `${isEn ? 'Family extra received back' : 'পরিবারের পাওনা ফেরত'} · ${getAccountLabel(racc, lang)}`,
          amt: res.amount,
          ...(includeNotes && res.note ? { n: res.note } : {}),
        });
      }
      continue;
    }

    if (tx.date < from || tx.date > to) continue;
    if (tx.type === 'repayment_paid' && tx.linkedExpenseId && expenseMap.has(tx.linkedExpenseId)) {
      continue;
    }
    if (tx.type === 'repayment_received' && tx.linkedIncomeId && incomeIds.has(tx.linkedIncomeId)) {
      continue;
    }
    const acc = (tx.account || 'cash') as CashOrReserveAccountId;
    if (!accMatches(acc)) continue;
    const isOut = tx.type === 'gave' || tx.type === 'repayment_paid';
    const actLbl =
      tx.type === 'gave'
        ? isEn
          ? `Gave to ${fname}`
          : `${fname}-কে ধার দিয়েছি`
        : tx.type === 'took'
          ? isEn
            ? `Took from ${fname}`
            : `${fname} থেকে নিয়েছি`
          : tx.type === 'repayment_received'
            ? isEn
              ? `${fname} repaid`
              : `${fname} ফেরত দিয়েছে`
            : isEn
              ? `Repaid ${fname}`
              : `${fname}-কে পরিশোধ`;

    items.push({
      d: tx.date,
      ts: tx.createdAt,
      dir: isOut ? 'out' : 'in',
      acc,
      kind: 'debt',
      title: fname,
      sub: `${actLbl} · ${getAccountLabel(acc, lang)}`,
      amt: tx.amount,
      ...(includeNotes && tx.note ? { n: tx.note } : {}),
    });
  }

  return items.sort((a, b) => a.d.localeCompare(b.d) || a.ts - b.ts);
}

/* ============================================================================
   E. BALANCE REPORT (ব্যালেন্স রিপোর্ট)
   ============================================================================ */

export function buildBalancePayload(
  data: HisabData,
  opts: BalanceReportOptions
): BalanceReportPayload | null {
  const lang = opts.lang;
  const isEn = lang === 'en';
  const accFilter = opts.accountFilter || 'all';
  const mKey = opts.monthKey || getTodayISO().slice(0, 7);
  const rawFrom = opts.mode === 'month' ? `${mKey}-01` : opts.fromDate || `${mKey}-01`;
  const rawTo =
    opts.mode === 'month'
      ? `${mKey}-${getDaysInMonth(mKey)}`
      : opts.toDate || getTodayISO();
  const from = rawFrom <= rawTo ? rawFrom : rawTo;
  const to = rawFrom <= rawTo ? rawTo : rawFrom;

  const openRes = computeBalanceUpToDate(data, addDaysISO(from, -1));
  const closeRes = computeBalanceUpToDate(data, to);

  const byAcc: BalanceReportPayload['byAcc'] = {
    bkash: { open: roundMoney(openRes.bkash || 0), inc: 0, exp: 0, trNet: 0, movNet: 0, close: roundMoney(closeRes.bkash || 0) },
    bank: { open: roundMoney(openRes.bank || 0), inc: 0, exp: 0, trNet: 0, movNet: 0, close: roundMoney(closeRes.bank || 0) },
    cash: { open: roundMoney(openRes.cash || 0), inc: 0, exp: 0, trNet: 0, movNet: 0, close: roundMoney(closeRes.cash || 0) },
  };

  const reserveSummaryRow = {
    open: roundMoney(openRes.reserve || 0),
    inc: 0,
    exp: 0,
    trNet: 0,
    movNet: 0,
    close: roundMoney(closeRes.reserve || 0),
  };

  const reserveMoves = collectCashMovementsInRange(data, from, to, 'reserve', lang, opts.includeNotes);
  for (const mv of reserveMoves) {
    const signed = mv.dir === 'in' ? mv.amt : -mv.amt;
    if (mv.kind === 'income') reserveSummaryRow.inc = roundMoney(reserveSummaryRow.inc + mv.amt);
    else if (mv.kind === 'expense') reserveSummaryRow.exp = roundMoney(reserveSummaryRow.exp + mv.amt);
    else if (mv.kind === 'transfer') reserveSummaryRow.trNet = roundMoney(reserveSummaryRow.trNet + signed);
    else reserveSummaryRow.movNet = roundMoney(reserveSummaryRow.movNet + signed);
  }

  const movesAll = collectCashMovementsInRange(data, from, to, 'all', lang, opts.includeNotes);

  for (const mv of movesAll) {
    if (mv.acc === 'reserve') continue;
    const b = byAcc[mv.acc];
    const signed = mv.dir === 'in' ? mv.amt : -mv.amt;
    if (mv.kind === 'income') b.inc = roundMoney(b.inc + mv.amt);
    else if (mv.kind === 'expense') b.exp = roundMoney(b.exp + mv.amt);
    else if (mv.kind === 'transfer') b.trNet = roundMoney(b.trNet + signed);
    else b.movNet = roundMoney(b.movNet + signed);
  }

  const isReserveOnly = accFilter === 'reserve';
  const targetAccounts = accFilter === 'all' ? ALL_CASH_ACCOUNTS : isReserveOnly ? [] : [accFilter];
  const totOpen = isReserveOnly
    ? reserveSummaryRow.open
    : roundMoney(targetAccounts.reduce((s, a) => s + byAcc[a].open, 0));
  const totInc = isReserveOnly
    ? reserveSummaryRow.inc
    : roundMoney(targetAccounts.reduce((s, a) => s + byAcc[a].inc, 0));
  const totExp = isReserveOnly
    ? reserveSummaryRow.exp
    : roundMoney(targetAccounts.reduce((s, a) => s + byAcc[a].exp, 0));
  const totTrNet = isReserveOnly
    ? reserveSummaryRow.trNet
    : roundMoney(targetAccounts.reduce((s, a) => s + byAcc[a].trNet, 0));
  const totMovNet = isReserveOnly
    ? reserveSummaryRow.movNet
    : roundMoney(targetAccounts.reduce((s, a) => s + byAcc[a].movNet, 0));
  const totClose = isReserveOnly
    ? reserveSummaryRow.close
    : roundMoney(targetAccounts.reduce((s, a) => s + byAcc[a].close, 0));

  const activeMovesSource = isReserveOnly ? reserveMoves : movesAll;
  const filteredMoves =
    accFilter === 'all'
      ? movesAll.filter((m) => !(m.kind === 'transfer' && m.dir === 'in'))
      : activeMovesSource.filter((m) => m.acc === accFilter);

  const hasAny =
    totOpen !== 0 ||
    totClose !== 0 ||
    reserveSummaryRow.open !== 0 ||
    reserveSummaryRow.close !== 0 ||
    movesAll.length > 0 ||
    reserveMoves.length > 0;
  if (!hasAny) return null;

  // Build daily running balance series
  const dailyMap = new Map<string, { inAmt: number; outAmt: number }>();
  for (const mv of activeMovesSource) {
    if (accFilter !== 'all' && mv.acc !== accFilter) continue;
    const cur = dailyMap.get(mv.d) || { inAmt: 0, outAmt: 0 };
    if (mv.dir === 'in') cur.inAmt = roundMoney(cur.inAmt + mv.amt);
    else cur.outAmt = roundMoney(cur.outAmt + mv.amt);
    dailyMap.set(mv.d, cur);
  }

  const spanDays = Math.max(1, daysBetween(from, to) + 1);
  const dailySeries: BalanceReportPayload['dailySeries'] = [];
  let runningBal = totOpen;

  if (spanDays <= 45) {
    for (let i = 0; i < spanDays; i++) {
      const d = addDaysISO(from, i);
      const st = dailyMap.get(d) || { inAmt: 0, outAmt: 0 };
      runningBal = roundMoney(runningBal + st.inAmt - st.outAmt);
      dailySeries.push({ d, bal: runningBal, inAmt: st.inAmt, outAmt: st.outAmt });
    }
  } else {
    const activeDates = Array.from(new Set([from, ...Array.from(dailyMap.keys()), to])).sort();
    for (const d of activeDates) {
      const st = dailyMap.get(d) || { inAmt: 0, outAmt: 0 };
      runningBal = roundMoney(runningBal + st.inAmt - st.outAmt);
      dailySeries.push({ d, bal: runningBal, inAmt: st.inAmt, outAmt: st.outAmt });
    }
  }

  const moves: CompactBalanceMovementRow[] = (accFilter === 'all' ? movesAll : filteredMoves).map((m) => ({
    d: m.d,
    ts: m.ts,
    dir: m.dir,
    acc: m.acc,
    kind: m.kind,
    title: m.title,
    sub: m.sub,
    amt: m.amt,
    ...(m.n ? { n: m.n } : {}),
  }));

  const title = isEn ? 'Balance & Cash Flow Report' : 'ব্যালেন্স রিপোর্ট';
  const periodBase =
    opts.mode === 'month'
      ? formatBengaliMonthYear(mKey, lang)
      : `${formatBengaliDate(from, false, lang)} — ${formatBengaliDate(to, false, lang)}`;
  const periodLabel =
    accFilter !== 'all' ? `${periodBase} · ${getAccountLabel(accFilter, lang)}` : periodBase;

  return {
    v: 1,
    k: 'balance',
    l: lang,
    t: title,
    p: periodLabel,
    g: getTodayISO(),
    c: opts.includeCharts,
    n: opts.includeNotes,
    mode: opts.mode,
    ...(opts.mode === 'month' ? { m: mKey } : {}),
    from,
    to,
    accFilter,
    totals: {
      open: totOpen,
      inc: totInc,
      exp: totExp,
      trNet: totTrNet,
      movNet: totMovNet,
      close: totClose,
      ...(accFilter === 'all'
        ? {
            totalWithReserveOpen: roundMoney(totOpen + reserveSummaryRow.open),
            totalWithReserveClose: roundMoney(totClose + reserveSummaryRow.close),
          }
        : {}),
    },
    byAcc,
    reserve: reserveSummaryRow,
    dailySeries,
    moves,
  };
}

export function renderBalanceFromPayload(payload: BalanceReportPayload): BuiltHtmlReportShape {
  const lang = payload.l;
  const isEn = lang === 'en';
  const generatedLabel = isEn
    ? `Generated: ${formatBengaliDate(payload.g, false, 'en')}`
    : `তৈরির তারিখ: ${formatBengaliDate(payload.g, false, 'bn')}`;
  const effectivePeriod = `${payload.p}${makePartLabelSuffix(payload.part, lang)}`;
  const docTitle = sanitizeFileSlug(
    isEn ? `Amar-Hisab-Balance-${effectivePeriod}` : `আমার-হিসাব-ব্যালেন্স-${effectivePeriod}`
  );
  const filenameBase = `amar-hisab-balance-${payload.m || `${payload.from}_to_${payload.to}`}${payload.part ? `-part${payload.part.i}` : ''}`;

  const { totals, byAcc, reserve } = payload;
  const otherMovesNet = roundMoney(totals.trNet + totals.movNet);
  const showReserveBlock =
    Boolean(reserve) &&
    (payload.accFilter === 'reserve' ||
      (payload.accFilter || 'all') === 'all') &&
    (reserve!.open !== 0 ||
      reserve!.close !== 0 ||
      reserve!.exp !== 0 ||
      reserve!.movNet !== 0 ||
      payload.accFilter === 'reserve');

  const summaryHtml = renderSummaryCardsHtml([
    {
      label:
        payload.accFilter === 'all' || !payload.accFilter
          ? isEn
            ? 'Spendable Opening'
            : 'খরচযোগ্য শুরু'
          : isEn
            ? 'Opening Balance'
            : 'শুরুর ব্যালেন্স',
      value: formatTaka(totals.open, { lang }),
      color: '#6366F1',
      sub:
        payload.accFilter === 'all' && showReserveBlock && reserve
          ? `${isEn ? 'Reserve: ' : 'রিজার্ভ: '}${formatTaka(reserve.open, { lang })}`
          : undefined,
    },
    {
      label: isEn ? 'Total Income' : 'মোট আয়',
      value: formatTaka(totals.inc, { lang }),
      color: '#059669',
    },
    {
      label: isEn ? 'Total Expense' : 'মোট খরচ',
      value: formatTaka(totals.exp, { lang }),
      color: '#DC2626',
    },
    {
      label:
        payload.accFilter === 'all' || !payload.accFilter
          ? isEn
            ? 'Spendable Closing'
            : 'খরচযোগ্য শেষ'
          : isEn
            ? 'Closing Balance'
            : 'শেষ ব্যালেন্স',
      value: formatTaka(totals.close, { lang }),
      color: totals.close >= 0 ? '#0F766E' : '#DC2626',
      highlight: true,
      sub:
        payload.accFilter === 'all' && showReserveBlock && reserve && totals.totalWithReserveClose !== undefined
          ? `${isEn ? 'Reserve: ' : 'রিজার্ভ: '}${formatTaka(reserve.close, { lang })} · ${isEn ? 'Total: ' : 'মোট: '}${formatTaka(totals.totalWithReserveClose, { lang })}`
          : `${isEn ? 'Transfers/Other: ' : 'ট্রান্সফার ও অন্যান্য: '}${formatTaka(otherMovesNet, { showSign: true, lang })}`,
    },
  ]);

  const accRows =
    payload.accFilter === 'reserve' && reserve
      ? `
        <tr>
          <td><span class="report-legend-dot" style="background:${ACCOUNT_COLORS.reserve};margin-right:6px;vertical-align:middle;"></span><strong>${escapeHtml(getAccountLabel('reserve', lang))}</strong></td>
          <td class="num">${escapeHtml(formatTaka(reserve.open, { lang }))}</td>
          <td class="num" style="color:#059669;">+${escapeHtml(formatTaka(reserve.inc, { lang }))}</td>
          <td class="num" style="color:#DC2626;">-${escapeHtml(formatTaka(reserve.exp, { lang }))}</td>
          <td class="num">${escapeHtml(formatTaka(roundMoney(reserve.trNet + reserve.movNet), { showSign: true, lang }))}</td>
          <td class="num" style="font-weight:700;color:${reserve.close >= 0 ? '#0F766E' : '#DC2626'};">${escapeHtml(formatTaka(reserve.close, { lang }))}</td>
        </tr>
      `
      : ALL_CASH_ACCOUNTS.map((acc) => {
          const b = byAcc[acc];
          const other = roundMoney(b.trNet + b.movNet);
          return `
            <tr>
              <td><span class="report-legend-dot" style="background:${ACCOUNT_COLORS[acc]};margin-right:6px;vertical-align:middle;"></span><strong>${escapeHtml(getAccountLabel(acc, lang))}</strong></td>
              <td class="num">${escapeHtml(formatTaka(b.open, { lang }))}</td>
              <td class="num" style="color:#059669;">+${escapeHtml(formatTaka(b.inc, { lang }))}</td>
              <td class="num" style="color:#DC2626;">-${escapeHtml(formatTaka(b.exp, { lang }))}</td>
              <td class="num">${escapeHtml(formatTaka(other, { showSign: true, lang }))}</td>
              <td class="num" style="font-weight:700;color:${b.close >= 0 ? '#0F766E' : '#DC2626'};">${escapeHtml(formatTaka(b.close, { lang }))}</td>
            </tr>
          `;
        }).join('');

  const spendableOpen = ALL_CASH_ACCOUNTS.reduce((s, a) => s + byAcc[a].open, 0);
  const spendableInc = ALL_CASH_ACCOUNTS.reduce((s, a) => s + byAcc[a].inc, 0);
  const spendableExp = ALL_CASH_ACCOUNTS.reduce((s, a) => s + byAcc[a].exp, 0);
  const spendableOther = ALL_CASH_ACCOUNTS.reduce((s, a) => s + byAcc[a].trNet + byAcc[a].movNet, 0);
  const spendableClose = ALL_CASH_ACCOUNTS.reduce((s, a) => s + byAcc[a].close, 0);

  const reserveTableRow =
    payload.accFilter !== 'reserve' && showReserveBlock && reserve
      ? `
        <tr style="background:#F0FDFA;">
          <td><span class="report-legend-dot" style="background:${ACCOUNT_COLORS.reserve};margin-right:6px;vertical-align:middle;"></span><strong>${escapeHtml(getAccountLabel('reserve', lang))}</strong></td>
          <td class="num">${escapeHtml(formatTaka(reserve.open, { lang }))}</td>
          <td class="num" style="color:#059669;">+${escapeHtml(formatTaka(reserve.inc, { lang }))}</td>
          <td class="num" style="color:#DC2626;">-${escapeHtml(formatTaka(reserve.exp, { lang }))}</td>
          <td class="num">${escapeHtml(formatTaka(roundMoney(reserve.trNet + reserve.movNet), { showSign: true, lang }))}</td>
          <td class="num" style="font-weight:700;color:#0F766E;">${escapeHtml(formatTaka(reserve.close, { lang }))}</td>
        </tr>
        <tr class="totals">
          <td>${escapeHtml(isEn ? 'Total (Spendable + Reserve)' : 'মোট (খরচযোগ্য + রিজার্ভ)')}</td>
          <td class="num">${escapeHtml(formatTaka(roundMoney(spendableOpen + reserve.open), { lang }))}</td>
          <td class="num" style="color:#059669;">+${escapeHtml(formatTaka(roundMoney(spendableInc + reserve.inc), { lang }))}</td>
          <td class="num" style="color:#DC2626;">-${escapeHtml(formatTaka(roundMoney(spendableExp + reserve.exp), { lang }))}</td>
          <td class="num">${escapeHtml(formatTaka(roundMoney(spendableOther + reserve.trNet + reserve.movNet), { showSign: true, lang }))}</td>
          <td class="num" style="color:#0F766E;">${escapeHtml(formatTaka(roundMoney(spendableClose + reserve.close), { lang }))}</td>
        </tr>
      `
      : '';

  const accountTableHtml = `
    <h2 class="report-section-heading">
      <span>${escapeHtml(isEn ? 'Account-wise Balance Summary' : 'অ্যাকাউন্ট অনুযায়ী ব্যালেন্স হিসাব')}</span>
    </h2>
    <table>
      <thead>
        <tr>
          <th style="width:20%;">${escapeHtml(isEn ? 'Account' : 'অ্যাকাউন্ট')}</th>
          <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Opening' : 'শুরু')}</th>
          <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Income' : 'আয়')}</th>
          <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Expense' : 'খরচ')}</th>
          <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Transfers/Other' : 'ট্রান্সফার/অন্যান্য')}</th>
          <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Closing' : 'শেষ')}</th>
        </tr>
      </thead>
      <tbody>
        ${accRows}
        ${
          payload.accFilter === 'reserve'
            ? ''
            : `<tr class="totals">
                <td>${escapeHtml(isEn ? 'Spendable Total' : 'মোট খরচযোগ্য')}</td>
                <td class="num">${escapeHtml(formatTaka(spendableOpen, { lang }))}</td>
                <td class="num" style="color:#059669;">+${escapeHtml(formatTaka(spendableInc, { lang }))}</td>
                <td class="num" style="color:#DC2626;">-${escapeHtml(formatTaka(spendableExp, { lang }))}</td>
                <td class="num">${escapeHtml(formatTaka(spendableOther, { showSign: true, lang }))}</td>
                <td class="num" style="color:#0F766E;">${escapeHtml(formatTaka(spendableClose, { lang }))}</td>
              </tr>`
        }
        ${reserveTableRow}
      </tbody>
    </table>
  `;

  const chartHtml =
    payload.c && payload.dailySeries.length >= 2
      ? `<div class="chart">
           <div class="report-chart-title">${escapeHtml(
             isEn ? 'Daily Running Balance Trend' : 'দৈনিক ব্যালেন্স প্রবাহ চার্ট'
           )}</div>
           ${renderLineTrendSvg(
             payload.dailySeries.map((pt) => ({
               label: formatShortBengaliDate(pt.d, lang),
               value: pt.bal,
             })),
             lang
           )}
         </div>`
      : '';

  const moveRowsHtml = payload.moves
    .map((mv) => {
      const sign = mv.dir === 'in' ? '+' : '-';
      const color = mv.dir === 'in' ? '#059669' : '#DC2626';
      return `
        <tr>
          <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(mv.d, lang))}</td>
          <td>
            <div style="font-weight:600;color:#0F172A;">${escapeHtml(mv.title)}</div>
            <div style="font-size:10.5px;color:#64748B;">${escapeHtml(mv.sub)}${payload.n && mv.n && mv.n !== mv.title ? ` · ${escapeHtml(mv.n)}` : ''}</div>
          </td>
          <td style="white-space:nowrap;">${escapeHtml(getAccountLabel(mv.acc, lang))}</td>
          <td class="num" style="font-weight:700;color:${color};">${escapeHtml(sign)}${escapeHtml(formatTaka(mv.amt, { lang }))}</td>
        </tr>
      `;
    })
    .join('');

  const movesTableHtml =
    payload.moves.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Movement Log' : 'লেনদেন ও প্রবাহ তালিকা')}</span>
          <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.moves.length, 'entry', 'entries', 'টি লেনদেন', lang, ''))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:15%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
              <th style="width:48%;">${escapeHtml(isEn ? 'Description' : 'বিবরণ')}</th>
              <th style="width:17%;">${escapeHtml(isEn ? 'Account' : 'অ্যাকাউন্ট')}</th>
              <th class="num" style="width:20%;">${escapeHtml(isEn ? 'Amount' : 'পরিমাণ')}</th>
            </tr>
          </thead>
          <tbody>${moveRowsHtml}</tbody>
        </table>
      `
      : `<div class="report-inline-summary-line">${escapeHtml(
          isEn ? 'No movements recorded inside this period.' : 'এই সময়কালে কোনো লেনদেন নেই।'
        )}</div>`;

  const bodyHtml = `
    <div class="report-document">
      ${renderHeaderHtml(payload.t, effectivePeriod, generatedLabel)}
      ${summaryHtml}
      ${accountTableHtml}
      ${chartHtml}
      ${movesTableHtml}
      ${renderFooterHtml(generatedLabel, lang)}
    </div>
  `;

  return {
    hasData: true,
    title: payload.t,
    periodLabel: effectivePeriod,
    documentTitle: docTitle,
    filenameBase,
    bodyHtml,
    lang,
  };
}

/* ============================================================================
   F. DEBTS REPORT (দেনা-পাওনা রিপোর্ট)
   ============================================================================ */

export function buildDebtsPayload(
  data: HisabData,
  opts: DebtsReportOptions
): DebtsReportPayload | null {
  const lang = opts.lang;
  const isEn = lang === 'en';
  const today = getTodayISO();
  const pf = opts.personFilter && opts.personFilter !== 'all' ? opts.personFilter : undefined;
  const from =
    opts.mode === 'range' && opts.fromDate && opts.toDate
      ? opts.fromDate <= opts.toDate
        ? opts.fromDate
        : opts.toDate
      : opts.fromDate;
  const to =
    opts.mode === 'range' && opts.fromDate && opts.toDate
      ? opts.fromDate <= opts.toDate
        ? opts.toDate
        : opts.fromDate
      : opts.toDate;

  const friendMap = new Map(data.friends.map((f) => [f.id, f]));
  const inRange = (d: string) =>
    opts.mode === 'open' || ((!from || d >= from) && (!to || d <= to));

  const txTypeLabel = (tx: DebtTransaction) => {
    if (tx.isLoanExpense) {
      return getCreditKind(tx, friendMap) === 'store_credit'
        ? isEn
          ? 'Buy on Credit'
          : 'বাকিতে ক্রয়'
        : isEn
          ? 'Expense Loan'
          : 'খরচের ধার';
    }
    if (tx.isBazarExtra) {
      return tx.isErrandExtra
        ? isEn
          ? 'Family Errand Extra'
          : 'কাজের বাড়তি খরচ'
        : isEn
          ? 'Bazar Extra'
          : 'বাজারের বাড়তি খরচ';
    }
    if (tx.type === 'gave') return isEn ? 'Gave' : 'দিয়েছি';
    if (tx.type === 'took') return isEn ? 'Borrowed' : 'নিয়েছি';
    if (tx.type === 'repayment_received') return isEn ? 'Received Back' : 'ফেরত পেয়েছি';
    return isEn ? 'Repaid' : 'পরিশোধ করেছি';
  };

  const people: CompactDebtPersonSummary[] = [];
  for (const friend of data.friends) {
    if (pf && friend.id !== pf) continue;
    const txs = (data.debtTransactions || [])
      .filter((t) => t.friendId === friend.id && inRange(t.date))
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

    let net = 0;
    for (const tx of txs) {
      if (tx.isLoanExpense) net -= getDebtTxRemaining(tx);
      else if (tx.isBazarExtra) net += getBazarExtraDebtSummary(tx).remaining;
      else if (tx.type === 'gave') net += tx.amount;
      else if (tx.type === 'repayment_paid') net += tx.amount + (tx.discountAmount || 0);
      else net -= tx.amount;
    }
    net = roundMoney(net);

    let pendingDays = 0;
    if (Math.abs(net) >= 0.01 && txs.length > 0) {
      let running = 0;
      let oldestRelevantDate = txs[txs.length - 1].date;
      for (let i = txs.length - 1; i >= 0; i--) {
        const tx = txs[i];
        const delta = tx.isLoanExpense
          ? -getDebtTxRemaining(tx)
          : tx.isBazarExtra
            ? getBazarExtraDebtSummary(tx).remaining
            : tx.type === 'gave'
              ? tx.amount
              : tx.type === 'repayment_paid'
                ? tx.amount + (tx.discountAmount || 0)
                : -tx.amount;
        if (delta === 0) continue;
        running += delta;
        oldestRelevantDate = tx.date;
        if (Math.sign(running) === Math.sign(net) && Math.abs(running) >= Math.abs(net)) break;
      }
      pendingDays = daysBetween(oldestRelevantDate, today);
    }

    if (opts.mode === 'open' && Math.abs(net) < 0.01) continue;
    if (opts.mode === 'range' && txs.length === 0) continue;

    const isStore =
      friend.partyType === 'store' ||
      txs.some((tx) => tx.isLoanExpense && getCreditKind(tx, friendMap) === 'store_credit');

    people.push({
      id: friend.id,
      name: friend.name,
      ...(isStore ? { store: true } : {}),
      net,
      days: pendingDays,
      txs: [...txs].reverse().map((tx) => {
        const rem = tx.isLoanExpense
          ? getDebtTxRemaining(tx)
          : tx.isBazarExtra
            ? getBazarExtraDebtSummary(tx).remaining
            : undefined;
        const txDisc = tx.isLoanExpense
          ? getCreditDiscount(tx)
          : tx.type === 'repayment_paid'
            ? Number(tx.discountAmount) || 0
            : 0;
        const txDiscNote =
          opts.includeNotes && tx.type === 'repayment_paid' && txDisc > 0 && tx.discountNote
            ? tx.discountNote
            : undefined;
        return {
          d: tx.date,
          type: txTypeLabel(tx),
          amt: tx.amount,
          ...(txDisc > 0 ? { disc: txDisc } : {}),
          ...(txDiscNote ? { dn: txDiscNote } : {}),
          acc: tx.account ? getAccountLabel(tx.account, lang) : isEn ? 'Loan' : 'ধার',
          ...(rem !== undefined ? { rem } : {}),
          ...(opts.includeNotes && tx.note ? { n: tx.note } : {}),
        };
      }),
    });
  }

  // Sort oldest unpaid first
  people.sort((a, b) => b.days - a.days || Math.abs(b.net) - Math.abs(a.net) || a.name.localeCompare(b.name));

  // Separate Family Bazar/Errand extra debts list
  const extras: CompactFamilyExtraDebtRow[] = (data.debtTransactions || [])
    .filter((tx) => tx.isBazarExtra && (!pf || tx.friendId === pf) && inRange(tx.date))
    .map((tx) => {
      const s = getBazarExtraDebtSummary(tx);
      return {
        d: tx.date,
        party: friendMap.get(tx.friendId)?.name || (isEn ? 'Home' : 'বাড়ি'),
        kind: tx.isErrandExtra ? ('errand' as const) : ('bazar' as const),
        acc: (tx.account || 'cash') as CashAccountId,
        tot: s.totalExtra,
        rec: s.received,
        wo: s.writtenOff,
        rem: s.remaining,
        st: s.status,
        ...(opts.includeNotes && tx.note ? { n: tx.note } : {}),
        res: [...(tx.bazarResolutions || [])]
          .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
          .map((r) => ({
            k: r.kind,
            d: r.date,
            ts: r.createdAt,
            amt: r.amount,
            ...(r.account ? { acc: r.account } : {}),
            ...(opts.includeNotes && r.note ? { n: r.note } : {}),
          })),
      };
    })
    .sort((a, b) => (b.rem > 0 ? 1 : 0) - (a.rem > 0 ? 1 : 0) || a.d.localeCompare(b.d));

  if (people.length === 0 && extras.length === 0) return null;

  const receive = roundMoney(people.filter((p) => p.net > 0).reduce((s, p) => s + p.net, 0));
  const pay = roundMoney(people.filter((p) => p.net < 0).reduce((s, p) => s + Math.abs(p.net), 0));
  const net = roundMoney(receive - pay);
  const extraOpen = roundMoney(extras.reduce((s, x) => s + x.rem, 0));
  const extraResolved = roundMoney(extras.reduce((s, x) => s + x.rec + x.wo, 0));
  let discountsReceived = 0;
  for (const tx of data.debtTransactions || []) {
    if (pf && tx.friendId !== pf) continue;
    if (tx.type === 'repayment_paid' && !tx.isLoanExpense && !tx.isBazarExtra && inRange(tx.date)) {
      if ((tx.discountAmount || 0) > 0) {
        discountsReceived = roundMoney(discountsReceived + (tx.discountAmount || 0));
      }
    } else if (tx.isLoanExpense) {
      for (const st of tx.settlements || []) {
        if (inRange(st.date) && (st.discountAmount || 0) > 0) {
          discountsReceived = roundMoney(discountsReceived + (st.discountAmount || 0));
        }
      }
    }
  }

  const title = isEn ? 'Debts & Receivables Report' : 'দেনা-পাওনা রিপোর্ট';
  const periodLabel =
    opts.mode === 'open'
      ? isEn
        ? 'Current Open Balances'
        : 'বর্তমান বকেয়া (এখন)'
      : `${from ? formatBengaliDate(from, false, lang) : ''} — ${to ? formatBengaliDate(to, false, lang) : ''}`;

  return {
    v: 1,
    k: 'debts',
    l: lang,
    t: title,
    p: pf ? `${periodLabel} · ${friendMap.get(pf)?.name || ''}` : periodLabel,
    g: today,
    c: opts.includeCharts,
    n: opts.includeNotes,
    mode: opts.mode,
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(pf ? { pf } : {}),
    summary: {
      receive,
      pay,
      net,
      activePeople: people.filter((p) => Math.abs(p.net) >= 0.01).length,
      extraOpen,
      extraResolved,
      ...(discountsReceived > 0 ? { discountsReceived } : {}),
    },
    people,
    extras,
  };
}

export function renderDebtsFromPayload(payload: DebtsReportPayload): BuiltHtmlReportShape {
  const lang = payload.l;
  const isEn = lang === 'en';
  const generatedLabel = isEn
    ? `Generated: ${formatBengaliDate(payload.g, false, 'en')}`
    : `তৈরির তারিখ: ${formatBengaliDate(payload.g, false, 'bn')}`;
  const effectivePeriod = `${payload.p}${makePartLabelSuffix(payload.part, lang)}`;
  const docTitle = sanitizeFileSlug(isEn ? `Amar-Hisab-Debts-${effectivePeriod}` : `আমার-হিসাব-দেনা-পাওনা-${effectivePeriod}`);
  const filenameBase = `amar-hisab-debts-${payload.mode === 'open' ? 'open' : `${payload.from || ''}_to_${payload.to || ''}`}${payload.part ? `-part${payload.part.i}` : ''}`;

  const { summary } = payload;
  const summaryHtml = renderSummaryCardsHtml([
    {
      label: isEn ? 'I Will Receive' : 'আমি পাব',
      value: formatTaka(summary.receive, { lang }),
      color: '#059669',
      highlight: true,
    },
    {
      label: isEn ? 'I Owe' : 'আমি দেব',
      value: formatTaka(summary.pay, { lang }),
      color: '#DC2626',
      sub:
        (summary.discountsReceived || 0) > 0
          ? `${isEn ? 'Discounts received: ' : 'পাওয়া ছাড়: '}${formatTaka(summary.discountsReceived || 0, { lang })}`
          : undefined,
    },
    {
      label: isEn ? 'Net Position' : 'নিট অবস্থা',
      value: formatTaka(summary.net, { showSign: true, lang }),
      color: summary.net >= 0 ? '#0F766E' : '#DC2626',
      sub: formatCountUnit(summary.activePeople, 'person', 'people', 'জন', lang, ''),
    },
    {
      label: isEn ? 'Family Extra Due' : 'পরিবার থেকে বাকি পাওনা',
      value: formatTaka(summary.extraOpen, { lang }),
      color: summary.extraOpen > 0 ? '#D97706' : '#059669',
      sub:
        summary.extraResolved > 0
          ? `${isEn ? 'Resolved: ' : 'সমন্বিত: '}${formatTaka(summary.extraResolved, { lang })}`
          : undefined,
    },
  ]);

  const peopleSummaryRows = payload.people
    .map((p) => {
      const statusTxt =
        p.net > 0
          ? isEn
            ? 'Will Receive'
            : 'আমি পাব'
          : p.net < 0
            ? isEn
              ? 'I Owe'
              : 'আমি দেব'
            : isEn
              ? 'Settled'
              : 'সমান';
      const color = p.net > 0 ? '#059669' : p.net < 0 ? '#DC2626' : '#64748B';
      const ageTxt =
        p.days > 0
          ? isEn
            ? `${p.days}d`
            : `${formatDigits(p.days, lang)} দিন`
          : '—';
      return `
        <tr>
          <td><strong>${escapeHtml(p.name)}</strong>${p.store ? ` <span style="font-size:10px;color:#0284C7;font-weight:700;">(${escapeHtml(isEn ? 'Store' : 'দোকান')})</span>` : ''}</td>
          <td style="color:${color};font-weight:700;">${escapeHtml(statusTxt)}</td>
          <td class="num">${escapeHtml(ageTxt)}</td>
          <td class="num" style="font-weight:700;color:${color};">${escapeHtml(formatTaka(Math.abs(p.net), { lang }))}</td>
        </tr>
      `;
    })
    .join('');

  const peopleTableHtml =
    payload.people.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Per-Person Net Balances (Oldest Unpaid First)' : 'ব্যক্তি অনুযায়ী দেনা-পাওনা (পুরনো বকেয়া আগে)')}</span>
          <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.people.length, 'person', 'people', 'জন', lang, ''))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:40%;">${escapeHtml(isEn ? 'Person / Store' : 'নাম / দোকান')}</th>
              <th style="width:22%;">${escapeHtml(isEn ? 'Direction' : 'ধরন')}</th>
              <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Age' : 'মেয়াদ')}</th>
              <th class="num" style="width:22%;">${escapeHtml(isEn ? 'Net Amount' : 'নিট পরিমাণ')}</th>
            </tr>
          </thead>
          <tbody>${peopleSummaryRows}</tbody>
        </table>
      `
      : '';

  const personDetailSections = payload.people
    .filter((p) => p.txs.length > 0)
    .map((p) => {
      const netColor = p.net >= 0 ? '#059669' : '#DC2626';
      const netLbl =
        p.net > 0
          ? `${isEn ? 'Receivable' : 'আমি পাব'}: ${formatTaka(p.net, { lang })}`
          : p.net < 0
            ? `${isEn ? 'Payable' : 'আমি দেব'}: ${formatTaka(Math.abs(p.net), { lang })}`
            : isEn
              ? 'Settled'
              : 'সমান';
      const rows = p.txs
        .map(
          (tx) => `
          <tr>
            <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(tx.d, lang))}</td>
            <td>${escapeHtml(tx.type)}${(tx.disc || 0) > 0 ? ` <span style="font-size:10px;color:#059669;font-weight:700;">(${escapeHtml(isEn ? `Disc. ${formatTaka(tx.disc || 0, { lang })}` : `ছাড় ${formatTaka(tx.disc || 0, { lang })}`)})</span>` : ''}${payload.n && tx.dn ? `<div style="font-size:10px;color:#059669;">${escapeHtml(tx.dn)}</div>` : ''}${payload.n && tx.n ? `<div style="font-size:10.5px;color:#64748B;">${escapeHtml(tx.n)}</div>` : ''}</td>
            <td>${escapeHtml(tx.acc)}</td>
            <td class="num">${escapeHtml(formatTaka(tx.amt, { lang }))}</td>
            <td class="num" style="font-weight:700;">${tx.rem !== undefined ? escapeHtml(formatTaka(tx.rem, { lang })) : '—'}</td>
          </tr>`
        )
        .join('');
      return `
        <div class="report-trip-meta" style="margin-top:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:13px;">${escapeHtml(p.name)}</strong>
            <span style="font-size:12.5px;font-weight:700;color:${netColor};">${escapeHtml(netLbl)}</span>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:16%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
              <th style="width:36%;">${escapeHtml(isEn ? 'Type / Note' : 'ধরন / নোট')}</th>
              <th style="width:18%;">${escapeHtml(isEn ? 'Account' : 'অ্যাকাউন্ট')}</th>
              <th class="num" style="width:15%;">${escapeHtml(isEn ? 'Amount' : 'পরিমাণ')}</th>
              <th class="num" style="width:15%;">${escapeHtml(isEn ? 'Remaining' : 'বাকি')}</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    })
    .join('');

  const extrasHtml =
    payload.extras.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Family Extra Spending Debts (Bazar & Errands)' : 'পরিবারের বাড়তি খরচের দেনা-পাওনা (বাজার ও কাজ)')}</span>
          <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.extras.length, 'entry', 'entries', 'টি এন্ট্রি', lang, ''))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:13%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
              <th style="width:27%;">${escapeHtml(isEn ? 'Person / Type' : 'ব্যক্তি / ধরন')}</th>
              <th class="num" style="width:13%;">${escapeHtml(isEn ? 'Extra Paid' : 'বাড়তি খরচ')}</th>
              <th class="num" style="width:13%;">${escapeHtml(isEn ? 'Received' : 'পেয়েছি')}</th>
              <th class="num" style="width:13%;">${escapeHtml(isEn ? 'Written Off' : 'ছেড়ে দিয়েছি')}</th>
              <th style="width:21%;">${escapeHtml(isEn ? 'Status / Due' : 'অবস্থা / বাকি')}</th>
            </tr>
          </thead>
          <tbody>
            ${payload.extras
              .map((ex) => {
                const st = getBazarDebtStatusMeta(ex.st, lang);
                const kindTxt = ex.kind === 'errand' ? (isEn ? 'Errand' : 'কাজ') : isEn ? 'Bazar' : 'বাজার';
                return `
                  <tr>
                    <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(ex.d, lang))}</td>
                    <td>
                      <strong>${escapeHtml(ex.party)}</strong> · ${escapeHtml(kindTxt)}
                      <div style="font-size:10.5px;color:#64748B;">${escapeHtml(getAccountLabel(ex.acc, lang))}${payload.n && ex.n ? ` · ${escapeHtml(ex.n)}` : ''}</div>
                    </td>
                    <td class="num">${escapeHtml(formatTaka(ex.tot, { lang }))}</td>
                    <td class="num" style="color:#059669;">${escapeHtml(formatTaka(ex.rec, { lang }))}</td>
                    <td class="num" style="color:#B45309;">${escapeHtml(formatTaka(ex.wo, { lang }))}</td>
                    <td style="color:${st.color};font-weight:700;">${escapeHtml(st.text)}${ex.rem > 0 ? ` (${escapeHtml(formatTaka(ex.rem, { lang }))})` : ''}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `
      : '';

  const bodyHtml = `
    <div class="report-document">
      ${renderHeaderHtml(payload.t, effectivePeriod, generatedLabel)}
      ${summaryHtml}
      ${peopleTableHtml}
      ${personDetailSections ? `<h2 class="report-section-heading"><span>${escapeHtml(isEn ? 'Person Transaction Details' : 'ব্যক্তিভিত্তিক লেনদেনের বিবরণ')}</span></h2>${personDetailSections}` : ''}
      ${extrasHtml}
      ${renderFooterHtml(generatedLabel, lang)}
    </div>
  `;

  return {
    hasData: true,
    title: payload.t,
    periodLabel: effectivePeriod,
    documentTitle: docTitle,
    filenameBase,
    bodyHtml,
    lang,
  };
}

/* ============================================================================
   G. LOANS & BUY-ON-CREDIT REPORT (ঋণ ও বাকিতে ক্রয় রিপোর্ট)
   ============================================================================ */

export function buildLoansCreditPayload(
  data: HisabData,
  opts: LoansCreditReportOptions
): LoansCreditReportPayload | null {
  const lang = opts.lang;
  const isEn = lang === 'en';
  const pf = opts.partyFilter && opts.partyFilter !== 'all' ? opts.partyFilter : undefined;
  const mKey = opts.monthKey || getTodayISO().slice(0, 7);
  const from =
    opts.mode === 'month'
      ? `${mKey}-01`
      : opts.mode === 'range'
        ? opts.fromDate && opts.toDate && opts.fromDate > opts.toDate
          ? opts.toDate
          : opts.fromDate
        : undefined;
  const to =
    opts.mode === 'month'
      ? `${mKey}-${getDaysInMonth(mKey)}`
      : opts.mode === 'range'
        ? opts.fromDate && opts.toDate && opts.fromDate > opts.toDate
          ? opts.fromDate
          : opts.toDate
        : undefined;

  const dateMatches = (d: string) =>
    opts.mode === 'all' || ((!from || d >= from) && (!to || d <= to));

  const friendMap = new Map(data.friends.map((f) => [f.id, f]));

  const credits: CompactCreditRecordRow[] = [];
  let settledInPeriod = 0;

  for (const tx of data.debtTransactions || []) {
    if (!isCreditRecord(tx)) continue;
    if (pf && tx.friendId !== pf) continue;
    const rem = getCreditRemaining(tx);
    const paid = getCreditPaid(tx);
    const disc = getCreditDiscount(tx);
    const cancel = getCreditCancelledAmount(tx);
    const st = getCreditStatus(tx);
    const hasSettlementInPeriod = (tx.settlements || []).some((s) => dateMatches(s.date));
    const matchesPeriod = dateMatches(tx.date) || hasSettlementInPeriod;
    if (!matchesPeriod) continue;
    if (opts.status === 'unsettled' && rem <= 0) continue;
    if (opts.status === 'settled' && rem > 0) continue;

    for (const s of tx.settlements || []) {
      if (dateMatches(s.date)) settledInPeriod = roundMoney(settledInPeriod + s.amount);
    }

    const party = friendMap.get(tx.friendId)?.name || (isEn ? 'Party' : 'দোকান/ব্যক্তি');
    const disp = getTwoLevelCategoryDisplay(
      tx.expenseCategory || 'others',
      tx.expenseSubCategory,
      lang,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );
    const catStr = disp.isGeneral ? disp.categoryLabel : `${disp.categoryLabel} · ${disp.subCategoryLabel}`;

    credits.push({
      id: tx.id,
      d: tx.date,
      ...(tx.dueDate ? { due: tx.dueDate } : {}),
      party,
      kind: getCreditKind(tx, friendMap),
      cat: catStr,
      amt: tx.amount,
      expAmt: getDebtTxExpensePortion(tx),
      cashAmt: getDebtTxExtraCash(tx),
      paid,
      ...(disc > 0 ? { disc } : {}),
      ...(cancel > 0 ? { cancel } : {}),
      rem,
      st,
      ...(tx.extraCashAccount ? { acc: tx.extraCashAccount } : {}),
      ...(opts.includeNotes && tx.note ? { n: tx.note } : {}),
      pays: [...(tx.settlements || [])]
        .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
        .map((s) => ({
          d: s.date,
          amt: s.amount,
          ...(s.discountAmount && s.discountAmount > 0 ? { disc: s.discountAmount } : {}),
          acc: s.account,
        })),
    });
  }

  const loanTotals = computeLoanTotals(data);
  const loans: CompactDirectLoanRow[] = [];
  for (const s of loanTotals.summaries) {
    if (pf && s.loan.lenderName !== pf && s.loan.id !== pf) continue;
    const hasRepayInPeriod = s.repayments.some((r) => dateMatches(r.date));
    if (!dateMatches(s.loan.date) && !hasRepayInPeriod) continue;
    if (opts.status === 'unsettled' && s.remaining <= 0) continue;
    if (opts.status === 'settled' && s.remaining > 0) continue;

    for (const r of s.repayments) {
      if (dateMatches(r.date)) settledInPeriod = roundMoney(settledInPeriod + r.amount);
    }

    loans.push({
      id: s.loan.id,
      d: s.loan.date,
      ...(s.loan.dueDate ? { due: s.loan.dueDate } : {}),
      lender: s.loan.lenderName,
      ...(s.loan.receivedAccount ? { acc: s.loan.receivedAccount } : {}),
      amt: s.totalBorrowed,
      repaid: s.totalRepaid,
      ...(s.totalDiscount > 0 ? { disc: s.totalDiscount } : {}),
      rem: s.remaining,
      st: s.remaining > 0 ? 'open' : 'settled',
      ...(opts.includeNotes && s.loan.note ? { n: s.loan.note } : {}),
      pays: [...s.repayments]
        .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
        .map((r) => ({
          d: r.date,
          amt: r.amount,
          ...(r.discountAmount && r.discountAmount > 0 ? { disc: r.discountAmount } : {}),
          ...(opts.includeNotes && r.discountAmount && r.discountNote ? { dn: r.discountNote } : {}),
          acc: r.fromAccount,
          ...(opts.includeNotes && r.note ? { n: r.note } : {}),
        })),
    });
  }

  if (credits.length === 0 && loans.length === 0) return null;

  const unsettled = roundMoney(
    credits.reduce((s, c) => s + c.rem, 0) + loans.reduce((s, l) => s + l.rem, 0)
  );
  const totalBorrowed = roundMoney(
    credits.reduce((s, c) => s + c.amt, 0) + loans.reduce((s, l) => s + l.amt, 0)
  );
  const expPortion = roundMoney(credits.reduce((s, c) => s + c.expAmt, 0));
  const cashExtra = roundMoney(
    credits.reduce((s, c) => s + c.cashAmt, 0) + loans.reduce((s, l) => s + l.amt, 0)
  );
  const openCount =
    credits.filter((c) => c.rem > 0).length + loans.filter((l) => l.rem > 0).length;
  const settledCount =
    credits.filter((c) => c.rem <= 0).length + loans.filter((l) => l.rem <= 0).length;
  const totalDiscount = roundMoney(
    credits.reduce((s, c) => s + (c.disc || 0), 0) + loans.reduce((s, l) => s + (l.disc || 0), 0)
  );

  const title = isEn ? 'Loans & Buy-on-Credit Report' : 'ঋণ ও বাকিতে ক্রয় রিপোর্ট';
  const periodLabel =
    opts.mode === 'all'
      ? isEn
        ? 'All Records'
        : 'সব রেকর্ড'
      : opts.mode === 'month'
        ? formatBengaliMonthYear(mKey, lang)
        : `${from ? formatBengaliDate(from, false, lang) : ''} — ${to ? formatBengaliDate(to, false, lang) : ''}`;

  return {
    v: 1,
    k: 'loans_credit',
    l: lang,
    t: title,
    p: periodLabel,
    g: getTodayISO(),
    c: opts.includeCharts,
    n: opts.includeNotes,
    mode: opts.mode,
    ...(opts.mode === 'month' ? { m: mKey } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    status: opts.status,
    ...(pf ? { pf } : {}),
    summary: {
      unsettled,
      settledInPeriod,
      totalBorrowed,
      expPortion,
      cashExtra,
      openCount,
      settledCount,
      ...(totalDiscount > 0 ? { totalDiscount } : {}),
    },
    credits: credits.sort((a, b) => (b.rem > 0 ? 1 : 0) - (a.rem > 0 ? 1 : 0) || a.d.localeCompare(b.d)),
    loans: loans.sort((a, b) => (b.rem > 0 ? 1 : 0) - (a.rem > 0 ? 1 : 0) || a.d.localeCompare(b.d)),
  };
}

export function renderLoansCreditFromPayload(
  payload: LoansCreditReportPayload
): BuiltHtmlReportShape {
  const lang = payload.l;
  const isEn = lang === 'en';
  const generatedLabel = isEn
    ? `Generated: ${formatBengaliDate(payload.g, false, 'en')}`
    : `তৈরির তারিখ: ${formatBengaliDate(payload.g, false, 'bn')}`;
  const effectivePeriod = `${payload.p}${makePartLabelSuffix(payload.part, lang)}`;
  const docTitle = sanitizeFileSlug(isEn ? `Amar-Hisab-Loans-Credit-${effectivePeriod}` : `আমার-হিসাব-ঋণ-বাকিতে-ক্রয়-${effectivePeriod}`);
  const filenameBase = `amar-hisab-loans-credit-${payload.m || payload.mode}${payload.part ? `-part${payload.part.i}` : ''}`;

  const { summary } = payload;
  const summaryHtml = renderSummaryCardsHtml([
    {
      label: isEn ? 'Unsettled Remaining' : 'অপরিশোধিত বাকি',
      value: formatTaka(summary.unsettled, { lang }),
      color: summary.unsettled > 0 ? '#DC2626' : '#059669',
      highlight: true,
      sub: formatCountUnit(summary.openCount, 'open', 'open', 'টি চালু', lang, ''),
    },
    {
      label: isEn ? 'Settled / Repaid in Period' : 'এই সময়ে পরিশোধিত',
      value: formatTaka(summary.settledInPeriod, { lang }),
      color: '#059669',
      sub: formatCountUnit(summary.settledCount, 'settled', 'settled', 'টি নিষ্পত্তি', lang, ''),
    },
    {
      label: isEn ? 'Expense Portion' : 'খরচের অংশ',
      value: formatTaka(summary.expPortion, { lang }),
    },
    {
      label: isEn ? 'Extra Cash / Direct Loans' : 'হাতে নগদ / সরাসরি ঋণ',
      value: formatTaka(summary.cashExtra, { lang }),
      color: '#0F766E',
      sub:
        (summary.totalDiscount || 0) > 0
          ? `${isEn ? 'Discounts received: ' : 'পাওয়া ছাড়: '}${formatTaka(summary.totalDiscount || 0, { lang })}`
          : undefined,
    },
  ]);

  const creditsHtml =
    payload.credits.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Buy on Credit & Loan-Funded Expenses' : 'বাকিতে ক্রয় ও খরচের জন্য ধার')}</span>
          <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.credits.length, 'record', 'records', 'টি রেকর্ড', lang, ''))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:12%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
              <th style="width:24%;">${escapeHtml(isEn ? 'Party / Category' : 'দোকান বা ব্যক্তি / খাত')}</th>
              <th class="num" style="width:13%;">${escapeHtml(isEn ? 'Expense' : 'খরচ অংশ')}</th>
              <th class="num" style="width:13%;">${escapeHtml(isEn ? 'Extra Cash' : 'বাড়তি নগদ')}</th>
              <th class="num" style="width:12%;">${escapeHtml(isEn ? 'Paid' : 'পরিশোধ')}</th>
              <th class="num" style="width:12%;">${escapeHtml(isEn ? 'Remaining' : 'বাকি')}</th>
              <th style="width:14%;">${escapeHtml(isEn ? 'Status' : 'অবস্থা')}</th>
            </tr>
          </thead>
          <tbody>
            ${payload.credits
              .map((cr) => {
                const stLbl = getCreditStatusLabel(cr.st, lang);
                const stColor = cr.rem <= 0 ? '#059669' : cr.paid > 0 || (cr.disc || 0) > 0 ? '#0284C7' : '#DC2626';
                const paysHtml =
                  cr.pays.length > 0
                    ? `<div style="font-size:10px;color:#065F46;margin-top:2px;">${cr.pays
                        .map((p) => {
                          const discNote =
                            (p.disc || 0) > 0
                              ? ` · ${isEn ? 'Discount' : 'ছাড়'} ${formatTaka(p.disc || 0, { lang })}`
                              : '';
                          return `${formatShortBengaliDate(p.d, lang)}: ${formatTaka(p.amt, { lang })} (${getAccountLabel(p.acc, lang)})${discNote}`;
                        })
                        .join(' · ')}</div>`
                    : '';
                return `
                  <tr>
                    <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(cr.d, lang))}${cr.due ? `<div style="font-size:9.5px;color:#B45309;">${escapeHtml(isEn ? 'Due ' : 'তারিখ: ')}${escapeHtml(formatShortBengaliDate(cr.due, lang))}</div>` : ''}</td>
                    <td>
                      <strong>${escapeHtml(cr.party)}</strong> · <span style="font-size:10.5px;color:#475569;">${escapeHtml(cr.cat)}</span>
                      ${payload.n && cr.n ? `<div style="font-size:10px;color:#64748B;">${escapeHtml(cr.n)}</div>` : ''}
                      ${paysHtml}
                    </td>
                    <td class="num">${escapeHtml(formatTaka(cr.expAmt, { lang }))}</td>
                    <td class="num">${cr.cashAmt > 0 ? escapeHtml(formatTaka(cr.cashAmt, { lang })) : '—'}</td>
                    <td class="num" style="color:#059669;">${escapeHtml(formatTaka(cr.paid, { lang }))}${(cr.disc || 0) > 0 ? `<div style="font-size:9.5px;color:#059669;">${escapeHtml(isEn ? 'Disc. ' : 'ছাড় ')}${escapeHtml(formatTaka(cr.disc || 0, { lang }))}</div>` : ''}</td>
                    <td class="num" style="font-weight:700;color:${stColor};">${escapeHtml(formatTaka(cr.rem, { lang }))}</td>
                    <td style="color:${stColor};font-weight:700;">${escapeHtml(stLbl)}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `
      : '';

  const loansHtml =
    payload.loans.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Direct Personal Loans' : 'সরাসরি গৃহীত ঋণ')}</span>
          <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.loans.length, 'loan', 'loans', 'টি ঋণ', lang, ''))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:13%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
              <th style="width:27%;">${escapeHtml(isEn ? 'Lender / Repayments' : 'ঋণদাতা ও পরিশোধ বিবরণ')}</th>
              <th style="width:15%;">${escapeHtml(isEn ? 'Received Into' : 'জমা হয়েছে')}</th>
              <th class="num" style="width:15%;">${escapeHtml(isEn ? 'Loan Amount' : 'ঋণের পরিমাণ')}</th>
              <th class="num" style="width:15%;">${escapeHtml(isEn ? 'Repaid' : 'পরিশোধিত')}</th>
              <th class="num" style="width:15%;">${escapeHtml(isEn ? 'Remaining' : 'বাকি')}</th>
            </tr>
          </thead>
          <tbody>
            ${payload.loans
              .map((ln) => {
                const paysHtml =
                  ln.pays.length > 0
                    ? `<div style="font-size:10px;color:#065F46;margin-top:2px;">${ln.pays
                        .map((p) => {
                          const discNote =
                            (p.disc || 0) > 0
                              ? ` · ${isEn ? 'Discount' : 'ছাড়'} ${formatTaka(p.disc || 0, { lang })}${payload.n && p.dn ? ` (${escapeHtml(p.dn)})` : ''}`
                              : '';
                          return `${formatShortBengaliDate(p.d, lang)}: ${formatTaka(p.amt, { lang })} (${getAccountLabel(p.acc, lang)})${discNote}`;
                        })
                        .join(' · ')}</div>`
                    : '';
                return `
                  <tr>
                    <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(ln.d, lang))}</td>
                    <td>
                      <strong>${escapeHtml(ln.lender)}</strong>
                      ${payload.n && ln.n ? `<div style="font-size:10px;color:#64748B;">${escapeHtml(ln.n)}</div>` : ''}
                      ${paysHtml}
                    </td>
                    <td>${ln.acc ? escapeHtml(getAccountLabel(ln.acc, lang)) : '—'}</td>
                    <td class="num">${escapeHtml(formatTaka(ln.amt, { lang }))}</td>
                    <td class="num" style="color:#059669;">${escapeHtml(formatTaka(ln.repaid, { lang }))}${(ln.disc || 0) > 0 ? `<div style="font-size:9.5px;color:#059669;">${escapeHtml(isEn ? 'Disc. ' : 'ছাড় ')}${escapeHtml(formatTaka(ln.disc || 0, { lang }))}</div>` : ''}</td>
                    <td class="num" style="font-weight:700;color:${ln.rem > 0 ? '#DC2626' : '#059669'};">${escapeHtml(formatTaka(ln.rem, { lang }))}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `
      : '';

  const bodyHtml = `
    <div class="report-document">
      ${renderHeaderHtml(payload.t, effectivePeriod, generatedLabel)}
      ${summaryHtml}
      ${creditsHtml}
      ${loansHtml}
      ${renderFooterHtml(generatedLabel, lang)}
    </div>
  `;

  return {
    hasData: true,
    title: payload.t,
    periodLabel: effectivePeriod,
    documentTitle: docTitle,
    filenameBase,
    bodyHtml,
    lang,
  };
}

/* ============================================================================
   H. UPCOMING BILLS & PLANS REPORT (আপকামিং খরচের রিপোর্ট)
   ============================================================================ */

export function buildUpcomingPayload(
  data: HisabData,
  opts: UpcomingReportOptions
): UpcomingReportPayload | null {
  const lang = opts.lang;
  const isEn = lang === 'en';
  const mKey = opts.monthKey || getTodayISO().slice(0, 7);
  const allRows: CompactUpcomingReportRow[] = [];

  if (opts.part === 'both' || opts.part === 'fixed') {
    for (const u of data.upcoming || []) {
      const m = u.monthKey || getMonthKeyFromDate(u.expectedDate);
      const disp = getTwoLevelCategoryDisplay(
        u.category,
        u.subCategory,
        lang,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      );
      allRows.push({
        kind: 'fixed',
        m,
        name: u.name,
        cat: disp.isGeneral ? disp.categoryLabel : `${disp.categoryLabel} · ${disp.subCategoryLabel}`,
        due: u.expectedDate,
        ...(u.paidDate ? { d: u.paidDate } : {}),
        ...(u.paidAccount ? { acc: u.paidAccount } : {}),
        est: u.amount,
        ...(u.completed ? { act: u.paidAmount ?? u.amount } : {}),
        done: Boolean(u.completed),
        ...(u.isMonthlyRecurring ? { rec: true } : {}),
        ...(opts.includeNotes && u.note ? { n: u.note } : {}),
      });
    }
  }

  if (opts.part === 'both' || opts.part === 'estimated') {
    for (const e of data.estimatedExpenses || []) {
      const disp = getTwoLevelCategoryDisplay(
        e.category,
        e.subCategory,
        lang,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      );
      allRows.push({
        kind: 'est',
        m: e.monthKey,
        name: e.name,
        cat: disp.isGeneral ? disp.categoryLabel : `${disp.categoryLabel} · ${disp.subCategoryLabel}`,
        ...(e.paidDate ? { d: e.paidDate } : {}),
        ...(e.paidAccount ? { acc: e.paidAccount } : {}),
        est: e.estimatedAmount,
        ...(e.completed ? { act: e.actualAmount ?? e.estimatedAmount } : {}),
        done: Boolean(e.completed),
        ...(opts.includeNotes && e.note ? { n: e.note } : {}),
      });
    }
  }

  const pendingInOrBefore = allRows
    .filter((r) => !r.done && r.m <= mKey)
    .sort((a, b) => a.m.localeCompare(b.m) || (a.due || '').localeCompare(b.due || ''));
  const paidItems = allRows
    .filter((r) => r.done && r.m === mKey)
    .sort((a, b) => (a.d || '').localeCompare(b.d || ''));
  const comingLater = allRows
    .filter((r) => !r.done && r.m > mKey)
    .sort((a, b) => a.m.localeCompare(b.m) || (a.due || '').localeCompare(b.due || ''));

  const showPending = opts.status !== 'paid';
  const showPaid = opts.status !== 'pending';
  const visibleCount =
    (showPending ? pendingInOrBefore.length + comingLater.length : 0) +
    (showPaid ? paidItems.length : 0);

  if (visibleCount === 0) return null;

  const pendingMonthMap = new Map<string, CompactUpcomingReportRow[]>();
  if (showPending) {
    for (const r of pendingInOrBefore) {
      const arr = pendingMonthMap.get(r.m) || [];
      arr.push(r);
      pendingMonthMap.set(r.m, arr);
    }
  }

  const pendingMonths = Array.from(pendingMonthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([m, items]) => ({
      m,
      total: roundMoney(items.reduce((s, x) => s + x.est, 0)),
      items,
    }));

  const sumBy = (list: CompactUpcomingReportRow[], k: 'fixed' | 'est', act: boolean) =>
    roundMoney(list.filter((r) => r.kind === k).reduce((s, r) => s + (act ? r.act ?? r.est : r.est), 0));

  const title = isEn ? 'Upcoming Bills & Plans Report' : 'আপকামিং খরচের রিপোর্ট';
  const partSuffix =
    opts.part === 'fixed'
      ? isEn
        ? 'Fixed Bills'
        : 'ফিক্সড বিল'
      : opts.part === 'estimated'
        ? isEn
          ? 'Estimated Plan'
          : 'সম্ভাব্য পরিকল্পনা'
        : isEn
          ? 'Fixed + Estimated'
          : 'ফিক্সড বিল ও সম্ভাব্য পরিকল্পনা';

  return {
    v: 1,
    k: 'upcoming',
    l: lang,
    t: title,
    p: `${formatBengaliMonthYear(mKey, lang)} · ${partSuffix}`,
    g: getTodayISO(),
    c: opts.includeCharts,
    n: opts.includeNotes,
    m: mKey,
    uPart: opts.part,
    status: opts.status,
    summary: {
      fixedPending: sumBy(pendingInOrBefore, 'fixed', false),
      fixedPaid: sumBy(paidItems, 'fixed', true),
      estPending: sumBy(pendingInOrBefore, 'est', false),
      estPaid: sumBy(paidItems, 'est', true),
      comingLater: roundMoney(comingLater.reduce((s, x) => s + x.est, 0)),
      pendingCount: pendingInOrBefore.length,
      paidCount: paidItems.length,
      laterCount: comingLater.length,
    },
    pendingMonths,
    paidItems: showPaid ? paidItems : [],
    comingLater: showPending ? comingLater : [],
  };
}

export function renderUpcomingFromPayload(
  payload: UpcomingReportPayload
): BuiltHtmlReportShape {
  const lang = payload.l;
  const isEn = lang === 'en';
  const generatedLabel = isEn
    ? `Generated: ${formatBengaliDate(payload.g, false, 'en')}`
    : `তৈরির তারিখ: ${formatBengaliDate(payload.g, false, 'bn')}`;
  const effectivePeriod = `${payload.p}${makePartLabelSuffix(payload.part, lang)}`;
  const docTitle = sanitizeFileSlug(isEn ? `Amar-Hisab-Upcoming-${effectivePeriod}` : `আমার-হিসাব-আপকামিং-${effectivePeriod}`);
  const filenameBase = `amar-hisab-upcoming-${payload.m}${payload.part ? `-part${payload.part.i}` : ''}`;

  const s = payload.summary;
  const summaryHtml = renderSummaryCardsHtml([
    {
      label: isEn ? 'Pending Bills & Plans' : 'বাকি বিল ও পরিকল্পনা',
      value: formatTaka(roundMoney(s.fixedPending + s.estPending), { lang }),
      color: '#D97706',
      highlight: true,
      sub: formatCountUnit(s.pendingCount, 'item', 'items', 'টি আইটেম', lang, ''),
    },
    {
      label: isEn ? 'Paid in Month' : 'পরিশোধিত (এই মাসে)',
      value: formatTaka(roundMoney(s.fixedPaid + s.estPaid), { lang }),
      color: '#059669',
      sub: formatCountUnit(s.paidCount, 'item', 'items', 'টি আইটেম', lang, ''),
    },
    {
      label: isEn ? 'Coming Later' : 'পরবর্তী মাসগুলোতে',
      value: formatTaka(s.comingLater, { lang }),
      color: '#0284C7',
      sub: formatCountUnit(s.laterCount, 'item', 'items', 'টি আইটেম', lang, ''),
    },
  ]);

  const renderRows = (rows: CompactUpcomingReportRow[], paidMode: boolean) =>
    rows
      .map((r) => {
        const badge =
          r.kind === 'fixed'
            ? `<span style="padding:1px 5px;border-radius:4px;background:#CCFBF1;color:#0F766E;font-size:10px;font-weight:700;">${escapeHtml(isEn ? 'Bill' : 'বিল')}</span>`
            : `<span style="padding:1px 5px;border-radius:4px;background:#F1F5F9;color:#475569;font-size:10px;font-weight:700;">${escapeHtml(isEn ? 'Plan' : 'সম্ভাব্য')}</span>`;
        return `
          <tr>
            <td>${badge} <strong>${escapeHtml(r.name)}</strong>${payload.n && r.n ? `<div style="font-size:10px;color:#64748B;">${escapeHtml(r.n)}</div>` : ''}</td>
            <td>${escapeHtml(r.cat)}</td>
            <td style="white-space:nowrap;">${paidMode ? (r.d ? escapeHtml(formatShortBengaliDate(r.d, lang)) : '—') : r.due ? escapeHtml(formatShortBengaliDate(r.due, lang)) : escapeHtml(formatBengaliMonthYear(r.m, lang))}</td>
            <td>${r.acc ? escapeHtml(getAccountLabel(r.acc, lang)) : '—'}</td>
            <td class="num" style="font-weight:700;">${escapeHtml(formatTaka(paidMode ? r.act ?? r.est : r.est, { lang }))}</td>
          </tr>
        `;
      })
      .join('');

  const pendingSections = payload.pendingMonths
    .map(
      (grp) => `
      <h2 class="report-section-heading">
        <span>${escapeHtml(isEn ? `Pending — ${formatBengaliMonthYear(grp.m, lang)}` : `বাকি তালিকা — ${formatBengaliMonthYear(grp.m, lang)}`)}</span>
        <span class="report-section-sub">${escapeHtml(formatTaka(grp.total, { lang }))}</span>
      </h2>
      <table>
        <thead>
          <tr>
            <th style="width:32%;">${escapeHtml(isEn ? 'Item' : 'বিবরণ')}</th>
            <th style="width:24%;">${escapeHtml(isEn ? 'Category' : 'ক্যাটাগরি')}</th>
            <th style="width:16%;">${escapeHtml(isEn ? 'Expected' : 'সম্ভাব্য তারিখ')}</th>
            <th style="width:12%;">${escapeHtml(isEn ? 'Note' : 'মাধ্যম')}</th>
            <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Amount' : 'পরিমাণ')}</th>
          </tr>
        </thead>
        <tbody>${renderRows(grp.items, false)}</tbody>
      </table>
    `
    )
    .join('');

  const paidSection =
    payload.paidItems.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Paid Items' : 'পরিশোধিত তালিকা')}</span>
          <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.paidItems.length, 'item', 'items', 'টি', lang, ''))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:32%;">${escapeHtml(isEn ? 'Item' : 'বিবরণ')}</th>
              <th style="width:22%;">${escapeHtml(isEn ? 'Category' : 'ক্যাটাগরি')}</th>
              <th style="width:16%;">${escapeHtml(isEn ? 'Paid Date' : 'পরিশোধ তারিখ')}</th>
              <th style="width:14%;">${escapeHtml(isEn ? 'Account' : 'অ্যাকাউন্ট')}</th>
              <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Paid' : 'পরিমাণ')}</th>
            </tr>
          </thead>
          <tbody>${renderRows(payload.paidItems, true)}</tbody>
        </table>
      `
      : '';

  const laterSection =
    payload.comingLater.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Coming Later (Future Months)' : 'পরবর্তী মাসগুলোতে (Coming Later)')}</span>
          <span class="report-section-sub">${escapeHtml(formatTaka(s.comingLater, { lang }))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:32%;">${escapeHtml(isEn ? 'Item' : 'বিবরণ')}</th>
              <th style="width:24%;">${escapeHtml(isEn ? 'Category' : 'ক্যাটাগরি')}</th>
              <th style="width:16%;">${escapeHtml(isEn ? 'Month / Due' : 'মাস / তারিখ')}</th>
              <th style="width:12%;">${escapeHtml(isEn ? 'Type' : 'ধরন')}</th>
              <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Estimated' : 'সম্ভাব্য')}</th>
            </tr>
          </thead>
          <tbody>${renderRows(payload.comingLater, false)}</tbody>
        </table>
      `
      : '';

  const bodyHtml = `
    <div class="report-document">
      ${renderHeaderHtml(payload.t, effectivePeriod, generatedLabel)}
      ${summaryHtml}
      ${pendingSections}
      ${paidSection}
      ${laterSection}
      ${renderFooterHtml(generatedLabel, lang)}
    </div>
  `;

  return {
    hasData: true,
    title: payload.t,
    periodLabel: effectivePeriod,
    documentTitle: docTitle,
    filenameBase,
    bodyHtml,
    lang,
  };
}

/* ============================================================================
   I. SAVINGS GOALS REPORT (সঞ্চয় লক্ষ্যের রিপোর্ট)
   ============================================================================ */

function computeMonthsRemaining(targetDate: string, todayIso: string): number {
  if (!targetDate || targetDate <= todayIso) return 1;
  const [ty, tm] = targetDate.split('-').map(Number);
  const [cy, cm] = todayIso.split('-').map(Number);
  return Math.max(1, (ty - cy) * 12 + (tm - cm) + 1);
}

export function buildSavingsPayload(
  data: HisabData,
  opts: SavingsReportOptions
): SavingsReportPayload | null {
  const lang = opts.lang;
  const isEn = lang === 'en';
  const today = getTodayISO();
  const gf = opts.goalFilter && opts.goalFilter !== 'all' ? opts.goalFilter : undefined;
  const isGeneralOnly = gf === '__general__';
  const resSummary = computeReserveSummary(data);

  const rawGoals = isGeneralOnly
    ? []
    : (data.savingsGoals || []).filter((g) => !gf || g.id === gf);
  const rawTxs = (data.savingsTransactions || []).filter((t) =>
    isGeneralOnly ? !t.goalId : !gf || t.goalId === gf
  );
  if (
    rawGoals.length === 0 &&
    rawTxs.length === 0 &&
    resSummary.openingReserve <= 0 &&
    resSummary.reserveBalance <= 0
  ) {
    return null;
  }

  const savedByGoal = new Map<string, number>();
  for (const t of rawTxs) {
    if (!t.goalId) continue;
    const cur = savedByGoal.get(t.goalId) || 0;
    savedByGoal.set(t.goalId, roundMoney(cur + (t.type === 'deposit' ? t.amount : -t.amount)));
  }

  const goals = rawGoals.map((g) => {
    const saved = Math.max(0, roundMoney(savedByGoal.get(g.id) || 0));
    const rem = Math.max(0, roundMoney(g.targetAmount - saved));
    const pct = g.targetAmount > 0 ? Math.min(100, Math.round((saved / g.targetAmount) * 1000) / 10) : 0;
    const moNeed =
      g.targetDate && rem > 0 ? roundMoney(rem / computeMonthsRemaining(g.targetDate, today)) : undefined;
    return {
      id: g.id,
      name: g.name,
      target: g.targetAmount,
      saved,
      rem,
      pct,
      ...(g.targetDate ? { targetDate: g.targetDate } : {}),
      ...(moNeed !== undefined ? { moNeed } : {}),
    };
  });

  const goalMap = new Map((data.savingsGoals || []).map((g) => [g.id, g.name]));
  const txs = [...rawTxs]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .map((t) => ({
      d: t.date,
      ts: t.createdAt,
      goalName: t.goalId
        ? goalMap.get(t.goalId) || (isEn ? 'Goal' : 'লক্ষ্য')
        : isEn
          ? 'General Reserve'
          : 'সাধারণ রিজার্ভ',
      type: t.type,
      amt: t.amount,
      acc: (t.account || 'cash') as CashAccountId,
      ...(opts.includeNotes && t.note ? { n: t.note } : {}),
    }));

  const totalTarget = roundMoney(goals.reduce((s, g) => s + g.target, 0));
  const totalSaved = roundMoney(goals.reduce((s, g) => s + g.saved, 0));
  const totalRemaining = roundMoney(goals.reduce((s, g) => s + g.rem, 0));
  const pct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 1000) / 10) : 0;
  const completedCount = goals.filter((g) => g.rem <= 0 && g.target > 0).length;

  return {
    v: 1,
    k: 'savings',
    l: lang,
    t: isEn ? 'Reserve & Goals Report' : 'রিজার্ভ ও লক্ষ্য রিপোর্ট',
    p: isGeneralOnly
      ? isEn
        ? 'General Reserve'
        : 'সাধারণ রিজার্ভ'
      : gf && goals[0]
        ? goals[0].name
        : isEn
          ? 'Reserve & All Goals'
          : 'রিজার্ভ ও সব লক্ষ্য',
    g: today,
    c: opts.includeCharts,
    n: opts.includeNotes,
    ...(gf ? { gf } : {}),
    summary: {
      totalTarget,
      totalSaved,
      totalRemaining,
      pct,
      goalCount: goals.length,
      completedCount,
      ...(!gf
        ? {
            openingReserve: resSummary.openingReserve,
            reserveBalance: resSummary.reserveBalance,
            unassignedReserve: resSummary.unassignedReserve,
            totalDeposited: resSummary.totalDeposits,
            totalWithdrawn: resSummary.totalWithdrawals,
            paidFromReserve: resSummary.paidFromReserve,
          }
        : {}),
    },
    goals,
    txs,
  };
}

export function renderSavingsFromPayload(payload: SavingsReportPayload): BuiltHtmlReportShape {
  const lang = payload.l;
  const isEn = lang === 'en';
  const generatedLabel = isEn
    ? `Generated: ${formatBengaliDate(payload.g, false, 'en')}`
    : `তৈরির তারিখ: ${formatBengaliDate(payload.g, false, 'bn')}`;
  const effectivePeriod = `${payload.p}${makePartLabelSuffix(payload.part, lang)}`;
  const docTitle = sanitizeFileSlug(isEn ? `Amar-Hisab-Reserve-${effectivePeriod}` : `আমার-হিসাব-রিজার্ভ-${effectivePeriod}`);
  const filenameBase = `amar-hisab-reserve${payload.part ? `-part${payload.part.i}` : ''}`;

  const { summary } = payload;
  const cards = [];
  if (typeof summary.reserveBalance === 'number') {
    cards.push({
      label: isEn ? 'Reserve Balance' : 'রিজার্ভ ব্যালেন্স',
      value: formatTaka(summary.reserveBalance, { lang }),
      color: '#0D9488',
      highlight: true,
      sub: `${isEn ? 'Opening: ' : 'শুরু: '}${formatTaka(summary.openingReserve || 0, { lang })}`,
    });
    cards.push({
      label: isEn ? 'Assigned to Goals' : 'লক্ষ্যে বরাদ্দ',
      value: formatTaka(summary.totalSaved, { lang }),
      color: '#059669',
      sub:
        summary.totalTarget > 0
          ? `${formatPercent(summary.pct, lang)} ${isEn ? 'of target' : 'সম্পন্ন'}`
          : formatCountUnit(summary.goalCount, 'goal', 'goals', 'টি লক্ষ্য', lang, ''),
    });
    cards.push({
      label: isEn ? 'Unassigned (General)' : 'সাধারণ (অনির্ধারিত)',
      value: formatTaka(summary.unassignedReserve || 0, { lang }),
      color: '#6366F1',
      sub: `${isEn ? 'In: ' : 'জমা: '}${formatTaka(summary.totalDeposited || 0, { lang })} · ${isEn ? 'Out: ' : 'উত্তোলন: '}${formatTaka(summary.totalWithdrawn || 0, { lang })}`,
    });
  } else {
    cards.push(
      {
        label: isEn ? 'Total Saved' : 'মোট জমা',
        value: formatTaka(summary.totalSaved, { lang }),
        color: '#059669',
        highlight: true,
        sub: `${formatPercent(summary.pct, lang)} ${isEn ? 'of target' : 'সম্পন্ন'}`,
      },
      {
        label: isEn ? 'Total Target' : 'মোট লক্ষ্য',
        value: formatTaka(summary.totalTarget, { lang }),
        sub: formatCountUnit(summary.goalCount, 'goal', 'goals', 'টি লক্ষ্য', lang, ''),
      },
      {
        label: isEn ? 'Remaining Needed' : 'বাকি লক্ষ্য',
        value: formatTaka(summary.totalRemaining, { lang }),
        color: summary.totalRemaining > 0 ? '#D97706' : '#059669',
      }
    );
  }
  const summaryHtml = renderSummaryCardsHtml(cards);

  const goalsTableHtml =
    payload.goals.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Reserve Goals Progress' : 'রিজার্ভের লক্ষ্য ও অগ্রগতি')}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:26%;">${escapeHtml(isEn ? 'Goal' : 'লক্ষ্যের নাম')}</th>
              <th class="num" style="width:15%;">${escapeHtml(isEn ? 'Target' : 'লক্ষ্য')}</th>
              <th class="num" style="width:15%;">${escapeHtml(isEn ? 'Saved' : 'জমা')}</th>
              <th class="num" style="width:15%;">${escapeHtml(isEn ? 'Remaining' : 'বাকি')}</th>
              <th style="width:17%;">${escapeHtml(isEn ? 'Progress' : 'অগ্রগতি')}</th>
              <th class="num" style="width:12%;">${escapeHtml(isEn ? 'Monthly Need' : 'মাসিক প্রয়োজন')}</th>
            </tr>
          </thead>
          <tbody>
            ${payload.goals
              .map(
                (g) => `
              <tr>
                <td>
                  <strong>${escapeHtml(g.name)}</strong>
                  ${g.targetDate ? `<div style="font-size:10px;color:#64748B;">${escapeHtml(isEn ? 'Target: ' : 'তারিখ: ')}${escapeHtml(formatShortBengaliDate(g.targetDate, lang))}</div>` : ''}
                </td>
                <td class="num">${escapeHtml(formatTaka(g.target, { lang }))}</td>
                <td class="num" style="color:#059669;font-weight:700;">${escapeHtml(formatTaka(g.saved, { lang }))}</td>
                <td class="num">${escapeHtml(formatTaka(g.rem, { lang }))}</td>
                <td>
                  <div style="font-size:10.5px;font-weight:700;color:#0F766E;">${escapeHtml(formatPercent(g.pct, lang))}</div>
                  <div style="height:6px;background:#E2E8F0;border-radius:999px;overflow:hidden;margin-top:2px;">
                    <div style="height:100%;width:${Math.min(100, g.pct).toFixed(1)}%;background:#0F766E;"></div>
                  </div>
                </td>
                <td class="num">${g.moNeed !== undefined ? escapeHtml(formatTaka(g.moNeed, { lang })) : '—'}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `
      : '';

  const txsHtml =
    payload.txs.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Reserve Movement History' : 'রিজার্ভ জমা ও উত্তোলনের ইতিহাস')}</span>
          <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.txs.length, 'entry', 'entries', 'টি লেনদেন', lang, ''))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:15%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
              <th style="width:35%;">${escapeHtml(isEn ? 'Purpose / Note' : 'উদ্দেশ্য / নোট')}</th>
              <th style="width:16%;">${escapeHtml(isEn ? 'Movement' : 'ধরন')}</th>
              <th style="width:16%;">${escapeHtml(isEn ? 'Account' : 'অ্যাকাউন্ট')}</th>
              <th class="num" style="width:18%;">${escapeHtml(isEn ? 'Amount' : 'পরিমাণ')}</th>
            </tr>
          </thead>
          <tbody>
            ${payload.txs
              .map(
                (t) => `
              <tr>
                <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(t.d, lang))}</td>
                <td><strong>${escapeHtml(t.goalName)}</strong>${payload.n && t.n ? `<div style="font-size:10.5px;color:#64748B;">${escapeHtml(t.n)}</div>` : ''}</td>
                <td style="color:${t.type === 'deposit' ? '#059669' : '#D97706'};font-weight:700;">${escapeHtml(t.type === 'deposit' ? (isEn ? 'Move In' : 'রিজার্ভে জমা') : isEn ? 'Move Out' : 'রিজার্ভ থেকে উত্তোলন')}</td>
                <td>${escapeHtml(getAccountLabel(t.acc, lang))}</td>
                <td class="num" style="font-weight:700;">${escapeHtml(formatTaka(t.amt, { lang }))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `
      : '';

  const bodyHtml = `
    <div class="report-document">
      ${renderHeaderHtml(payload.t, effectivePeriod, generatedLabel)}
      ${summaryHtml}
      ${goalsTableHtml}
      ${txsHtml}
      ${renderFooterHtml(generatedLabel, lang)}
    </div>
  `;

  return {
    hasData: true,
    title: payload.t,
    periodLabel: effectivePeriod,
    documentTitle: docTitle,
    filenameBase,
    bodyHtml,
    lang,
  };
}

/* ============================================================================
   J. MONTH-END SUMMARY REPORT (মাস শেষের সারসংক্ষেপ)
   ============================================================================ */

export function buildMonthEndPayload(
  data: HisabData,
  opts: MonthEndReportOptions
): MonthEndReportPayload | null {
  const lang = opts.lang;
  const isEn = lang === 'en';
  const mKey = opts.monthKey || getTodayISO().slice(0, 7);
  const s = computeMonthSummary(data, mKey);
  const b = computeMonthSummary(data, s.prevMonthKey);
  const mbSummary = s;
  const mbBal = computeMonthBalances(data, mKey);
  const byAccount: MonthEndReportPayload['byAcc'] = {
    bkash: {
      open: mbBal.byAccount.bkash.opening,
      inc: mbBal.byAccount.bkash.income,
      exp: mbBal.byAccount.bkash.expense,
      trNet: mbBal.byAccount.bkash.transfersNet,
      movNet: mbBal.byAccount.bkash.movementsNet,
      close: mbBal.byAccount.bkash.closing,
    },
    bank: {
      open: mbBal.byAccount.bank.opening,
      inc: mbBal.byAccount.bank.income,
      exp: mbBal.byAccount.bank.expense,
      trNet: mbBal.byAccount.bank.transfersNet,
      movNet: mbBal.byAccount.bank.movementsNet,
      close: mbBal.byAccount.bank.closing,
    },
    cash: {
      open: mbBal.byAccount.cash.opening,
      inc: mbBal.byAccount.cash.income,
      exp: mbBal.byAccount.cash.expense,
      trNet: mbBal.byAccount.cash.transfersNet,
      movNet: mbBal.byAccount.cash.movementsNet,
      close: mbBal.byAccount.cash.closing,
    },
  };
  const reserveRow = {
    open: mbBal.byAccount.reserve.opening,
    inc: mbBal.byAccount.reserve.income,
    exp: mbBal.byAccount.reserve.expense,
    trNet: mbBal.byAccount.reserve.transfersNet,
    movNet: mbBal.byAccount.reserve.movementsNet,
    close: mbBal.byAccount.reserve.closing,
  };

  const hasAny =
    s.totalIncome > 0 ||
    s.totalExpense > 0 ||
    mbBal.totalOpening !== 0 ||
    mbBal.totalClosing !== 0 ||
    mbBal.reserveOpening !== 0 ||
    mbBal.reserveClosing !== 0 ||
    s.categoryComparisons.length > 0;
  if (!hasAny) return null;

  return {
    v: 1,
    k: 'month_end',
    l: lang,
    t: isEn ? 'Month-End Summary Report' : 'মাস শেষের সারসংক্ষেপ',
    p: formatBengaliMonthYear(mKey, lang),
    g: getTodayISO(),
    c: opts.includeCharts,
    n: opts.includeNotes,
    m: mKey,
    pm: s.prevMonthKey,
    ...(data.closedMonths?.[mKey] ? { locked: true } : {}),
    summary: {
      inc: mbSummary.totalIncome,
      exp: mbSummary.totalExpense,
      savDep: mbSummary.totalSavingsDeposited,
      savWit: mbSummary.totalSavingsWithdrawn,
      netSav: mbSummary.netSavings,
      netChg: mbSummary.netBalanceChange,
      prevExp: b.totalExpense,
      prevInc: b.totalIncome,
      expChgPct: mbSummary.expenseChangePercent,
      open: mbBal.totalOpening,
      close: mbBal.totalClosing,
      resOpen: mbBal.reserveOpening,
      resClose: mbBal.reserveClosing,
      resNet: mbBal.reserveNetChange,
      totResOpen: mbBal.totalWithReserveOpening,
      totResClose: mbBal.totalWithReserveClosing,
      noSpend: mbSummary.noSpendDaysCount,
      tracked: mbSummary.trackedDaysInMonth,
      ...(mbSummary.highestSpendingDay ? { highDay: { d: mbSummary.highestSpendingDay.date, amt: mbSummary.highestSpendingDay.amount } } : {}),
      carriedDebt: mbSummary.unsettledLoanDebtsCarriedOver,
      totalDiscountsReceived: mbSummary.totalDiscountsReceived,
    },
    byAcc: byAccount,
    reserve: reserveRow,
    topCats: mbSummary.topCategories.map((tc) => {
      const subPcts = roundPercentsLargestRemainder(tc.subCategories.map((sub) => sub.amount));
      return {
        c: tc.categoryId,
        lbl: getParentCategoryLabel(tc.categoryId, lang, data.customParentCategories, data.categoryOverrides),
        color: '#0F766E',
        amt: tc.amount,
        pct: tc.percent,
        subs: tc.subCategories.map((sub, subIdx) => ({
          lbl: getSubCategoryLabel(
            tc.categoryId,
            sub.subCategoryId,
            lang,
            data.customCategories,
            data.customParentCategories,
            data.categoryOverrides
          ),
          amt: sub.amount,
          pct: subPcts[subIdx] ?? 0,
        })),
      };
    }),
    cmp: mbSummary.categoryComparisons.map((cc) => ({
      c: cc.categoryId,
      lbl: getParentCategoryLabel(cc.categoryId, lang, data.customParentCategories, data.categoryOverrides),
      color: '#0284C7',
      cur: cc.currentAmount,
      prev: cc.prevAmount,
      diff: cc.diffAmount,
      pct: cc.diffPercent,
    })),
  };
}

export function renderMonthEndFromPayload(
  payload: MonthEndReportPayload
): BuiltHtmlReportShape {
  const lang = payload.l;
  const isEn = lang === 'en';
  const generatedLabel = isEn
    ? `Generated: ${formatBengaliDate(payload.g, false, 'en')}`
    : `তৈরির তারিখ: ${formatBengaliDate(payload.g, false, 'bn')}`;
  const docTitle = sanitizeFileSlug(isEn ? `Amar-Hisab-Month-End-${payload.p}` : `আমার-হিসাব-মাস-শেষ-${payload.p}`);
  const filenameBase = `amar-hisab-month-end-${payload.m}`;
  const s = payload.summary;
  const prevLabel = formatBengaliMonthYear(payload.pm, lang);
  const res = payload.reserve;
  const hasReserve = Boolean(
    res && (res.open !== 0 || res.close !== 0 || res.exp !== 0 || res.movNet !== 0)
  );

  const lockBanner = payload.locked
    ? `<div class="report-inline-summary-line" style="border-left:4px solid #D97706;background:#FFFBEB;color:#92400E;">🔒 ${escapeHtml(isEn ? 'Month Status: Closed & Locked' : 'মাসের অবস্থা: বন্ধ ও সুরক্ষিত')}</div>`
    : '';

  const summaryHtml = renderSummaryCardsHtml([
    {
      label: hasReserve
        ? isEn
          ? 'Spendable (Open → Close)'
          : 'খরচযোগ্য (শুরু → শেষ)'
        : isEn
          ? 'Opening → Closing'
          : 'শুরু → শেষ ব্যালেন্স',
      value: `${formatTaka(s.open, { lang })} → ${formatTaka(s.close, { lang })}`,
      highlight: true,
      color: '#0F766E',
      sub:
        hasReserve && res
          ? `${isEn ? 'Reserve: ' : 'রিজার্ভ: '}${formatTaka(res.open, { lang })} → ${formatTaka(res.close, { lang })}`
          : `${isEn ? 'Net Change: ' : 'নিট পরিবর্তন: '}${formatTaka(s.netChg, { showSign: true, lang })}`,
    },
    {
      label: isEn ? 'Total Income' : 'মোট আয়',
      value: formatTaka(s.inc, { lang }),
      color: '#059669',
      sub: s.prevInc > 0 ? `${prevLabel}: ${formatTaka(s.prevInc, { lang })}` : undefined,
    },
    {
      label: isEn ? 'Total Expense' : 'মোট খরচ',
      value: formatTaka(s.exp, { lang }),
      color: '#DC2626',
      sub:
        s.expChgPct !== null
          ? `${prevLabel}: ${s.expChgPct > 0 ? '+' : ''}${formatPercent(s.expChgPct, lang)}`
          : undefined,
    },
    {
      label: isEn ? 'Net Savings & Days' : 'নিট সঞ্চয় ও দিন',
      value: formatTaka(s.netSav, { lang }),
      color: '#0284C7',
      sub: `${isEn ? 'No-spend days: ' : 'খরচ ছাড়া দিন: '}${formatDigits(s.noSpend, lang)}/${formatDigits(s.tracked, lang)}`,
    },
  ]);

  const highlightParts: string[] = [];
  if (s.highDay) {
    highlightParts.push(
      `${escapeHtml(isEn ? 'Highest Spending Day: ' : 'সর্বোচ্চ খরচের দিন: ')}<strong>${escapeHtml(formatBengaliDate(s.highDay.d, false, lang))} (${escapeHtml(formatTaka(s.highDay.amt, { lang }))})</strong>`
    );
  }
  if ((s.totalDiscountsReceived || 0) > 0) {
    highlightParts.push(
      `<span style="color:#059669;">${escapeHtml(isEn ? 'Discounts received (info): ' : 'পাওয়া ছাড় (তথ্যমূলক): ')}<strong>${escapeHtml(formatTaka(s.totalDiscountsReceived || 0, { lang }))}</strong></span>`
    );
  }
  if (s.carriedDebt > 0) {
    highlightParts.push(
      `<span style="color:#DC2626;">${escapeHtml(isEn ? 'Unsettled Loan/Debt Carried Over: ' : 'অপরিশোধিত ঋণের জের: ')}<strong>${escapeHtml(formatTaka(s.carriedDebt, { lang }))}</strong></span>`
    );
  }
  const highlightLine =
    highlightParts.length > 0
      ? `<div class="report-my-cost-banner">${highlightParts.join(' · ')}</div>`
      : '';

  const accRows = ALL_CASH_ACCOUNTS.map((acc) => {
    const b = payload.byAcc[acc];
    return `
      <tr>
        <td><strong>${escapeHtml(getAccountLabel(acc, lang))}</strong></td>
        <td class="num">${escapeHtml(formatTaka(b.open, { lang }))}</td>
        <td class="num" style="color:#059669;">+${escapeHtml(formatTaka(b.inc, { lang }))}</td>
        <td class="num" style="color:#DC2626;">-${escapeHtml(formatTaka(b.exp, { lang }))}</td>
        <td class="num">${escapeHtml(formatTaka(roundMoney(b.trNet + b.movNet), { showSign: true, lang }))}</td>
        <td class="num" style="font-weight:700;">${escapeHtml(formatTaka(b.close, { lang }))}</td>
      </tr>`;
  }).join('');

  const reserveRowHtml =
    hasReserve && res
      ? `
      <tr style="background:#F0FDFA;">
        <td><strong>${escapeHtml(getAccountLabel('reserve', lang))}</strong></td>
        <td class="num">${escapeHtml(formatTaka(res.open, { lang }))}</td>
        <td class="num" style="color:#059669;">+${escapeHtml(formatTaka(res.inc, { lang }))}</td>
        <td class="num" style="color:#DC2626;">-${escapeHtml(formatTaka(res.exp, { lang }))}</td>
        <td class="num">${escapeHtml(formatTaka(roundMoney(res.trNet + res.movNet), { showSign: true, lang }))}</td>
        <td class="num" style="font-weight:700;color:#0F766E;">${escapeHtml(formatTaka(res.close, { lang }))}</td>
      </tr>
      <tr class="totals">
        <td>${escapeHtml(isEn ? 'Total (Spendable + Reserve)' : 'মোট (খরচযোগ্য + রিজার্ভ)')}</td>
        <td class="num">${escapeHtml(formatTaka(s.totResOpen ?? roundMoney(s.open + res.open), { lang }))}</td>
        <td class="num" style="color:#059669;">+${escapeHtml(formatTaka(s.inc, { lang }))}</td>
        <td class="num" style="color:#DC2626;">-${escapeHtml(formatTaka(roundMoney(s.exp + res.exp), { lang }))}</td>
        <td class="num">—</td>
        <td class="num" style="color:#0F766E;">${escapeHtml(formatTaka(s.totResClose ?? roundMoney(s.close + res.close), { lang }))}</td>
      </tr>`
      : '';

  const topCatsHtml =
    payload.topCats.length > 0
      ? renderCategoryBreakdownHtml(
          isEn ? 'Top Expense Categories' : 'শীর্ষ খরচের খাতসমূহ',
          payload.topCats.map((tc, i) => {
            const subPcts = roundPercentsLargestRemainder(tc.subs.map((sl) => sl.amt));
            return {
              label: tc.lbl,
              amount: tc.amt,
              percent: tc.pct,
              color: ['#0F766E', '#0284C7', '#D97706', '#7C3AED'][i % 4],
              subLines: tc.subs.map((sl, subIdx) => ({
                label: sl.lbl,
                amount: sl.amt,
                percent: subPcts[subIdx] ?? 0,
              })),
            };
          }),
          payload.c,
          lang
        )
      : '';

  const cmpTableHtml =
    payload.cmp.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? `Category Comparison vs ${prevLabel}` : `${prevLabel}-এর সাথে খাতভিত্তিক তুলনা`)}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:34%;">${escapeHtml(isEn ? 'Category' : 'ক্যাটাগরি')}</th>
              <th class="num" style="width:22%;">${escapeHtml(prevLabel)}</th>
              <th class="num" style="width:22%;">${escapeHtml(payload.p)}</th>
              <th class="num" style="width:22%;">${escapeHtml(isEn ? 'Change' : 'পার্থক্য')}</th>
            </tr>
          </thead>
          <tbody>
            ${payload.cmp
              .map((c) => {
                const diffColor = c.diff > 0 ? '#DC2626' : '#059669';
                return `
                  <tr>
                    <td><strong>${escapeHtml(c.lbl)}</strong></td>
                    <td class="num">${escapeHtml(formatTaka(c.prev, { lang }))}</td>
                    <td class="num" style="font-weight:700;">${escapeHtml(formatTaka(c.cur, { lang }))}</td>
                    <td class="num" style="color:${diffColor};font-weight:700;">${escapeHtml(formatTaka(c.diff, { showSign: true, lang }))}${c.pct !== null ? ` (${c.pct > 0 ? '+' : ''}${escapeHtml(formatPercent(c.pct, lang))})` : ''}</td>
                  </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      `
      : '';

  const bodyHtml = `
    <div class="report-document">
      ${renderHeaderHtml(payload.t, payload.p, generatedLabel)}
      ${lockBanner}
      ${summaryHtml}
      ${highlightLine}
      <h2 class="report-section-heading"><span>${escapeHtml(isEn ? 'Account Flow (Carry-Forward)' : 'অ্যাকাউন্ট প্রবাহ (শুরু → শেষ)')}</span></h2>
      <table>
        <thead>
          <tr>
            <th style="width:20%;">${escapeHtml(isEn ? 'Account' : 'অ্যাকাউন্ট')}</th>
            <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Opening' : 'শুরু')}</th>
            <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Income' : 'আয়')}</th>
            <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Expense' : 'খরচ')}</th>
            <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Movements' : 'নড়াচড়া')}</th>
            <th class="num" style="width:16%;">${escapeHtml(isEn ? 'Closing' : 'শেষ')}</th>
          </tr>
        </thead>
        <tbody>${accRows}${reserveRowHtml}</tbody>
      </table>
      ${topCatsHtml}
      ${cmpTableHtml}
      ${renderFooterHtml(generatedLabel, lang)}
    </div>
  `;

  return {
    hasData: true,
    title: payload.t,
    periodLabel: payload.p,
    documentTitle: docTitle,
    filenameBase,
    bodyHtml,
    lang,
  };
}

/* ============================================================================
   K. CATEGORY REPORT (ক্যাটাগরি রিপোর্ট)
   ============================================================================ */

export function buildCategoryPayload(
  data: HisabData,
  opts: CategoryReportOptions
): CategoryReportPayload | null {
  const lang = opts.lang;
  const isEn = lang === 'en';
  const mKey = opts.monthKey || getTodayISO().slice(0, 7);
  const rawFrom = opts.mode === 'month' ? `${mKey}-01` : opts.fromDate || `${mKey}-01`;
  const rawTo =
    opts.mode === 'month' ? `${mKey}-${getDaysInMonth(mKey)}` : opts.toDate || getTodayISO();
  const from = rawFrom <= rawTo ? rawFrom : rawTo;
  const to = rawFrom <= rawTo ? rawTo : rawFrom;

  const targetParentIds = Array.from(
    new Set(
      (opts.categoryIds || []).map((cid) =>
        normalizeParentCategoryId(cid, data.customCategories, data.customParentCategories)
      )
    )
  ).filter(Boolean);

  const matchCat = (exp: HisabData['expenses'][number]) => {
    if (targetParentIds.length === 0) return true;
    return targetParentIds.some((pid) =>
      matchesExpenseCategoryFilter(
        exp.category,
        pid,
        data.customCategories,
        data.customParentCategories,
        exp.subCategory
      )
    );
  };

  const filtered = (data.expenses || [])
    .filter((e) => e.date >= from && e.date <= to && matchCat(e))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

  if (filtered.length === 0) return null;

  const total = roundMoney(filtered.reduce((s, e) => s + e.amount, 0));
  const avg = roundMoney(total / filtered.length);

  const subMap = new Map<string, { cid: string; scId: string; amt: number; cnt: number }>();
  const cats: Record<string, CompactResolvedCategory> = {};
  const subCats: Record<string, CompactResolvedCategory> = {};

  const rows: CompactExpenseRow[] = filtered.map((e) => {
    const pair = resolveTwoLevelCategory(
      e.category,
      e.subCategory,
      data.customCategories,
      data.customParentCategories
    );
    if (!cats[pair.category]) {
      cats[pair.category] = {
        bn: getParentCategoryLabel(pair.category, 'bn', data.customParentCategories, data.categoryOverrides),
        en: getParentCategoryLabel(pair.category, 'en', data.customParentCategories, data.categoryOverrides),
        color: '#0F766E',
      };
    }
    const sc = pair.subCategory || 'general';
    const subKey = `${pair.category}::${sc}`;
    if (!subCats[subKey]) {
      subCats[subKey] = {
        bn: getSubCategoryLabel(pair.category, sc, 'bn', data.customCategories, data.customParentCategories, data.categoryOverrides),
        en: getSubCategoryLabel(pair.category, sc, 'en', data.customCategories, data.customParentCategories, data.categoryOverrides),
        color: '#0284C7',
      };
    }
    const prev = subMap.get(subKey) || { cid: pair.category, scId: sc, amt: 0, cnt: 0 };
    prev.amt = roundMoney(prev.amt + e.amount);
    prev.cnt += 1;
    subMap.set(subKey, prev);

    const rawNote = opts.includeNotes ? resolveDisplayNote(e, lang, data.customCategories).trim() : '';
    const cleanNote =
      rawNote &&
      !isNoteSameAsCategoryName(rawNote, pair.category, pair.subCategory, data.customCategories, data.customParentCategories, data.categoryOverrides)
        ? rawNote
        : '';

    return {
      d: e.date,
      ts: e.createdAt,
      c: pair.category,
      sc,
      ...(cleanNote ? { n: cleanNote } : {}),
      a: e.account || 'cash',
      amt: e.amount,
    };
  });

  const sortedSubs = Array.from(subMap.entries())
    .map(([key, v]) => ({
      key,
      lbl: lang === 'en' ? subCats[key].en : subCats[key].bn,
      pLbl: lang === 'en' ? cats[v.cid].en : cats[v.cid].bn,
      color: subCats[key].color,
      emoji: getTwoLevelCategoryEmoji(v.cid, v.scId, data.customCategories, data.customParentCategories, data.categoryOverrides),
      amt: v.amt,
      cnt: v.cnt,
    }))
    .sort((a, b) => b.amt - a.amt);
  const subPcts = roundPercentsLargestRemainder(sortedSubs.map((s) => s.amt));
  const subs = sortedSubs.map((s, idx) => ({
    ...s,
    pct: subPcts[idx] ?? 0,
  }));

  // 6-month trend ending at `to.slice(0, 7)`
  const endMonth = opts.mode === 'month' ? mKey : to.slice(0, 7);
  const trendMonths: string[] = [];
  let cursor = endMonth;
  for (let i = 0; i < 6; i++) {
    trendMonths.unshift(cursor);
    cursor = getPrevMonthKey(cursor);
  }
  const trend = trendMonths.map((mk) => {
    const amt = roundMoney(
      (data.expenses || [])
        .filter((e) => getMonthKeyFromDate(e.date) === mk && matchCat(e))
        .reduce((s, e) => s + e.amount, 0)
    );
    return {
      m: mk,
      lbl: formatBengaliMonthYear(mk, lang).split(' ')[0] || mk,
      amt,
    };
  });

  const catLabels =
    targetParentIds.length > 0
      ? targetParentIds.map((pid) =>
          getParentCategoryLabel(pid, lang, data.customParentCategories, data.categoryOverrides)
        )
      : [isEn ? 'All Categories' : 'সব ক্যাটাগরি'];

  const periodBase =
    opts.mode === 'month'
      ? formatBengaliMonthYear(mKey, lang)
      : `${formatBengaliDate(from, false, lang)} — ${formatBengaliDate(to, false, lang)}`;

  return {
    v: 1,
    k: 'category',
    l: lang,
    t: isEn ? 'Category Expense Report' : 'ক্যাটাগরি রিপোর্ট',
    p: `${catLabels.join(', ')} · ${periodBase}`,
    g: getTodayISO(),
    c: opts.includeCharts,
    n: opts.includeNotes,
    mode: opts.mode,
    ...(opts.mode === 'month' ? { m: mKey } : {}),
    from,
    to,
    catIds: targetParentIds,
    catLabels,
    total,
    count: rows.length,
    avg,
    subs,
    trend,
    cats,
    subCats,
    rows,
  };
}

export function renderCategoryFromPayload(
  payload: CategoryReportPayload
): BuiltHtmlReportShape {
  const lang = payload.l;
  const isEn = lang === 'en';
  const generatedLabel = isEn
    ? `Generated: ${formatBengaliDate(payload.g, false, 'en')}`
    : `তৈরির তারিখ: ${formatBengaliDate(payload.g, false, 'bn')}`;
  const effectivePeriod = `${payload.p}${makePartLabelSuffix(payload.part, lang)}`;
  const docTitle = sanitizeFileSlug(isEn ? `Amar-Hisab-Category-${effectivePeriod}` : `আমার-হিসাব-ক্যাটাগরি-${effectivePeriod}`);
  const filenameBase = `amar-hisab-category-${payload.m || `${payload.from}_to_${payload.to}`}${payload.part ? `-part${payload.part.i}` : ''}`;

  const summaryHtml = renderSummaryCardsHtml([
    {
      label: isEn ? 'Total Spent' : 'মোট খরচ',
      value: formatTaka(payload.total, { lang }),
      color: '#0F766E',
      highlight: true,
    },
    {
      label: isEn ? 'Entries' : 'এন্ট্রি সংখ্যা',
      value: formatDigits(payload.count, lang),
    },
    {
      label: isEn ? 'Average per Entry' : 'প্রতি এন্ট্রির গড়',
      value: formatTaka(payload.avg, { lang }),
    },
  ]);

  const subsHtml =
    payload.subs.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Sub-category Breakdown' : 'উপ-ক্যাটাগরি অনুযায়ী হিসাব')}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:40%;">${escapeHtml(isEn ? 'Sub-category' : 'উপ-ক্যাটাগরি')}</th>
              <th style="width:22%;">${escapeHtml(isEn ? 'Category' : 'মূল খাত')}</th>
              <th class="num" style="width:12%;">${escapeHtml(isEn ? 'Entries' : 'এন্ট্রি')}</th>
              <th class="num" style="width:12%;">${escapeHtml(isEn ? 'Share' : 'শতাংশ')}</th>
              <th class="num" style="width:14%;">${escapeHtml(isEn ? 'Amount' : 'পরিমাণ')}</th>
            </tr>
          </thead>
          <tbody>
            ${(() => {
              const subPcts = roundPercentsLargestRemainder(payload.subs.map((sl) => sl.amt));
              return payload.subs
                .map(
                  (sl, idx) => `
              <tr>
                <td>${sl.emoji ? `${escapeHtml(sl.emoji)} ` : ''}<strong>${escapeHtml(sl.lbl)}</strong></td>
                <td>${escapeHtml(sl.pLbl)}</td>
                <td class="num">${escapeHtml(formatDigits(sl.cnt, lang))}</td>
                <td class="num">${escapeHtml(formatPercent(subPcts[idx] ?? 0, lang))}</td>
                <td class="num" style="font-weight:700;">${escapeHtml(formatTaka(sl.amt, { lang }))}</td>
              </tr>`
                )
                .join('');
            })()}
          </tbody>
        </table>
      `
      : '';

  const trendHtml =
    payload.c && payload.trend.length >= 2
      ? `<div class="chart">
           <div class="report-chart-title">${escapeHtml(isEn ? '6-Month Spending Trend' : 'গত ৬ মাসের খরচের ধারা')}</div>
           ${renderLineTrendSvg(payload.trend.map((t) => ({ label: t.lbl, value: t.amt })), lang)}
         </div>`
      : '';

  const entryRowsHtml = payload.rows
    .map(
      (r) => `
      <tr>
        <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(r.d, lang))}</td>
        <td>${escapeHtml(resolveCatMapLabel(r.c, lang, payload.cats))}</td>
        <td>${escapeHtml(resolveSubCatMapLabel(r.c, r.sc, lang, payload.subCats))}</td>
        ${payload.n ? `<td>${r.n ? escapeHtml(r.n) : ''}</td>` : ''}
        <td>${escapeHtml(getAccountLabel(r.a || 'cash', lang))}</td>
        <td class="num" style="font-weight:700;">${escapeHtml(formatTaka(r.amt, { lang }))}</td>
      </tr>`
    )
    .join('');

  const tableHtml = `
    <h2 class="report-section-heading">
      <span>${escapeHtml(isEn ? 'Matching Expense Entries' : 'বিস্তারিত খরচের তালিকা')}</span>
      <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.rows.length, 'entry', 'entries', 'এন্ট্রি', lang))}</span>
    </h2>
    <table>
      <thead>
        <tr>
          <th style="width:14%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
          <th style="width:18%;">${escapeHtml(isEn ? 'Category' : 'ক্যাটাগরি')}</th>
          <th style="width:18%;">${escapeHtml(isEn ? 'Sub-category' : 'উপ-ক্যাটাগরি')}</th>
          ${payload.n ? `<th style="width:22%;">${escapeHtml(isEn ? 'Note' : 'নোট')}</th>` : ''}
          <th style="width:13%;">${escapeHtml(isEn ? 'Account' : 'অ্যাকাউন্ট')}</th>
          <th class="num" style="width:15%;">${escapeHtml(isEn ? 'Amount' : 'পরিমাণ')}</th>
        </tr>
      </thead>
      <tbody>${entryRowsHtml}</tbody>
    </table>
  `;

  const bodyHtml = `
    <div class="report-document">
      ${renderHeaderHtml(payload.t, effectivePeriod, generatedLabel)}
      ${summaryHtml}
      ${subsHtml}
      ${trendHtml}
      ${tableHtml}
      ${renderFooterHtml(generatedLabel, lang)}
    </div>
  `;

  return {
    hasData: true,
    title: payload.t,
    periodLabel: effectivePeriod,
    documentTitle: docTitle,
    filenameBase,
    bodyHtml,
    lang,
  };
}

/* ============================================================================
   L. ACCOUNT REPORT (অ্যাকাউন্ট রিপোর্ট)
   ============================================================================ */

export function buildAccountPayload(
  data: HisabData,
  opts: AccountReportOptions
): AccountReportPayload | null {
  const lang = opts.lang;
  const isEn = lang === 'en';
  const mKey = opts.monthKey || getTodayISO().slice(0, 7);
  const rawFrom = opts.mode === 'month' ? `${mKey}-01` : opts.fromDate || `${mKey}-01`;
  const rawTo =
    opts.mode === 'month' ? `${mKey}-${getDaysInMonth(mKey)}` : opts.toDate || getTodayISO();
  const from = rawFrom <= rawTo ? rawFrom : rawTo;
  const to = rawFrom <= rawTo ? rawTo : rawFrom;

  const openBal = roundMoney(computeBalanceUpToDate(data, addDaysISO(from, -1))[opts.account] || 0);
  const closeBal = roundMoney(computeBalanceUpToDate(data, to)[opts.account] || 0);
  const moves = collectCashMovementsInRange(data, from, to, opts.account, lang, opts.includeNotes);

  if (openBal === 0 && closeBal === 0 && moves.length === 0) return null;

  let cur = openBal;
  let totalIn = 0;
  let totalOut = 0;
  const rows = moves.map((m) => {
    if (m.dir === 'in') {
      cur = roundMoney(cur + m.amt);
      totalIn = roundMoney(totalIn + m.amt);
    } else {
      cur = roundMoney(cur - m.amt);
      totalOut = roundMoney(totalOut + m.amt);
    }
    return {
      d: m.d,
      ts: m.ts,
      dir: m.dir,
      kind: m.kind,
      title: m.title,
      sub: m.n && m.n !== m.title ? `${m.sub} · ${m.n}` : m.sub,
      amt: m.amt,
      bal: cur,
    };
  });

  const accLabel = getAccountLabel(opts.account, lang);
  const periodBase =
    opts.mode === 'month'
      ? formatBengaliMonthYear(mKey, lang)
      : `${formatBengaliDate(from, false, lang)} — ${formatBengaliDate(to, false, lang)}`;

  return {
    v: 1,
    k: 'account',
    l: lang,
    t: isEn ? `${accLabel} Statement` : `${accLabel} অ্যাকাউন্ট রিপোর্ট`,
    p: `${accLabel} · ${periodBase}`,
    g: getTodayISO(),
    c: opts.includeCharts,
    n: opts.includeNotes,
    acc: opts.account,
    mode: opts.mode,
    ...(opts.mode === 'month' ? { m: mKey } : {}),
    from,
    to,
    open: openBal,
    close: closeBal,
    totalIn,
    totalOut,
    txCount: rows.length,
    rows,
  };
}

export function renderAccountFromPayload(
  payload: AccountReportPayload
): BuiltHtmlReportShape {
  const lang = payload.l;
  const isEn = lang === 'en';
  const generatedLabel = isEn
    ? `Generated: ${formatBengaliDate(payload.g, false, 'en')}`
    : `তৈরির তারিখ: ${formatBengaliDate(payload.g, false, 'bn')}`;
  const effectivePeriod = `${payload.p}${makePartLabelSuffix(payload.part, lang)}`;
  const docTitle = sanitizeFileSlug(isEn ? `Amar-Hisab-${payload.acc}-${effectivePeriod}` : `আমার-হিসাব-${payload.acc}-${effectivePeriod}`);
  const filenameBase = `amar-hisab-account-${payload.acc}-${payload.m || `${payload.from}_to_${payload.to}`}${payload.part ? `-part${payload.part.i}` : ''}`;

  const summaryHtml = renderSummaryCardsHtml([
    {
      label: isEn ? 'Opening Balance' : 'শুরুর ব্যালেন্স',
      value: formatTaka(payload.open, { lang }),
      color: '#6366F1',
    },
    {
      label: isEn ? 'Total In (+)' : 'মোট জমা (+)',
      value: formatTaka(payload.totalIn, { lang }),
      color: '#059669',
    },
    {
      label: isEn ? 'Total Out (-)' : 'মোট খরচ/বাদ (-)',
      value: formatTaka(payload.totalOut, { lang }),
      color: '#DC2626',
    },
    {
      label: isEn ? 'Closing Balance' : 'শেষ ব্যালেন্স',
      value: formatTaka(payload.close, { lang }),
      color: payload.close >= 0 ? '#0F766E' : '#DC2626',
      highlight: true,
    },
  ]);

  const rowsHtml = payload.rows
    .map((r) => {
      const sign = r.dir === 'in' ? '+' : '-';
      const color = r.dir === 'in' ? '#059669' : '#DC2626';
      return `
        <tr>
          <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(r.d, lang))}</td>
          <td>
            <div style="font-weight:600;color:#0F172A;">${escapeHtml(r.title)}</div>
            <div style="font-size:10.5px;color:#64748B;">${escapeHtml(r.sub)}</div>
          </td>
          <td class="num" style="font-weight:700;color:${color};">${escapeHtml(sign)}${escapeHtml(formatTaka(r.amt, { lang }))}</td>
          <td class="num" style="font-weight:700;">${escapeHtml(formatTaka(r.bal, { lang }))}</td>
        </tr>
      `;
    })
    .join('');

  const ledgerHtml = `
    <h2 class="report-section-heading">
      <span>${escapeHtml(isEn ? 'Account Ledger (Running Balance)' : 'অ্যাকাউন্ট লেজার (চলমান ব্যালেন্সসহ)')}</span>
      <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.rows.length, 'tx', 'txs', 'টি লেনদেন', lang, ''))}</span>
    </h2>
    <table>
      <thead>
        <tr>
          <th style="width:15%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
          <th style="width:45%;">${escapeHtml(isEn ? 'Description' : 'বিবরণ')}</th>
          <th class="num" style="width:20%;">${escapeHtml(isEn ? 'Amount' : 'পরিমাণ')}</th>
          <th class="num" style="width:20%;">${escapeHtml(isEn ? 'Balance' : 'ব্যালেন্স')}</th>
        </tr>
      </thead>
      <tbody>
        <tr class="shop-group-row">
          <td>${escapeHtml(formatShortBengaliDate(payload.from, lang))}</td>
          <td colspan="2">${escapeHtml(isEn ? 'Opening Balance' : 'শুরুর ব্যালেন্স')}</td>
          <td class="num">${escapeHtml(formatTaka(payload.open, { lang }))}</td>
        </tr>
        ${rowsHtml}
        <tr class="totals">
          <td>${escapeHtml(formatShortBengaliDate(payload.to, lang))}</td>
          <td colspan="2">${escapeHtml(isEn ? 'Closing Balance' : 'শেষ ব্যালেন্স')}</td>
          <td class="num" style="color:#0F766E;">${escapeHtml(formatTaka(payload.close, { lang }))}</td>
        </tr>
      </tbody>
    </table>
  `;

  const bodyHtml = `
    <div class="report-document">
      ${renderHeaderHtml(payload.t, effectivePeriod, generatedLabel)}
      ${summaryHtml}
      ${ledgerHtml}
      ${renderFooterHtml(generatedLabel, lang)}
    </div>
  `;

  return {
    hasData: true,
    title: payload.t,
    periodLabel: effectivePeriod,
    documentTitle: docTitle,
    filenameBase,
    bodyHtml,
    lang,
  };
}

/* ============================================================================
   M. MY REAL COST REPORT ("আমার আসল খরচ" রিপোর্ট)
   ============================================================================ */

export function buildRealCostPayload(
  data: HisabData,
  opts: RealCostReportOptions
): RealCostReportPayload | null {
  const lang = opts.lang;
  const isEn = lang === 'en';
  const mKey = opts.monthKey || getTodayISO().slice(0, 7);

  const expensesInMonth = (data.expenses || [])
    .filter((e) => e.date.startsWith(mKey))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);

  let personalDaily = 0;
  let settledLoanExp = 0;
  let ownBazar = 0;
  let woBazar = 0;
  let ownErrand = 0;
  let woErrand = 0;

  const rows: RealCostReportPayload['rows'] = [];

  for (const e of expensesInMonth) {
    const disp = getTwoLevelCategoryDisplay(
      e.category,
      e.subCategory,
      lang,
      data.customCategories,
      data.customParentCategories,
      data.categoryOverrides
    );
    const cat = disp.isGeneral ? disp.categoryLabel : `${disp.categoryLabel} · ${disp.subCategoryLabel}`;
    const rawNote = opts.includeNotes ? resolveDisplayNote(e, lang, data.customCategories).trim() : '';
    const cleanNote =
      rawNote &&
      !isNoteSameAsCategoryName(rawNote, disp.categoryId, disp.subCategoryId, data.customCategories, data.customParentCategories, data.categoryOverrides)
        ? rawNote
        : '';

    let src: RealCostReportPayload['rows'][number]['src'];
    if (e.isBazarWriteoff) {
      woBazar = roundMoney(woBazar + e.amount);
      src = 'bazar_wo';
    } else if (e.isErrandWriteoff) {
      woErrand = roundMoney(woErrand + e.amount);
      src = 'errand_wo';
    } else if (e.linkedBazarTripId) {
      ownBazar = roundMoney(ownBazar + e.amount);
      src = 'bazar_own';
    } else if (e.linkedErrandId) {
      ownErrand = roundMoney(ownErrand + e.amount);
      src = 'errand_own';
    } else {
      personalDaily = roundMoney(personalDaily + e.amount);
      if (e.linkedDebtSettlementId || e.linkedLoanRepaymentId) {
        settledLoanExp = roundMoney(settledLoanExp + e.amount);
        src = 'loan_settled';
      } else {
        src = 'daily';
      }
    }

    rows.push({
      d: e.date,
      src,
      lbl: cleanNote || disp.primaryLabel,
      cat,
      acc:
        e.paymentSplit && e.paymentSplit.length > 0
          ? formatExpensePaymentSplitSummary(e.paymentSplit, lang)
          : getAccountLabel(e.account || 'cash', lang),
      amt: e.amount,
      ...(cleanNote ? { n: cleanNote } : {}),
    });
  }

  const excludedRows: RealCostReportPayload['excludedRows'] = [];
  let homeBazar = 0;
  for (const t of data.bazarHistory || []) {
    if (!t.date.startsWith(mKey) || t.sourceType === 'own_money') continue;
    homeBazar = roundMoney(homeBazar + t.totalSpent);
    excludedRows.push({
      d: t.date,
      src: 'home_bazar',
      lbl: isEn ? 'Home Budget Bazar Trip' : 'বাড়ির টাকায় বাজার',
      ...(t.fromWhom ? { fw: t.fromWhom } : {}),
      amt: t.totalSpent,
    });
  }

  let homeErrand = 0;
  for (const err of data.errands || []) {
    const amt = roundMoney(
      err.lines
        .filter((l) => l.date.startsWith(mKey) && l.paidFrom === 'home_budget')
        .reduce((s, l) => s + l.amount, 0)
    );
    if (amt <= 0) continue;
    homeErrand = roundMoney(homeErrand + amt);
    excludedRows.push({
      d: err.date,
      src: 'home_errand',
      lbl: err.title,
      ...(err.fromWhom ? { fw: err.fromWhom } : {}),
      amt,
    });
  }

  const familyOwn = roundMoney(ownBazar + woBazar + ownErrand + woErrand);
  const totalReal = roundMoney(personalDaily + familyOwn);
  const homeTotal = roundMoney(homeBazar + homeErrand);

  if (totalReal === 0 && homeTotal === 0) return null;

  return {
    v: 1,
    k: 'real_cost',
    l: lang,
    t: isEn ? 'My Real Cost Report' : 'আমার আসল খরচের রিপোর্ট',
    p: formatBengaliMonthYear(mKey, lang),
    g: getTodayISO(),
    c: opts.includeCharts,
    n: opts.includeNotes,
    m: mKey,
    summary: {
      personalDaily,
      ownBazar,
      woBazar,
      ownErrand,
      woErrand,
      settledLoanExp,
      familyOwn,
      totalReal,
      homeBazar,
      homeErrand,
      homeTotal,
    },
    rows,
    excludedRows: excludedRows.sort((a, b) => a.d.localeCompare(b.d)),
  };
}

export function renderRealCostFromPayload(
  payload: RealCostReportPayload
): BuiltHtmlReportShape {
  const lang = payload.l;
  const isEn = lang === 'en';
  const generatedLabel = isEn
    ? `Generated: ${formatBengaliDate(payload.g, false, 'en')}`
    : `তৈরির তারিখ: ${formatBengaliDate(payload.g, false, 'bn')}`;
  const effectivePeriod = `${payload.p}${makePartLabelSuffix(payload.part, lang)}`;
  const docTitle = sanitizeFileSlug(isEn ? `Amar-Hisab-Real-Cost-${effectivePeriod}` : `আমার-হিসাব-আসল-খরচ-${effectivePeriod}`);
  const filenameBase = `amar-hisab-real-cost-${payload.m}${payload.part ? `-part${payload.part.i}` : ''}`;

  const s = payload.summary;
  const summaryHtml = renderSummaryCardsHtml([
    {
      label: isEn ? 'Total Real Cost (My Outflow)' : 'আমার মোট আসল খরচ',
      value: formatTaka(s.totalReal, { lang }),
      color: '#E2136E',
      highlight: true,
      sub: `${isEn ? 'Personal: ' : 'ব্যক্তিগত: '}${formatTaka(s.personalDaily, { lang })}`,
    },
    {
      label: isEn ? 'Own Money on Bazar' : 'বাজারে নিজের টাকা',
      value: formatTaka(roundMoney(s.ownBazar + s.woBazar), { lang }),
      color: '#0F766E',
      sub: s.woBazar > 0 ? `${isEn ? 'Written off: ' : 'ছেড়ে দেওয়া: '}${formatTaka(s.woBazar, { lang })}` : undefined,
    },
    {
      label: isEn ? 'Own Money on Errands' : 'ফ্যামিলি কাজে নিজের টাকা',
      value: formatTaka(roundMoney(s.ownErrand + s.woErrand), { lang }),
      color: '#0284C7',
      sub: s.woErrand > 0 ? `${isEn ? 'Written off: ' : 'ছেড়ে দেওয়া: '}${formatTaka(s.woErrand, { lang })}` : undefined,
    },
    {
      label: isEn ? 'Home Budget (Excluded)' : 'বাড়ির বাজেট (বাদ দেওয়া হয়েছে)',
      value: formatTaka(s.homeTotal, { lang }),
      color: '#64748B',
    },
  ]);

  const srcBadge = (src: RealCostReportPayload['rows'][number]['src']) => {
    if (src === 'bazar_wo' || src === 'errand_wo') {
      return isEn ? 'Written Off (My Cost)' : 'ছেড়ে দিয়েছি (আমার খরচ)';
    }
    if (src === 'bazar_own') return isEn ? 'Own Bazar' : 'নিজের বাজার';
    if (src === 'errand_own') return isEn ? 'Own Errand' : 'নিজের ফ্যামিলি কাজ';
    if (src === 'loan_settled') return isEn ? 'Settled Credit/Loan' : 'পরিশোধিত ধার';
    return isEn ? 'Daily Expense' : 'দৈনিক খরচ';
  };

  const realTableHtml =
    payload.rows.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Real Personal Expense Details' : 'আমার আসল খরচের বিস্তারিত তালিকা')}</span>
          <span class="report-section-sub">${escapeHtml(formatCountUnit(payload.rows.length, 'entry', 'entries', 'টি এন্ট্রি', lang, ''))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:14%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
              <th style="width:22%;">${escapeHtml(isEn ? 'Source Type' : 'উৎস')}</th>
              <th style="width:32%;">${escapeHtml(isEn ? 'Category / Note' : 'খাত / বিবরণ')}</th>
              <th style="width:15%;">${escapeHtml(isEn ? 'Account' : 'অ্যাকাউন্ট')}</th>
              <th class="num" style="width:17%;">${escapeHtml(isEn ? 'Amount' : 'পরিমাণ')}</th>
            </tr>
          </thead>
          <tbody>
            ${payload.rows
              .map(
                (r) => `
              <tr>
                <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(r.d, lang))}</td>
                <td>${escapeHtml(srcBadge(r.src))}</td>
                <td><strong>${escapeHtml(r.cat)}</strong>${payload.n && r.n ? `<div style="font-size:10.5px;color:#64748B;">${escapeHtml(r.n)}</div>` : ''}</td>
                <td>${escapeHtml(r.acc)}</td>
                <td class="num" style="font-weight:700;">${escapeHtml(formatTaka(r.amt, { lang }))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `
      : '';

  const excludedHtml =
    payload.excludedRows.length > 0
      ? `
        <h2 class="report-section-heading">
          <span>${escapeHtml(isEn ? 'Excluded Household Budget Spending (Comparison)' : 'বাড়ির বাজেট থেকে খরচ (আসল খরচে যোগ হয়নি)')}</span>
          <span class="report-section-sub">${escapeHtml(formatTaka(s.homeTotal, { lang }))}</span>
        </h2>
        <table>
          <thead>
            <tr>
              <th style="width:15%;">${escapeHtml(isEn ? 'Date' : 'তারিখ')}</th>
              <th style="width:45%;">${escapeHtml(isEn ? 'Trip / Errand' : 'বাজার / কাজের বিবরণ')}</th>
              <th style="width:20%;">${escapeHtml(isEn ? 'Given By' : 'দিয়েছেন')}</th>
              <th class="num" style="width:20%;">${escapeHtml(isEn ? 'Home Money' : 'বাড়ির টাকা')}</th>
            </tr>
          </thead>
          <tbody>
            ${payload.excludedRows
              .map(
                (ex) => `
              <tr>
                <td style="white-space:nowrap;">${escapeHtml(formatShortBengaliDate(ex.d, lang))}</td>
                <td>${escapeHtml(ex.lbl)}</td>
                <td>${escapeHtml(ex.fw || '—')}</td>
                <td class="num">${escapeHtml(formatTaka(ex.amt, { lang }))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `
      : '';

  const bodyHtml = `
    <div class="report-document">
      ${renderHeaderHtml(payload.t, effectivePeriod, generatedLabel)}
      ${summaryHtml}
      ${realTableHtml}
      ${excludedHtml}
      ${renderFooterHtml(generatedLabel, lang)}
    </div>
  `;

  return {
    hasData: true,
    title: payload.t,
    periodLabel: effectivePeriod,
    documentTitle: docTitle,
    filenameBase,
    bodyHtml,
    lang,
  };
}
