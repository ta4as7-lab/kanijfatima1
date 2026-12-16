import { HisabData, Language } from '../types';
import {
  formatBengaliDate,
  formatBengaliMonthYear,
  formatDigits,
  formatPercent,
  getAccountLabel,
  getTodayISO,
} from './bengali';
import { getReportKindTitle, normalizeReportKind, ReportKind } from './reportCatalog';
import { buildCompactReportPayload, ReportOptions } from './reportBuilder';
import { deliverFileOrFallback } from './exports';
import {
  ALL_CASH_ACCOUNTS,
  getBazarDebtStatusMeta,
  resolveCatMapLabel,
  resolveSubCatMapLabel,
  sanitizeFileSlug,
} from './reportHtmlPrimitives';
import { CompactReportPayload } from './reportPayload';

function csvCell(value: string | number | boolean | undefined | null): string {
  if (value === undefined || value === null) return '';
  const raw = String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function makeCsv(rows: (string | number | boolean | undefined | null)[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

export interface BuiltReportCsv {
  filename: string;
  csv: string;
}

export function buildCsvFromPayload(
  payload: CompactReportPayload
): BuiltReportCsv {
  const lang: Language = payload.l;
  const isEn = lang === 'en';
  const rows: (string | number | boolean | undefined | null)[][] = [];
  const pushHeader = (cols: string[]) => rows.push(cols);
  const metaHeader = [
    [payload.t, payload.p, isEn ? `Generated: ${payload.g}` : `তারিখ: ${payload.g}`],
    [],
  ];
  rows.push(...metaHeader);

  switch (payload.k) {
    case 'daily': {
      pushHeader([
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Category' : 'ক্যাটাগরি',
        isEn ? 'Sub-category' : 'উপ-ক্যাটাগরি',
        isEn ? 'Account' : 'অ্যাকাউন্ট',
        isEn ? 'Note' : 'নোট',
        isEn ? 'Amount (BDT)' : 'পরিমাণ (টাকা)',
      ]);
      let total = 0;
      for (const r of payload.rows) {
        total += r.amt;
        rows.push([
          r.d,
          resolveCatMapLabel(r.c, lang, payload.cats),
          r.sc ? resolveSubCatMapLabel(r.c, r.sc, lang, payload.subCats) : '',
          getAccountLabel(r.a, lang),
          payload.n ? r.n || '' : '',
          r.amt,
        ]);
      }
      rows.push(['', '', '', '', isEn ? 'TOTAL' : 'সর্বমোট', total]);
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-daily-${payload.from}${payload.to !== payload.from ? `_to_${payload.to}` : ''}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'monthly': {
      rows.push([isEn ? 'Income' : 'মোট আয়', payload.summary.inc, isEn ? 'Expense' : 'মোট খরচ', payload.summary.exp, isEn ? 'Savings' : 'সঞ্চয়', payload.summary.sav]);
      if ((payload.summary.discountsReceived || 0) > 0) {
        rows.push([isEn ? 'Discounts received (info)' : 'পাওয়া ছাড় (তথ্যমূলক)', payload.summary.discountsReceived]);
      }
      if (typeof payload.summary.open === 'number' && typeof payload.summary.close === 'number') {
        rows.push([isEn ? 'Opening Balance' : 'শুরুর ব্যালেন্স', payload.summary.open, isEn ? 'Closing Balance' : 'শেষ ব্যালেন্স', payload.summary.close]);
      }
      rows.push([]);
      pushHeader([
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Category' : 'ক্যাটাগরি',
        isEn ? 'Sub-category' : 'উপ-ক্যাটাগরি',
        isEn ? 'Account' : 'অ্যাকাউন্ট',
        isEn ? 'Note' : 'নোট',
        isEn ? 'Amount (BDT)' : 'পরিমাণ (টাকা)',
      ]);
      for (const r of payload.rows) {
        rows.push([
          r.d,
          resolveCatMapLabel(r.c, lang, payload.cats),
          r.sc ? resolveSubCatMapLabel(r.c, r.sc, lang, payload.subCats) : '',
          getAccountLabel(r.a, lang),
          payload.n ? r.n || '' : '',
          r.amt,
        ]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-monthly-${payload.m}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'estimated': {
      pushHeader([
        isEn ? 'Item' : 'আইটেম',
        isEn ? 'Category' : 'ক্যাটাগরি',
        isEn ? 'Sub-category' : 'উপ-ক্যাটাগরি',
        isEn ? 'Estimated (BDT)' : 'সম্ভাব্য (টাকা)',
        isEn ? 'Actual (BDT)' : 'প্রকৃত (টাকা)',
        isEn ? 'Status' : 'অবস্থা',
        isEn ? 'Paid Date' : 'পরিশোধের তারিখ',
        isEn ? 'Account' : 'অ্যাকাউন্ট',
        isEn ? 'Note' : 'নোট',
      ]);
      for (const r of payload.rows) {
        rows.push([
          r.name,
          resolveCatMapLabel(r.c, lang, payload.cats),
          r.sc ? resolveSubCatMapLabel(r.c, r.sc, lang, payload.subCats) : '',
          r.est,
          r.act ?? '',
          r.done ? (isEn ? 'Done' : 'সম্পন্ন') : isEn ? 'Pending' : 'বাকি',
          r.d || '',
          r.acc ? getAccountLabel(r.acc, lang) : '',
          payload.n ? r.n || '' : '',
        ]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-estimated-${payload.m}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'family': {
      pushHeader([
        isEn ? 'Section' : 'অংশ',
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Title / Item' : 'বিবরণ / আইটেম',
        isEn ? 'Category' : 'ক্যাটাগরি',
        isEn ? 'Source / Account' : 'উৎস / অ্যাকাউন্ট',
        isEn ? 'Shop / Who' : 'দোকান / ব্যক্তি',
        isEn ? 'Amount (BDT)' : 'টাকা',
        isEn ? 'Note' : 'নোট',
      ]);
      for (const tr of payload.trips) {
        const srcLbl = tr.src === 'home_budget' ? (isEn ? 'Home Budget' : 'বাড়ির টাকা') : isEn ? 'Own Pocket' : 'নিজের টাকা';
        for (const it of tr.items) {
          const catEntry = payload.l1[it.l1];
          const catLbl = catEntry ? (isEn ? catEntry.en : catEntry.bn) : it.l1;
          rows.push([
            isEn ? 'Bazar' : 'বাজার',
            tr.d,
            it.var ? `${it.name} (${it.var})` : it.name,
            catLbl,
            srcLbl,
            it.shop || tr.fw || '',
            it.amt,
            payload.n ? it.n || '' : '',
          ]);
        }
      }
      for (const err of payload.errands) {
        for (const l of err.lines) {
          const eCat = payload.eCats[l.c];
          const catLbl = eCat ? (isEn ? eCat.en : eCat.bn) : l.c;
          const srcLbl = l.pf === 'home_budget' ? (isEn ? 'Home Budget' : 'বাড়ির টাকা') : l.acc ? getAccountLabel(l.acc, lang) : isEn ? 'Own Pocket' : 'নিজের টাকা';
          rows.push([
            `${isEn ? 'Errand' : 'কাজ'}: ${err.t}`,
            l.d,
            l.t,
            catLbl,
            srcLbl,
            err.fw || '',
            l.amt,
            payload.n ? l.n || '' : '',
          ]);
        }
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-family-${payload.m || payload.from || payload.g}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'balance': {
      pushHeader([
        isEn ? 'Account' : 'অ্যাকাউন্ট',
        isEn ? 'Opening' : 'শুরু',
        isEn ? 'Income' : 'আয়',
        isEn ? 'Expense' : 'খরচ',
        isEn ? 'Transfers Net' : 'ট্রান্সফার নিট',
        isEn ? 'Other Movements Net' : 'অন্যান্য নিট',
        isEn ? 'Closing' : 'শেষ',
      ]);
      for (const acc of ALL_CASH_ACCOUNTS) {
        const b = payload.byAcc[acc];
        rows.push([getAccountLabel(acc, lang), b.open, b.inc, b.exp, b.trNet, b.movNet, b.close]);
      }
      if (payload.reserve && (payload.reserve.open !== 0 || payload.reserve.close !== 0 || payload.reserve.exp !== 0 || payload.reserve.movNet !== 0)) {
        const r = payload.reserve;
        rows.push([getAccountLabel('reserve', lang), r.open, r.inc, r.exp, r.trNet, r.movNet, r.close]);
      }
      rows.push([]);
      pushHeader([
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Direction' : 'ধরন',
        isEn ? 'Account' : 'অ্যাকাউন্ট',
        isEn ? 'Title' : 'বিবরণ',
        isEn ? 'Details' : 'বিস্তারিত',
        isEn ? 'Amount (BDT)' : 'টাকা',
      ]);
      for (const m of payload.moves) {
        rows.push([
          m.d,
          m.dir === 'in' ? (isEn ? 'In' : 'জমা') : isEn ? 'Out' : 'খরচ/বের',
          getAccountLabel(m.acc, lang),
          m.title,
          m.sub,
          m.dir === 'in' ? m.amt : -m.amt,
        ]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-balance-${payload.m || payload.from}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'debts': {
      pushHeader([
        isEn ? 'Person / Store' : 'ব্যক্তি / দোকান',
        isEn ? 'Status' : 'অবস্থা',
        isEn ? 'Net Amount (BDT)' : 'নিট পরিমাণ (টাকা)',
        isEn ? 'Age (Days)' : 'বয়স (দিন)',
      ]);
      for (const p of payload.people) {
        rows.push([
          p.name,
          p.net > 0 ? (isEn ? 'Will Receive' : 'আমি পাব') : p.net < 0 ? (isEn ? 'I Owe' : 'আমি দেব') : isEn ? 'Settled' : 'সমান',
          p.net,
          p.days,
        ]);
      }
      if (payload.extras.length > 0) {
        rows.push([]);
        pushHeader([
          isEn ? 'Date' : 'তারিখ',
          isEn ? 'Family / Bazar Extra' : 'পরিবার / বাজার অতিরিক্ত',
          isEn ? 'Total' : 'মোট',
          isEn ? 'Received' : 'আদায়',
          isEn ? 'Written Off' : 'ছাড়',
          isEn ? 'Remaining' : 'বাকি',
          isEn ? 'Status' : 'অবস্থা',
        ]);
        for (const x of payload.extras) {
          rows.push([x.d, x.party, x.tot, x.rec, x.wo, x.rem, getBazarDebtStatusMeta(x.st, lang).text]);
        }
      }
      if ((payload.summary.discountsReceived || 0) > 0) {
        rows.push([]);
        rows.push([
          isEn ? 'Discounts received (info)' : 'পাওয়া ছাড় (তথ্যমূলক)',
          payload.summary.discountsReceived,
        ]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-debts-${payload.mode}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'loans_credit': {
      pushHeader([
        isEn ? 'Record Type' : 'ধরন',
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Party / Lender' : 'দোকান / ঋণদাতা',
        isEn ? 'Total Amount' : 'মোট',
        isEn ? 'Expense Portion' : 'খরচের অংশ',
        isEn ? 'Extra Cash' : 'নগদ অতিরিক্ত',
        isEn ? 'Paid / Repaid' : 'পরিশোধিত',
        isEn ? 'Discount' : 'ছাড়',
        isEn ? 'Remaining' : 'বাকি',
        isEn ? 'Due Date' : 'শেষ তারিখ',
        isEn ? 'Status' : 'অবস্থা',
        isEn ? 'Note' : 'নোট',
      ]);
      for (const c of payload.credits) {
        rows.push([
          c.kind === 'store_credit' ? (isEn ? 'Store Credit' : 'বাকিতে ক্রয়') : isEn ? 'Expense Loan' : 'খরচ ঋণ',
          c.d,
          c.party,
          c.amt,
          c.expAmt,
          c.cashAmt,
          c.paid,
          c.disc || 0,
          c.rem,
          c.due || '',
          c.st,
          payload.n ? c.n || '' : '',
        ]);
      }
      for (const l of payload.loans) {
        rows.push([
          isEn ? 'Direct Loan' : 'সরাসরি ঋণ',
          l.d,
          l.lender,
          l.amt,
          0,
          l.amt,
          l.repaid,
          l.disc || 0,
          l.rem,
          l.due || '',
          l.st,
          payload.n ? l.n || '' : '',
        ]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-loans-credit-${payload.mode}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'upcoming': {
      pushHeader([
        isEn ? 'Group' : 'অংশ',
        isEn ? 'Month' : 'মাস',
        isEn ? 'Item' : 'বিবরণ',
        isEn ? 'Category' : 'ক্যাটাগরি',
        isEn ? 'Estimated (BDT)' : 'সম্ভাব্য (টাকা)',
        isEn ? 'Paid (BDT)' : 'পরিশোধিত (টাকা)',
        isEn ? 'Status' : 'অবস্থা',
        isEn ? 'Date / Due' : 'তারিখ',
        isEn ? 'Account' : 'অ্যাকাউন্ট',
        isEn ? 'Note' : 'নোট',
      ]);
      for (const mg of payload.pendingMonths) {
        for (const it of mg.items) {
          rows.push([
            it.kind === 'fixed' ? (isEn ? 'Fixed Bill' : 'ফিক্সড বিল') : isEn ? 'Estimated Plan' : 'সম্ভাব্য খরচ',
            formatBengaliMonthYear(it.m, lang),
            it.name,
            it.cat,
            it.est,
            it.act ?? 0,
            isEn ? 'Pending' : 'বাকি',
            it.due || '',
            '',
            payload.n ? it.n || '' : '',
          ]);
        }
      }
      for (const it of payload.paidItems) {
        rows.push([
          it.kind === 'fixed' ? (isEn ? 'Fixed Bill' : 'ফিক্সড বিল') : isEn ? 'Estimated Plan' : 'সম্ভাব্য খরচ',
          formatBengaliMonthYear(it.m, lang),
          it.name,
          it.cat,
          it.est,
          it.act ?? it.est,
          isEn ? 'Paid' : 'পরিশোধিত',
          it.d || '',
          it.acc ? getAccountLabel(it.acc, lang) : '',
          payload.n ? it.n || '' : '',
        ]);
      }
      for (const it of payload.comingLater) {
        rows.push([
          it.kind === 'fixed' ? (isEn ? 'Fixed Bill' : 'ফিক্সড বিল') : isEn ? 'Estimated Plan' : 'সম্ভাব্য খরচ',
          formatBengaliMonthYear(it.m, lang),
          it.name,
          it.cat,
          it.est,
          0,
          isEn ? 'Coming Later' : 'আসন্ন মাস',
          it.due || '',
          '',
          payload.n ? it.n || '' : '',
        ]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-upcoming-${payload.m}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'savings': {
      if (typeof payload.summary.reserveBalance === 'number') {
        rows.push([
          isEn ? 'Reserve Balance' : 'রিজার্ভ ব্যালেন্স',
          payload.summary.reserveBalance,
          isEn ? 'Opening Reserve' : 'শুরুর রিজার্ভ',
          payload.summary.openingReserve || 0,
          isEn ? 'Assigned to Goals' : 'লক্ষ্যে বরাদ্দ',
          payload.summary.totalSaved,
          isEn ? 'Unassigned (General)' : 'সাধারণ (অনির্ধারিত)',
          payload.summary.unassignedReserve || 0,
        ]);
        rows.push([]);
      }
      if (payload.goals.length > 0) {
        pushHeader([
          isEn ? 'Goal' : 'লক্ষ্য',
          isEn ? 'Target (BDT)' : 'লক্ষ্য (টাকা)',
          isEn ? 'Saved (BDT)' : 'জমা (টাকা)',
          isEn ? 'Remaining (BDT)' : 'বাকি (টাকা)',
          isEn ? 'Progress %' : 'অগ্রগতি %',
          isEn ? 'Target Date' : 'টার্গেট তারিখ',
          isEn ? 'Monthly Needed' : 'মাসিক প্রয়োজন',
        ]);
        for (const g of payload.goals) {
          rows.push([g.name, g.target, g.saved, g.rem, formatPercent(g.pct, lang), g.targetDate || '', g.moNeed ?? '']);
        }
        rows.push([]);
      }
      pushHeader([
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Purpose / Goal' : 'উদ্দেশ্য / লক্ষ্য',
        isEn ? 'Movement' : 'ধরন',
        isEn ? 'Account' : 'অ্যাকাউন্ট',
        isEn ? 'Amount (BDT)' : 'টাকা',
        isEn ? 'Note' : 'নোট',
      ]);
      for (const tx of payload.txs) {
        rows.push([
          tx.d,
          tx.goalName,
          tx.type === 'deposit' ? (isEn ? 'Move In' : 'রিজার্ভে জমা') : isEn ? 'Move Out' : 'রিজার্ভ থেকে উত্তোলন',
          getAccountLabel(tx.acc, lang),
          tx.amt,
          payload.n ? tx.n || '' : '',
        ]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-reserve-${payload.g}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'month_end': {
      pushHeader([isEn ? 'Metric' : 'তথ্য', isEn ? 'Value' : 'মান']);
      rows.push([isEn ? 'Spendable Opening' : 'খরচযোগ্য শুরু', payload.summary.open]);
      if (typeof payload.summary.resOpen === 'number') {
        rows.push([isEn ? 'Reserve Opening' : 'রিজার্ভ শুরু', payload.summary.resOpen]);
      }
      rows.push([isEn ? 'Total Income' : 'মোট আয়', payload.summary.inc]);
      rows.push([isEn ? 'Total Expense' : 'মোট খরচ', payload.summary.exp]);
      rows.push([isEn ? 'Net Savings' : 'নিট সঞ্চয়', payload.summary.netSav]);
      rows.push([isEn ? 'Spendable Closing' : 'খরচযোগ্য শেষ', payload.summary.close]);
      if (typeof payload.summary.resClose === 'number') {
        rows.push([isEn ? 'Reserve Closing' : 'রিজার্ভ শেষ', payload.summary.resClose]);
      }
      if (typeof payload.summary.totResClose === 'number') {
        rows.push([isEn ? 'Total incl. Reserve Closing' : 'রিজার্ভসহ মোট শেষ', payload.summary.totResClose]);
      }
      rows.push([isEn ? 'No-Spend Days' : 'খরচ ছাড়া দিন', `${formatDigits(payload.summary.noSpend, lang)}/${formatDigits(payload.summary.tracked, lang)}`]);
      if ((payload.summary.totalDiscountsReceived || 0) > 0) {
        rows.push([isEn ? 'Discounts received (info)' : 'পাওয়া ছাড় (তথ্যমূলক)', payload.summary.totalDiscountsReceived]);
      }
      rows.push([isEn ? 'Carried-Over Unsettled Debt' : 'অপরিশোধিত ঋণের জের', payload.summary.carriedDebt]);
      rows.push([]);
      pushHeader([
        isEn ? 'Category' : 'ক্যাটাগরি',
        isEn ? 'Current Month (BDT)' : 'চলতি মাস (টাকা)',
        isEn ? 'Previous Month (BDT)' : 'আগের মাস (টাকা)',
        isEn ? 'Difference (BDT)' : 'পার্থক্য (টাকা)',
      ]);
      for (const c of payload.cmp) {
        rows.push([c.lbl, c.cur, c.prev, c.diff]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-month-end-${payload.m}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'category': {
      rows.push([isEn ? 'Categories' : 'ক্যাটাগরি', payload.catLabels.join(', '), isEn ? 'Total' : 'মোট', payload.total, isEn ? 'Avg/Entry' : 'গড়', payload.avg]);
      rows.push([]);
      pushHeader([
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Category' : 'ক্যাটাগরি',
        isEn ? 'Sub-category' : 'উপ-ক্যাটাগরি',
        isEn ? 'Account' : 'অ্যাকাউন্ট',
        isEn ? 'Note' : 'নোট',
        isEn ? 'Amount (BDT)' : 'টাকা',
      ]);
      for (const r of payload.rows) {
        rows.push([
          r.d,
          resolveCatMapLabel(r.c, lang, payload.cats),
          r.sc ? resolveSubCatMapLabel(r.c, r.sc, lang, payload.subCats) : '',
          getAccountLabel(r.a, lang),
          payload.n ? r.n || '' : '',
          r.amt,
        ]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-category-${payload.m || payload.from}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'account': {
      rows.push([getAccountLabel(payload.acc, lang), isEn ? 'Opening' : 'শুরু', payload.open, isEn ? 'In' : 'জমা', payload.totalIn, isEn ? 'Out' : 'খরচ', payload.totalOut, isEn ? 'Closing' : 'শেষ', payload.close]);
      rows.push([]);
      pushHeader([
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Direction' : 'ধরন',
        isEn ? 'Title' : 'বিবরণ',
        isEn ? 'Details' : 'বিস্তারিত',
        isEn ? 'Amount (BDT)' : 'টাকা',
        isEn ? 'Running Balance' : 'চলতি ব্যালেন্স',
      ]);
      for (const r of payload.rows) {
        rows.push([
          r.d,
          r.dir === 'in' ? (isEn ? 'In' : 'জমা') : isEn ? 'Out' : 'খরচ/বের',
          r.title,
          r.sub,
          r.dir === 'in' ? r.amt : -r.amt,
          r.bal,
        ]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-account-${payload.acc}-${payload.m || payload.from}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'real_cost': {
      rows.push([
        isEn ? 'My Real Cost' : 'আমার আসল খরচ',
        payload.summary.totalReal,
        isEn ? 'Personal Daily' : 'ব্যক্তিগত দৈনিক',
        payload.summary.personalDaily,
        isEn ? 'Own Bazar + Errands' : 'নিজের বাজার + কাজ',
        payload.summary.ownBazar + payload.summary.ownErrand,
        isEn ? 'Written Off' : 'ছাড়',
        payload.summary.woBazar + payload.summary.woErrand,
        isEn ? 'Excluded Home Budget' : 'বাদ পড়া বাড়ির টাকা',
        payload.summary.homeTotal,
      ]);
      rows.push([]);
      pushHeader([
        isEn ? 'Group' : 'অংশ',
        isEn ? 'Source' : 'ধরন',
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Title' : 'বিবরণ',
        isEn ? 'Detail' : 'বিস্তারিত',
        isEn ? 'Amount (BDT)' : 'টাকা',
      ]);
      for (const r of payload.rows) {
        rows.push([isEn ? 'Included (My Real Cost)' : 'আমার আসল খরচ', r.src, r.d, r.lbl, `${r.cat}${r.acc ? ` · ${r.acc}` : ''}`, r.amt]);
      }
      for (const r of payload.excludedRows) {
        rows.push([isEn ? 'Excluded (Home Budget)' : 'বাদ (বাড়ির টাকা)', r.src, r.d, r.lbl, r.fw || '', r.amt]);
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-real-cost-${payload.m}`)}.csv`,
        csv: makeCsv(rows),
      };
    }

    case 'bazar': {
      pushHeader([
        isEn ? 'Date' : 'তারিখ',
        isEn ? 'Item' : 'আইটেম',
        isEn ? 'Amount' : 'টাকা',
      ]);
      for (const tr of payload.trips) {
        for (const it of tr.items) {
          rows.push([tr.d, it.name, it.amt]);
        }
      }
      return {
        filename: `${sanitizeFileSlug(`amar-hisab-family-${payload.m || payload.g}`)}.csv`,
        csv: makeCsv(rows),
      };
    }
  }
}

export function buildReportCsvContent(
  data: HisabData,
  kind: ReportKind,
  options: ReportOptions
): BuiltReportCsv | null {
  const normalized = normalizeReportKind(kind);
  const payload = buildCompactReportPayload(data, normalized.kind, options);
  if (!payload) return null;
  return buildCsvFromPayload(payload);
}

export async function exportReportCsv(
  data: HisabData,
  kind: ReportKind,
  options: ReportOptions,
  uiLang: Language
): Promise<{
  ok: boolean;
  status: 'saved' | 'downloaded' | 'shared' | 'copied' | 'failed' | 'no_data';
  location?: 'app' | 'device';
  category?: 'backups' | 'reports' | 'exports';
  filename?: string;
  path?: string;
  error?: string;
}> {
  const built = buildReportCsvContent(data, kind, options);
  if (!built) {
    return { ok: false, status: 'no_data' };
  }
  const blob = new Blob([built.csv], { type: 'text/csv;charset=utf-8' });
  const res = await deliverFileOrFallback(blob, built.filename, built.csv, {
    category: 'exports',
  });
  if (res.status === 'failed') {
    const fallbackTitle = getReportKindTitle(kind, uiLang);
    void fallbackTitle;
    void formatBengaliDate(getTodayISO(), false, uiLang);
    return { ok: false, status: res.status, filename: built.filename, error: res.error };
  }
  return {
    ok: true,
    status: res.status,
    location: res.location,
    category: res.category,
    filename: built.filename,
    path: res.path,
  };
}
