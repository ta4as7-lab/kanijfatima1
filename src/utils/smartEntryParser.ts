import {
  CashAccountId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  ExpenseEntry,
} from '../types';
import {
  BUILTIN_SUBCATEGORIES,
  PARENT_CATEGORIES,
  getSubCategoriesForParent,
  searchTwoLevelCategories,
} from './categories';
import { mapBazarL1ToTwoLevelCategory, resolveBazarCatalog } from './bazarCatalog';
import { callAiJson, hasAnyAiKey } from './aiClient';

/**
 * Offline "smart entry" parser: turns text like "coffee 10, rickshaw 20 bkash, গতকাল lunch ১৫০"
 * into draft expenses (amount, note, date, account, category). Category detection order:
 *   1. the user's own history (same note used before -> same category, so it learns),
 *   2. the app's category names and aliases,
 *   3. the Bazar item catalog (vegetables, fish, fruits, groceries... in Bengali and Banglish),
 *   4. a small built-in keyword list for everyday words.
 * Nothing is saved here; the UI shows the drafts as a preview first.
 */

export type SmartEntrySource = 'history' | 'alias' | 'keyword' | 'ai' | 'none';

export const CATEGORY_CLASSIFICATION_RULE =
  'Dairy (milk, curd, ghee, cheese), eggs, vegetables, fruits, fish, meat, rice, lentils, spices and other grocery items belong to Food › Groceries (parentId="food", subId="groceries"); ready-made meals belong to Food › General (parentId="food", subId="general").';

export interface SmartEntryDraft {
  id: string;
  amount: number | null;
  note: string;
  date: string; // YYYY-MM-DD
  account: CashAccountId;
  category: string;
  subCategory: string;
  source: SmartEntrySource;
  needsCategory: boolean;
}

export interface SmartEntryContext {
  /** Today in local time, YYYY-MM-DD. */
  today: string;
  defaultAccount: CashAccountId;
  expenses: ExpenseEntry[];
  customCategories?: CustomCategory[];
  customParentCategories?: CustomParentCategory[];
  categoryOverrides?: Record<string, CategoryOverride>;
  hiddenCategoryIds?: string[];
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

function addDays(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

function isValidIsoDate(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dt.getFullYear() === Number(m[1]) && dt.getMonth() === Number(m[2]) - 1 && dt.getDate() === Number(m[3]);
}

// Words are matched only when surrounded by whitespace / string edges (works for Bengali too).
const B = '(?<=^|\\s)';
const E = '(?=$|\\s)';

const DATE_RULES: { re: RegExp; days: number }[] = [
  { re: new RegExp(`${B}(?:day before yesterday|গত পরশু|গতপরশু|পরশু|পরশুদিন)${E}`, 'i'), days: -2 },
  { re: new RegExp(`${B}(?:yesterday|গতকাল|গতকালকে)${E}`, 'i'), days: -1 },
  { re: new RegExp(`${B}(?:today|আজ|আজকে)${E}`, 'i'), days: 0 },
];

const ACCOUNT_RULES: { re: RegExp; account: CashAccountId }[] = [
  { re: new RegExp(`${B}(?:bkash|bikash|বিকাশ|বিকাস)${E}`, 'i'), account: 'bkash' },
  { re: new RegExp(`${B}(?:bank|banks|ব্যাংক|ব্যাঙ্ক|card|কার্ড)${E}`, 'i'), account: 'bank' },
  { re: new RegExp(`${B}(?:hand cash|handcash|cash|ক্যাশ|হাত খরচ)${E}`, 'i'), account: 'cash' },
];

const UNIT_WORDS = new Set([
  'ml', 'l', 'ltr', 'liter', 'litre', 'kg', 'g', 'gm', 'gram', 'pcs', 'pc', 'piece', 'pieces',
  'dozen', 'hali', 'হালি', 'কেজি', 'গ্রাম', 'লিটার', 'পিস', 'টি', 'টা', 'জন', 'ডজন',
]);
const CURRENCY_WORDS = new Set(['tk', 'taka', 'bdt', 'টাকা', '৳', '/-']);

// Everyday words that the category aliases do not already cover (validated against real ids).
const KEYWORD_RULES: { words: string[]; category: string; subCategory: string }[] = [
  { words: ['lunch', 'dinner', 'লাঞ্চ', 'ডিনার', 'biryani', 'biriyani', 'বিরিয়ানি', 'meal', 'খাওয়া'], category: 'food', subCategory: 'general' },
  { words: ['fuchka', 'ফুচকা', 'chotpoti', 'চটপটি', 'shawarma', 'শর্মা', 'sandwich', 'ice cream', 'আইসক্রিম', 'juice', 'জুস'], category: 'food', subCategory: 'fast_food' },
  {
    words: [
      'rice', 'চাল', 'dal', 'ডাল', 'lentil', 'lentils',
      'egg', 'eggs', 'ডিম',
      'মাছ', 'fish', 'মাংস', 'meat',
      'vegetable', 'vegetables', 'সবজি', 'শাকসবজি',
      'fruit', 'fruits', 'ফল',
      'spice', 'spices', 'মসলা', 'oil', 'তেল', 'salt', 'লবণ',
      'onion', 'পেঁয়াজ', 'potato', 'আলু', 'garlic', 'রসুন', 'ginger', 'আদা',
      'sugar', 'চিনি',
      'milk', 'dudh', 'দুধ', 'curd', 'doi', 'দই', 'ghee', 'ঘি', 'cheese', 'পনির',
      'flour', 'আটা',
    ],
    category: 'food',
    subCategory: 'groceries',
  },
  { words: ['badam', 'বাদাম', 'chinabadam', 'চিনাবাদাম', 'kaju', 'কাজু', 'kajubadam', 'pista', 'পেস্তা', 'kishmish', 'কিশমিশ', 'khejur', 'খেজুর', 'almond', 'peanut', 'peanuts', 'nuts', 'walnut', 'আখরোট', 'dates', 'dry fruit', 'dry fruits', 'noodles', 'নুডলস'], category: 'food', subCategory: 'groceries' },
  { words: ['biscuit', 'biscuits', 'বিস্কুট', 'chips', 'চিপস', 'chocolate', 'চকলেট', 'cake', 'কেক', 'bread', 'পাউরুটি', 'bun', 'বান'], category: 'food', subCategory: 'breakfast_snacks' },
  { words: ['flexiload', 'ফ্লেক্সিলোড', 'data pack', 'ডাটা'], category: 'bills', subCategory: 'internet_talktime' },
  { words: ['medicine', 'tablet', 'ট্যাবলেট', 'syrup', 'সিরাপ'], category: 'health', subCategory: 'medicine' },
  { words: ['taxi', 'ট্যাক্সি', 'cab'], category: 'transport', subCategory: 'general' },
  {
    words: [
      'sesame', 'white sesame', 'black sesame', 'til', 'তিল', 'সাদা তিল', 'সরিষা',
      'হলুদ', 'coriander', 'ধনিয়া', 'দারুচিনি', 'clove', 'cloves', 'লবঙ্গ',
      'dahi', 'yogurt', 'yoghurt', 'দই', 'honey', 'মধু',
      'oats', 'cornflakes', 'corn flakes', 'masala', 'tamarind', 'তেঁতুল',
      'sauce', 'ketchup', 'pickle', 'আচার', 'jam', 'vinegar', 'ভিনেগার',
    ],
    category: 'food',
    subCategory: 'groceries',
  },
];

export function normalizeNoteKey(raw: string): string {
  return toAsciiDigits(raw)
    .toLowerCase()
    .replace(/[\u0964.,;:!?()[\]"'’‘“”\-_/\\+&|]+/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface HistoryInfo {
  category: string;
  subCategory: string;
  count: number;
  last: number;
}

type HistoryIndex = Map<string, Map<string, HistoryInfo>>;

function buildHistoryIndex(expenses: ExpenseEntry[]): HistoryIndex {
  const index: HistoryIndex = new Map();
  for (const e of expenses) {
    if (!e.note || e.noteMeta || e.category === 'system' || e.category === 'savings') continue;
    if (
      e.linkedDebtTxId || e.linkedBazarTripId || e.linkedErrandId || e.linkedUpcomingId ||
      e.linkedEstimatedId || e.linkedLoanId
    ) {
      continue;
    }
    const key = normalizeNoteKey(e.note);
    if (key.length < 2) continue;
    const sub = e.subCategory || 'general';
    const pairKey = `${e.category}::${sub}`;
    let byPair = index.get(key);
    if (!byPair) {
      byPair = new Map();
      index.set(key, byPair);
    }
    const existing = byPair.get(pairKey);
    if (existing) {
      existing.count += 1;
      existing.last = Math.max(existing.last, e.createdAt || 0);
    } else {
      byPair.set(pairKey, { category: e.category, subCategory: sub, count: 1, last: e.createdAt || 0 });
    }
  }
  return index;
}

function pickBest(infos: HistoryInfo[]): HistoryInfo | null {
  if (infos.length === 0) return null;
  return [...infos].sort((a, b) => b.count - a.count || b.last - a.last)[0];
}

function lookupHistory(desc: string, index: HistoryIndex): HistoryInfo | null {
  const key = normalizeNoteKey(desc);
  if (key.length < 2) return null;

  const exact = index.get(key);
  if (exact) return pickBest([...exact.values()]);

  const tokens = key.split(' ').filter((t) => t.length >= 2);
  if (tokens.length === 0 || key.length < 3) return null;

  const merged = new Map<string, HistoryInfo>();
  for (const [noteKey, byPair] of index) {
    const noteTokens = new Set(noteKey.split(' '));
    if (!tokens.every((t) => noteTokens.has(t))) continue;
    for (const [pairKey, info] of byPair) {
      const cur = merged.get(pairKey);
      if (cur) {
        cur.count += info.count;
        cur.last = Math.max(cur.last, info.last);
      } else {
        merged.set(pairKey, { ...info });
      }
    }
  }
  return pickBest([...merged.values()]);
}

function builtinPairExists(category: string, subCategory: string): boolean {
  return BUILTIN_SUBCATEGORIES.some((s) => s.parentId === category && s.id === subCategory);
}

function lookupKeyword(desc: string, hidden: string[]): { category: string; subCategory: string } | null {
  const lowered = ` ${desc.toLowerCase().replace(/\s+/g, ' ')} `;
  for (const rule of KEYWORD_RULES) {
    if (hidden.includes(rule.category)) continue;
    if (!builtinPairExists(rule.category, rule.subCategory)) continue;
    if (rule.words.some((w) => lowered.includes(` ${w.toLowerCase()} `))) {
      return { category: rule.category, subCategory: rule.subCategory };
    }
  }
  return null;
}

// Bazar catalog words (names and aliases, Bengali and English) -> expense category.
let bazarWordIndex: Map<string, { category: string; subCategory: string }> | null = null;

function getBazarWordIndex(): Map<string, { category: string; subCategory: string }> {
  if (bazarWordIndex) return bazarWordIndex;
  const index = new Map<string, { category: string; subCategory: string }>();
  try {
    const catalog = resolveBazarCatalog();
    for (const node of catalog.l3) {
      const mapped = mapBazarL1ToTwoLevelCategory(node.l1Id, node.l2Id);
      if (mapped.category === 'others') continue;
      const words = [node.nameBn, node.nameEn, ...(node.aliases || [])];
      for (const w of words) {
        const key = (w || '').toLowerCase().trim();
        if (key.length >= 2 && !index.has(key)) index.set(key, mapped);
      }
    }
  } catch {
    // catalog unavailable: fall through to the other detectors
  }
  bazarWordIndex = index;
  return index;
}

function lookupBazarCatalog(desc: string): { category: string; subCategory: string } | null {
  const index = getBazarWordIndex();
  const lowered = desc.toLowerCase().replace(/[.,;:!?()"'’‘“”]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!lowered) return null;

  const singular = (w: string) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
  const tryKey = (k: string) => index.get(k) || index.get(singular(k)) || null;

  const whole = tryKey(lowered);
  if (whole) return whole;

  const words = lowered.split(' ').filter((w) => w.length >= 2);
  // Two-word phrases first ("green chili", "কাঁচা মরিচ"), then single words.
  for (let i = 0; i + 1 < words.length; i++) {
    const hit = tryKey(`${words[i]} ${words[i + 1]}`);
    if (hit) return hit;
  }
  for (const w of words) {
    const hit = tryKey(w);
    if (hit) return hit;
  }
  return null;
}

function lookupAlias(
  desc: string,
  ctx: SmartEntryContext
): { category: string; subCategory: string } | null {
  const run = (q: string) =>
    searchTwoLevelCategories(
      q,
      ctx.customCategories || [],
      ctx.customParentCategories || [],
      ctx.categoryOverrides || {},
      ctx.hiddenCategoryIds || [],
      false
    ).filter((m) => m.categoryId !== 'others' && m.categoryId !== 'savings');

  const lowered = desc.toLowerCase().trim();
  if (!lowered) return null;

  // Whole phrase: accept only exact or "starts with" style matches (score >= 90).
  const whole = run(lowered);
  if (whole.length > 0 && whole[0].score >= 90) {
    return { category: whole[0].categoryId, subCategory: whole[0].subCategoryId };
  }

  // Word by word: keep the best exact-ish hit.
  const words = lowered.split(/[\s,.\-+/]+/).filter((w) => w.length >= 2);
  let best: { score: number; category: string; subCategory: string } | null = null;
  for (const w of words) {
    const hits = run(w);
    if (hits.length === 0) continue;
    const top = hits[0];
    if (top.score >= 90 && (!best || top.score > best.score)) {
      best = { score: top.score, category: top.categoryId, subCategory: top.subCategoryId };
    }
  }
  return best ? { category: best.category, subCategory: best.subCategory } : null;
}

/**
 * Shared step (c) matcher: checks the Bazar item catalog and built-in KEYWORD_RULES.
 * Returns null if no reliable match is found.
 */
export function lookupBazarAndKeywordCategory(
  desc: string,
  hiddenCategoryIds: string[] = []
): { category: string; subCategory: string; source: 'keyword' } | null {
  const bazar = lookupBazarCatalog(desc);
  if (bazar && !hiddenCategoryIds.includes(bazar.category)) {
    return { ...bazar, source: 'keyword' };
  }
  const kw = lookupKeyword(desc, hiddenCategoryIds);
  if (kw) return { ...kw, source: 'keyword' };
  return null;
}

function detectCategory(
  desc: string,
  ctx: SmartEntryContext,
  history: HistoryIndex
): { category: string; subCategory: string; source: SmartEntrySource } | null {
  // (a) user's own history
  const hist = lookupHistory(desc, history);
  if (hist) return { category: hist.category, subCategory: hist.subCategory, source: 'history' };

  // (b) app's category names and aliases
  const alias = lookupAlias(desc, ctx);
  if (alias) return { ...alias, source: 'alias' };

  // (c) Bazar item catalog and keyword rules
  return lookupBazarAndKeywordCategory(desc, ctx.hiddenCategoryIds || []);
}

/**
 * Step (d): Ask AI strictly for drafts that (a), (b), and (c) could not categorize.
 * Sends every allowed category/sub-category id with English & Bengali names and
 * accepts only exact allowed (categoryId, subCategoryId) pairs.
 */
export async function suggestCategoriesWithAi(
  drafts: SmartEntryDraft[],
  ctx: SmartEntryContext
): Promise<Record<string, { category: string; subCategory: string }>> {
  const uncertain = drafts.filter((d) => d.needsCategory && d.note.trim().length >= 2);
  if (uncertain.length === 0 || !hasAnyAiKey()) return {};

  const hidden = ctx.hiddenCategoryIds || [];
  const allowedParents = [
    ...PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings' && !hidden.includes(p.id)).map((p) => ({
      id: p.id,
      nameEn: p.nameEn,
      nameBn: p.nameBn,
    })),
    ...(ctx.customParentCategories || [])
      .filter((p) => !hidden.includes(p.id))
      .map((p) => ({
        id: p.id,
        nameEn: p.nameEn || p.nameBn,
        nameBn: p.nameBn || p.nameEn,
      })),
  ];
  const validParents = new Set(allowedParents.map((p) => p.id));
  const validPairs = new Set<string>();
  const subLines: string[] = [];

  for (const p of allowedParents) {
    const subs = getSubCategoriesForParent(
      p.id,
      ctx.customCategories || [],
      ctx.customParentCategories || [],
      ctx.categoryOverrides || {}
    );
    for (const s of subs) {
      if (s.isSystem) continue;
      validPairs.add(`${p.id}::${s.id}`);
      const en = s.nameEn || s.id;
      const bn = s.nameBn || en;
      subLines.push(`${p.id}/${s.id} = ${en} / ${bn}`);
    }
  }

  const parentLines = allowedParents.map((p) => `${p.id} = ${p.nameEn} / ${p.nameBn}`);
  const itemLines = uncertain.map((d) => ({ id: d.id, note: d.note.trim() }));

  const prompt = [
    'Classify each expense item into one allowed categoryId and subCategoryId.',
    'Answer with ONLY one of the allowed ids listed below. Never invent new ids.',
    CATEGORY_CLASSIFICATION_RULE,
    `Allowed parents (id = English / Bengali): ${parentLines.join(', ')}`,
    `Allowed subs (parentId/subId = English / Bengali): ${subLines.join(', ')}`,
    `Items: ${JSON.stringify(itemLines)}`,
  ].join('\n');

  const schema = {
    type: 'OBJECT',
    properties: {
      items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            id: { type: 'STRING' },
            categoryId: { type: 'STRING', enum: Array.from(validParents) },
            subCategoryId: { type: 'STRING' },
          },
          required: ['id', 'categoryId', 'subCategoryId'],
        },
      },
    },
    required: ['items'],
  };

  const { text } = await callAiJson(prompt, schema);
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const json = (cleaned ? JSON.parse(cleaned) : {}) as {
    items?: Array<{ id?: string; categoryId?: string; subCategoryId?: string }>;
  };

  const validIds = new Set(uncertain.map((d) => d.id));
  const out: Record<string, { category: string; subCategory: string }> = {};
  for (const row of json.items || []) {
    const id = String(row?.id || '');
    const cat = String(row?.categoryId || '').trim();
    const sub = String(row?.subCategoryId || '').trim();
    if (!validIds.has(id)) continue;
    if (!validParents.has(cat)) continue;
    if (!validPairs.has(`${cat}::${sub}`)) continue;
    out[id] = { category: cat, subCategory: sub };
  }
  return out;
}

interface SegmentMeta {
  date: string | null;
  account: CashAccountId | null;
  text: string;
}

function extractMeta(segment: string, today: string): SegmentMeta {
  let text = ` ${segment} `.replace(/\s+/g, ' ').trim();
  let date: string | null = null;
  let account: CashAccountId | null = null;

  // "N days ago"
  const ago = /(?<=^|\s)(\d{1,2})\s*(?:days? ago|din age|দিন আগে)(?=$|\s)/i.exec(text);
  if (ago) {
    date = addDays(today, -Number(ago[1]));
    text = text.replace(ago[0], ' ');
  }

  for (const rule of DATE_RULES) {
    if (date) break;
    const m = rule.re.exec(text);
    if (m) {
      date = addDays(today, rule.days);
      text = text.replace(m[0], ' ');
    }
  }

  // Explicit dates: 2026-12-15, 15/12, 15/12/2026
  if (!date) {
    const iso = /(?<=^|\s)(\d{4})-(\d{2})-(\d{2})(?=$|\s)/.exec(text);
    if (iso && isValidIsoDate(iso[0].trim())) {
      date = iso[0].trim();
      text = text.replace(iso[0], ' ');
    } else {
      const dm = /(?<=^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=$|\s)/.exec(text);
      if (dm) {
        const year = dm[3] ? (dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3])) : Number(today.slice(0, 4));
        const candidate = `${year}-${String(Number(dm[2])).padStart(2, '0')}-${String(Number(dm[1])).padStart(2, '0')}`;
        if (isValidIsoDate(candidate)) {
          date = candidate;
          text = text.replace(dm[0], ' ');
        }
      }
    }
  }

  for (const rule of ACCOUNT_RULES) {
    const m = rule.re.exec(text);
    if (m) {
      account = rule.account;
      text = text.replace(m[0], ' ');
      break;
    }
  }

  if (date && date > today) date = null; // future dates are ignored
  return { date, account, text: text.replace(/\s+/g, ' ').trim() };
}

const NUMBER_RE = /^৳?(\d+(?:\.\d+)?)(k)?(?:tk|taka|bdt|টাকা)?(?:\/-)?$/i;

interface Token {
  text: string;
  amount?: number;
}

function tokenize(text: string): Token[] {
  const raw = text.split(/\s+/).filter(Boolean);
  const tokens: Token[] = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (CURRENCY_WORDS.has(t.toLowerCase())) continue; // stray currency word
    const m = NUMBER_RE.exec(t);
    if (m) {
      const next = (raw[i + 1] || '').toLowerCase();
      if (UNIT_WORDS.has(next)) {
        tokens.push({ text: t }); // a quantity ("100 ml"), not the amount
        continue;
      }
      const value = Number(m[1]) * (m[2] ? 1000 : 1);
      tokens.push({ text: t, amount: Math.round(value * 100) / 100 });
      continue;
    }
    tokens.push({ text: t });
  }
  return tokens;
}

function splitSegments(input: string): string[] {
  const protectedThousands = input.replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1');
  const coarse = protectedThousands
    .split(/\n|;|\||(?<!\d),|,(?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const out: string[] = [];
  for (const seg of coarse) {
    const parts = seg.split(/\s(?:\+|&|and|এবং|আর|ও)\s/i).map((s) => s.trim()).filter(Boolean);
    if (parts.length > 1 && parts.every((p) => /\d/.test(p))) {
      out.push(...parts);
    } else {
      out.push(seg);
    }
  }
  return out;
}

/** Splits one segment into groups when it holds several amounts ("coffee 10 rickshaw 20"). */
function groupTokens(tokens: Token[]): Token[][] {
  const amountIdx = tokens.map((t, i) => (t.amount !== undefined ? i : -1)).filter((i) => i >= 0);
  if (amountIdx.length <= 1) return [tokens];

  const amountFirst = tokens[0].amount !== undefined;
  const groups: Token[][] = [];
  if (amountFirst) {
    amountIdx.forEach((start, n) => {
      const end = n + 1 < amountIdx.length ? amountIdx[n + 1] : tokens.length;
      groups.push(tokens.slice(start, end));
    });
  } else {
    let from = 0;
    amountIdx.forEach((idx, n) => {
      const end = n === amountIdx.length - 1 ? tokens.length : idx + 1;
      groups.push(tokens.slice(from, end));
      from = end;
    });
  }
  return groups;
}

export function parseSmartEntries(input: string, ctx: SmartEntryContext): SmartEntryDraft[] {
  const normalized = toAsciiDigits(input || '').replace(/৳/g, ' ৳ ');
  const segments = splitSegments(normalized);
  const history = buildHistoryIndex(ctx.expenses);
  const drafts: SmartEntryDraft[] = [];

  for (const segment of segments) {
    const meta = extractMeta(segment, ctx.today);
    const tokens = tokenize(meta.text);
    if (tokens.length === 0) continue;

    for (const group of groupTokens(tokens)) {
      const amountToken =
        group.find((t) => t.amount !== undefined && group.indexOf(t) === (group[0].amount !== undefined ? 0 : group.length - 1)) ||
        group.find((t) => t.amount !== undefined);
      const amount = amountToken?.amount ?? null;
      const note = group
        .filter((t) => t !== amountToken)
        .map((t) => t.text)
        .join(' ')
        .replace(/^[\s,.\-:]+|[\s,.\-:]+$/g, '')
        .trim();

      const found = note ? detectCategory(note, ctx, history) : null;
      drafts.push({
        id: `se_${drafts.length}`,
        amount,
        note,
        date: meta.date || ctx.today,
        account: meta.account || ctx.defaultAccount,
        category: found?.category || 'others',
        subCategory: found?.subCategory || 'general',
        source: found?.source || 'none',
        needsCategory: !found,
      });
    }
  }
  return drafts;
}
