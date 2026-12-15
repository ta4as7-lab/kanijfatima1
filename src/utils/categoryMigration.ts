import {
  CustomCategory,
  ExpenseEntry,
  HisabData,
  MonthlyRecord,
} from '../types';
import { computeAccountBalances, getMonthKeyFromDate } from './bengali';
import {
  isNoteSameAsCategoryName,
  normalizeParentCategoryId,
  PARENT_CATEGORIES,
  PRIMARY_BUDGET_CATEGORY_IDS,
  resolveTwoLevelCategory,
  subCategoryBudgetKey,
} from './categories';
import { roundMoney } from './creditRecords';
import { resolveErrandTwoLevelCategory } from './errandCategories';

export interface CategoryMigrationResult {
  data: HisabData;
  didMigrate: boolean;
  backupJson: string | null;
  migratedCount: number;
  clearedAutoNotes: number;
  legacyCustomCategoryIds: string[];
  summaryBn: string;
  summaryEn: string;
}

const PARENT_ID_SET = new Set(PARENT_CATEGORIES.map((p) => p.id));

export function needsTwoLevelCategoryMigration(data: HisabData): boolean {
  if (!data.categoryMigrationInfo?.doneAt) return true;
  if ((data.expenses || []).some((e) => !e.subCategory || !PARENT_ID_SET.has(e.category) && !(data.customParentCategories || []).some((p) => p.id === e.category))) {
    return true;
  }
  if ((data.customCategories || []).some((c) => !c.parentId)) {
    return true;
  }
  return false;
}

function sumExpensesByMonth(expenses: ExpenseEntry[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of expenses) {
    const mk = getMonthKeyFromDate(e.date);
    m.set(mk, roundMoney((m.get(mk) || 0) + (e.amount || 0)));
  }
  return m;
}

function toBnDigits(v: number | string): string {
  return String(v).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}

/**
 * Safely migrates all records in HisabData to the two-level (category, subCategory)
 * structure without altering any amounts, dates, accounts, or balances.
 */
export function migrateDataToTwoLevelCategories(rawData: HisabData): CategoryMigrationResult {
  if (!needsTwoLevelCategoryMigration(rawData)) {
    return {
      data: rawData,
      didMigrate: false,
      backupJson: null,
      migratedCount: 0,
      clearedAutoNotes: 0,
      legacyCustomCategoryIds: [],
      summaryBn: '',
      summaryEn: '',
    };
  }

  const backupJson = JSON.stringify(rawData);
  const preTotalExpenses = roundMoney(
    (rawData.expenses || []).reduce((s, e) => s + (e.amount || 0), 0)
  );
  const preMonthSums = sumExpensesByMonth(rawData.expenses || []);
  const preBalances = computeAccountBalances(rawData);

  const customParents = rawData.customParentCategories || [];
  const rawCustomCats = rawData.customCategories || [];
  const legacyCustomCategoryIds: string[] = [];

  const nextCustomCategories: CustomCategory[] = rawCustomCats.map((c) => {
    if (c.parentId) return c;
    legacyCustomCategoryIds.push(c.id);
    return {
      ...c,
      parentId: 'others',
      groupId: 'others',
    };
  });

  let migratedExpenses = 0;
  let migratedOtherRecords = 0;
  let clearedAutoNotes = 0;

  const migrateExpense = (e: ExpenseEntry): ExpenseEntry => {
    const pair = resolveTwoLevelCategory(
      e.category,
      e.subCategory,
      rawCustomCats,
      customParents
    );
    const catChanged = e.category !== pair.category || e.subCategory !== pair.subCategory;
    if (catChanged) migratedExpenses++;

    let nextNote = typeof e.note === 'string' ? e.note : '';
    if (
      nextNote &&
      !e.noteMeta &&
      !e.linkedDebtTxId &&
      !e.linkedLoanId &&
      !e.linkedBazarTripId &&
      !e.linkedErrandId &&
      isNoteSameAsCategoryName(nextNote, e.category, pair.subCategory, rawCustomCats, customParents)
    ) {
      nextNote = '';
      clearedAutoNotes++;
    }

    const nextMeta =
      e.noteMeta && e.noteMeta.kind === 'loan_settlement'
        ? {
            ...e.noteMeta,
            category: pair.category,
            subCategory: pair.subCategory,
          }
        : e.noteMeta;

    if (!catChanged && nextNote === e.note && nextMeta === e.noteMeta) return e;
    return {
      ...e,
      category: pair.category,
      subCategory: pair.subCategory,
      note: nextNote,
      noteMeta: nextMeta,
    };
  };

  const nextExpenses = (rawData.expenses || []).map(migrateExpense);

  const nextTemplates = (rawData.expenseTemplates || []).map((t) => {
    const pair = resolveTwoLevelCategory(
      t.category,
      t.subCategory,
      rawCustomCats,
      customParents
    );
    if (t.category !== pair.category || t.subCategory !== pair.subCategory) {
      migratedOtherRecords++;
    }
    let nextNote = t.note;
    if (
      nextNote &&
      isNoteSameAsCategoryName(nextNote, t.category, pair.subCategory, rawCustomCats, customParents)
    ) {
      nextNote = '';
    }
    return {
      ...t,
      category: pair.category,
      subCategory: pair.subCategory,
      ...(nextNote !== undefined ? { note: nextNote } : {}),
    };
  });

  const nextUpcoming = (rawData.upcoming || []).map((u) => {
    const pair = resolveTwoLevelCategory(
      u.category,
      u.subCategory,
      rawCustomCats,
      customParents
    );
    if (u.category !== pair.category || u.subCategory !== pair.subCategory) {
      migratedOtherRecords++;
    }
    return {
      ...u,
      category: pair.category,
      subCategory: pair.subCategory,
    };
  });

  const nextRecurring = (rawData.recurringTemplates || []).map((r) => {
    const pair = resolveTwoLevelCategory(
      r.category,
      r.subCategory,
      rawCustomCats,
      customParents
    );
    if (r.category !== pair.category || r.subCategory !== pair.subCategory) {
      migratedOtherRecords++;
    }
    return {
      ...r,
      category: pair.category,
      subCategory: pair.subCategory,
    };
  });

  const nextEstimated = (rawData.estimatedExpenses || []).map((item) => {
    const pair = resolveTwoLevelCategory(
      item.category,
      item.subCategory,
      rawCustomCats,
      customParents
    );
    if (item.category !== pair.category || item.subCategory !== pair.subCategory) {
      migratedOtherRecords++;
    }
    return {
      ...item,
      category: pair.category,
      subCategory: pair.subCategory,
    };
  });

  const nextDebtTxs = (rawData.debtTransactions || []).map((t) => {
    if (!t.expenseCategory && !t.isLoanExpense) return t;
    const pair = resolveTwoLevelCategory(
      t.expenseCategory || 'others',
      t.expenseSubCategory,
      rawCustomCats,
      customParents
    );
    if (t.expenseCategory !== pair.category || t.expenseSubCategory !== pair.subCategory) {
      migratedOtherRecords++;
    }
    return {
      ...t,
      expenseCategory: pair.category,
      expenseSubCategory: pair.subCategory,
    };
  });

  const nextMonths: Record<string, MonthlyRecord> = {};
  for (const [mKey, rec] of Object.entries(rawData.months || {})) {
    const nextCatBudgets: Record<string, number> = {};
    for (const pid of PRIMARY_BUDGET_CATEGORY_IDS) {
      nextCatBudgets[pid] = 0;
    }
    const nextSubBudgets: Record<string, number> = { ...(rec.subCategoryBudgets || {}) };
    for (const [rawCat, rawLimit] of Object.entries(rec.categoryBudgets || {})) {
      const lim = Number(rawLimit) || 0;
      if (lim <= 0) continue;
      const pid = normalizeParentCategoryId(rawCat, rawCustomCats, customParents);
      const pair = resolveTwoLevelCategory(rawCat, undefined, rawCustomCats, customParents);
      nextCatBudgets[pid] = roundMoney((nextCatBudgets[pid] || 0) + lim);
      if (pair.subCategory !== 'general') {
        const sk = subCategoryBudgetKey(pair.category, pair.subCategory);
        if (!nextSubBudgets[sk]) {
          nextSubBudgets[sk] = lim;
        }
      }
    }
    nextMonths[mKey] = {
      budget: rec.budget || 0,
      categoryBudgets: nextCatBudgets,
      ...(Object.keys(nextSubBudgets).length > 0 ? { subCategoryBudgets: nextSubBudgets } : {}),
    };
  }

  const nextErrands = (rawData.errands || []).map((err) => {
    const errPair = resolveErrandTwoLevelCategory(
      err.categoryId,
      err.subCategoryId,
      rawData.errandCategories,
      rawCustomCats,
      customParents
    );
    const nextLines = (err.lines || []).map((line) => {
      const linePair = resolveErrandTwoLevelCategory(
        line.categoryId,
        line.subCategoryId,
        rawData.errandCategories,
        rawCustomCats,
        customParents
      );
      return line.categoryId === linePair.category && line.subCategoryId === linePair.subCategory
        ? line
        : { ...line, categoryId: linePair.category, subCategoryId: linePair.subCategory };
    });
    return {
      ...err,
      categoryId: errPair.category,
      subCategoryId: errPair.subCategory,
      lines: nextLines,
    };
  });

  const nextTrash = (rawData.trash || []).map((entry) => ({
    ...entry,
    expenses: (entry.expenses || []).map(migrateExpense),
    estimatedExpenses: entry.estimatedExpenses
      ? entry.estimatedExpenses.map((est) => {
          const pair = resolveTwoLevelCategory(
            est.category,
            est.subCategory,
            rawCustomCats,
            customParents
          );
          return { ...est, category: pair.category, subCategory: pair.subCategory };
        })
      : undefined,
    expenseTemplates: entry.expenseTemplates
      ? entry.expenseTemplates.map((tpl) => {
          const pair = resolveTwoLevelCategory(
            tpl.category,
            tpl.subCategory,
            rawCustomCats,
            customParents
          );
          return { ...tpl, category: pair.category, subCategory: pair.subCategory };
        })
      : undefined,
    recurringTemplates: entry.recurringTemplates
      ? entry.recurringTemplates.map((rt) => {
          const pair = resolveTwoLevelCategory(
            rt.category,
            rt.subCategory,
            rawCustomCats,
            customParents
          );
          return { ...rt, category: pair.category, subCategory: pair.subCategory };
        })
      : undefined,
    debtTransactions: (entry.debtTransactions || []).map((t) => {
      if (!t.expenseCategory && !t.isLoanExpense) return t;
      const pair = resolveTwoLevelCategory(
        t.expenseCategory || 'others',
        t.expenseSubCategory,
        rawCustomCats,
        customParents
      );
      return {
        ...t,
        expenseCategory: pair.category,
        expenseSubCategory: pair.subCategory,
      };
    }),
  }));

  const candidate: HisabData = {
    ...rawData,
    customCategories: nextCustomCategories,
    months: nextMonths,
    expenses: nextExpenses,
    expenseTemplates: nextTemplates,
    upcoming: nextUpcoming,
    recurringTemplates: nextRecurring,
    estimatedExpenses: nextEstimated,
    debtTransactions: nextDebtTxs,
    errands: nextErrands,
    trash: nextTrash,
    categoryMigrationInfo: {
      doneAt: rawData.categoryMigrationInfo?.doneAt || Date.now(),
      migratedExpenses,
      migratedOtherRecords,
      clearedAutoNotes,
      legacyCustomCategoryIds:
        rawData.categoryMigrationInfo?.legacyCustomCategoryIds?.length
          ? rawData.categoryMigrationInfo.legacyCustomCategoryIds
          : legacyCustomCategoryIds,
      relocationPromptDismissed: rawData.categoryMigrationInfo?.relocationPromptDismissed,
    },
  };

  // Strict financial invariant guard: totals & balances must be 100% identical before & after
  const postTotalExpenses = roundMoney(
    candidate.expenses.reduce((s, e) => s + (e.amount || 0), 0)
  );
  const postMonthSums = sumExpensesByMonth(candidate.expenses);
  const postBalances = computeAccountBalances(candidate);

  const preCashTotal = preBalances.bkash + preBalances.bank + preBalances.cash;
  const postCashTotal = postBalances.bkash + postBalances.bank + postBalances.cash;
  const totalsMatch =
    Math.abs(preTotalExpenses - postTotalExpenses) < 0.01 &&
    Math.abs(preCashTotal - postCashTotal) < 0.01 &&
    Math.abs(preBalances.bkash - postBalances.bkash) < 0.01 &&
    Math.abs(preBalances.bank - postBalances.bank) < 0.01 &&
    Math.abs(preBalances.cash - postBalances.cash) < 0.01 &&
    Math.abs(preBalances.loan - postBalances.loan) < 0.01 &&
    Array.from(preMonthSums.entries()).every(
      ([mk, val]) => Math.abs((postMonthSums.get(mk) || 0) - val) < 0.01
    );

  if (!totalsMatch) {
    return {
      data: rawData,
      didMigrate: false,
      backupJson: null,
      migratedCount: 0,
      clearedAutoNotes: 0,
      legacyCustomCategoryIds: [],
      summaryBn: '',
      summaryEn: '',
    };
  }

  const totalMigrated = migratedExpenses + migratedOtherRecords;
  const didMeaningfulMigration =
    totalMigrated > 0 || clearedAutoNotes > 0 || legacyCustomCategoryIds.length > 0;

  return {
    data: candidate,
    didMigrate: didMeaningfulMigration,
    backupJson: didMeaningfulMigration ? backupJson : null,
    migratedCount: migratedExpenses,
    clearedAutoNotes,
    legacyCustomCategoryIds,
    summaryBn: `${toBnDigits(migratedExpenses)}টি খরচ নতুন ক্যাটাগরিতে সাজানো হয়েছে`,
    summaryEn: `Organized ${migratedExpenses} expenses into the new two-level categories`,
  };
}
