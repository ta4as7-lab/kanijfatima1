import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Check,
  Lock,
  Search,
  X,
} from 'lucide-react';
import {
  DebtTransaction,
  ExpenseCategory,
  ExpenseEntry,
  Friend,
  HisabData,
  LoanEntry,
} from '../types';
import {
  formatBengaliDate,
  formatDigits,
  formatTaka,
  getAccountLabel,
  getDebtTxExpensePortion,
  getMonthKeyFromDate,
  getNextMonthKey,
  getPrevMonthKey,
  getTodayISO,
  isCashOrReserveAccount,
  roundMoney,
} from '../utils/bengali';
import {
  getTwoLevelCategoryDisplay,
  isNoteSameAsCategoryName,
  resolveTwoLevelCategory,
} from '../utils/categories';
import { getTwoLevelCategoryEmoji } from '../utils/emoji';
import { getCreditExpensePendingInfo, getCreditKind } from '../utils/creditRecords';
import {
  classifyExpenseForLink,
  doesDebtTxHaveLinkedRepaymentExpense,
  findParentCreditTxForExpense,
  isDebtTxBaseEligibleForLink,
  isDebtTxLinkedAsWholeRecord,
  isExpenseBaseEligibleForAnyLink,
  isExpenseEligibleForLink,
  LinkableExpenseKind,
  LinkTargetKind,
} from '../utils/estimatedLinks';
import { formatExpensePaymentSplitSummary, resolveDisplayNote } from '../utils/systemNotes';

export type PickerGroupBy = 'category' | 'date' | 'type' | 'account';

const SESSION_GROUP_STORAGE_KEY = 'amar_hisab_link_picker_group_by';
let lastSessionGroupBy: PickerGroupBy = (() => {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const saved = window.sessionStorage.getItem(SESSION_GROUP_STORAGE_KEY);
      if (
        saved === 'category' ||
        saved === 'date' ||
        saved === 'type' ||
        saved === 'account'
      ) {
        return saved;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'category';
})();

interface LinkExistingExpensesPickerProps {
  data: HisabData;
  targetKind: LinkTargetKind;
  targetId: string;
  targetName: string;
  targetNote?: string;
  targetCategory: ExpenseCategory;
  targetSubCategory?: string;
  targetAmount: number;
  targetMonthKey: string;
  selectedExpenseIds: string[];
  selectedDebtTxIds: string[];
  onChangeSelectedExpenseIds: (ids: string[]) => void;
  onChangeSelectedDebtTxIds: (ids: string[]) => void;
}

interface CandidateRow {
  rowKey: string;
  entryType: 'expense' | 'debt_tx';
  id: string;
  expenseKind: LinkableExpenseKind | 'pending_credit';
  exp?: ExpenseEntry;
  tx?: DebtTransaction;
  parentCreditTxId?: string;
  title: string;
  subLabel: string;
  badgeText?: string;
  badgeTone?: 'blue' | 'amber' | 'purple' | 'teal';
  partyName?: string;
  origDate?: string;
  date: string;
  createdAt: number;
  amount: number;
  categoryKey: string;
  categoryEmoji: string;
  categoryLabel: string;
  subCategoryLabel?: string;
  accountKey: string;
  accountEmoji: string;
  accountLabel: string;
  catScore: number;
  nameScore: number;
  amountDiff: number;
  disabled: boolean;
  disabledReason?: string;
  searchHaystack: string;
}

interface CandidateGroup {
  key: string;
  title: string;
  emoji: string;
  rows: CandidateRow[];
  subtotal: number;
  selectableCount: number;
  allSelectableChecked: boolean;
  bestScore: number;
  minAmountDiff: number;
  latestDate: string;
}

export const LinkExistingExpensesPicker: React.FC<LinkExistingExpensesPickerProps> = ({
  data,
  targetKind,
  targetId,
  targetName,
  targetNote,
  targetCategory,
  targetSubCategory,
  targetAmount,
  targetMonthKey,
  selectedExpenseIds,
  selectedDebtTxIds,
  onChangeSelectedExpenseIds,
  onChangeSelectedDebtTxIds,
}) => {
  const lang = data.settings.language;
  const isEn = lang === 'en';
  const today = getTodayISO();

  const [groupBy, setGroupByState] = useState<PickerGroupBy>(lastSessionGroupBy);
  const [searchQuery, setSearchQuery] = useState('');
  const [includeAdjMonths, setIncludeAdjMonths] = useState(false);
  const [includeAllMonths, setIncludeAllMonths] = useState(false);
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Set<string>>(new Set());

  const setGroupBy = (next: PickerGroupBy) => {
    lastSessionGroupBy = next;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(SESSION_GROUP_STORAGE_KEY, next);
      }
    } catch {
      // ignore storage errors
    }
    setGroupByState(next);
  };

  const friendMap = useMemo(() => {
    const map = new Map<string, Friend>();
    for (const f of data.friends) map.set(f.id, f);
    return map;
  }, [data.friends]);

  const debtTxMap = useMemo(() => {
    const map = new Map<string, DebtTransaction>();
    for (const t of data.debtTransactions) map.set(t.id, t);
    return map;
  }, [data.debtTransactions]);

  const loanMap = useMemo(() => {
    const map = new Map<string, LoanEntry>();
    for (const l of data.loans || []) map.set(l.id, l);
    return map;
  }, [data.loans]);

  const selectedExpenseIdSet = useMemo(
    () => new Set(selectedExpenseIds),
    [selectedExpenseIds]
  );
  const selectedDebtTxIdSet = useMemo(
    () => new Set(selectedDebtTxIds),
    [selectedDebtTxIds]
  );

  const estimatedItems = data.estimatedExpenses || [];
  const upcomingItems = data.upcoming || [];

  const targetCatPair = useMemo(
    () =>
      resolveTwoLevelCategory(
        targetCategory,
        targetSubCategory,
        data.customCategories,
        data.customParentCategories
      ),
    [targetCategory, targetSubCategory, data.customCategories, data.customParentCategories]
  );

  const targetNameTokens = useMemo(() => {
    return `${targetName} ${targetNote || ''}`
      .toLowerCase()
      .split(/[\s,()·›\-_/]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
  }, [targetName, targetNote]);

  const allowedMonths = useMemo(() => {
    if (includeAllMonths) return null;
    const prevM = getPrevMonthKey(targetMonthKey);
    const nextM = getNextMonthKey(targetMonthKey);
    return includeAdjMonths
      ? new Set([prevM, targetMonthKey, nextM])
      : new Set([targetMonthKey]);
  }, [targetMonthKey, includeAdjMonths, includeAllMonths]);

  const candidateRows = useMemo<CandidateRow[]>(() => {
    const rows: CandidateRow[] = [];
    const existingExpIds = new Set(data.expenses.map((e) => e.id));
    const q = searchQuery.trim().toLowerCase();
    const targetFullLower = targetName.trim().toLowerCase();
    const targetAndNoteLower = `${targetName} ${targetNote || ''}`.toLowerCase();
    const debtKeywords = ['debt', 'loan', 'repay', 'repayment', 'ঋণ', 'দেনা', 'ধার', 'পরিশোধ'];
    const targetMentionsDebt = debtKeywords.some((kw) => targetAndNoteLower.includes(kw));

    const computeNameScore = (searchableText: string, partyName?: string) => {
      let score = 0;
      const lower = searchableText.toLowerCase();
      if (targetFullLower && lower.includes(targetFullLower)) score += 5;
      for (const tok of targetNameTokens) {
        if (lower.includes(tok)) score += 1;
      }
      if (partyName) {
        const pLower = partyName.trim().toLowerCase();
        if (pLower && pLower.length >= 2 && targetAndNoteLower.includes(pLower)) {
          score += 6;
        } else {
          for (const pTok of pLower.split(/[\s,()·\-_/]+/).filter((t) => t.length >= 2)) {
            if (targetAndNoteLower.includes(pTok)) score += 2;
          }
        }
      }
      return score;
    };

    // 1. Expenses (Normal, Loan repayment, Store credit repayment, Debt payment (I repaid))
    for (const exp of data.expenses) {
      if (!isExpenseBaseEligibleForAnyLink(exp)) continue;

      // Skip expenses already linked to ANOTHER estimated item or fixed bill
      if (
        !isExpenseEligibleForLink(exp, targetKind, targetId, {
          estimatedItems,
          upcomingItems,
        })
      ) {
        continue;
      }

      const expMonth = getMonthKeyFromDate(exp.date);
      if (allowedMonths && !allowedMonths.has(expMonth)) continue;

      const kind = classifyExpenseForLink(exp, debtTxMap);
      const parentCreditTx = findParentCreditTxForExpense(exp, data.debtTransactions, debtTxMap);
      const linkedDebtTx = exp.linkedDebtTxId ? debtTxMap.get(exp.linkedDebtTxId) : undefined;
      const linkedLoan = exp.linkedLoanId ? loanMap.get(exp.linkedLoanId) : undefined;

      // Check lock via whole linked DebtTransaction record
      let disabled = false;
      let disabledReason: string | undefined;
      if (parentCreditTx) {
        const isLockedBySelection = selectedDebtTxIdSet.has(parentCreditTx.id);
        const isLockedBySavedLink = isDebtTxLinkedAsWholeRecord(
          parentCreditTx.id,
          debtTxMap,
          estimatedItems,
          upcomingItems
        );
        if (isLockedBySelection || isLockedBySavedLink) {
          disabled = true;
          disabledReason = isEn
            ? 'Included via record'
            : 'রেকর্ডের মাধ্যমে যুক্ত';
        }
      }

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

      const catEmoji =
        getTwoLevelCategoryEmoji(
          exp.category,
          exp.subCategory,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides
        ) || '💸';

      const metaPartyName =
        exp.noteMeta && 'partyName' in exp.noteMeta ? exp.noteMeta.partyName : undefined;
      let partyName: string | undefined;
      let origDate: string | undefined;
      if (parentCreditTx) {
        partyName =
          friendMap.get(parentCreditTx.friendId)?.name ||
          metaPartyName ||
          (kind === 'store_credit_repayment'
            ? isEn
              ? 'Store'
              : 'দোকান'
            : isEn
              ? 'Lender'
              : 'ঋণদাতা');
        origDate = parentCreditTx.date;
      } else if (linkedDebtTx) {
        partyName = friendMap.get(linkedDebtTx.friendId)?.name || metaPartyName;
        origDate = linkedDebtTx.date;
      } else if (linkedLoan) {
        partyName = linkedLoan.lenderName;
        origDate = linkedLoan.date;
      } else if (metaPartyName) {
        partyName = metaPartyName;
      }

      const isSplit = Boolean(exp.paymentSplit && exp.paymentSplit.length >= 2);
      const accountLabel = isSplit
        ? formatExpensePaymentSplitSummary(exp.paymentSplit!, lang)
        : getAccountLabel(exp.account || 'cash', lang);
      const accountKey = isSplit
        ? 'split'
        : isCashOrReserveAccount(exp.account)
          ? exp.account
          : 'cash';
      const accountEmoji =
        accountKey === 'bkash'
          ? '📱'
          : accountKey === 'bank'
            ? '🏦'
            : accountKey === 'reserve'
              ? '🛡️'
              : accountKey === 'split'
                ? '🔀'
                : '💵';

      let badgeText: string | undefined;
      let badgeTone: CandidateRow['badgeTone'];
      let title = cleanNote || disp.primaryLabel;
      const catDisplay = disp.isGeneral
        ? disp.categoryLabel
        : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;

      let groupCatKey = disp.categoryId;
      let groupCatEmoji = catEmoji;
      let groupCatLabel = disp.categoryLabel;

      if (kind === 'store_credit_repayment') {
        badgeText = isEn ? 'Store credit repayment' : 'বাকির বিল পরিশোধ';
        badgeTone = 'amber';
        if (parentCreditTx?.note?.trim() && !cleanNote) {
          title = parentCreditTx.note.trim();
        }
      } else if (kind === 'loan_repayment') {
        badgeText = isEn ? 'Loan repayment' : 'ঋণ পরিশোধ';
        badgeTone = 'purple';
        if (parentCreditTx?.note?.trim() && !cleanNote) {
          title = parentCreditTx.note.trim();
        } else if (linkedLoan?.lenderName && !cleanNote) {
          title = linkedLoan.lenderName;
        }
      } else if (kind === 'debt_repayment') {
        badgeText = isEn ? 'Debt payment' : 'ঋণ পরিশোধ';
        badgeTone = 'teal';
        groupCatKey = '__debt_repayments__';
        groupCatEmoji = '🤝';
        groupCatLabel = isEn ? 'Debt payments' : 'ঋণ পরিশোধ';
        if (partyName && !cleanNote) {
          title = partyName;
        }
      }

      const subParts: string[] = [];
      if (kind === 'debt_repayment') {
        if (partyName) subParts.push(partyName);
        subParts.push(formatBengaliDate(exp.date, true, lang));
        subParts.push(accountLabel);
      } else if (kind === 'loan_repayment' || kind === 'store_credit_repayment') {
        if (partyName) subParts.push(partyName);
        if (!disp.isGeneral) subParts.push(disp.subCategoryLabel);
        if (origDate) {
          subParts.push(
            isEn
              ? `Orig ${formatBengaliDate(origDate, true, lang)}`
              : `মূল ${formatBengaliDate(origDate, true, lang)}`
          );
        }
        subParts.push(
          isEn
            ? `Paid ${formatBengaliDate(exp.date, true, lang)}`
            : `শোধ ${formatBengaliDate(exp.date, true, lang)}`
        );
        subParts.push(accountLabel);
      } else {
        subParts.push(catDisplay);
        subParts.push(formatBengaliDate(exp.date, true, lang));
        subParts.push(accountLabel);
      }

      const searchHaystack = [
        title,
        cleanNote,
        catDisplay,
        groupCatLabel,
        badgeText || '',
        partyName || '',
        origDate || '',
        exp.date,
        accountLabel,
        String(exp.amount),
      ]
        .join(' ')
        .toLowerCase();

      if (q && !searchHaystack.includes(q)) continue;

      const expCatPair = resolveTwoLevelCategory(
        exp.category,
        exp.subCategory,
        data.customCategories,
        data.customParentCategories
      );
      const catScore =
        kind === 'debt_repayment'
          ? 0
          : expCatPair.category === targetCatPair.category
            ? expCatPair.subCategory === targetCatPair.subCategory
              ? 3
              : 1
            : 0;

      let nameScore = computeNameScore(
        `${title} ${cleanNote} ${disp.primaryLabel} ${catDisplay}`,
        partyName
      );
      if (kind === 'debt_repayment' && targetMentionsDebt) {
        nameScore += 2;
      }

      rows.push({
        rowKey: `exp:${exp.id}`,
        entryType: 'expense',
        id: exp.id,
        expenseKind: kind,
        exp,
        parentCreditTxId: parentCreditTx?.id,
        title,
        subLabel: subParts.join(' · '),
        badgeText,
        badgeTone,
        partyName,
        origDate,
        date: exp.date,
        createdAt: exp.createdAt,
        amount: exp.amount,
        categoryKey: groupCatKey,
        categoryEmoji: groupCatEmoji,
        categoryLabel: groupCatLabel,
        subCategoryLabel: !disp.isGeneral ? disp.subCategoryLabel : undefined,
        accountKey,
        accountEmoji,
        accountLabel,
        catScore,
        nameScore,
        amountDiff: Math.abs(exp.amount - targetAmount),
        disabled,
        disabledReason,
        searchHaystack,
      });
    }

    // 2. Pending loan or store credit records (DebtTransaction with isLoanExpense and remainingExpensePortion > 0)
    for (const tx of data.debtTransactions) {
      if (!isDebtTxBaseEligibleForLink(tx, existingExpIds)) continue;

      // Skip records already linked as a whole record to ANOTHER estimated item or fixed bill
      if (
        isDebtTxLinkedAsWholeRecord(
          tx.id,
          debtTxMap,
          estimatedItems,
          upcomingItems,
          targetId ? { kind: targetKind, id: targetId } : undefined
        )
      ) {
        continue;
      }

      const txMonth = getMonthKeyFromDate(tx.date);
      if (allowedMonths && !allowedMonths.has(txMonth)) continue;

      const info = getCreditExpensePendingInfo(tx, friendMap);
      if (info.remainingExpensePortion <= 0) continue;
      const expenseAmount = getDebtTxExpensePortion(tx);
      const isStore = info.creditKind === 'store_credit';
      const partyName =
        friendMap.get(tx.friendId)?.name ||
        (isStore ? (isEn ? 'Store' : 'দোকান') : isEn ? 'Lender' : 'ঋণদাতা');

      const disp = getTwoLevelCategoryDisplay(
        tx.expenseCategory || 'others',
        tx.expenseSubCategory,
        lang,
        data.customCategories,
        data.customParentCategories,
        data.categoryOverrides
      );
      const catEmoji =
        getTwoLevelCategoryEmoji(
          tx.expenseCategory || 'others',
          tx.expenseSubCategory,
          data.customCategories,
          data.customParentCategories,
          data.categoryOverrides
        ) || (isStore ? '🏪' : '💳');
      const rawNote = tx.note?.trim() || '';
      const title = rawNote || disp.primaryLabel;
      const catDisplay = disp.isGeneral
        ? disp.categoryLabel
        : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;

      const badgeText = isStore
        ? info.status === 'partial'
          ? isEn
            ? 'On credit, partial'
            : 'বাকিতে (আংশিক)'
          : isEn
            ? 'On credit, unpaid'
            : 'বাকিতে, এখনো শোধ হয়নি'
        : info.status === 'partial'
          ? isEn
            ? 'On loan, partial'
            : 'ঋণে (আংশিক)'
          : isEn
            ? 'On loan, unpaid'
            : 'ঋণে, এখনো শোধ হয়নি';

      const hasLinkedOrSelectedRepayment = doesDebtTxHaveLinkedRepaymentExpense(
        tx,
        data.expenses,
        estimatedItems,
        upcomingItems,
        selectedExpenseIdSet
      );

      const disabled = hasLinkedOrSelectedRepayment;
      const disabledReason = disabled
        ? isEn
          ? 'A repayment is already linked'
          : 'এই রেকর্ডের একটি পরিশোধ আগেই যুক্ত আছে'
        : undefined;

      const subParts = [
        partyName,
        !disp.isGeneral ? disp.subCategoryLabel : disp.categoryLabel,
        formatBengaliDate(tx.date, true, lang),
      ];
      if (info.status === 'partial') {
        subParts.push(
          isEn
            ? `Unpaid ${formatTaka(info.remainingExpensePortion, { lang })}`
            : `বাকি ${formatTaka(info.remainingExpensePortion, { lang })}`
        );
      }

      const accountKey = '__credit_pending__';
      const accountLabel = isStore
        ? isEn
          ? 'Store credit (unpaid)'
          : 'দোকানের বাকি'
        : isEn
          ? 'Borrowed / loan'
          : 'ঋণের হিসাব';

      const searchHaystack = [
        title,
        rawNote,
        catDisplay,
        badgeText,
        partyName,
        tx.date,
        accountLabel,
        String(expenseAmount),
      ]
        .join(' ')
        .toLowerCase();

      if (q && !searchHaystack.includes(q)) continue;

      const txCatPair = resolveTwoLevelCategory(
        tx.expenseCategory || 'others',
        tx.expenseSubCategory,
        data.customCategories,
        data.customParentCategories
      );
      const catScore =
        txCatPair.category === targetCatPair.category
          ? txCatPair.subCategory === targetCatPair.subCategory
            ? 3
            : 1
          : 0;
      const nameScore = computeNameScore(
        `${title} ${rawNote} ${disp.primaryLabel} ${catDisplay}`,
        partyName
      );

      rows.push({
        rowKey: `debt:${tx.id}`,
        entryType: 'debt_tx',
        id: tx.id,
        expenseKind: 'pending_credit',
        tx,
        title,
        subLabel: subParts.join(' · '),
        badgeText,
        badgeTone: isStore ? 'amber' : 'purple',
        partyName,
        origDate: tx.date,
        date: tx.date,
        createdAt: tx.createdAt,
        amount: expenseAmount,
        categoryKey: disp.categoryId,
        categoryEmoji: catEmoji,
        categoryLabel: disp.categoryLabel,
        subCategoryLabel: !disp.isGeneral ? disp.subCategoryLabel : undefined,
        accountKey,
        accountEmoji: '⏳',
        accountLabel,
        catScore,
        nameScore,
        amountDiff: Math.abs(expenseAmount - targetAmount),
        disabled,
        disabledReason,
        searchHaystack,
      });
    }

    return rows;
  }, [
    data.expenses,
    data.debtTransactions,
    data.customCategories,
    data.customParentCategories,
    data.categoryOverrides,
    estimatedItems,
    upcomingItems,
    targetKind,
    targetId,
    allowedMonths,
    debtTxMap,
    loanMap,
    friendMap,
    selectedDebtTxIdSet,
    selectedExpenseIdSet,
    searchQuery,
    targetName,
    targetNote,
    targetNameTokens,
    targetCatPair,
    targetAmount,
    lang,
    isEn,
  ]);

  const groups = useMemo<CandidateGroup[]>(() => {
    const groupMap = new Map<
      string,
      { key: string; title: string; emoji: string; rows: CandidateRow[] }
    >();

    const getGroupMeta = (row: CandidateRow): { key: string; title: string; emoji: string } => {
      if (groupBy === 'category') {
        return {
          key: `cat:${row.categoryKey}`,
          title: row.categoryLabel,
          emoji: row.categoryEmoji,
        };
      }
      if (groupBy === 'date') {
        const isToday = row.date === today;
        return {
          key: `date:${row.date}`,
          title: `${formatBengaliDate(row.date, true, lang)}${
            isToday ? (isEn ? ' · Today' : ' · আজ') : ''
          }`,
          emoji: '📅',
        };
      }
      if (groupBy === 'type') {
        switch (row.expenseKind) {
          case 'normal':
            return {
              key: 'type:normal',
              title: isEn ? 'Normal expenses' : 'সাধারণ খরচ',
              emoji: '💸',
            };
          case 'loan_repayment':
            return {
              key: 'type:loan_repayment',
              title: isEn ? 'Loan repayments' : 'ঋণ পরিশোধ (ঋণের খরচ)',
              emoji: '🏦',
            };
          case 'store_credit_repayment':
            return {
              key: 'type:store_credit_repayment',
              title: isEn ? 'Store credit repayments' : 'বাকির বিল পরিশোধ',
              emoji: '🏪',
            };
          case 'debt_repayment':
            return {
              key: 'type:debt_repayment',
              title: isEn ? 'Debt payment (I repaid)' : 'দেনা পরিশোধ (আমি দিয়েছি)',
              emoji: '🤝',
            };
          case 'pending_credit':
            return {
              key: 'type:pending_credit',
              title: isEn ? 'Pending loan / credit' : 'অপরিশোধিত ঋণ ও বাকি',
              emoji: '⏳',
            };
        }
      }
      return {
        key: `acc:${row.accountKey}`,
        title: row.accountLabel,
        emoji: row.accountEmoji,
      };
    };

    for (const row of candidateRows) {
      const meta = getGroupMeta(row);
      const existing = groupMap.get(meta.key);
      if (existing) {
        existing.rows.push(row);
      } else {
        groupMap.set(meta.key, { ...meta, rows: [row] });
      }
    }

    const built: CandidateGroup[] = [];
    for (const grp of groupMap.values()) {
      grp.rows.sort(
        (a, b) =>
          b.catScore - a.catScore ||
          b.nameScore - a.nameScore ||
          a.amountDiff - b.amountDiff ||
          b.date.localeCompare(a.date) ||
          b.createdAt - a.createdAt
      );

      let bestScore = -1;
      let minAmountDiff = Infinity;
      let latestDate = '';
      let subtotal = 0;
      let selectableCount = 0;
      let checkedSelectableCount = 0;

      for (const r of grp.rows) {
        subtotal += r.amount;
        if (r.date > latestDate) latestDate = r.date;
        if (r.amountDiff < minAmountDiff) minAmountDiff = r.amountDiff;
        const rowScore =
          r.catScore * 100 +
          r.nameScore * 20 +
          (groupBy === 'category' && grp.key === `cat:${targetCatPair.category}` ? 150 : 0);
        if (rowScore > bestScore) bestScore = rowScore;

        if (!r.disabled) {
          selectableCount++;
          const isChecked =
            r.entryType === 'expense'
              ? selectedExpenseIdSet.has(r.id)
              : selectedDebtTxIdSet.has(r.id);
          if (isChecked) checkedSelectableCount++;
        }
      }

      built.push({
        key: grp.key,
        title: grp.title,
        emoji: grp.emoji,
        rows: grp.rows,
        subtotal: roundMoney(subtotal),
        selectableCount,
        allSelectableChecked: selectableCount > 0 && checkedSelectableCount === selectableCount,
        bestScore,
        minAmountDiff,
        latestDate,
      });
    }

    // Smart ordering: best-matching group appears FIRST!
    built.sort((a, b) => {
      if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
      if (a.minAmountDiff !== b.minAmountDiff) return a.minAmountDiff - b.minAmountDiff;
      if (groupBy === 'date' && b.latestDate !== a.latestDate) {
        return b.latestDate.localeCompare(a.latestDate);
      }
      return b.latestDate.localeCompare(a.latestDate) || b.rows.length - a.rows.length;
    });

    return built;
  }, [
    candidateRows,
    groupBy,
    today,
    lang,
    isEn,
    targetCatPair.category,
    selectedExpenseIdSet,
    selectedDebtTxIdSet,
  ]);

  // Expand ONLY the best-matching group initially (or on groupBy/target change),
  // and auto-expand all matching groups while actively searching.
  const firstGroupKey = groups[0]?.key;
  useEffect(() => {
    if (searchQuery.trim()) {
      setExpandedGroupKeys(new Set(groups.map((g) => g.key)));
    } else if (firstGroupKey) {
      setExpandedGroupKeys(new Set([firstGroupKey]));
    } else {
      setExpandedGroupKeys(new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupBy, targetId, firstGroupKey, searchQuery]);

  const toggleGroupExpand = (key: string) => {
    setExpandedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleRow = (row: CandidateRow) => {
    if (row.disabled) return;
    if (row.entryType === 'expense') {
      onChangeSelectedExpenseIds(
        selectedExpenseIdSet.has(row.id)
          ? selectedExpenseIds.filter((id) => id !== row.id)
          : [...selectedExpenseIds, row.id]
      );
    } else {
      onChangeSelectedDebtTxIds(
        selectedDebtTxIdSet.has(row.id)
          ? selectedDebtTxIds.filter((id) => id !== row.id)
          : [...selectedDebtTxIds, row.id]
      );
    }
  };

  const toggleSelectAllInGroup = (group: CandidateGroup) => {
    const selectableRows = group.rows.filter((r) => !r.disabled);
    if (selectableRows.length === 0) return;

    const nextExpSet = new Set(selectedExpenseIds);
    const nextDebtSet = new Set(selectedDebtTxIds);

    if (group.allSelectableChecked) {
      for (const r of selectableRows) {
        if (r.entryType === 'expense') nextExpSet.delete(r.id);
        else nextDebtSet.delete(r.id);
      }
    } else {
      // Add selectable rows while preventing same-group record + repayment double selection
      for (const r of selectableRows) {
        if (r.entryType === 'expense') {
          if (r.parentCreditTxId && nextDebtSet.has(r.parentCreditTxId)) {
            continue;
          }
          nextExpSet.add(r.id);
        } else {
          // Do not select a record if any of its settlement expenses is now selected
          const tx = r.tx;
          if (
            tx &&
            doesDebtTxHaveLinkedRepaymentExpense(
              tx,
              data.expenses,
              estimatedItems,
              upcomingItems,
              nextExpSet
            )
          ) {
            continue;
          }
          nextDebtSet.add(r.id);
        }
      }
    }

    onChangeSelectedExpenseIds(Array.from(nextExpSet));
    onChangeSelectedDebtTxIds(Array.from(nextDebtSet));
  };

  const selectedCount = selectedExpenseIds.length + selectedDebtTxIds.length;
  const selectedTotal = useMemo(() => {
    if (selectedCount === 0) return 0;
    const expSum = data.expenses
      .filter((e) => selectedExpenseIdSet.has(e.id))
      .reduce((s, e) => s + e.amount, 0);
    const debtSum = data.debtTransactions
      .filter((t) => selectedDebtTxIdSet.has(t.id))
      .reduce((s, t) => s + getDebtTxExpensePortion(t), 0);
    return roundMoney(expSum + debtSum);
  }, [
    selectedCount,
    data.expenses,
    data.debtTransactions,
    selectedExpenseIdSet,
    selectedDebtTxIdSet,
  ]);

  const diff = roundMoney(targetAmount - selectedTotal);

  const groupChips: Array<{ id: PickerGroupBy; label: string }> = [
    { id: 'category', label: isEn ? 'Category' : 'ক্যাটাগরি' },
    { id: 'date', label: isEn ? 'Date' : 'তারিখ' },
    { id: 'type', label: isEn ? 'Type' : 'ধরন' },
    { id: 'account', label: isEn ? 'Account' : 'অ্যাকাউন্ট' },
  ];

  const getBadgeClasses = (tone: CandidateRow['badgeTone']) => {
    if (tone === 'amber') {
      return 'bg-[#F5A524]/15 text-[#B45309] dark:text-amber-300';
    }
    if (tone === 'purple') {
      return 'bg-[#7C5CFC]/15 text-[#6D28D9] dark:text-[#C4B5FD]';
    }
    if (tone === 'teal') {
      return 'bg-[#0D9488]/15 text-[#0F766E] dark:text-[#5EEAD4]';
    }
    return 'bg-[#2B7BE4]/12 text-[#2B7BE4] dark:text-[#60A5FA]';
  };

  return (
    <div className="space-y-2.5">
      {/* Group-by chips */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={isEn ? 'Group expenses by' : 'গ্রুপ করুন'}>
        <span className="text-[11px] font-medium text-[#7A8190] dark:text-slate-400 mr-0.5">
          {isEn ? 'Group:' : 'গ্রুপ:'}
        </span>
        {groupChips.map((chip) => {
          const active = groupBy === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setGroupBy(chip.id)}
              className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors border ${
                active
                  ? 'bg-[#E2136E] dark:bg-[#FF4D94] text-white border-[#E2136E] dark:border-[#FF4D94]'
                  : 'bg-[#F6F6F8] dark:bg-[#121018] text-[#1F2430] dark:text-slate-300 border-[#ECECF1] dark:border-[#2A2536] hover:border-[#E2136E]/40'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* Search input */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#7A8190] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            isEn
              ? 'Search expenses, repayments, friend or store...'
              : 'খরচ, পরিশোধ, বন্ধু বা দোকান খুঁজুন...'
          }
          className="w-full min-h-[42px] pl-9 pr-8 rounded-[12px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs sm:text-sm text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={isEn ? 'Clear search' : 'খোঁজা মুছুন'}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7A8190] hover:text-[#1F2430] dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Month range toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs text-[#7A8190] dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeAdjMonths || includeAllMonths}
            disabled={includeAllMonths}
            onChange={(e) => setIncludeAdjMonths(e.target.checked)}
            className="w-4 h-4 rounded border-[#ECECF1] dark:border-[#2A2536] accent-[#E2136E]"
          />
          <span>
            {isEn
              ? 'Include previous & next month'
              : 'আগের ও পরের মাসের খরচও দেখান'}
          </span>
        </label>
        {includeAllMonths && (
          <button
            type="button"
            onClick={() => setIncludeAllMonths(false)}
            className="text-[11px] font-semibold text-[#E2136E] dark:text-[#FF4D94] hover:underline"
          >
            {isEn ? 'Limit to month' : 'শুধু মাসে সীমিত রাখুন'}
          </button>
        )}
      </div>

      {/* Grouped collapsible list */}
      <div className="max-h-[270px] overflow-y-auto space-y-2 pr-0.5">
        {groups.length === 0 ? (
          <div className="py-6 px-3 text-center rounded-[14px] bg-[#F6F6F8] dark:bg-[#121018] border border-dashed border-[#ECECF1] dark:border-[#2A2536] space-y-2">
            <p className="text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
              {isEn
                ? 'No matching unlinked expenses found'
                : 'যুক্ত করার মতো কোনো খরচ পাওয়া যায়নি'}
            </p>
            {!includeAdjMonths && !includeAllMonths && (
              <p className="text-[11px] text-[#7A8190] dark:text-slate-400">
                {isEn
                  ? 'Try enabling previous & next month above.'
                  : 'উপরের আগের ও পরের মাসের অপশনটি চালু করে দেখুন।'}
              </p>
            )}
            {!includeAllMonths && (
              <button
                type="button"
                onClick={() => setIncludeAllMonths(true)}
                className="inline-flex items-center justify-center min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#1C1923] border border-[#E2136E]/30 text-[11px] font-bold text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#FDE7F1]/50"
              >
                {isEn ? 'Show all months' : 'সব মাসের খরচ দেখুন'}
              </button>
            )}
          </div>
        ) : (
          groups.map((group) => {
            const isExpanded = expandedGroupKeys.has(group.key);
            return (
              <div
                key={group.key}
                className="rounded-[14px] border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8]/60 dark:bg-[#121018]/70 overflow-hidden"
              >
                {/* Collapsible group header */}
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 bg-white dark:bg-[#1C1923]/80 border-b border-[#ECECF1]/70 dark:border-[#2A2536]/80">
                  <button
                    type="button"
                    onClick={() => toggleGroupExpand(group.key)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left py-0.5"
                    aria-expanded={isExpanded}
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-[#7A8190] shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[#7A8190] shrink-0" />
                    )}
                    <span className="text-sm leading-none shrink-0" aria-hidden="true">
                      {group.emoji}
                    </span>
                    <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                      {group.title}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-[#F6F6F8] dark:bg-[#2A2536] text-[10px] font-bold text-[#7A8190] dark:text-slate-300 tabular-nums shrink-0">
                      {formatDigits(group.rows.length, lang)}
                    </span>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums">
                      {formatTaka(group.subtotal, { lang })}
                    </span>
                    {group.selectableCount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelectAllInGroup(group);
                        }}
                        className="min-h-[28px] px-2 py-0.5 rounded-lg bg-[#FDE7F1]/75 dark:bg-[#FF4D94]/15 text-[10px] font-bold text-[#E2136E] dark:text-[#FF4D94] hover:bg-[#FDE7F1] dark:hover:bg-[#FF4D94]/25 whitespace-nowrap"
                      >
                        {group.allSelectableChecked
                          ? isEn
                            ? 'Clear'
                            : 'বাদ দিন'
                          : isEn
                            ? 'Select all'
                            : 'সব বাছুন'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Group rows */}
                {isExpanded && (
                  <div className="p-2 space-y-1.5">
                    {group.rows.map((row) => {
                      const checked =
                        row.entryType === 'expense'
                          ? selectedExpenseIdSet.has(row.id)
                          : selectedDebtTxIdSet.has(row.id);

                      return (
                        <button
                          key={row.rowKey}
                          type="button"
                          disabled={row.disabled}
                          onClick={() => toggleRow(row)}
                          className={`w-full text-left rounded-[12px] border p-2.5 flex items-start gap-2.5 transition-colors ${
                            row.disabled
                              ? 'border-[#ECECF1] dark:border-[#2A2536] bg-[#ECECF1]/55 dark:bg-[#15131C]/60 opacity-65 cursor-not-allowed'
                              : checked
                                ? 'border-[#E2136E] bg-[#FDE7F1]/60 dark:bg-[#FF4D94]/15'
                                : 'border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] hover:border-[#E2136E]/40'
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                              row.disabled
                                ? 'border-[#7A8190]/40 bg-[#ECECF1] dark:bg-[#2A2536] text-[#7A8190]'
                                : checked
                                  ? 'bg-[#E2136E] border-[#E2136E] text-white'
                                  : 'border-[#7A8190]/50 bg-white dark:bg-[#1C1923]'
                            }`}
                          >
                            {row.disabled ? (
                              <Lock className="w-3 h-3" />
                            ) : (
                              checked && <Check className="w-3.5 h-3.5" />
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                <p className="text-xs sm:text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] truncate">
                                  {row.title}
                                </p>
                                {row.badgeText && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${getBadgeClasses(
                                      row.badgeTone
                                    )}`}
                                  >
                                    {row.badgeText}
                                  </span>
                                )}
                              </div>
                              <span className="text-xs sm:text-sm font-bold text-[#1F2430] dark:text-[#F1EEF5] tabular-nums shrink-0">
                                {formatTaka(row.amount, { lang })}
                              </span>
                            </div>

                            <p className="text-[11px] text-[#7A8190] dark:text-slate-400 truncate mt-0.5">
                              {row.subLabel}
                            </p>

                            {row.disabled && row.disabledReason && (
                              <p className="text-[10px] font-semibold text-[#B45309] dark:text-amber-300 mt-0.5 flex items-center gap-1">
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>{row.disabledReason}</span>
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Sticky footer: Selected count, total vs target, diff */}
      <div className="sticky bottom-0 z-10 rounded-[12px] bg-[#FFF4F9] dark:bg-[#2A1828] border border-[#E2136E]/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums shadow-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-[#7A8190] dark:text-slate-300">
            {isEn
              ? `Selected (${selectedCount}):`
              : `নির্বাচিত (${formatDigits(selectedCount, lang)}টি):`}
          </span>
          <strong className="text-sm text-[#1F2430] dark:text-[#F1EEF5]">
            {formatTaka(selectedTotal, { lang })}
          </strong>
          <span className="text-[11px] text-[#7A8190] dark:text-slate-400">
            {isEn
              ? `/ Target ${formatTaka(targetAmount, { lang })}`
              : `/ লক্ষ্য ${formatTaka(targetAmount, { lang })}`}
          </span>
        </div>

        {selectedCount > 0 && (
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold tabular-nums whitespace-nowrap ${
              diff > 0
                ? 'bg-[#1FA971]/15 text-[#1FA971] dark:text-[#34D399]'
                : diff < 0
                  ? 'bg-[#E8590C]/15 text-[#E8590C] dark:text-[#FB923C]'
                  : 'bg-[#ECECF1] dark:bg-[#2A2536] text-[#7A8190] dark:text-slate-300'
            }`}
          >
            {diff > 0
              ? isEn
                ? `Saved ${formatTaka(diff, { lang })}`
                : `${formatTaka(diff, { lang })} সাশ্রয়`
              : diff < 0
                ? isEn
                  ? `Over ${formatTaka(Math.abs(diff), { lang })}`
                  : `${formatTaka(Math.abs(diff), { lang })} বেশি`
                : isEn
                  ? 'Exact'
                  : 'সমান'}
          </span>
        )}
      </div>
    </div>
  );
};
