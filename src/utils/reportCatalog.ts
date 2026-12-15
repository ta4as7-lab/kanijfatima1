import { Language } from '../types';

export type ReportKind =
  | 'daily'
  | 'monthly'
  | 'family'
  | 'estimated'
  | 'balance'
  | 'debts'
  | 'loans_credit'
  | 'upcoming'
  | 'savings'
  | 'month_end'
  | 'category'
  | 'account'
  | 'real_cost';

export type LegacyOrCurrentReportKind = ReportKind | 'bazar';

export type ReportGroupId = 'expenses_budget' | 'family_bazar' | 'debts_loans' | 'upcoming_savings';

export interface ReportGroupMeta {
  id: ReportGroupId;
  bn: string;
  en: string;
}

export interface ReportCatalogItem {
  id: ReportKind;
  groupId: ReportGroupId;
  bn: string;
  en: string;
  descBn: string;
  descEn: string;
}

export const REPORT_GROUPS: ReportGroupMeta[] = [
  { id: 'expenses_budget', bn: 'খরচ ও বাজেট', en: 'Expenses & Budgets' },
  { id: 'family_bazar', bn: 'পরিবার ও বাজার', en: 'Family & Bazar' },
  { id: 'debts_loans', bn: 'দেনা ও ঋণ', en: 'Debts & Loans' },
  { id: 'upcoming_savings', bn: 'ভবিষ্যৎ ও রিজার্ভ', en: 'Upcoming & Reserve' },
];

export const REPORT_CATALOG: ReportCatalogItem[] = [
  // Group 1: খরচ ও বাজেট
  {
    id: 'daily',
    groupId: 'expenses_budget',
    bn: 'দৈনিক খরচের রিপোর্ট',
    en: 'Daily Expense Report',
    descBn: 'এক দিন বা তারিখ সীমার সব দৈনিক খরচের তালিকা ও খাতভিত্তিক হিসাব।',
    descEn: 'Itemized daily expenses and category split for a day or custom range.',
  },
  {
    id: 'monthly',
    groupId: 'expenses_budget',
    bn: 'মাসিক খরচের রিপোর্ট',
    en: 'Monthly Expense Report',
    descBn: 'এক মাসের আয়-ব্যয়, বাজেট তুলনা, চার্ট ও প্রতিদিনের বিস্তারিত খরচ।',
    descEn: 'Full month income, spending, budget progress, charts, and entries.',
  },
  {
    id: 'estimated',
    groupId: 'expenses_budget',
    bn: 'সম্ভাব্য খরচের রিপোর্ট',
    en: 'Estimated Plan Report',
    descBn: 'মাসিক সম্ভাব্য পরিকল্পনা বনাম আসল খরচ ও ক্যাটাগরি বাজেট সীমা।',
    descEn: 'Planned estimates vs actual spending and category budget limits.',
  },
  {
    id: 'balance',
    groupId: 'expenses_budget',
    bn: 'ব্যালেন্স রিপোর্ট',
    en: 'Balance Report',
    descBn: 'শুরু-শেষ ব্যালেন্স, আয়, ব্যয়, ট্রান্সফার, দৈনিক চার্ট ও প্রবাহ তালিকা।',
    descEn: 'Opening, closing, income, expense, transfers, and daily balance flow.',
  },
  {
    id: 'category',
    groupId: 'expenses_budget',
    bn: 'ক্যাটাগরি রিপোর্ট',
    en: 'Category Report',
    descBn: 'বাছাই করা ক্যাটাগরি ও উপ-ক্যাটাগরির খরচ এবং ৬ মাসের ধারা।',
    descEn: 'Selected categories breakdown by sub-category and 6-month trend.',
  },
  {
    id: 'account',
    groupId: 'expenses_budget',
    bn: 'অ্যাকাউন্ট রিপোর্ট',
    en: 'Account Report',
    descBn: 'বিকাশ, ব্যাংক, নগদ বা রিজার্ভ অ্যাকাউন্টের প্রতিটি লেনদেন ও চলমান ব্যালেন্স।',
    descEn: 'Full ledger with running balance for bKash, Bank, Hand Cash, or Reserve.',
  },
  {
    id: 'month_end',
    groupId: 'expenses_budget',
    bn: 'মাস শেষের সারসংক্ষেপ',
    en: 'Month-End Summary',
    descBn: 'মাসের আয়-ব্যয়, সঞ্চয়, শীর্ষ খাত, আগের মাসের তুলনা ও জের।',
    descEn: 'Complete month wrap-up: savings, top categories & vs previous month.',
  },
  {
    id: 'real_cost',
    groupId: 'expenses_budget',
    bn: 'আমার আসল খরচ',
    en: 'My Real Cost Report',
    descBn: 'বাড়ির বাজেট বাদে নিজের ব্যক্তিগত ও পরিবারে নিজ পকেটের আসল খরচ।',
    descEn: 'True personal outflow excluding household budget Bazar & errands.',
  },
  // Group 2: পরিবার ও বাজার
  {
    id: 'family',
    groupId: 'family_bazar',
    bn: 'ফ্যামিলি এক্সপেন্স',
    en: 'Family Expense',
    descBn: 'বাজারের ট্রিপ ও ফ্যামিলি কাজ একসাথে অথবা শুধু বাজার / শুধু কাজ।',
    descEn: 'Bazar trips & errands combined, or filtered to Bazar or Errands only.',
  },
  // Group 3: দেনা ও ঋণ
  {
    id: 'debts',
    groupId: 'debts_loans',
    bn: 'দেনা-পাওনা রিপোর্ট',
    en: 'Debts Report',
    descBn: 'প্রতিটি মানুষের দেনা-পাওনা, পুরনো বকেয়া ও পরিবারের বাড়তি হিসাব।',
    descEn: 'Per-person net balances, oldest unpaid first, and family extra debts.',
  },
  {
    id: 'loans_credit',
    groupId: 'debts_loans',
    bn: 'ঋণ ও বাকিতে ক্রয়',
    en: 'Loans & Credit Report',
    descBn: 'ধার, দোকানের বাকি, ঋণ ও কিস্তি পরিশোধের তারিখসহ পূর্ণ বিবরণ।',
    descEn: 'Store credit, loan-funded expenses, direct loans & repayment history.',
  },
  // Group 4: ভবিষ্যৎ ও সঞ্চয়
  {
    id: 'upcoming',
    groupId: 'upcoming_savings',
    bn: 'আপকামিং খরচের রিপোর্ট',
    en: 'Upcoming Bills Report',
    descBn: 'ফিক্সড বিল, সম্ভাব্য খরচ, পরিশোধিত আইটেম ও পরবর্তী মাসের তালিকা।',
    descEn: 'Fixed bills & estimated plans grouped by month, paid & coming later.',
  },
  {
    id: 'savings',
    groupId: 'upcoming_savings',
    bn: 'রিজার্ভ ও লক্ষ্য রিপোর্ট',
    en: 'Reserve & Goals Report',
    descBn: 'রিজার্ভ ব্যালেন্স, শুরুর রিজার্ভ, লক্ষ্যভিত্তিক অগ্রগতি ও লেনদেনের ইতিহাস।',
    descEn: 'Reserve balance, opening reserve, goal progress, and movement log.',
  },
];

export function normalizeReportKind(raw?: string | null): {
  kind: ReportKind;
  defaultFamilyScope?: 'all' | 'bazar' | 'errands';
} {
  if (raw === 'bazar') {
    return { kind: 'family', defaultFamilyScope: 'bazar' };
  }
  const found = REPORT_CATALOG.find((item) => item.id === raw);
  if (found) {
    return { kind: found.id };
  }
  return { kind: 'monthly' };
}

export function getReportCatalogItem(kind: ReportKind): ReportCatalogItem {
  return REPORT_CATALOG.find((item) => item.id === kind) || REPORT_CATALOG[0];
}

export function getReportKindTitle(kind: ReportKind, lang: Language): string {
  const item = getReportCatalogItem(kind);
  return lang === 'en' ? item.en : item.bn;
}
