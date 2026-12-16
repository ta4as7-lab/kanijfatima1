import {
  AccountId,
  AppSettings,
  CashAccountId,
  CashOrReserveAccountId,
  CustomCategory,
  EstimatedExpenseItem,
  ExpenseTemplate,
  HisabData,
  MonthlyRecord,
  ReminderSettings,
  SavingsGoal,
  SavingsTransaction,
  UpcomingItem,
} from '../types';
import {
  CASH_ACCOUNTS,
  generateId,
  getCurrentMonthKey,
  getDaysInMonth,
  getNextMonthKey,
  getTodayISO,
} from '../utils/bengali';
import {
  normalizeIncomeSource,
  PRIMARY_BUDGET_CATEGORY_IDS,
  resolveTwoLevelCategory,
} from '../utils/categories';
import {
  buildInitialErrandCategories,
  mergeErrandCategoryDuplicates,
  STARTER_ERRAND_TEMPLATES,
} from '../utils/errandCategories';
import {
  normalizeReportPageUrl,
  REPORT_PAGE_URL,
} from '../config/reportViewer';
import { repairDuplicateData } from '../utils/dataRepair';
import { migrateDataToTwoLevelCategories } from '../utils/categoryMigration';

const STORAGE_KEY = 'hisab_app_data_v1';
const THEME_KEY = 'hisab_theme';
const LANG_KEY = 'hisab_lang';
const CAT_MIGRATION_PAUSED_KEY = 'hisab_category_migration_paused';
const IDB_NAME = 'hisab_indexed_db';
const IDB_STORE = 'state';
const IDB_RECORD_KEY = 'hisab_main';

export function isCategoryMigrationPaused(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(CAT_MIGRATION_PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCategoryMigrationPaused(paused: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (paused) localStorage.setItem(CAT_MIGRATION_PAUSED_KEY, '1');
    else localStorage.removeItem(CAT_MIGRATION_PAUSED_KEY);
  } catch {
    // ignore storage errors
  }
}

export function createEmptyCategoryBudgets(): Record<string, number> {
  const rec: Record<string, number> = {};
  for (const pid of PRIMARY_BUDGET_CATEGORY_IDS) {
    rec[pid] = 0;
  }
  return rec;
}

export function createEmptyMonthRecord(): MonthlyRecord {
  return {
    budget: 0,
    categoryBudgets: createEmptyCategoryBudgets(),
  };
}

export function createDefaultReminderSettings(): ReminderSettings {
  return {
    upcomingEnabled: true,
    debtDueEnabled: true,
    dailyEnabled: false,
    dailyTime: '21:00',
    lowBalanceEnabled: true,
    storeCreditWeeklyEnabled: true,
    errandStaleEnabled: true,
  };
}

export function createEmptyData(): HisabData {
  const currentMonth = getCurrentMonthKey();
  const prefersDark =
    typeof window !== 'undefined' &&
    (localStorage.getItem(THEME_KEY) === 'dark' ||
      (!localStorage.getItem(THEME_KEY) &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches));
  const savedLang =
    typeof window !== 'undefined' && localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'bn';

  const settings: AppSettings = {
    theme: prefersDark ? 'dark' : 'light',
    language: savedLang,
    namePromptDismissed: false,
    seasonalEveningEnabled: true,
    lastUsedAccount: 'cash',
    countExpensesInBudget: false,
    pinEnabled: false,
    pinHash: '',
    onboardingDismissed: false,
    dailyCardExpanded: true,
    lowBalanceTotal: 0,
    lowBalanceByAccount: {},
    reminders: createDefaultReminderSettings(),
    reportPageUrl: REPORT_PAGE_URL,
    autoDeviceBackupEnabled: true,
    autoDeviceBackupKeepCount: 7,
    externalBackupReminderEnabled: true,
    allowPayingFromReserve: false,
    debtClearReminderEnabled: true,
    debtClearReminderBuffer: 0,
  };

  return {
    version: 2,
    lastActiveMonth: currentMonth,
    openingBalances: {
      bkash: 0,
      bank: 0,
      cash: 0,
    },
    openingReserve: 0,
    transfers: [],
    loans: [],
    loanRepayments: [],
    months: {
      [currentMonth]: createEmptyMonthRecord(),
    },
    incomes: [],
    expenses: [],
    upcoming: [],
    estimatedExpenses: [],
    recurringTemplates: [],
    friends: [],
    debtTransactions: [],
    customCategories: [],
    customParentCategories: [],
    categoryOverrides: {},
    hiddenCategoryIds: [],
    categoryOrder: {},
    categoryMigrationInfo: {
      doneAt: Date.now(),
      migratedExpenses: 0,
      migratedOtherRecords: 0,
      clearedAutoNotes: 0,
      legacyCustomCategoryIds: [],
    },
    expenseTemplates: [],
    savingsGoals: [],
    savingsTransactions: [],
    bazarList: [],
    bazarBudget: {
      tripBudget: 0,
      note: '',
      account: 'cash',
      sourceType: 'home_budget',
      fromWhom: 'বাড়ি',
      categoryBudgets: {},
    },
    bazarPurchaseLog: [],
    bazarHistory: [],
    bazarTemplates: [],
    bazarMonthlyBudgets: {},
    errandBudget: {
      tripBudget: 0,
      note: '',
      account: 'cash',
      sourceType: 'home_budget',
      fromWhom: 'বাড়ি',
      categoryBudgets: {},
    },
    errandMonthlyBudgets: {},
    bazarItemMeta: {},
    bazarCustomNodes: {
      customL1: [],
      customL2: [],
      customL3: [],
      renamedNodes: {},
      hiddenNodeIds: [],
    },
    errands: [],
    errandCategories: buildInitialErrandCategories([]),
    errandTemplates: [...STARTER_ERRAND_TEMPLATES],
    trash: [],
    closedMonths: {},
    settings,
  };
}

export function createSampleData(existingSettings?: AppSettings): HisabData {
  const today = getTodayISO();
  const currentMonth = getCurrentMonthKey();
  const nextMonth = getNextMonthKey(currentMonth);
  const year = currentMonth.slice(0, 4);
  const mon = currentMonth.slice(5, 7);
  const dayNum = Math.max(1, Number(today.slice(8, 10)));
  const dateAtDay = (d: number) =>
    `${year}-${mon}-${String(Math.min(dayNum, Math.max(1, d))).padStart(2, '0')}`;
  const futureDay = (d: number) => {
    const maxD = getDaysInMonth(currentMonth);
    return `${year}-${mon}-${String(Math.min(maxD, Math.max(dayNum, d))).padStart(2, '0')}`;
  };

  const base = createEmptyData();
  base.settings = existingSettings
    ? { ...existingSettings, onboardingDismissed: true }
    : { ...base.settings, onboardingDismissed: true };

  const isEn = base.settings.language === 'en';

  base.openingBalances = {
    bkash: 4500,
    bank: 12000,
    cash: 2500,
  };

  base.transfers = [
    {
      id: generateId(),
      fromAccount: 'bkash',
      toAccount: 'cash',
      amount: 1000,
      date: dateAtDay(Math.max(1, dayNum - 1)),
      note: isEn ? 'Cash out for daily expenses' : 'দৈনিক খরচের জন্য ক্যাশ আউট',
      createdAt: Date.now() - 86400000,
    },
  ];

  base.months[currentMonth] = {
    budget: 18000,
    categoryBudgets: {
      ...createEmptyCategoryBudgets(),
      food: 6000,
      transport: 2500,
      bills: 4500,
      personal: 3000,
      others: 2000,
    },
  };

  base.incomes = [
    {
      id: generateId(),
      amount: 3500,
      account: 'bkash',
      date: dateAtDay(1),
      source: 'tuition',
      note: isEn ? 'Month tuition' : 'মাসের টিউশনি',
      monthKey: currentMonth,
      createdAt: Date.now() - 86400000 * 3,
    },
  ];

  base.expenses = [
    {
      id: generateId(),
      amount: 180,
      category: 'food',
      subCategory: 'general',
      account: 'cash',
      date: today,
      note: isEn ? 'Lunch' : 'দুপুরের খাবার',
      createdAt: Date.now() - 3600000 * 4,
    },
    {
      id: generateId(),
      amount: 40,
      category: 'transport',
      subCategory: 'bus',
      account: 'cash',
      date: today,
      note: '',
      createdAt: Date.now() - 3600000 * 2,
    },
    {
      id: generateId(),
      amount: 420,
      category: 'food',
      subCategory: 'groceries',
      account: 'bkash',
      date: dateAtDay(Math.max(1, dayNum - 1)),
      note: isEn ? 'Weekly groceries' : 'সাপ্তাহিক খুচরা বাজার',
      createdAt: Date.now() - 86400000,
    },
    {
      id: generateId(),
      amount: 1200,
      category: 'education',
      subCategory: 'books',
      account: 'bank',
      date: dateAtDay(Math.max(1, dayNum - 2)),
      note: isEn ? 'Course books & stationery' : 'কোর্সের বই ও খাতা',
      createdAt: Date.now() - 86400000 * 2,
    },
  ];

  base.expenseTemplates = [
    {
      id: generateId(),
      name: isEn ? 'Bus Fare' : 'বাস ভাড়া',
      amount: 20,
      category: 'transport',
      subCategory: 'bus',
      account: 'cash',
      createdAt: Date.now() - 86400000,
    },
    {
      id: generateId(),
      name: isEn ? 'Tea' : 'চা',
      amount: 10,
      category: 'food',
      subCategory: 'tea_coffee',
      account: 'cash',
      createdAt: Date.now() - 86400000,
    },
  ];

  const phoneGoalId = generateId();
  base.savingsGoals = [
    {
      id: phoneGoalId,
      name: isEn ? 'New Phone' : 'নতুন ফোন',
      targetAmount: 15000,
      targetDate: futureDay(Math.min(getDaysInMonth(currentMonth), dayNum + 180)),
      createdAt: Date.now() - 86400000 * 4,
    },
  ];
  base.savingsTransactions = [
    {
      id: generateId(),
      goalId: phoneGoalId,
      type: 'deposit',
      amount: 2000,
      account: 'bank',
      date: dateAtDay(1),
      note: isEn ? 'Monthly savings' : 'মাসিক সঞ্চয়',
      createdAt: Date.now() - 86400000 * 3,
    },
  ];

  const rentTemplateId = generateId();
  const netTemplateId = generateId();

  base.recurringTemplates = [
    {
      id: rentTemplateId,
      name: isEn ? 'Mess / Rent' : 'মেস বিল',
      amount: 5500,
      dayOfMonth: 5,
      category: 'stay',
      subCategory: 'mess_bill',
    },
    {
      id: netTemplateId,
      name: isEn ? 'Internet & Talktime' : 'ইন্টারনেট ও টকটাইম',
      amount: 1100,
      dayOfMonth: 10,
      category: 'bills',
      subCategory: 'internet_talktime',
    },
  ];

  base.upcoming = [
    {
      id: generateId(),
      name: isEn ? 'Mess / Rent' : 'মেস বিল',
      amount: 5500,
      expectedDate: futureDay(5),
      category: 'stay',
      subCategory: 'mess_bill',
      isMonthlyRecurring: true,
      monthKey: currentMonth,
      completed: false,
      createdAt: Date.now() - 86400000,
    },
    {
      id: generateId(),
      name: isEn ? 'Internet & Talktime' : 'ইন্টারনেট ও টকটাইম',
      amount: 1100,
      expectedDate: futureDay(10),
      category: 'bills',
      subCategory: 'internet_talktime',
      isMonthlyRecurring: true,
      monthKey: currentMonth,
      completed: false,
      createdAt: Date.now() - 86400000,
    },
    {
      id: generateId(),
      name: isEn ? 'Exam Form Fee' : 'পরীক্ষার ফর্ম ফিলাপ',
      amount: 1200,
      expectedDate: `${nextMonth}-05`,
      category: 'education',
      subCategory: 'exam_fee',
      note: '',
      isMonthlyRecurring: false,
      monthKey: nextMonth,
      completed: false,
      createdAt: Date.now() - 86400000,
    },
  ];

  const estGroceriesExpId = base.expenses[2]?.id;
  const estBooksExpId = base.expenses[3]?.id;
  if (base.expenses[2]) base.expenses[2].linkedEstimatedId = 'est-sample-1';
  if (base.expenses[3]) base.expenses[3].linkedEstimatedId = 'est-sample-2';

  base.estimatedExpenses = [
    {
      id: 'est-sample-1',
      name: isEn ? 'Weekly groceries' : 'সাপ্তাহিক বাজার',
      category: 'food',
      subCategory: 'groceries',
      estimatedAmount: 500,
      note: isEn ? 'Monthly ration' : 'মাসের নিত্যপণ্য',
      monthKey: currentMonth,
      completed: true,
      actualAmount: 420,
      paidAccount: 'bkash',
      paidDate: dateAtDay(Math.max(1, dayNum - 1)),
      linkedExpenseId: estGroceriesExpId,
      createdAt: Date.now() - 86400000 * 3,
    },
    {
      id: 'est-sample-2',
      name: isEn ? 'Course books & stationery' : 'কোর্সের বই ও খাতা',
      category: 'education',
      subCategory: 'books',
      estimatedAmount: 1000,
      note: '',
      monthKey: currentMonth,
      completed: true,
      actualAmount: 1200,
      paidAccount: 'bank',
      paidDate: dateAtDay(Math.max(1, dayNum - 2)),
      linkedExpenseId: estBooksExpId,
      createdAt: Date.now() - 86400000 * 3,
    },
    {
      id: generateId(),
      name: isEn ? 'Electricity & Gas' : 'বিদ্যুৎ ও গ্যাস বিল',
      category: 'bills',
      subCategory: 'general',
      estimatedAmount: 1800,
      note: '',
      monthKey: currentMonth,
      completed: false,
      createdAt: Date.now() - 86400000 * 2,
    },
    {
      id: generateId(),
      name: isEn ? 'Monthly commute' : 'যাতায়াত খরচ',
      category: 'transport',
      subCategory: 'general',
      estimatedAmount: 1500,
      note: '',
      monthKey: currentMonth,
      completed: false,
      createdAt: Date.now() - 86400000 * 2,
    },
    {
      id: generateId(),
      name: isEn ? 'Next month groceries' : 'আগামী মাসের বাজার',
      category: 'food',
      subCategory: 'groceries',
      estimatedAmount: 5000,
      note: '',
      monthKey: nextMonth,
      completed: false,
      createdAt: Date.now() - 86400000,
    },
  ];

  const friend1 = generateId();
  const friend2 = generateId();
  const friend1Name = isEn ? 'Rafi' : 'রাফি';
  const friend2Name = isEn ? 'Sakib' : 'সাকিব';

  base.friends = [
    { id: friend1, name: friend1Name, createdAt: Date.now() - 86400000 * 10 },
    { id: friend2, name: friend2Name, createdAt: Date.now() - 86400000 * 5 },
  ];

  const fiveDaysAgo = new Date();
  fiveDaysAgo.setDate(fiveDaysAgo.getDate() - 5);
  const fiveDaysIso = `${fiveDaysAgo.getFullYear()}-${String(fiveDaysAgo.getMonth() + 1).padStart(2, '0')}-${String(fiveDaysAgo.getDate()).padStart(2, '0')}`;

  const sampleRepayTxId = generateId();
  const sampleRepayIncomeId = generateId();

  base.incomes.push({
    id: sampleRepayIncomeId,
    amount: 300,
    account: 'bkash',
    date: today,
    note: friend1Name,
    source: 'debt_return',
    monthKey: currentMonth,
    createdAt: Date.now() - 3600000 * 5,
    linkedDebtTxId: sampleRepayTxId,
  });

  base.debtTransactions = [
    {
      id: generateId(),
      friendId: friend1,
      type: 'gave',
      amount: 800,
      account: 'bkash',
      date: fiveDaysIso,
      note: isEn ? 'Dinner bill' : 'রাতের খাবারের বিল',
      createdAt: Date.now() - 86400000 * 5,
    },
    {
      id: sampleRepayTxId,
      friendId: friend1,
      type: 'repayment_received',
      amount: 300,
      account: 'bkash',
      date: today,
      note: '',
      createdAt: Date.now() - 3600000 * 5,
      linkedIncomeId: sampleRepayIncomeId,
    },
    {
      id: generateId(),
      friendId: friend2,
      type: 'took',
      amount: 250,
      account: 'cash',
      date: today,
      note: isEn ? 'Borrowed for books' : 'বই কেনার সময় নিয়েছিলাম',
      createdAt: Date.now() - 3600000 * 3,
    },
    {
      id: generateId(),
      friendId: friend2,
      type: 'took',
      amount: 500,
      account: 'cash',
      date: today,
      note: isEn ? 'Snacks & tea' : 'সন্ধ্যার নাস্তা',
      createdAt: Date.now() - 3600000 * 1,
      isLoanExpense: true,
      expenseCategory: 'food',
      expenseSubCategory: 'breakfast_snacks',
      expensePortion: 350,
      extraCashAmount: 150,
      extraCashAccount: 'cash',
      settlements: [],
    },
  ];

  const sampleLoanId = generateId();
  const sampleLoanDueDate = futureDay(Math.min(getDaysInMonth(currentMonth), dayNum + 4));
  base.loans = [
    {
      id: sampleLoanId,
      lenderName: isEn ? 'Karim Bhai' : 'করিম ভাই',
      amount: 2000,
      date: dateAtDay(Math.max(1, dayNum - 3)),
      dueDate: sampleLoanDueDate,
      note: isEn ? 'Short-term cash loan' : 'জরুরি প্রয়োজনে নেওয়া',
      receivedAccount: 'bkash',
      createdAt: Date.now() - 86400000 * 3,
    },
  ];

  const sampleRepayLoanId = generateId();
  const sampleLoanExpId = generateId();
  base.expenses.push({
    id: sampleLoanExpId,
    amount: 500,
    category: 'system',
    subCategory: 'loan_repayment',
    account: 'cash',
    date: today,
    note: isEn ? 'Karim Bhai' : 'করিম ভাই',
    createdAt: Date.now() - 3600000 * 2,
    linkedLoanId: sampleLoanId,
    linkedLoanRepaymentId: sampleRepayLoanId,
  });
  base.loanRepayments = [
    {
      id: sampleRepayLoanId,
      loanId: sampleLoanId,
      amount: 500,
      fromAccount: 'cash',
      date: today,
      note: isEn ? 'First installment' : 'প্রথম কিস্তি',
      linkedExpenseId: sampleLoanExpId,
      createdAt: Date.now() - 3600000 * 2,
    },
  ];

  return base;
}

export function applyMonthRollover(data: HisabData): HisabData {
  const currentMonth = getCurrentMonthKey();
  if (!data.lastActiveMonth) {
    return { ...data, lastActiveMonth: currentMonth };
  }
  if (data.lastActiveMonth >= currentMonth) {
    if (!data.months[currentMonth]) {
      return {
        ...data,
        months: {
          ...data.months,
          [currentMonth]: createEmptyMonthRecord(),
        },
      };
    }
    return data;
  }

  const updated: HisabData = {
    ...data,
    months: { ...data.months },
    upcoming: [...data.upcoming],
  };

  let cursor = data.lastActiveMonth;
  let guard = 0;
  while (cursor < currentMonth && guard < 24) {
    guard++;
    const nextM = getNextMonthKey(cursor);
    const prevRecord = updated.months[cursor] || createEmptyMonthRecord();

    if (!updated.months[nextM]) {
      if (updated.settings.budgetCarryForward) {
        const prevExpenses = (updated.expenses || [])
          .filter((e) => e.date.startsWith(cursor) && !e.isBazarWriteoff && !e.isErrandWriteoff)
          .reduce((s, e) => s + e.amount, 0);
        const leftover = Math.max(0, (prevRecord.budget || 0) - prevExpenses);
        updated.months[nextM] = {
          budget: (prevRecord.budget || 0) + leftover,
          categoryBudgets: { ...prevRecord.categoryBudgets },
          ...(prevRecord.subCategoryBudgets
            ? { subCategoryBudgets: { ...prevRecord.subCategoryBudgets } }
            : {}),
        };
      } else {
        updated.months[nextM] = {
          budget: 0,
          categoryBudgets: {},
        };
      }
    }

    const existingForNext = updated.upcoming.filter((u) => u.monthKey === nextM);
    const existingNames = new Set(existingForNext.map((u) => u.name.trim().toLowerCase()));
    const maxDay = getDaysInMonth(nextM);

    for (const tpl of updated.recurringTemplates) {
      if (!existingNames.has(tpl.name.trim().toLowerCase())) {
        const day = String(Math.min(maxDay, Math.max(1, tpl.dayOfMonth))).padStart(2, '0');
        const pair = resolveTwoLevelCategory(
          tpl.category,
          tpl.subCategory,
          updated.customCategories,
          updated.customParentCategories
        );
        const item: UpcomingItem = {
          id: generateId(),
          name: tpl.name,
          amount: tpl.amount,
          expectedDate: `${nextM}-${day}`,
          category: pair.category,
          subCategory: pair.subCategory,
          isMonthlyRecurring: true,
          monthKey: nextM,
          completed: false,
          createdAt: Date.now(),
        };
        updated.upcoming.push(item);
        existingNames.add(tpl.name.trim().toLowerCase());
      }
    }

    cursor = nextM;
  }

  updated.lastActiveMonth = currentMonth;
  return updated;
}

function normalizeLoadedData(
  raw: Partial<HisabData>,
  options: { skipCategoryMigration?: boolean } = {}
): HisabData {
  const empty = createEmptyData();
  const months: Record<string, MonthlyRecord> = {};

  if (raw.months && typeof raw.months === 'object') {
    for (const [k, v] of Object.entries(raw.months)) {
      const catBudgets = createEmptyCategoryBudgets();
      if (v && v.categoryBudgets) {
        for (const [rawCat, rawVal] of Object.entries(v.categoryBudgets)) {
          const val = Number(rawVal);
          if (Number.isFinite(val) && val >= 0) {
            const normCat = rawCat.trim();
            catBudgets[normCat] = Math.max(catBudgets[normCat] || 0, val);
          }
        }
      }
      const subBudgets: Record<string, number> = {};
      if (v && v.subCategoryBudgets && typeof v.subCategoryBudgets === 'object') {
        for (const [sk, sv] of Object.entries(v.subCategoryBudgets)) {
          const n = Number(sv);
          if (Number.isFinite(n) && n > 0) subBudgets[sk] = n;
        }
      }
      months[k] = {
        budget:
          v && Number.isFinite(Number(v.budget)) && Number(v.budget) >= 0 ? Number(v.budget) : 0,
        categoryBudgets: catBudgets,
        ...(Object.keys(subBudgets).length > 0 ? { subCategoryBudgets: subBudgets } : {}),
      };
    }
  }

  const currentMonth = getCurrentMonthKey();
  if (!months[currentMonth]) {
    months[currentMonth] = createEmptyMonthRecord();
  }

  const isValidCashAccount = (a: unknown): a is CashAccountId =>
    a === 'bkash' || a === 'bank' || a === 'cash';
  const isValidReserveOrCashAccount = (a: unknown): a is CashOrReserveAccountId =>
    isValidCashAccount(a) || a === 'reserve';
  const isValidExpenseAccount = (a: unknown): a is AccountId | 'reserve' =>
    isValidReserveOrCashAccount(a) || a === 'loan';

  const openingBalances: Record<CashAccountId, number> = {
    bkash: 0,
    bank: 0,
    cash: 0,
  };
  if (raw.openingBalances && typeof raw.openingBalances === 'object') {
    for (const acc of CASH_ACCOUNTS) {
      const val = Number(raw.openingBalances[acc]);
      openingBalances[acc] = Number.isFinite(val) && val >= 0 ? val : 0;
    }
  }
  const rawOpeningReserve = Number(
    raw.openingReserve ??
      (raw.openingBalances as Record<string, unknown> | undefined)?.reserve ??
      (raw.settings as unknown as Record<string, unknown> | undefined)?.openingReserve ??
      0
  );
  const openingReserve =
    Number.isFinite(rawOpeningReserve) && rawOpeningReserve >= 0
      ? Math.round(rawOpeningReserve * 100) / 100
      : 0;

  // Normalize Bazar trip budget
  const rawBB = raw.bazarBudget as (HisabData['bazarBudget'] & { walletSeparated?: boolean }) | undefined;
  const bazarCategoryBudgets: Record<string, number> = {};
  if (rawBB?.categoryBudgets && typeof rawBB.categoryBudgets === 'object') {
    for (const [k, v] of Object.entries(rawBB.categoryBudgets)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) bazarCategoryBudgets[k] = n;
    }
  }
  const bazarBudget: HisabData['bazarBudget'] = {
    tripBudget:
      rawBB && Number.isFinite(Number(rawBB.tripBudget)) && Number(rawBB.tripBudget) >= 0
        ? Number(rawBB.tripBudget)
        : 0,
    note: typeof rawBB?.note === 'string' ? rawBB.note : '',
    account: isValidCashAccount(rawBB?.account) ? rawBB.account : 'cash',
    sourceType:
      rawBB?.sourceType === 'own_money'
        ? 'own_money'
        : 'home_budget',
    fromWhom:
      typeof rawBB?.fromWhom === 'string' && rawBB.fromWhom.trim()
        ? rawBB.fromWhom.trim()
        : 'বাড়ি',
    categoryBudgets: bazarCategoryBudgets,
  };

  const bazarMonthlyBudgets: Record<string, number> = {};
  if (raw.bazarMonthlyBudgets && typeof raw.bazarMonthlyBudgets === 'object') {
    for (const [k, v] of Object.entries(raw.bazarMonthlyBudgets)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) bazarMonthlyBudgets[k] = n;
    }
  }

  const rawEB = raw.errandBudget as (HisabData['errandBudget'] & { walletSeparated?: boolean }) | undefined;
  const errandCategoryBudgets: Record<string, number> = {};
  if (rawEB?.categoryBudgets && typeof rawEB.categoryBudgets === 'object') {
    for (const [k, v] of Object.entries(rawEB.categoryBudgets)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) errandCategoryBudgets[k] = n;
    }
  }
  const errandBudget: HisabData['errandBudget'] = {
    tripBudget:
      rawEB && Number.isFinite(Number(rawEB.tripBudget)) && Number(rawEB.tripBudget) >= 0
        ? Number(rawEB.tripBudget)
        : 0,
    note: typeof rawEB?.note === 'string' ? rawEB.note : '',
    account: isValidCashAccount(rawEB?.account) ? rawEB.account : 'cash',
    sourceType:
      rawEB?.sourceType === 'own_money'
        ? 'own_money'
        : 'home_budget',
    fromWhom:
      typeof rawEB?.fromWhom === 'string' && rawEB.fromWhom.trim()
        ? rawEB.fromWhom.trim()
        : 'বাড়ি',
    categoryBudgets: errandCategoryBudgets,
  };

  const errandMonthlyBudgets: Record<string, number> = {};
  if (raw.errandMonthlyBudgets && typeof raw.errandMonthlyBudgets === 'object') {
    for (const [k, v] of Object.entries(raw.errandMonthlyBudgets)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) errandMonthlyBudgets[k] = n;
    }
  }

  const rawCustom = raw.bazarCustomNodes;
  const bazarCustomNodes: HisabData['bazarCustomNodes'] = {
    customL1: Array.isArray(rawCustom?.customL1) ? rawCustom.customL1 : [],
    customL2: Array.isArray(rawCustom?.customL2) ? rawCustom.customL2 : [],
    customL3: Array.isArray(rawCustom?.customL3) ? rawCustom.customL3 : [],
    renamedNodes:
      rawCustom?.renamedNodes && typeof rawCustom.renamedNodes === 'object'
        ? rawCustom.renamedNodes
        : {},
    hiddenNodeIds: Array.isArray(rawCustom?.hiddenNodeIds) ? rawCustom.hiddenNodeIds : [],
  };

  const customCategories: CustomCategory[] = Array.isArray(raw.customCategories)
    ? raw.customCategories
        .filter((c) => c && (c.nameBn || c.nameEn))
        .map((c) => ({
          ...c,
          nameBn: (c.nameBn || c.nameEn).trim(),
          nameEn: (c.nameEn || c.nameBn).trim(),
          groupId: c.groupId || 'others',
          parentId: typeof c.parentId === 'string' && c.parentId ? c.parentId : undefined,
          color: c.color || '#0F766E',
        }))
    : [];

  const expenseTemplates: ExpenseTemplate[] = Array.isArray(raw.expenseTemplates)
    ? raw.expenseTemplates.map((t) => ({
        ...t,
        category: typeof t.category === 'string' && t.category.trim() ? t.category.trim() : 'others',
        subCategory: typeof t.subCategory === 'string' && t.subCategory.trim() ? t.subCategory.trim() : undefined,
        note: typeof t.note === 'string' ? t.note : undefined,
        account: isValidCashAccount(t.account) ? t.account : 'cash',
      }))
    : [];

  const savingsGoals: SavingsGoal[] = Array.isArray(raw.savingsGoals) ? raw.savingsGoals : [];
  const savingsTransactions: SavingsTransaction[] = Array.isArray(raw.savingsTransactions)
    ? raw.savingsTransactions.map((s) => ({
        ...s,
        goalId: typeof s.goalId === 'string' && s.goalId.trim() ? s.goalId.trim() : undefined,
        account: isValidCashAccount(s.account) ? s.account : 'cash',
      }))
    : [];

  const defaultReminders = createDefaultReminderSettings();
  const rawRem = raw.settings?.reminders;
  const reminders: ReminderSettings = {
    upcomingEnabled:
      typeof rawRem?.upcomingEnabled === 'boolean'
        ? rawRem.upcomingEnabled
        : defaultReminders.upcomingEnabled,
    debtDueEnabled:
      typeof rawRem?.debtDueEnabled === 'boolean'
        ? rawRem.debtDueEnabled
        : defaultReminders.debtDueEnabled,
    dailyEnabled:
      typeof rawRem?.dailyEnabled === 'boolean'
        ? rawRem.dailyEnabled
        : defaultReminders.dailyEnabled,
    dailyTime:
      typeof rawRem?.dailyTime === 'string' && /^\d{2}:\d{2}$/.test(rawRem.dailyTime)
        ? rawRem.dailyTime
        : defaultReminders.dailyTime,
    lowBalanceEnabled:
      typeof rawRem?.lowBalanceEnabled === 'boolean'
        ? rawRem.lowBalanceEnabled
        : defaultReminders.lowBalanceEnabled,
    storeCreditWeeklyEnabled:
      typeof rawRem?.storeCreditWeeklyEnabled === 'boolean'
        ? rawRem.storeCreditWeeklyEnabled
        : defaultReminders.storeCreditWeeklyEnabled,
    errandStaleEnabled:
      typeof rawRem?.errandStaleEnabled === 'boolean'
        ? rawRem.errandStaleEnabled
        : defaultReminders.errandStaleEnabled,
  };

  const lowBalanceByAccount: Partial<Record<CashAccountId, number>> = {};
  if (raw.settings?.lowBalanceByAccount && typeof raw.settings.lowBalanceByAccount === 'object') {
    for (const acc of CASH_ACCOUNTS) {
      const v = Number(raw.settings.lowBalanceByAccount[acc]);
      if (Number.isFinite(v) && v > 0) lowBalanceByAccount[acc] = v;
    }
  }

  const normalized: HisabData = {
    version: 2,
    lastActiveMonth: typeof raw.lastActiveMonth === 'string' ? raw.lastActiveMonth : currentMonth,
    openingBalances,
    openingReserve,
    transfers: Array.isArray(raw.transfers) ? raw.transfers : [],
    loans: Array.isArray(raw.loans) ? raw.loans : [],
    loanRepayments: Array.isArray(raw.loanRepayments)
      ? raw.loanRepayments.map((r) => {
          const amt = Math.max(0, Math.round((Number(r.amount) || 0) * 100) / 100);
          const disc =
            typeof r.discountAmount === 'number' &&
            Number.isFinite(r.discountAmount) &&
            r.discountAmount > 0
              ? Math.round(r.discountAmount * 100) / 100
              : undefined;
          const dNote =
            typeof r.discountNote === 'string' && r.discountNote.trim()
              ? r.discountNote.trim()
              : undefined;
          return {
            ...r,
            amount: amt,
            ...(disc !== undefined ? { discountAmount: disc } : {}),
            ...(disc !== undefined && dNote ? { discountNote: dNote } : {}),
            fromAccount: isValidReserveOrCashAccount(r.fromAccount) ? r.fromAccount : 'cash',
          };
        })
      : [],
    months,
    incomes: Array.isArray(raw.incomes)
      ? raw.incomes.map((i) => ({
          ...i,
          account: isValidCashAccount(i.account) ? i.account : 'cash',
          source: normalizeIncomeSource(i.source),
          ...(typeof i.updatedAt === 'number' && Number.isFinite(i.updatedAt)
            ? { updatedAt: i.updatedAt }
            : {}),
        }))
      : [],
    expenses: Array.isArray(raw.expenses)
      ? raw.expenses.map((e) => ({
          ...e,
          category: typeof e.category === 'string' && e.category.trim() ? e.category.trim() : 'others',
          subCategory:
            typeof e.subCategory === 'string' && e.subCategory.trim() ? e.subCategory.trim() : undefined,
          account: isValidExpenseAccount(e.account) ? e.account : 'cash',
          paymentSplit:
            Array.isArray(e.paymentSplit) && e.paymentSplit.length > 0
              ? e.paymentSplit
                  .filter(
                    (p) =>
                      p &&
                      (p.source === 'bkash' ||
                        p.source === 'bank' ||
                        p.source === 'cash' ||
                        p.source === 'reserve' ||
                        p.source === 'loan' ||
                        p.source === 'credit') &&
                      Number.isFinite(Number(p.amount))
                  )
                  .map((p) => ({
                    source: p.source,
                    amount: Math.max(0, Math.round(Number(p.amount) * 100) / 100),
                    ...(p.debtTxId ? { debtTxId: String(p.debtTxId) } : {}),
                    ...(p.partyId ? { partyId: String(p.partyId) } : {}),
                    ...(p.partyName ? { partyName: String(p.partyName) } : {}),
                    ...(p.dueDate ? { dueDate: String(p.dueDate) } : {}),
                  }))
              : undefined,
        }))
      : [],
    upcoming: Array.isArray(raw.upcoming)
      ? raw.upcoming.map((u) => {
          const completed = Boolean(u.completed);
          const linkedExpenseIds =
            completed && Array.isArray(u.linkedExpenseIds)
              ? u.linkedExpenseIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
              : undefined;
          const linkedDebtTxIds =
            completed && Array.isArray(u.linkedDebtTxIds)
              ? u.linkedDebtTxIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
              : undefined;
          return {
            ...u,
            note: typeof u.note === 'string' ? u.note : '',
            category: typeof u.category === 'string' && u.category.trim() ? u.category.trim() : 'others',
            subCategory:
              typeof u.subCategory === 'string' && u.subCategory.trim() ? u.subCategory.trim() : undefined,
            paidAccount: u.paidAccount && isValidExpenseAccount(u.paidAccount) ? u.paidAccount : undefined,
            linkedExpenseIds:
              linkedExpenseIds && linkedExpenseIds.length > 0 ? linkedExpenseIds : undefined,
            linkedDebtTxIds:
              linkedDebtTxIds && linkedDebtTxIds.length > 0 ? linkedDebtTxIds : undefined,
            completionMode: !completed
              ? undefined
              : u.completionMode === 'linked' ||
                  (linkedExpenseIds && linkedExpenseIds.length > 1) ||
                  (linkedDebtTxIds && linkedDebtTxIds.length > 0)
                ? 'linked'
                : u.completionMode === 'created'
                  ? 'created'
                  : undefined,
          };
        })
      : [],
    estimatedExpenses: Array.isArray(raw.estimatedExpenses)
      ? (raw.estimatedExpenses as EstimatedExpenseItem[]).map((item) => {
          const completed = Boolean(item.completed);
          const linkedEstimatedIds =
            completed && Array.isArray(item.linkedEstimatedIds)
              ? item.linkedEstimatedIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
              : undefined;
          const linkedDebtTxIds =
            completed && Array.isArray(item.linkedDebtTxIds)
              ? item.linkedDebtTxIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
              : undefined;
          return {
            ...item,
            name: typeof item.name === 'string' ? item.name : '',
            note: typeof item.note === 'string' ? item.note : '',
            category:
              typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'others',
            subCategory:
              typeof item.subCategory === 'string' && item.subCategory.trim()
                ? item.subCategory.trim()
                : undefined,
            estimatedAmount: Number.isFinite(Number(item.estimatedAmount))
              ? Math.max(0, Number(item.estimatedAmount))
              : 0,
            monthKey: typeof item.monthKey === 'string' && item.monthKey ? item.monthKey : currentMonth,
            completed,
            actualAmount:
              completed && Number.isFinite(Number(item.actualAmount))
                ? Math.max(0, Number(item.actualAmount))
                : undefined,
            paidAccount:
              completed && isValidReserveOrCashAccount(item.paidAccount) ? item.paidAccount : undefined,
            linkedExpenseId:
              completed && typeof item.linkedExpenseId === 'string' && item.linkedExpenseId
                ? item.linkedExpenseId
                : undefined,
            linkedEstimatedIds:
              linkedEstimatedIds && linkedEstimatedIds.length > 0 ? linkedEstimatedIds : undefined,
            linkedDebtTxIds:
              linkedDebtTxIds && linkedDebtTxIds.length > 0 ? linkedDebtTxIds : undefined,
            linkedFromExisting: completed && item.linkedFromExisting ? true : undefined,
            completionMode: !completed
              ? undefined
              : item.completionMode === 'linked' ||
                  item.linkedFromExisting ||
                  (linkedEstimatedIds && linkedEstimatedIds.length > 1) ||
                  (linkedDebtTxIds && linkedDebtTxIds.length > 0)
                ? 'linked'
                : item.completionMode === 'created'
                  ? 'created'
                  : undefined,
          };
        })
      : [],
    recurringTemplates: Array.isArray(raw.recurringTemplates)
      ? raw.recurringTemplates.map((r) => ({
          ...r,
          category: typeof r.category === 'string' && r.category.trim() ? r.category.trim() : 'others',
          subCategory:
            typeof r.subCategory === 'string' && r.subCategory.trim() ? r.subCategory.trim() : undefined,
        }))
      : [],
    friends: Array.isArray(raw.friends) ? raw.friends : [],
    debtTransactions: Array.isArray(raw.debtTransactions)
      ? raw.debtTransactions.map((t) => {
          const isSplitDebt = Boolean(t.isSplitExpenseDebt);
          const expPortion = isSplitDebt
            ? 0
            : t.isLoanExpense && typeof t.expensePortion === 'number' && Number.isFinite(t.expensePortion)
              ? Math.max(0, Math.min(t.amount, t.expensePortion))
              : t.isLoanExpense
                ? t.amount
                : undefined;
          const extraCash = isSplitDebt
            ? 0
            : t.isLoanExpense && typeof expPortion === 'number'
              ? Math.max(0, Math.round((t.amount - expPortion) * 100) / 100)
              : undefined;
          const txDisc =
            t.type === 'repayment_paid' &&
            typeof t.discountAmount === 'number' &&
            Number.isFinite(t.discountAmount) &&
            t.discountAmount > 0
              ? Math.round(t.discountAmount * 100) / 100
              : undefined;
          const txDiscNote =
            txDisc !== undefined && typeof t.discountNote === 'string' && t.discountNote.trim()
              ? t.discountNote.trim()
              : undefined;
          return {
            ...t,
            amount: Math.max(0, Math.round((Number(t.amount) || 0) * 100) / 100),
            ...(txDisc !== undefined ? { discountAmount: txDisc } : {}),
            ...(txDiscNote ? { discountNote: txDiscNote } : {}),
            account: isValidReserveOrCashAccount(t.account) ? t.account : 'cash',
            isSplitExpenseDebt: isSplitDebt || undefined,
            linkedSplitExpenseId:
              isSplitDebt && typeof t.linkedSplitExpenseId === 'string'
                ? t.linkedSplitExpenseId
                : undefined,
            linkedEstimatedId:
              typeof t.linkedEstimatedId === 'string' && t.linkedEstimatedId
                ? t.linkedEstimatedId
                : undefined,
            linkedUpcomingId:
              typeof t.linkedUpcomingId === 'string' && t.linkedUpcomingId
                ? t.linkedUpcomingId
                : undefined,
            splitGroupId:
              typeof t.splitGroupId === 'string' && t.splitGroupId
                ? t.splitGroupId
                : undefined,
            expenseCategory: t.expenseCategory ? t.expenseCategory.trim() : undefined,
            expenseSubCategory:
              typeof t.expenseSubCategory === 'string' && t.expenseSubCategory.trim()
                ? t.expenseSubCategory.trim()
                : undefined,
            expensePortion: expPortion,
            extraCashAmount: extraCash,
            extraCashAccount:
              !isSplitDebt && extraCash && extraCash > 0
                ? isValidCashAccount(t.extraCashAccount)
                  ? t.extraCashAccount
                  : 'cash'
                : undefined,
            settlements: Array.isArray(t.settlements)
              ? t.settlements.map((s) => {
                  const amt = Math.max(0, Number(s.amount) || 0);
                  const disc =
                    typeof s.discountAmount === 'number' &&
                    Number.isFinite(s.discountAmount) &&
                    s.discountAmount > 0
                      ? Math.round(s.discountAmount * 100) / 100
                      : undefined;
                  const sDiscNote =
                    disc !== undefined &&
                    typeof s.discountNote === 'string' &&
                    s.discountNote.trim()
                      ? s.discountNote.trim()
                      : undefined;
                  return {
                    ...s,
                    amount: amt,
                    ...(disc !== undefined ? { discountAmount: disc } : {}),
                    ...(sDiscNote ? { discountNote: sDiscNote } : {}),
                    account: isValidReserveOrCashAccount(s.account) ? s.account : 'cash',
                    expensePortionPaid: isSplitDebt
                      ? 0
                      : typeof s.expensePortionPaid === 'number'
                        ? s.expensePortionPaid
                        : s.linkedExpenseId
                          ? amt
                          : 0,
                    extraCashPortionPaid: isSplitDebt
                      ? amt
                      : typeof s.extraCashPortionPaid === 'number'
                        ? s.extraCashPortionPaid
                        : s.linkedExpenseId
                          ? 0
                          : amt,
                  };
                })
              : t.isLoanExpense
                ? []
                : undefined,
          };
        })
      : [],
    customCategories,
    customParentCategories: Array.isArray(raw.customParentCategories)
      ? raw.customParentCategories.filter((p) => p && p.id && (p.nameBn || p.nameEn))
      : [],
    categoryOverrides:
      raw.categoryOverrides && typeof raw.categoryOverrides === 'object'
        ? raw.categoryOverrides
        : {},
    hiddenCategoryIds: Array.isArray(raw.hiddenCategoryIds) ? raw.hiddenCategoryIds : [],
    categoryOrder:
      raw.categoryOrder && typeof raw.categoryOrder === 'object' ? raw.categoryOrder : {},
    categoryMigrationInfo: raw.categoryMigrationInfo,
    expenseTemplates,
    savingsGoals,
    savingsTransactions,
    bazarList: Array.isArray(raw.bazarList) ? raw.bazarList : [],
    bazarBudget,
    bazarPurchaseLog: Array.isArray(raw.bazarPurchaseLog) ? raw.bazarPurchaseLog : [],
    bazarHistory: Array.isArray(raw.bazarHistory) ? raw.bazarHistory : [],
    bazarTemplates: Array.isArray(raw.bazarTemplates) ? raw.bazarTemplates : [],
    bazarMonthlyBudgets,
    errandBudget,
    errandMonthlyBudgets,
    bazarItemMeta:
      raw.bazarItemMeta && typeof raw.bazarItemMeta === 'object' ? raw.bazarItemMeta : {},
    bazarCustomNodes,
    errands: Array.isArray(raw.errands) ? raw.errands : [],
    errandCategories:
      Array.isArray(raw.errandCategories) && raw.errandCategories.length > 0
        ? raw.errandCategories
        : buildInitialErrandCategories(customCategories),
    errandTemplates:
      Array.isArray(raw.errandTemplates) && raw.errandTemplates.length > 0
        ? raw.errandTemplates
        : [...STARTER_ERRAND_TEMPLATES],
    errandCategoryMigrationInfo: raw.errandCategoryMigrationInfo,
    closedMonths:
      raw.closedMonths && typeof raw.closedMonths === 'object' ? raw.closedMonths : {},
    trash: Array.isArray(raw.trash)
      ? raw.trash
          .filter(
            (entry) =>
              entry &&
              typeof entry.id === 'string' &&
              typeof entry.expiresAt === 'number' &&
              entry.expiresAt > Date.now()
          )
          .map((entry) => ({
            ...entry,
            friends: Array.isArray(entry.friends) ? entry.friends : [],
            debtTransactions: Array.isArray(entry.debtTransactions)
              ? entry.debtTransactions
              : [],
            expenses: Array.isArray(entry.expenses) ? entry.expenses : [],
            incomes: Array.isArray(entry.incomes) ? entry.incomes : [],
          }))
      : [],
    settings: {
      theme:
        raw.settings?.theme === 'dark'
          ? 'dark'
          : raw.settings?.theme === 'light'
            ? 'light'
            : empty.settings.theme,
      language:
        raw.settings?.language === 'en'
          ? 'en'
          : raw.settings?.language === 'bn'
            ? 'bn'
            : empty.settings.language,
      userName: typeof raw.settings?.userName === 'string' ? raw.settings.userName : '',
      namePromptDismissed: Boolean(raw.settings?.namePromptDismissed),
      seasonalEveningEnabled:
        typeof raw.settings?.seasonalEveningEnabled === 'boolean'
          ? raw.settings.seasonalEveningEnabled
          : true,
      hideBalances: Boolean(raw.settings?.hideBalances),
      lastUsedAccount: isValidCashAccount(raw.settings?.lastUsedAccount)
        ? raw.settings.lastUsedAccount
        : 'cash',
      countExpensesInBudget: Boolean(raw.settings?.countExpensesInBudget),
      pinEnabled: Boolean(raw.settings?.pinEnabled),
      pinHash: typeof raw.settings?.pinHash === 'string' ? raw.settings.pinHash : '',
      onboardingDismissed: Boolean(raw.settings?.onboardingDismissed),
      dailyCardExpanded:
        typeof raw.settings?.dailyCardExpanded === 'boolean'
          ? raw.settings.dailyCardExpanded
          : true,
      lowBalanceTotal:
        Number.isFinite(Number(raw.settings?.lowBalanceTotal)) &&
        Number(raw.settings?.lowBalanceTotal) > 0
          ? Number(raw.settings?.lowBalanceTotal)
          : 0,
      lowBalanceByAccount,
      reminders,
      reportPageUrl: normalizeReportPageUrl(raw.settings?.reportPageUrl),
      lastBackupDate:
        typeof raw.settings?.lastBackupDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(raw.settings.lastBackupDate)
          ? raw.settings.lastBackupDate
          : undefined,
      lastExternalBackupDate:
        typeof raw.settings?.lastExternalBackupDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(raw.settings.lastExternalBackupDate)
          ? raw.settings.lastExternalBackupDate
          : undefined,
      autoDeviceBackupEnabled:
        typeof raw.settings?.autoDeviceBackupEnabled === 'boolean'
          ? raw.settings.autoDeviceBackupEnabled
          : true,
      autoDeviceBackupKeepCount:
        raw.settings?.autoDeviceBackupKeepCount === 3 ||
        raw.settings?.autoDeviceBackupKeepCount === 7 ||
        raw.settings?.autoDeviceBackupKeepCount === 14
          ? raw.settings.autoDeviceBackupKeepCount
          : 7,
      externalBackupReminderEnabled:
        typeof raw.settings?.externalBackupReminderEnabled === 'boolean'
          ? raw.settings.externalBackupReminderEnabled
          : true,
      externalBackupReminderDismissedDate:
        typeof raw.settings?.externalBackupReminderDismissedDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(raw.settings.externalBackupReminderDismissedDate)
          ? raw.settings.externalBackupReminderDismissedDate
          : undefined,
      budgetCarryForward: Boolean(raw.settings?.budgetCarryForward),
      allowPayingFromReserve: Boolean(raw.settings?.allowPayingFromReserve),
      debtClearReminderEnabled:
        typeof raw.settings?.debtClearReminderEnabled === 'boolean'
          ? raw.settings.debtClearReminderEnabled
          : true,
      debtClearReminderSnoozedUntil:
        typeof raw.settings?.debtClearReminderSnoozedUntil === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(raw.settings.debtClearReminderSnoozedUntil)
          ? raw.settings.debtClearReminderSnoozedUntil
          : undefined,
      debtClearReminderSnoozeUntilIncomeAfter:
        typeof raw.settings?.debtClearReminderSnoozeUntilIncomeAfter === 'number' &&
        Number.isFinite(raw.settings.debtClearReminderSnoozeUntilIncomeAfter)
          ? raw.settings.debtClearReminderSnoozeUntilIncomeAfter
          : undefined,
      debtClearReminderBuffer:
        Number.isFinite(Number(raw.settings?.debtClearReminderBuffer)) &&
        Number(raw.settings?.debtClearReminderBuffer) > 0
          ? Math.round(Number(raw.settings?.debtClearReminderBuffer))
          : 0,
      debtClearReminderDismissedDate:
        typeof raw.settings?.debtClearReminderDismissedDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(raw.settings.debtClearReminderDismissedDate)
          ? raw.settings.debtClearReminderDismissedDate
          : undefined,
    },
  };

  const repaired = repairDuplicateData(normalized).data;
  const errandDeduped = mergeErrandCategoryDuplicates(repaired, {
    includeSemanticAliases: false,
  });
  if (errandDeduped.mergedCount > 0 && !lastAutoErrandMergeBackupJson) {
    lastAutoErrandMergeBackupJson = JSON.stringify(repaired);
    lastAutoErrandMergeSummary = {
      summaryBn: errandDeduped.summaryBn,
      summaryEn: errandDeduped.summaryEn,
      remappedIds: errandDeduped.remappedIds,
    };
  }

  let postMigrationData = errandDeduped.data;
  if (!options.skipCategoryMigration && !isCategoryMigrationPaused()) {
    const mig = migrateDataToTwoLevelCategories(errandDeduped.data);
    postMigrationData = mig.data;
    if (mig.didMigrate && mig.backupJson && !lastCategoryMigrationBackupJson) {
      lastCategoryMigrationBackupJson = mig.backupJson;
      lastCategoryMigrationSummary = {
        summaryBn: mig.summaryBn,
        summaryEn: mig.summaryEn,
        migratedCount: mig.migratedCount,
        clearedAutoNotes: mig.clearedAutoNotes,
      };
    }
  }

  return applyMonthRollover(postMigrationData);
}

let lastAutoErrandMergeBackupJson: string | null = null;
let lastAutoErrandMergeSummary: {
  summaryBn: string;
  summaryEn: string;
  remappedIds: Record<string, string>;
} | null = null;

export function getInitialAutoErrandMergeInfo(): {
  backupJson: string | null;
  summaryBn: string;
  summaryEn: string;
  remappedIds: Record<string, string>;
} | null {
  if (!lastAutoErrandMergeBackupJson || !lastAutoErrandMergeSummary) return null;
  return {
    backupJson: lastAutoErrandMergeBackupJson,
    ...lastAutoErrandMergeSummary,
  };
}

export function clearInitialAutoErrandMergeInfo(): void {
  lastAutoErrandMergeBackupJson = null;
  lastAutoErrandMergeSummary = null;
}

let lastCategoryMigrationBackupJson: string | null = null;
let lastCategoryMigrationSummary: {
  summaryBn: string;
  summaryEn: string;
  migratedCount: number;
  clearedAutoNotes: number;
} | null = null;

export function getInitialCategoryMigrationInfo(): {
  backupJson: string | null;
  summaryBn: string;
  summaryEn: string;
  migratedCount: number;
  clearedAutoNotes: number;
} | null {
  if (!lastCategoryMigrationBackupJson || !lastCategoryMigrationSummary) return null;
  return {
    backupJson: lastCategoryMigrationBackupJson,
    ...lastCategoryMigrationSummary,
  };
}

export function clearInitialCategoryMigrationInfo(): void {
  lastCategoryMigrationBackupJson = null;
  lastCategoryMigrationSummary = null;
}

export function restoreCategoryMigrationBackupJson(backupJson: string): HisabData | null {
  try {
    const parsed = JSON.parse(backupJson) as Partial<HisabData>;
    setCategoryMigrationPaused(true);
    clearInitialCategoryMigrationInfo();
    return normalizeLoadedData(parsed, { skipCategoryMigration: true });
  } catch {
    return null;
  }
}

function openIDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveToIndexedDB(data: HisabData): Promise<void> {
  const db = await openIDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(data, IDB_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // fallback handled by localStorage
  }
}

export async function loadFromIndexedDB(): Promise<HisabData | null> {
  const db = await openIDB();
  if (!db) return null;
  try {
    return await new Promise<HisabData | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_RECORD_KEY);
      req.onsuccess = () => resolve(req.result ? normalizeLoadedData(req.result) : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export function loadInitialDataSync(): { data: HisabData; isBrandNew: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { data: createEmptyData(), isBrandNew: true };
    }
    const parsed = JSON.parse(raw);
    return { data: normalizeLoadedData(parsed), isBrandNew: false };
  } catch {
    return { data: createEmptyData(), isBrandNew: true };
  }
}

export function persistData(data: HisabData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    localStorage.setItem(THEME_KEY, data.settings.theme);
    localStorage.setItem(LANG_KEY, data.settings.language);
  } catch {
    // ignore quota errors
  }
  void saveToIndexedDB(data);
}

export function validateBackupJson(jsonText: string): HisabData | null {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!('months' in parsed) && !('expenses' in parsed) && !('friends' in parsed)) {
      return null;
    }
    return normalizeLoadedData(parsed as Partial<HisabData>);
  } catch {
    return null;
  }
}
