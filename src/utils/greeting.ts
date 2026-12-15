import { HisabData, Language } from '../types';
import {
  formatCurrency,
  getTodayISO,
} from './bengali';
import { getCreditRemaining } from './creditRecords';

export type GreetingPeriod =
  | 'dawn'
  | 'morning'
  | 'afternoon'
  | 'late_afternoon'
  | 'evening'
  | 'night';

export interface HomeGreetingResult {
  line1: string;
  emoji: string;
  period: GreetingPeriod;
  line2: string;
  tone: 'warning' | 'info' | 'neutral';
}

export interface SeasonalThreshold {
  eveningMinutes: number;
  nightMinutes: number;
}

export const DHAKA_SEASONAL_TABLE: Record<number, SeasonalThreshold> = {
  0: { eveningMinutes: 16 * 60 + 45, nightMinutes: 19 * 60 + 0 },   // Jan
  1: { eveningMinutes: 17 * 60 + 15, nightMinutes: 19 * 60 + 15 },  // Feb
  2: { eveningMinutes: 17 * 60 + 45, nightMinutes: 19 * 60 + 30 },  // Mar
  3: { eveningMinutes: 18 * 60 + 0, nightMinutes: 19 * 60 + 45 },   // Apr
  4: { eveningMinutes: 18 * 60 + 15, nightMinutes: 20 * 60 + 0 },   // May
  5: { eveningMinutes: 18 * 60 + 30, nightMinutes: 20 * 60 + 0 },   // Jun
  6: { eveningMinutes: 18 * 60 + 30, nightMinutes: 20 * 60 + 0 },   // Jul
  7: { eveningMinutes: 18 * 60 + 15, nightMinutes: 19 * 60 + 45 },  // Aug
  8: { eveningMinutes: 17 * 60 + 45, nightMinutes: 19 * 60 + 30 },  // Sep
  9: { eveningMinutes: 17 * 60 + 15, nightMinutes: 19 * 60 + 15 },  // Oct
  10: { eveningMinutes: 16 * 60 + 45, nightMinutes: 19 * 60 + 0 },  // Nov
  11: { eveningMinutes: 16 * 60 + 45, nightMinutes: 19 * 60 + 0 },  // Dec
};

export const FIXED_THRESHOLD: SeasonalThreshold = {
  eveningMinutes: 17 * 60 + 30,
  nightMinutes: 19 * 60 + 30,
};

export function getDhakaThresholds(
  date: Date,
  seasonalEveningEnabled = true
): SeasonalThreshold {
  if (seasonalEveningEnabled === false) return FIXED_THRESHOLD;
  return DHAKA_SEASONAL_TABLE[date.getMonth()] || FIXED_THRESHOLD;
}

export function getGreetingPeriod(
  date: Date,
  seasonalEveningEnabled = true
): { period: GreetingPeriod; emoji: string } {
  const currentMinutes = date.getHours() * 60 + date.getMinutes();
  const threshold = getDhakaThresholds(date, seasonalEveningEnabled);
  const lateAfternoonStart = 15 * 60 + 30; // 15:30

  if (currentMinutes >= 4 * 60 && currentMinutes < 6 * 60) {
    return { period: 'dawn', emoji: '🌅' };
  }
  if (currentMinutes >= 6 * 60 && currentMinutes < 12 * 60) {
    return { period: 'morning', emoji: '☀️' };
  }
  if (
    currentMinutes >= 12 * 60 &&
    currentMinutes < Math.min(lateAfternoonStart, threshold.eveningMinutes)
  ) {
    return { period: 'afternoon', emoji: '🌤️' };
  }
  if (
    currentMinutes >= lateAfternoonStart &&
    currentMinutes < threshold.eveningMinutes
  ) {
    return { period: 'late_afternoon', emoji: '🌇' };
  }
  if (
    currentMinutes >= threshold.eveningMinutes &&
    currentMinutes < threshold.nightMinutes
  ) {
    return { period: 'evening', emoji: '🌆' };
  }
  return { period: 'night', emoji: '🌙' };
}

export const APP_SESSION_GREETING_SEED = Math.floor(Math.random() * 100);

export function formatVariedGreeting(
  period: GreetingPeriod,
  name: string,
  lang: Language,
  variantIndex = APP_SESSION_GREETING_SEED
): string {
  const isEn = lang === 'en';
  const cleanName = name.trim();

  if (period === 'dawn') {
    const bnList = [
      cleanName ? `শুভ ভোর, ${cleanName}` : 'শুভ ভোর',
      cleanName ? `স্নিগ্ধ ভোর, ${cleanName}` : 'স্নিগ্ধ ভোর',
      cleanName ? `শান্ত ভোর, ${cleanName}` : 'শান্ত ভোর',
    ];
    const enList = [
      cleanName ? `Good early morning, ${cleanName}` : 'Good early morning',
      cleanName ? `Early morning, ${cleanName}` : 'Early morning',
      cleanName ? `Fresh dawn, ${cleanName}` : 'Fresh dawn',
    ];
    const list = isEn ? enList : bnList;
    return list[Math.abs(variantIndex) % list.length];
  }

  if (period === 'morning') {
    const bnList = [
      cleanName ? `শুভ সকাল, ${cleanName}` : 'শুভ সকাল',
      cleanName ? `সুপ্রভাত, ${cleanName}` : 'সুপ্রভাত',
      cleanName ? `শুভ সকাল — নতুন দিন, ${cleanName}` : 'শুভ সকাল — নতুন দিন',
    ];
    const enList = [
      cleanName ? `Good morning, ${cleanName}` : 'Good morning',
      cleanName ? `Morning, ${cleanName}` : 'Morning',
      cleanName ? `Bright morning, ${cleanName}` : 'Bright morning',
    ];
    const list = isEn ? enList : bnList;
    return list[Math.abs(variantIndex) % list.length];
  }

  if (period === 'afternoon') {
    const bnList = [
      cleanName ? `শুভ দুপুর, ${cleanName}` : 'শুভ দুপুর',
      cleanName ? `সুন্দর দুপুর, ${cleanName}` : 'সুন্দর দুপুর',
      cleanName ? `শুভ দুপুর — ${cleanName}` : 'শুভ দুপুর',
    ];
    const enList = [
      cleanName ? `Good afternoon, ${cleanName}` : 'Good afternoon',
      cleanName ? `Pleasant afternoon, ${cleanName}` : 'Pleasant afternoon',
      cleanName ? `Midday greetings, ${cleanName}` : 'Good afternoon',
    ];
    const list = isEn ? enList : bnList;
    return list[Math.abs(variantIndex) % list.length];
  }

  if (period === 'late_afternoon') {
    const bnList = [
      cleanName ? `শুভ বিকেল, ${cleanName}` : 'শুভ বিকেল',
      cleanName ? `সুন্দর বিকেল, ${cleanName}` : 'সুন্দর বিকেল',
      cleanName ? `শান্ত বিকেল, ${cleanName}` : 'শান্ত বিকেল',
    ];
    const enList = [
      cleanName ? `Good afternoon, ${cleanName}` : 'Good afternoon',
      cleanName ? `Good late afternoon, ${cleanName}` : 'Good late afternoon',
      cleanName ? `Pleasant afternoon, ${cleanName}` : 'Pleasant afternoon',
    ];
    const list = isEn ? enList : bnList;
    return list[Math.abs(variantIndex) % list.length];
  }

  if (period === 'evening') {
    const bnList = [
      cleanName ? `শুভ সন্ধ্যা, ${cleanName}` : 'শুভ সন্ধ্যা',
      cleanName ? `সুন্দর সন্ধ্যা, ${cleanName}` : 'সুন্দর সন্ধ্যা',
      cleanName ? `শান্ত সন্ধ্যা, ${cleanName}` : 'শান্ত সন্ধ্যা',
    ];
    const enList = [
      cleanName ? `Good evening, ${cleanName}` : 'Good evening',
      cleanName ? `Pleasant evening, ${cleanName}` : 'Pleasant evening',
      cleanName ? `Peaceful evening, ${cleanName}` : 'Peaceful evening',
    ];
    const list = isEn ? enList : bnList;
    return list[Math.abs(variantIndex) % list.length];
  }

  const bnList = [
    cleanName ? `শুভ রাত্রি, ${cleanName}` : 'শুভ রাত্রি',
    cleanName ? `শুভ রাত্রি — আজকের হিসাব, ${cleanName}` : 'শুভ রাত্রি — আজকের হিসাব',
    cleanName ? `শান্ত রাত, ${cleanName}` : 'শান্ত রাত',
  ];
  const enList = [
    cleanName ? `Good night, ${cleanName}` : 'Good night',
    cleanName ? `Good night — wrap up today, ${cleanName}` : "Good night — wrap up today",
    cleanName ? `Peaceful night, ${cleanName}` : 'Peaceful night',
  ];
  const list = isEn ? enList : bnList;
  return list[Math.abs(variantIndex) % list.length];
}

export function getTimeGreetingWindow(
  date: Date,
  lang: Language,
  seasonalEveningEnabled = true,
  variantIndex = APP_SESSION_GREETING_SEED,
  name = ''
): { greeting: string; emoji: string; period: GreetingPeriod } {
  const { period, emoji } = getGreetingPeriod(date, seasonalEveningEnabled);
  const greeting = formatVariedGreeting(period, name, lang, variantIndex);
  return { greeting, emoji, period };
}

export function buildHomeGreeting(
  data: HisabData,
  lang: Language,
  hideBalances = false,
  now = new Date(),
  variantIndex = APP_SESSION_GREETING_SEED
): HomeGreetingResult {
  const seasonalEnabled = data.settings.seasonalEveningEnabled !== false;
  const name = data.settings.userName?.trim() || '';
  const { period, emoji } = getGreetingPeriod(now, seasonalEnabled);
  const line1 = formatVariedGreeting(period, name, lang, variantIndex);

  const todayISO = getTodayISO();
  const overdueUpcomingCount = (data.upcoming || []).filter(
    (u) => !u.completed && u.expectedDate < todayISO
  ).length;
  const overdueCreditCount = (data.debtTransactions || []).filter(
    (t) =>
      t.isLoanExpense &&
      !t.settledDate &&
      !t.cancelledDate &&
      getCreditRemaining(t) > 0 &&
      t.dueDate &&
      t.dueDate < todayISO
  ).length;
  const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
  const staleErrandCount = (data.errands || []).filter(
    (e) =>
      e.status === 'active' &&
      now.getTime() - new Date(e.date + 'T00:00:00').getTime() >= threeDaysMs
  ).length;

  const totalOverdue = overdueUpcomingCount + overdueCreditCount + staleErrandCount;
  if (totalOverdue > 0) {
    return {
      line1,
      emoji,
      period,
      tone: 'warning',
      line2:
        lang === 'en'
          ? `${totalOverdue} overdue item${totalOverdue > 1 ? 's' : ''} need attention`
          : `${totalOverdue}টি বকেয়া বা চলমান কাজ মনোযোগ দাবি করছে`,
    };
  }

  const hasOpening =
    Object.values(data.openingBalances || {}).some((v) => v > 0) ||
    (data.openingReserve || 0) > 0;
  const hasAnyBudget = Object.values(data.months || {}).some((m) => (m?.budget || 0) > 0);
  const hasAnyData =
    (data.expenses || []).length > 0 ||
    (data.incomes || []).length > 0 ||
    (data.transfers || []).length > 0 ||
    (data.savingsTransactions || []).length > 0 ||
    (data.loans || []).length > 0 ||
    (data.debtTransactions || []).length > 0 ||
    (data.upcoming || []).length > 0 ||
    (data.estimatedExpenses || []).length > 0 ||
    (data.errands || []).length > 0 ||
    (data.bazarHistory || []).length > 0 ||
    (data.bazarList || []).length > 0 ||
    hasOpening ||
    hasAnyBudget;

  if (!hasAnyData) {
    return {
      line1,
      emoji,
      period,
      tone: 'neutral',
      line2:
        lang === 'en'
          ? 'No entries yet — tap + to add your first expense'
          : 'এখনো কোনো হিসাব নেই — + চাপে শুরু করুন',
    };
  }

  if (hideBalances) {
    return {
      line1,
      emoji,
      period,
      tone: 'neutral',
      line2:
        lang === 'en'
          ? "Amounts hidden • Ready to log today's expenses"
          : 'পরিমাণ লুকানো আছে • আজকের হিসাব রাখতে প্রস্তুত',
    };
  }

  const todaySpent = (data.expenses || [])
    .filter((e) => e.date === todayISO && !e.isBazarWriteoff && !e.isErrandWriteoff)
    .reduce((sum, e) => sum + e.amount, 0);

  if (todaySpent > 0) {
    return {
      line1,
      emoji,
      period,
      tone: 'info',
      line2:
        lang === 'en'
          ? `Spent today: ${formatCurrency(todaySpent, lang)}`
          : `আজকের খরচ: ${formatCurrency(todaySpent, lang)}`,
    };
  }

  return {
    line1,
    emoji,
    period,
    tone: 'neutral',
    line2:
      lang === 'en'
        ? 'Nothing spent yet today'
        : 'আজ এখনো কোনো খরচ হয়নি',
  };
}

function getDebtReminderTimePhrase(period: GreetingPeriod, lang: Language): string {
  if (lang === 'en') {
    switch (period) {
      case 'dawn':
        return 'this early morning';
      case 'morning':
        return 'this morning';
      case 'afternoon':
        return 'this afternoon';
      case 'late_afternoon':
        return 'this late afternoon';
      case 'evening':
        return 'this evening';
      case 'night':
        return 'tonight';
    }
  }
  switch (period) {
    case 'dawn':
      return 'এই ভোরে';
    case 'morning':
      return 'আজ সকালে';
    case 'afternoon':
      return 'আজ দুপুরে';
    case 'late_afternoon':
      return 'আজ বিকেলে';
    case 'evening':
      return 'আজ সন্ধ্যায়';
    case 'night':
      return 'আজ রাতে';
  }
}

export function buildDebtClearReminderCopy(params: {
  period: GreetingPeriod;
  name?: string;
  totalOwed: number;
  availableBalance: number;
  lang: Language;
  hideBalances: boolean;
  variantIndex?: number;
}): string {
  const {
    period,
    name = '',
    totalOwed,
    availableBalance,
    lang,
    hideBalances,
    variantIndex = APP_SESSION_GREETING_SEED,
  } = params;
  const cleanName = name.trim();
  const timePhrase = getDebtReminderTimePhrase(period, lang);
  const idx = Math.abs(variantIndex) % 4;

  if (hideBalances) {
    if (lang === 'en') {
      const variants = [
        `${cleanName ? `${cleanName}, y` : 'Y'}ou have enough balance ${timePhrase} to clear your debts whenever you're ready.`,
        `Good news ${timePhrase}${cleanName ? `, ${cleanName}` : ''} — your current balance comfortably covers everything you owe.`,
        `${cleanName ? `${cleanName}, y` : 'Y'}our accounts have enough ${timePhrase} to settle all your open debts and feel lighter.`,
        `Everything lines up nicely ${timePhrase}${cleanName ? `, ${cleanName}` : ''} — you have enough balance to clear your debts today.`,
      ];
      return variants[idx];
    }
    const variants = [
      `${cleanName ? `${cleanName}, ` : ''}${timePhrase} আপনার কাছে সব দেনা শোধ করার মতো যথেষ্ট ব্যালেন্স আছে — সুবিধা মতো মিটিয়ে নিতে পারেন।`,
      `${timePhrase} ভালো খবর${cleanName ? `, ${cleanName}` : ''} — আপনার বর্তমান ব্যালেন্স দিয়েই সব বাকি দেনা শোধ করা সম্ভব।`,
      `${cleanName ? `${cleanName}, ` : ''}${timePhrase} আপনার হাতে সব দেনা মিটিয়ে ফেলার মতো যথেষ্ট ব্যালেন্স রয়েছে।`,
      `${timePhrase} চাইলে নিশ্চিন্তে সব দেনা শোধ করতে পারেন${cleanName ? `, ${cleanName}` : ''} — আপনার অ্যাকাউন্টে পর্যাপ্ত ব্যালেন্স আছে।`,
    ];
    return variants[idx];
  }

  const availStr = formatCurrency(availableBalance, lang);
  const owedStr = formatCurrency(totalOwed, lang);

  if (lang === 'en') {
    const variants = [
      `${cleanName ? `${cleanName}, y` : 'Y'}ou have ${availStr} available ${timePhrase}, more than enough to clear the ${owedStr} you owe whenever it feels right.`,
      `Good news ${timePhrase}${cleanName ? `, ${cleanName}` : ''} — with ${availStr} on hand, you can comfortably settle all ${owedStr} in debts today.`,
      `${cleanName ? `${cleanName}, y` : 'Y'}our balance is ${availStr} ${timePhrase}, enough to repay your ${owedStr} in debts and feel lighter.`,
      `Everything lines up nicely ${timePhrase}${cleanName ? `, ${cleanName}` : ''}: ${availStr} is ready in your accounts to wipe out the ${owedStr} you owe.`,
    ];
    return variants[idx];
  }

  const variants = [
    `${cleanName ? `${cleanName}, ` : ''}${timePhrase} আপনার হাতে ${availStr} ব্যালেন্স আছে — চাইলে সুবিধা মতো ${owedStr} দেনা মিটিয়ে নিশ্চিন্ত হতে পারেন।`,
    `${timePhrase} ভালো খবর${cleanName ? `, ${cleanName}` : ''} — হাতে থাকা ${availStr} দিয়ে আপনার ${owedStr} দেনা সহজেই শোধ করা যাবে।`,
    `${cleanName ? `${cleanName}, ` : ''}${timePhrase} আপনার অ্যাকাউন্টে ${availStr} আছে, যা দিয়ে ${owedStr} দেনা পরিশোধ করে হিসাব হালকা রাখতে পারেন।`,
    `${timePhrase} হিসাবটা বেশ গুছানো${cleanName ? `, ${cleanName}` : ''} — ${availStr} ব্যালেন্স থেকে ${owedStr} দেনা শোধ করে ফেলতে পারেন নিশ্চিন্তে।`,
  ];
  return variants[idx];
}

