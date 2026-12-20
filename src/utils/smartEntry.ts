import { CashAccountId } from '../types';
import { getTodayISO, toEnglishDigits } from './bengali';

const GEMINI_KEY_STORAGE = 'hisab_smart_add_gemini_key';
const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-flash-latest',
] as const;
const GEMINI_TIMEOUT_MS = 20000;

export function getGeminiKey(): string {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setGeminiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    /* ignore storage failures */
  }
}

function sanitizeErrorMessage(msg: string): string {
  return String(msg || '').replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
}

export function isBengaliScript(s: string): boolean {
  return /[\u0980-\u09FF]/.test(s);
}

export function normalizeSmartText(s: string): string {
  return toEnglishDigits(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function capitalizeSmart(s: string): string {
  const t = (s || '').trim();
  if (!t || isBengaliScript(t)) return t;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

// Common typo/phonetic fixes for short English & Banglish notes
const NOTE_TYPO_MAP: Record<string, string> = {
  cofi: 'Coffee',
  cofee: 'Coffee',
  coffe: 'Coffee',
  kofi: 'Coffee',
  kafi: 'Coffee',
  ricsha: 'Rickshaw',
  riksha: 'Rickshaw',
  rikshaw: 'Rickshaw',
  ricksha: 'Rickshaw',
  medisin: 'Medicine',
  medicin: 'Medicine',
  medicen: 'Medicine',
  biryani: 'Biryani',
  biriyani: 'Biryani',
  birani: 'Biryani',
  bajar: 'Bazar',
  shooping: 'Shopping',
  shoping: 'Shopping',
  internat: 'Internet',
  internt: 'Internet',
  elctricity: 'Electricity',
  eletricity: 'Electricity',
  tuision: 'Tuition',
  tution: 'Tuition',
  salery: 'Salary',
  rentt: 'Rent',
  dinneer: 'Dinner',
  diner: 'Dinner',
  luch: 'Lunch',
  brekfast: 'Breakfast',
  breakfst: 'Breakfast',
  snaks: 'Snacks',
  snak: 'Snack',
  dr: 'Doctor',
  docter: 'Doctor',
  doctr: 'Doctor',
  peyaj: 'Onion',
  piyaj: 'Onion',
  piaj: 'Onion',
  alu: 'Potato',
  aloo: 'Potato',
  dim: 'Egg',
  murg: 'Chicken',
  murgi: 'Chicken',
  attar: 'Attar',
  atar: 'Attar',
  perfum: 'Perfume',
  mobail: 'Mobile',
  rechage: 'Recharge',
  rechrge: 'Recharge',
  lone: 'Loan',
  crdit: 'Credit',
  credt: 'Credit',
};

export function fixNoteSpelling(note: string): string {
  const cleaned = note.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (isBengaliScript(cleaned)) return cleaned;
  const words = cleaned.split(' ').map((w) => {
    const lower = w.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, '');
    if (lower && NOTE_TYPO_MAP[lower]) {
      return NOTE_TYPO_MAP[lower];
    }
    return w;
  });
  return capitalizeSmart(words.join(' '));
}

const CURRENCY_WORDS = [
  'taka',
  'tk',
  'tk.',
  'bdt',
  'টাকা',
  'টাকায়',
  'takay',
  '৳',
];

export const ACCOUNT_WORDS: Record<CashAccountId, string[]> = {
  bkash: ['bkash', 'bikash', 'bikas', 'বিকাশ', 'বিকাশে', 'বিকাশ থেকে', 'বিকাশ দিয়ে'],
  bank: ['bank', 'card', 'ব্যাংক', 'ব্যাংকে', 'ব্যাংক থেকে', 'কার্ড', 'কার্ডে'],
  cash: ['hand cash', 'cash', 'নগদ', 'নগদে', 'ক্যাশ', 'ক্যাশে', 'হাতে নগদ', 'হ্যান্ড ক্যাশ'],
};

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  জানুয়ারি: 0,
  জানু: 0,
  feb: 1,
  february: 1,
  ফেব্রুয়ারি: 1,
  ফেব্রু: 1,
  mar: 2,
  march: 2,
  মার্চ: 2,
  apr: 3,
  april: 3,
  এপ্রিল: 3,
  may: 4,
  মে: 4,
  jun: 5,
  june: 5,
  জুন: 5,
  jul: 6,
  july: 6,
  জুলাই: 6,
  aug: 7,
  august: 7,
  আগস্ট: 7,
  sep: 8,
  sept: 8,
  september: 8,
  সেপ্টেম্বর: 8,
  oct: 9,
  october: 9,
  অক্টোবর: 9,
  nov: 10,
  november: 10,
  নভেম্বর: 10,
  dec: 11,
  december: 11,
  ডিসেম্বর: 11,
};

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  sun: 0,
  রবিবার: 0,
  রবি: 0,
  monday: 1,
  mon: 1,
  সোমবার: 1,
  সোম: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  মঙ্গলবার: 2,
  মঙ্গল: 2,
  wednesday: 3,
  wed: 3,
  বুধবার: 3,
  বুধ: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  বৃহস্পতিবার: 4,
  বৃহস্পতি: 4,
  friday: 5,
  fri: 5,
  শুক্রবার: 5,
  শুক্র: 5,
  saturday: 6,
  sat: 6,
  শনিবার: 6,
  শনি: 6,
};

function formatISO(y: number, m0: number, d: number): string {
  const dt = new Date(y, m0, d);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function shiftDateFromToday(days: number): string {
  const [y, m, d] = getTodayISO().split('-').map(Number);
  return formatISO(y, m - 1, d + days);
}

function nextWeekdayISO(targetDow: number, forceNextWeek: boolean): string {
  const [y, m, d] = getTodayISO().split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const currDow = dt.getDay();
  let diff = (targetDow - currDow + 7) % 7;
  if (diff === 0 || forceNextWeek) {
    if (diff === 0) diff = 7;
  }
  return formatISO(y, m - 1, d + diff);
}

function resolveDayMonthISO(day: number, month0: number, explicitYear?: number): string {
  const [ty, tm, td] = getTodayISO().split('-').map(Number);
  let y = explicitYear && explicitYear > 1900 ? explicitYear : ty;
  if (!explicitYear) {
    const candidate = new Date(y, month0, day);
    const todayDt = new Date(ty, tm - 1, td);
    // If more than 180 days in the past, assume next year
    if (todayDt.getTime() - candidate.getTime() > 180 * 86400000) {
      y += 1;
    }
  }
  return formatISO(y, month0, day);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type SmartRepeat = 'monthly' | 'weekly' | 'once';

export interface ParsedAmountAndDate {
  amount: number | null;
  date: string | null;
  repeat: SmartRepeat | null;
  account: CashAccountId | null;
  /** Remaining text after removing amount, currency, date, repeat, and account tokens */
  remainder: string;
  matchedTokens: string[];
}

export function parseAccount(text: string): {
  account: CashAccountId | null;
  matched: string[];
} {
  const normalized = toEnglishDigits(text || '').toLowerCase();
  const matched: string[] = [];
  let account: CashAccountId | null = null;
  for (const acc of ['bkash', 'bank', 'cash'] as CashAccountId[]) {
    for (const w of ACCOUNT_WORDS[acc]) {
      const re = new RegExp(`(^|[\\s,;])${escapeRegExp(w)}(?=$|[\\s,;])`, 'iu');
      if (re.test(normalized)) {
        if (!account) account = acc;
        matched.push(w);
      }
    }
  }
  return { account, matched };
}

export function parseAmountAndDate(text: string): ParsedAmountAndDate {
  const original = toEnglishDigits(text || '');
  let working = original;
  const matchedTokens: string[] = [];
  let date: string | null = null;
  let repeat: SmartRepeat | null = null;

  // 1) Repeat phrases
  const monthlyRe =
    /(?:every\s+month|each\s+month|per\s+month|monthly|প্রতি\s*মাসে|প্রতি\s*মাস|মাসিক)/iu;
  const weeklyRe =
    /(?:every\s+week|each\s+week|per\s+week|weekly|প্রতি\s*সপ্তাহে|প্রতি\s*সপ্তাহ|সাপ্তাহিক)/iu;
  const onceRe = /(?:one\s*time|once|একবার|এককালীন)/iu;
  const mRep = working.match(monthlyRe);
  const wRep = working.match(weeklyRe);
  const oRep = working.match(onceRe);
  if (mRep) {
    repeat = 'monthly';
    matchedTokens.push(mRep[0]);
    working = working.replace(mRep[0], ' ');
  } else if (wRep) {
    repeat = 'weekly';
    matchedTokens.push(wRep[0]);
    working = working.replace(wRep[0], ' ');
  } else if (oRep) {
    repeat = 'once';
    matchedTokens.push(oRep[0]);
    working = working.replace(oRep[0], ' ');
  }

  // 2) ISO date YYYY-MM-DD
  const isoRe = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/;
  const isoHit = working.match(isoRe);
  if (isoHit) {
    const y = Number(isoHit[1]);
    const m = Number(isoHit[2]);
    const d = Number(isoHit[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      date = formatISO(y, m - 1, d);
      matchedTokens.push(isoHit[0]);
      working = working.replace(isoHit[0], ' ');
    }
  }

  // 3) Day + Month ("25 Dec", "২৫ ডিসেম্বর", "on 25 Dec 2026")
  const monthNamesPattern = Object.keys(MONTH_MAP)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|');

  if (!date) {
    const dmRe = new RegExp(
      `(?:\\b(?:on|by|due)\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNamesPattern})(?:\\s+(\\d{4}))?(?=$|[\\s,;])`,
      'iu'
    );
    const dmHit = working.match(dmRe);
    if (dmHit) {
      const day = Number(dmHit[1]);
      const month0 = MONTH_MAP[dmHit[2].toLowerCase()];
      const year = dmHit[3] ? Number(dmHit[3]) : undefined;
      if (month0 !== undefined && day >= 1 && day <= 31) {
        date = resolveDayMonthISO(day, month0, year);
        matchedTokens.push(dmHit[0]);
        working = working.replace(dmHit[0], ' ');
      }
    }
  }

  // 4) Month + Day ("Dec 25", "ডিসেম্বর ২৫")
  if (!date) {
    const mdRe = new RegExp(
      `(?:\\b(?:on|by|due)\\s+)?(${monthNamesPattern})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(\\d{4}))?(?=$|[\\s,;])`,
      'iu'
    );
    const mdHit = working.match(mdRe);
    if (mdHit) {
      const month0 = MONTH_MAP[mdHit[1].toLowerCase()];
      const day = Number(mdHit[2]);
      const year = mdHit[3] ? Number(mdHit[3]) : undefined;
      if (month0 !== undefined && day >= 1 && day <= 31) {
        date = resolveDayMonthISO(day, month0, year);
        matchedTokens.push(mdHit[0]);
        working = working.replace(mdHit[0], ' ');
      }
    }
  }

  // 5) Month only ("by June", "in June", "জুন মাসে")
  if (!date) {
    const mOnlyRe = new RegExp(
      `(?:(?:by|in|on|due)\\s+)(${monthNamesPattern})(?:\\s+(\\d{4}))?(?=$|[\\s,;])`,
      'iu'
    );
    const mOnlyHit = working.match(mOnlyRe);
    if (mOnlyHit) {
      const month0 = MONTH_MAP[mOnlyHit[1].toLowerCase()];
      const year = mOnlyHit[2] ? Number(mOnlyHit[2]) : undefined;
      if (month0 !== undefined) {
        date = resolveDayMonthISO(1, month0, year);
        matchedTokens.push(mOnlyHit[0]);
        working = working.replace(mOnlyHit[0], ' ');
      }
    }
  }

  // 6) Relative weekday ("next Friday", "আগামী শুক্রবার", "on Friday")
  if (!date) {
    const dowPattern = Object.keys(WEEKDAY_MAP)
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join('|');
    const dowRe = new RegExp(
      `(?:^|[\\s,;])(?:(next|this|on|by|আগামী|সামনের)\\s+)?(${dowPattern})(?=$|[\\s,;])`,
      'iu'
    );
    const dowHit = working.match(dowRe);
    if (dowHit) {
      const targetDow = WEEKDAY_MAP[dowHit[2].toLowerCase()];
      if (targetDow !== undefined) {
        const prefix = (dowHit[1] || '').toLowerCase();
        date = nextWeekdayISO(
          targetDow,
          prefix === 'next' || prefix === 'আগামী' || prefix === 'সামনের'
        );
        matchedTokens.push(dowHit[0].trim());
        working = working.replace(dowHit[0], ' ');
      }
    }
  }

  // 7) Relative day words (tomorrow/আজ/yesterday/গতকাল/today)
  if (!date) {
    const relRules: Array<{ pattern: RegExp; offset: number }> = [
      { pattern: /(?:^|[\s,;])(yesterday|gotokal|gotokaal|গতকাল)(?=$|[\s,;])/iu, offset: -1 },
      { pattern: /(?:^|[\s,;])(tomorrow|agamikal|আগামীকাল)(?=$|[\s,;])/iu, offset: 1 },
      { pattern: /(?:^|[\s,;])(today|ajke|aj|আজকে|আজ)(?=$|[\s,;])/iu, offset: 0 },
    ];
    for (const rule of relRules) {
      const m = working.match(rule.pattern);
      if (m) {
        date = shiftDateFromToday(rule.offset);
        matchedTokens.push(m[1]);
        working = working.replace(rule.pattern, ' ');
        break;
      }
    }
  }

  // 8) Account detection
  const accRes = parseAccount(working);
  const account = accRes.account;
  for (const w of accRes.matched) {
    matchedTokens.push(w);
    const re = new RegExp(`(^|[\\s,;])${escapeRegExp(w)}(?=$|[\\s,;])`, 'giu');
    working = working.replace(re, ' ');
  }

  // 9) Amount extraction ("120", "১২০", "1.5k", "২ হাজার", "৳500", "500 tk")
  const amtRe = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k|হাজার|hajar|thousand)?/giu;
  interface AmtHit {
    amount: number;
    start: number;
    end: number;
    raw: string;
    hasCurrency: boolean;
    hasMultiplier: boolean;
  }
  const hits: AmtHit[] = [];
  let mAmt: RegExpExecArray | null;
  while ((mAmt = amtRe.exec(working))) {
    let val = Number(mAmt[1].replace(/,/g, ''));
    if (!Number.isFinite(val) || val <= 0) continue;
    const hasMultiplier = Boolean(mAmt[2]);
    if (hasMultiplier) val *= 1000;
    const end = mAmt.index + mAmt[0].length;
    const after = working.slice(end, end + 10).toLowerCase().trim();
    const before = working.slice(Math.max(0, mAmt.index - 4), mAmt.index).toLowerCase().trim();
    const hasCurrency = CURRENCY_WORDS.some(
      (cw) => after.startsWith(cw) || before.endsWith(cw)
    );
    hits.push({
      amount: Math.round(val * 100) / 100,
      start: mAmt.index,
      end,
      raw: mAmt[0],
      hasCurrency,
      hasMultiplier,
    });
  }

  let amount: number | null = null;
  if (hits.length > 0) {
    const chosen =
      hits.find((h) => h.hasCurrency) ||
      hits.find((h) => h.hasMultiplier) ||
      hits[0];
    amount = chosen.amount;
    matchedTokens.push(chosen.raw);
    working = `${working.slice(0, chosen.start)} ${working.slice(chosen.end)}`;
  }

  // Strip currency words
  for (const cw of [...CURRENCY_WORDS].sort((a, b) => b.length - a.length)) {
    const esc = escapeRegExp(cw);
    working = working.replace(new RegExp(`(^|[\\s,;])${esc}(?=$|[\\s,;])`, 'giu'), ' ');
  }
  working = working.replace(/৳/g, ' ');

  const remainder = working.replace(/\s+/g, ' ').trim();
  return {
    amount,
    date,
    repeat,
    account,
    remainder,
    matchedTokens,
  };
}

export interface PersonMatchResult {
  /** Exact matched existing name (if found), otherwise the cleaned candidate */
  name: string;
  /** True when matched against knownNames (exact or fuzzy) */
  matched: boolean;
  confidence: number;
}

export function parsePerson(
  text: string,
  knownNames: string[]
): PersonMatchResult | null {
  const cleanedNames = knownNames
    .map((n) => String(n || '').trim())
    .filter(Boolean);
  const raw = (text || '').trim();
  if (!raw) return null;

  const normText = normalizeSmartText(raw);
  if (!normText) return null;

  const textWords = normText.split(' ').filter(Boolean);

  // 1) Exact substring match against known names (prefer longest name match)
  let exactBest: { name: string; len: number; conf: number } | null = null;
  for (const known of cleanedNames) {
    const nk = normalizeSmartText(known);
    if (!nk) continue;
    const isExactFull = normText === nk;
    const isWholePhrase = new RegExp(`(^|\\s)${escapeRegExp(nk)}(?=\\s|$)`, 'u').test(normText);
    if (isExactFull || isWholePhrase) {
      const conf = isExactFull ? 1 : 0.95;
      if (!exactBest || nk.length > exactBest.len || (nk.length === exactBest.len && conf > exactBest.conf)) {
        exactBest = { name: known, len: nk.length, conf };
      }
    }
  }
  if (exactBest) {
    return { name: exactBest.name, matched: true, confidence: exactBest.conf };
  }

  // 2) Fuzzy match individual words (or full string) against known names (Levenshtein <= 1, or <= 2 for len >= 7)
  let fuzzyBest: { name: string; dist: number; conf: number } | null = null;
  for (const known of cleanedNames) {
    const nk = normalizeSmartText(known);
    if (!nk) continue;
    const knownWords = nk.split(' ').filter((w) => w.length >= 3);
    const candidatesToCompare = knownWords.length === 1 ? [nk] : [nk, ...knownWords];

    for (const kw of candidatesToCompare) {
      if (kw.length < 4) continue;
      const kwBn = isBengaliScript(kw);
      for (const tw of textWords) {
        if (tw.length < 4) continue;
        if (isBengaliScript(tw) !== kwBn) continue;
        const maxDist = Math.max(tw.length, kw.length) >= 7 ? 2 : 1;
        if (Math.abs(tw.length - kw.length) > maxDist) continue;
        const dist = levenshtein(tw, kw);
        if (dist <= maxDist) {
          const conf = dist === 0 ? 0.88 : dist === 1 ? 0.85 : 0.75;
          if (!fuzzyBest || dist < fuzzyBest.dist || (dist === fuzzyBest.dist && conf > fuzzyBest.conf)) {
            fuzzyBest = { name: known, dist, conf };
          }
        }
      }
    }
  }
  if (fuzzyBest) {
    return { name: fuzzyBest.name, matched: true, confidence: fuzzyBest.conf };
  }

  return null;
}

export interface DebtSmartParseResult {
  direction: 'gave' | 'took' | 'repayment_received' | 'repayment_paid' | 'store_credit' | null;
  personName: string | null;
  personMatched: boolean;
  amount: number | null;
  date: string | null;
  dueDate: string | null;
  account: CashAccountId | null;
  note: string;
  confidence: number;
  usedAi: boolean;
  aiError?: string;
}

const DEBT_STOPWORDS = [
  'ke',
  'k',
  'কে',
  'theke',
  'thekay',
  'thake',
  'থেকে',
  'হতে',
  'kache',
  'kach',
  'কাছে',
  'kaas',
  'from',
  'to',
  'by',
  'at',
  'e',
  'এ',
  'তে',
  'er',
  'এর',
  'dhar',
  'ধার',
  'loan',
  'lone',
  'লোন',
  'ঋণ',
  'baki',
  'bakite',
  'বাকি',
  'বাকিতে',
  'credit',
  'crdit',
  'credt',
  'ক্রেডিট',
  'dilam',
  'dilo',
  'diloo',
  'disi',
  'dichi',
  'diyechi',
  'diyeche',
  'দিলাম',
  'দিল',
  'দিয়েছে',
  'দিয়েছি',
  'দিছি',
  'দিছে',
  'nilam',
  'nisi',
  'nichi',
  'niyechi',
  'নিলাম',
  'নিয়েছি',
  'নিছি',
  'ferot',
  'ferat',
  'phert',
  'ফেরত',
  'paid',
  'repaid',
  'repay',
  'returned',
  'shodh',
  'shod',
  'শোধ',
  'পরিশোধ',
  'pelam',
  'peyechi',
  'পাইসি',
  'পেলাম',
  'পেয়েছি',
  'gave',
  'given',
  'lent',
  'lend',
  'took',
  'borrow',
  'borrowed',
  'kinlam',
  'kinechi',
  'kinsi',
  'কিনলাম',
  'কিনেছি',
  'bought',
  'buy',
  'on',
  'for',
  'দিয়ে',
  'দিয়ে',
  'taka',
  'tk',
  'টাকা',
  '৳',
];

function stripBanglaPostposition(name: string): string {
  return name
    .replace(/\s*(?:কে|থেকে|হতে|কাছে|এর|কেউ)$/u, '')
    .replace(/\s+(?:ke|theke|from|to|kache|er)$/i, '')
    .trim();
}

export function parseDebtLocal(
  text: string,
  knownNames: string[]
): DebtSmartParseResult {
  const base = parseAmountAndDate(text);
  const raw = toEnglishDigits(text || '');
  const lower = raw.toLowerCase();

  // Direction detection
  let direction: DebtSmartParseResult['direction'] = null;
  if (
    /(?:\bcredit\b|\bcrdit\b|\bbaki\b|\bbakite\b|\bkinlam\b|\bkinechi\b|\bbought\b|\bbuy\b|বাকি|বাকিতে|কিনলাম|কিনেছি|ক্রেডিট)/iu.test(
      lower
    )
  ) {
    direction = 'store_credit';
  } else if (
    /(?:\brepaid\b|\bpaid\s+back\b|\bshodh\b|\bshod\b|পরিশোধ|শোধ\s*(?:করলাম|করেছি|দিলাম|দিছি)|ফেরত\s*(?:দিলাম|দিয়েছি|দিছি)|\bferot\s*(?:dilam|disi|diyechi)|\bpay\s+back)/iu.test(
      lower
    )
  ) {
    direction = 'repayment_paid';
  } else if (
    /(?:\breturned\b|\bferot\s*(?:pelam|peyechi|pailam|pisi|palam)\b|\breceived\s+back\b|ফেরত\s*(?:পেলাম|পেয়েছি|পাইসি)|\bpelam\b|\bpeyechi\b|পেলাম|পেয়েছি)/iu.test(
      lower
    )
  ) {
    direction = 'repayment_received';
  } else if (
    /(?:\bdilam\b|\bdisi\b|\bdichi\b|\bdiyechi\b|\bgave\b|\blent\b|\blend\b|\bgiven\b|দিলাম|দিয়েছি|দিছি)/iu.test(
      lower
    )
  ) {
    direction = 'gave';
  } else if (
    /(?:\bnilam\b|\bnisi\b|\bnichi\b|\bniyechi\b|\btook\b|\bborrow(?:ed)?\b|\bloan\b|\blone\b|নিলাম|নিয়েছি|নিছি|লোন|ঋণ)/iu.test(
      lower
    )
  ) {
    direction = 'took';
  }

  // Fallback direction clues using "ke" (gave) vs "theke" (took)
  if (!direction) {
    if (/(?:\bke\b|কে)(?=$|\s)/iu.test(lower)) direction = 'gave';
    else if (/(?:\btheke\b|\bfrom\b|থেকে)(?=$|\s)/iu.test(lower)) direction = 'took';
  }

  // Person extraction: first try matching knownNames directly
  let personName: string | null = null;
  let personMatched = false;
  let personConf = 0;

  const knownHit = parsePerson(base.remainder, knownNames);
  if (knownHit) {
    personName = knownHit.name;
    personMatched = true;
    personConf = knownHit.confidence;
  } else {
    // Pattern-based fallback: "<Name> ke", "<Name> theke", "<Name> থেকে", "from <Name>", "to <Name>"
    const patList = [
      /(?:^|\s)([\p{L}\p{M}][\p{L}\p{M}\s]{1,28}?)\s+(?:ke|theke|kache|কে|থেকে|হতে|কাছে)(?=$|\s)/iu,
      /(?:^|\s)(?:from|to)\s+([\p{L}\p{M}][\p{L}\p{M}\s]{1,28}?)(?=$|\s)/iu,
    ];
    for (const pat of patList) {
      const m = base.remainder.match(pat);
      if (m && m[1]) {
        const cand = stripBanglaPostposition(m[1]).trim();
        const words = cand
          .split(/\s+/)
          .filter((w) => w && !DEBT_STOPWORDS.includes(w.toLowerCase()));
        if (words.length > 0) {
          const cleanName = isBengaliScript(words.join(' '))
            ? words.join(' ')
            : words.map((w) => capitalizeSmart(w)).join(' ');
          // Double-check fuzzy against knownNames on the extracted phrase
          const fuzzy = parsePerson(cleanName, knownNames);
          if (fuzzy) {
            personName = fuzzy.name;
            personMatched = true;
            personConf = fuzzy.confidence;
          } else {
            personName = cleanName;
            personMatched = false;
            personConf = 0.5;
          }
          break;
        }
      }
    }
  }

  // Build clean note from leftover words
  let noteText = base.remainder;
  if (personName) {
    const np = normalizeSmartText(personName);
    if (np) {
      for (const tok of np.split(' ')) {
        if (tok.length >= 2) {
          noteText = noteText.replace(new RegExp(`(^|\\s)${escapeRegExp(tok)}(?=\\s|$)`, 'giu'), ' ');
        }
      }
    }
    // Also strip approximate typo match of matched person name
    if (personMatched) {
      const pWords = normalizeSmartText(personName).split(' ').filter((w) => w.length >= 4);
      noteText = noteText
        .split(/\s+/)
        .filter((tok) => {
          const nt = normalizeSmartText(tok);
          if (!nt || nt.length < 4) return true;
          return !pWords.some((pw) => {
            if (isBengaliScript(nt) !== isBengaliScript(pw)) return false;
            const maxD = Math.max(nt.length, pw.length) >= 7 ? 2 : 1;
            return levenshtein(nt, pw) <= maxD;
          });
        })
        .join(' ');
    }
  }
  for (const sw of [...DEBT_STOPWORDS].sort((a, b) => b.length - a.length)) {
    noteText = noteText.replace(
      new RegExp(`(^|[\\s,;])${escapeRegExp(sw)}(?=$|[\\s,;])`, 'giu'),
      ' '
    );
  }
  const note = fixNoteSpelling(noteText.replace(/[,.;:]+/g, ' ').replace(/\s+/g, ' ').trim());

  let confidence = 0.2;
  if (base.amount && direction && personMatched) confidence = 0.92;
  else if (base.amount && direction && personName) confidence = 0.78;
  else if (base.amount && (direction || personName)) confidence = 0.65;
  else if (base.amount) confidence = 0.45;
  if (personMatched && personConf < 0.9) confidence = Math.min(confidence, 0.82);

  return {
    direction,
    personName,
    personMatched,
    amount: base.amount,
    date: base.date,
    dueDate: null,
    account: base.account,
    note,
    confidence,
    usedAi: false,
  };
}

export async function callGeminiJson<T>(
  prompt: string,
  schema?: Record<string, unknown>
): Promise<T> {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    throw new Error('No Gemini API key saved');
  }

  const body: Record<string, unknown> = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      ...(schema ? { responseSchema: schema } : {}),
    },
  };

  let lastError = 'AI unavailable';

  for (let i = 0; i < GEMINI_MODELS.length; i++) {
    const model = GEMINI_MODELS[i];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), GEMINI_TIMEOUT_MS);
    try {
      let res: Response;
      try {
        res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(body),
            signal: ctrl.signal,
          }
        );
      } catch {
        lastError = 'Network/timeout';
        if (i < GEMINI_MODELS.length - 1) continue;
        throw new Error(lastError);
      }

      if (!res.ok) {
        const ct = res.headers.get('content-type') || '';
        const errJson = ct.toLowerCase().includes('json')
          ? await res.json().catch(() => null)
          : null;
        const msg = sanitizeErrorMessage(
          String(errJson?.error?.message || res.statusText || '')
        ).slice(0, 140);
        lastError = `HTTP ${res.status}: ${msg}`;
        if (res.status === 400 || res.status === 403) {
          throw new Error(lastError);
        }
        if ([404, 429, 500, 503].includes(res.status) && i < GEMINI_MODELS.length - 1) {
          continue;
        }
        throw new Error(lastError);
      }

      const ct = res.headers.get('content-type') || '';
      if (!ct.toLowerCase().includes('json')) {
        throw new Error('Unexpected non-JSON response');
      }

      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText.trim()) {
        throw new Error('Empty AI response');
      }
      const cleaned = rawText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      return JSON.parse(cleaned) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}

const DEBT_GEMINI_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    direction: {
      type: 'STRING',
      nullable: true,
      enum: ['gave', 'took', 'repayment_received', 'repayment_paid', 'store_credit'],
    },
    personName: { type: 'STRING', nullable: true },
    amount: { type: 'NUMBER', nullable: true },
    date: { type: 'STRING', nullable: true },
    dueDate: { type: 'STRING', nullable: true },
    account: {
      type: 'STRING',
      nullable: true,
      enum: ['bkash', 'bank', 'cash'],
    },
    note: { type: 'STRING', nullable: true },
  },
};

export async function smartParseDebt(
  text: string,
  knownNames: string[]
): Promise<DebtSmartParseResult> {
  const local = parseDebtLocal(text, knownNames);
  const unsure =
    !local.amount ||
    !local.direction ||
    !local.personName ||
    local.confidence < 0.85;

  if (!unsure || !getGeminiKey()) {
    return local;
  }

  const today = getTodayISO();
  const prompt = [
    'Parse this personal debt/loan/store-credit entry in English, Bengali, or Banglish.',
    `Today is ${today}.`,
    knownNames.length
      ? `Known people/stores (match spelling if similar): ${knownNames.slice(0, 60).join(', ')}`
      : '',
    'Rules:',
    '- direction: "gave" (I lent/gave money), "took" (I borrowed money), "repayment_received" (person repaid me), "repayment_paid" (I repaid them), "store_credit" (bought on credit / baki from a store). null if unclear.',
    '- personName: match known person/store if similar, fix typos, never copy misspelled names. Keep the same script/language as typed.',
    '- amount: positive number or null.',
    '- date / dueDate: YYYY-MM-DD or null.',
    '- account: "bkash", "bank", "cash", or null.',
    '- note: short correctly spelled item/reason (e.g. "cofi" -> "Coffee", "attar" -> "Attar"), empty string if none.',
    `Input: ${JSON.stringify(text)}`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const ai = await callGeminiJson<{
      direction?: DebtSmartParseResult['direction'];
      personName?: string | null;
      amount?: number | null;
      date?: string | null;
      dueDate?: string | null;
      account?: CashAccountId | null;
      note?: string | null;
    }>(prompt, DEBT_GEMINI_SCHEMA);

    const rawPerson = (ai.personName || '').trim();
    const matchedPerson = rawPerson ? parsePerson(rawPerson, knownNames) : null;
    const validDirs = new Set([
      'gave',
      'took',
      'repayment_received',
      'repayment_paid',
      'store_credit',
    ]);
    const validAccs = new Set(['bkash', 'bank', 'cash']);
    const dir = ai.direction && validDirs.has(ai.direction) ? ai.direction : local.direction;
    const acc = ai.account && validAccs.has(ai.account) ? ai.account : local.account;
    const amt =
      typeof ai.amount === 'number' && Number.isFinite(ai.amount) && ai.amount > 0
        ? Math.round(ai.amount * 100) / 100
        : local.amount;
    const date =
      typeof ai.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ai.date)
        ? ai.date
        : local.date;
    const dueDate =
      typeof ai.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ai.dueDate)
        ? ai.dueDate
        : local.dueDate;
    const note =
      typeof ai.note === 'string' ? fixNoteSpelling(ai.note) : local.note;

    return {
      direction: dir,
      personName: matchedPerson?.name || rawPerson || local.personName,
      personMatched: Boolean(matchedPerson?.matched || local.personMatched),
      amount: amt,
      date,
      dueDate,
      account: acc,
      note,
      confidence: 0.9,
      usedAi: true,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ...local,
      usedAi: false,
      aiError: sanitizeErrorMessage(msg).slice(0, 120),
    };
  }
}
