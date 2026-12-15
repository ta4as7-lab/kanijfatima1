import {
  CustomCategory,
  DebtPaymentSplitPart,
  DebtTransaction,
  ExpenseEntry,
  ExpensePaymentSplitItem,
  IncomeEntry,
  Language,
  SystemNoteMeta,
} from '../types';
import { formatTaka, getAccountLabel } from './bengali';
import { normalizeCategoryId } from './categories';

export interface RecordTagBadge {
  id: string;
  label: string;
  tone: 'pink' | 'green' | 'orange' | 'purple' | 'amber';
}

export function resolveSystemNoteMeta(
  meta: SystemNoteMeta | undefined,
  lang: Language,
  _customCategories: CustomCategory[] = []
): string | null {
  if (!meta) return null;
  const isEn = lang === 'en';

  switch (meta.kind) {
    case 'loan_settlement': {
      const cleanOrig = meta.origNote?.trim();
      if (meta.isStoreCredit) {
        if (cleanOrig) return cleanOrig;
        return meta.partyName || '';
      }
      if (cleanOrig) {
        return meta.partyName ? `${cleanOrig} · ${meta.partyName}` : cleanOrig;
      }
      return meta.partyName || '';
    }
    case 'debt_repayment': {
      const cleanOrig = meta.origNote?.trim();
      return cleanOrig ? `${meta.partyName} (${cleanOrig})` : meta.partyName;
    }
    case 'debt_split': {
      return isEn
        ? `${meta.origNote} (${meta.totalPeople}-way split)`
        : `${meta.origNote} (${meta.totalPeople} জনে ভাগ)`;
    }
    case 'expense_split_my_share': {
      return isEn ? `${meta.origNote} (my share)` : `${meta.origNote} (আমার অংশ)`;
    }
    case 'bazar_extra': {
      const prefix = isEn ? 'Extra Bazar expense' : 'বাজারের বাড়তি খরচ';
      return meta.itemsPreview ? `${prefix} (${meta.itemsPreview})` : `${meta.partyName} — ${prefix}`;
    }
    case 'bazar_writeoff': {
      if (meta.origNote?.trim()) return meta.origNote.trim();
      return isEn
        ? `${meta.partyName} — Bazar extra (written off)`
        : `${meta.partyName} — বাজারের বাড়তি খরচ`;
    }
    case 'bazar_leftover_income': {
      return isEn
        ? `${meta.fromWhom} — Bazar leftover`
        : `${meta.fromWhom} — বাজারের বেঁচে যাওয়া`;
    }
    case 'bazar_trip_expense': {
      const base = meta.tripNote?.trim() || (isEn ? 'Bazar' : 'বাজার');
      return meta.itemsPreview ? `${base} (${meta.itemsPreview})` : base;
    }
    case 'bazar_group_expense': {
      const group = isEn ? meta.groupNameEn : meta.groupNameBn;
      return meta.itemsPreview ? `${group} (${meta.itemsPreview})` : group;
    }
    case 'errand_extra': {
      const prefix = isEn ? 'Family Errand Extra' : 'ফ্যামিলি কাজের বাড়তি খরচ';
      return meta.errandTitle ? `${prefix} (${meta.errandTitle})` : `${meta.partyName} — ${prefix}`;
    }
    case 'errand_writeoff': {
      return meta.errandTitle
        ? `${meta.partyName} — ${meta.errandTitle}`
        : isEn
          ? `${meta.partyName} — Family errand extra (written off)`
          : `${meta.partyName} — ফ্যামিলি কাজের বাড়তি খরচ`;
    }
    case 'errand_leftover_income': {
      return isEn
        ? `${meta.fromWhom} — ${meta.errandTitle} leftover`
        : `${meta.fromWhom} — ${meta.errandTitle} (বেঁচে যাওয়া)`;
    }
    case 'errand_own_expense': {
      return `${meta.errandTitle} · ${meta.itemTitle}`;
    }
  }
}

/**
 * Strips redundant inline system tags that older builds concatenated into `note`
 * when a structured tag chip is rendered alongside it.
 */
function cleanLegacyPlainNote(rawNote: string, lang: Language): string {
  const trimmed = (rawNote || '').trim();
  if (!trimmed) return '';
  if (lang === 'en') return trimmed;
  return trimmed;
}

export function resolveDisplayNote(
  entry: Pick<ExpenseEntry | IncomeEntry | DebtTransaction, 'note' | 'noteMeta'>,
  lang: Language,
  customCategories: CustomCategory[] = [],
  fallback = ''
): string {
  const fromMeta = resolveSystemNoteMeta(entry.noteMeta, lang, customCategories);
  if (fromMeta) return fromMeta;
  const cleaned = cleanLegacyPlainNote(entry.note || '', lang);
  return cleaned || fallback;
}

export function getExpenseTagBadges(
  exp: ExpenseEntry,
  lang: Language
): RecordTagBadge[] {
  const isEn = lang === 'en';
  const normCat = normalizeCategoryId(exp.category);
  const badges: RecordTagBadge[] = [];

  if (exp.linkedUpcomingId) {
    badges.push({
      id: 'upcoming',
      label: isEn ? 'Upcoming' : 'আপকামিং',
      tone: 'pink',
    });
  }
  if (exp.linkedEstimatedId) {
    badges.push({
      id: 'estimated',
      label: isEn ? 'Estimated' : 'সম্ভাব্য খরচ',
      tone: 'pink',
    });
  }
  if (exp.linkedBazarTripId) {
    badges.push({
      id: 'bazar',
      label: isEn ? 'Bazar' : 'বাজার',
      tone: 'green',
    });
  }
  if (exp.linkedErrandId) {
    badges.push({
      id: 'errand',
      label: isEn ? 'Family Errand' : 'ফ্যামিলি কাজ',
      tone: 'green',
    });
  }
  if (exp.isBazarWriteoff || exp.isErrandWriteoff) {
    badges.push({
      id: 'writeoff',
      label: isEn ? 'Written off' : 'ছেড়ে দেওয়া',
      tone: 'amber',
    });
  }
  if (exp.isStoreCreditPayment) {
    badges.push({
      id: 'store_credit',
      label: isEn ? 'Buy on Credit' : 'বাকিতে ক্রয়',
      tone: 'orange',
    });
  } else if (
    exp.linkedDebtSettlementId ||
    exp.linkedLoanRepaymentId ||
    normCat === 'loan_repayment' ||
    (normCat === 'system' && exp.subCategory === 'loan_repayment')
  ) {
    badges.push({
      id: 'loan_repaid',
      label: isEn ? 'Loan Repaid' : 'ঋণ পরিশোধ',
      tone: 'orange',
    });
  } else if (
    !exp.isBazarWriteoff &&
    !exp.isErrandWriteoff &&
    (exp.linkedDebtTxId ||
      normCat === 'debt_repayment' ||
      (normCat === 'system' && exp.subCategory === 'debt_repayment'))
  ) {
    badges.push({
      id: 'debt',
      label: isEn ? 'Debt' : 'দেনা',
      tone: 'purple',
    });
  } else if (exp.account === 'loan') {
    badges.push({
      id: 'loan',
      label: isEn ? 'Loan' : 'ঋণ',
      tone: 'orange',
    });
  }

  if (exp.paymentSplit && exp.paymentSplit.length > 0) {
    badges.push({
      id: 'split',
      label: isEn ? 'Split' : 'ভাগ',
      tone: 'purple',
    });
  }

  return badges;
}

export function formatExpensePaymentSplitSummary(
  parts: ExpensePaymentSplitItem[],
  lang: Language
): string {
  const isEn = lang === 'en';
  return parts
    .map((p) => {
      const lbl =
        p.source === 'bkash' || p.source === 'bank' || p.source === 'cash'
          ? getAccountLabel(p.source, lang)
          : p.source === 'loan'
            ? isEn
              ? 'Loan'
              : 'ঋণ'
            : isEn
              ? 'Store credit'
              : 'বাকি';
      return `${lbl} ${formatTaka(p.amount, { lang })}`;
    })
    .join(' + ');
}

export function formatDebtSplitSummary(
  parts: DebtPaymentSplitPart[],
  lang: Language
): string {
  return parts
    .map((p) => `${getAccountLabel(p.account, lang)} ${formatTaka(p.amount, { lang })}`)
    .join(' + ');
}

