import {
  CashAccountId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  ExpenseEntry,
  ExpensePaymentSource,
  Language,
} from '../types';
import { getTodayISO, toEnglishDigits } from './bengali';
import {
  mapBazarL1ToTwoLevelCategory,
  normalizeBazarSearchText,
  ResolvedBazarCatalog,
} from './bazarCatalog';
import {
  BUILTIN_SUBCATEGORIES,
  getParentCategories,
  getSubCategoriesForParent,
  PARENT_CATEGORIES,
  resolveTwoLevelCategory,
} from './categories';
import { OFFLINE_SEED_KEYWORDS, SEED_WORDS } from './offlineKeywords';
import {
  getOfflineLearnSnapshot,
  isIgnoredLearnWord,
  LearnedCategoryEntry,
  normalizeLearnText,
  OfflineLearnStore,
} from './offlineLearn';
import {
  ACCOUNT_WORDS,
  capitalizeSmart,
  isBengaliScript,
  NOTE_TYPO_MAP,
  parseAccount,
  parseAmountAndDate,
} from './smartEntry';

export interface OfflineDetectContext {
  expenses: ExpenseEntry[];
  customCategories: CustomCategory[];
  customParentCategories: CustomParentCategory[];
  categoryOverrides: Record<string, CategoryOverride>;
  bazarCatalog: ResolvedBazarCatalog;
  lastUsedAccount?: ExpensePaymentSource | string;
  lang: Language;
  friends?: Array<{ name: string }>;
}

export interface CategorySuggestion {
  parentId: string;
  subId: string;
  score: number;
  reason: 'learned' | 'keyword' | 'history' | 'fallback';
}

export interface DetectedItem {
  key: string;
  rawText: string;
  note: string;
  originalText?: string;
  corrected: boolean;
  quantityText?: string;
  amount: number | null;
  missingAmount: boolean;
  account: CashAccountId;
  date: string;
  suggestions: CategorySuggestion[];
  selected: { parentId: string; subId: string };
  confidence: number;
  ambiguous: boolean;
}

interface DictEntry {
  termLower: string;
  termCollapsed: string;
  termBnNorm: string;
  phonetic: string;
  canonical: string;
  isTypoAlias: boolean;
  isBengali: boolean;
  targets: Array<{ parentId: string; subId: string; weight: number }>;
}

interface CachedDict {
  signature: string;
  expensesRef: ExpenseEntry[];
  exactMap: Map<string, DictEntry>;
  collapsedMap: Map<string, DictEntry>;
  bnNormMap: Map<string, DictEntry>;
  phoneticBuckets: Map<string, DictEntry[]>;
  englishEntries: DictEntry[];
  allKnownWordsLower: Set<string>;
  phraseTargets: Map<string, Array<{ parentId: string; subId: string; weight: number }>>;
  historyWordCats: Map<string, Map<string, number>>;
  historyNoteCats: Map<string, Map<string, number>>;
  validPairSet: Set<string>;
}

// Ordered longest-first so "litre"/"ltr" matches before "l", "gm" before "g", etc.
const UNIT_LIST = [
  'kilogram',
  'kilograms',
  'litre',
  'litres',
  'liter',
  'liters',
  'packet',
  'packets',
  'pieces',
  'piece',
  'dozen',
  'dozens',
  'grams',
  'gram',
  'hali',
  'pcs',
  'pkt',
  'ltr',
  'kg',
  'gm',
  'ml',
  'pc',
  'dz',
  'ta',
  'ti',
  'pis',
  'g',
  'l',
  'প্যাকেট',
  'লিটার',
  'কেজি',
  'গ্রাম',
  'ডজন',
  'মিলি',
  'হালি',
  'পিস',
  'টা',
  'টি',
];

const UNIT_SET = new Set(UNIT_LIST);
const UNIT_PATTERN = UNIT_LIST.map((u) =>
  u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
).join('|');

const CURRENCY_TOKENS = new Set([
  'tk',
  'tk.',
  'taka',
  'bdt',
  'টাকা',
  'টাকায়',
  'takay',
  '৳',
]);

const MULTIPLIER_TOKENS = new Set(['k', 'hajar', 'thousand', 'হাজার']);

const RELATIVE_DATE_WORDS = new Set([
  'today',
  'aj',
  'ajke',
  'আজ',
  'আজকে',
  'yesterday',
  'kal',
  'kaal',
  'gotokal',
  'gotokaal',
  'কাল',
  'গতকাল',
  'tomorrow',
  'agamikal',
  'আগামীকাল',
]);

const ACCOUNT_TOKEN_SET = new Set(
  Object.values(ACCOUNT_WORDS)
    .flat()
    .map((s) => s.toLowerCase())
);

const STOP_MATCH_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'to',
  'at',
  'in',
  'on',
  'by',
  'of',
  'ar',
  'ebong',
  'diye',
  'theke',
  'jonno',
]);

const FALLBACK_PAIR_ORDER: Array<{ parentId: string; subId: string }> = [
  { parentId: 'others', subId: 'general' },
  { parentId: 'food', subId: 'general' },
  { parentId: 'transport', subId: 'general' },
  { parentId: 'personal', subId: 'general' },
];

function collapseRepeated(s: string): string {
  return s.replace(/(.)\1+/gu, '$1');
}

function normalizeLatinToken(s: string): string {
  return toEnglishDigits(s || '')
    .toLowerCase()
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/**
 * Phonetic key for Banglish / English words:
 * lowercase; ph->f; c before e/i/y -> s; otherwise c/q/ck->k; z->j; w->v; x->ks;
 * collapse doubled letters; drop vowels except the first letter.
 */
export function phoneticKey(raw: string): string {
  let s = toEnglishDigits(raw || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (!s) return '';
  s = s
    .replace(/ph/g, 'f')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/ck/g, 'k')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/(.)\1+/g, '$1');
  if (s.length <= 1) return s;
  return s[0] + s.slice(1).replace(/[aeiou]/g, '');
}

/**
 * Optimal String Alignment / Damerau-Levenshtein distance (adjacent transposition = 1 edit).
 */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (a === b) return 0;
  if (m === 0) return n;
  if (n === 0) return m;

  const d: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, d[i - 2][j - 2] + 1);
      }
      d[i][j] = val;
    }
  }
  return d[m][n];
}

export function diceBigramSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
  }
  let hits = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const cnt = bigramsA.get(bg) || 0;
    if (cnt > 0) {
      bigramsA.set(bg, cnt - 1);
      hits += 1;
    }
  }
  return (2 * hits) / (a.length - 1 + (b.length - 1));
}

function shiftTodayISO(days: number): string {
  const [y, m, d] = getTodayISO().split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function isSimpleNumberToken(tok: string): boolean {
  return /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(toEnglishDigits(tok));
}

function isAttachedQuantityToken(tok: string): boolean {
  const en = toEnglishDigits(tok).toLowerCase();
  const re = new RegExp(`^\\d+(?:\\.\\d+)?(?:${UNIT_PATTERN})$`, 'iu');
  return re.test(en);
}

function isAttachedCurrencyToken(tok: string): boolean {
  const en = toEnglishDigits(tok).toLowerCase();
  return (
    /^৳\d+(?:\.\d+)?$/i.test(en) ||
    /^\d+(?:\.\d+)?(?:tk|taka|bdt|k|টাকা)$/iu.test(en)
  );
}

/**
 * 3.1 Split input text into item chunks.
 */
function splitInputChunks(rawInput: string): string[] {
  const primaryParts = rawInput
    .split(/(?:,|;|\+|\r?\n|\s+(?:and|ar|এবং|আর)\s+)/iu)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];

  for (const part of primaryParts) {
    const tokens = part.split(/\s+/).filter(Boolean);
    if (tokens.length <= 2) {
      chunks.push(part);
      continue;
    }

    const subChunks: string[] = [];
    let current: string[] = [];
    let seenAmountNum = false;
    let hasWordInChunk = false;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const nextTok = tokens[i + 1] ? toEnglishDigits(tokens[i + 1]).toLowerCase() : '';
      const tokLower = toEnglishDigits(tok).toLowerCase().replace(/^[,.;:!?]+|[,.;:!?]+$/g, '');

      const isAttachedQty = isAttachedQuantityToken(tok);
      const isSimpleNum = isSimpleNumberToken(tok);
      const nextIsUnit = Boolean(nextTok && UNIT_SET.has(nextTok));
      const isModifierWord =
        CURRENCY_TOKENS.has(tokLower) ||
        MULTIPLIER_TOKENS.has(tokLower) ||
        UNIT_SET.has(tokLower) ||
        ACCOUNT_TOKEN_SET.has(tokLower) ||
        RELATIVE_DATE_WORDS.has(tokLower);

      const isStandaloneAmountNumber =
        isAttachedCurrencyToken(tok) || (isSimpleNum && !nextIsUnit && !isAttachedQty);

      if (
        seenAmountNum &&
        hasWordInChunk &&
        !isModifierWord &&
        !isSimpleNum &&
        !isAttachedQty &&
        !isAttachedCurrencyToken(tok)
      ) {
        subChunks.push(current.join(' '));
        current = [tok];
        seenAmountNum = false;
        hasWordInChunk = true;
        continue;
      }

      current.push(tok);
      if (isStandaloneAmountNumber) {
        seenAmountNum = true;
      } else if (!isModifierWord && !isSimpleNum && !isAttachedQty) {
        hasWordInChunk = true;
      }
    }

    if (current.length > 0) {
      subChunks.push(current.join(' '));
    }
    chunks.push(...subChunks);
  }

  return chunks;
}

// =============================================================================
// Dictionary cache builder
// =============================================================================

let cachedDict: CachedDict | null = null;

function computeSignature(ctx: OfflineDetectContext): string {
  const exps = ctx.expenses || [];
  const lastExp = exps[exps.length - 1];
  const firstExp = exps[0];
  return [
    exps.length,
    firstExp?.id || '',
    lastExp?.id || '',
    lastExp?.createdAt || 0,
    ctx.customCategories.length,
    ctx.customCategories.map((c) => `${c.id}:${c.nameEn}:${c.nameBn}`).join('|'),
    ctx.customParentCategories.length,
    ctx.customParentCategories.map((p) => `${p.id}:${p.nameEn}:${p.nameBn}`).join('|'),
    Object.keys(ctx.categoryOverrides || {}).length,
    ctx.bazarCatalog.l3.length,
    ctx.lang,
  ].join('::');
}

function addDictTerm(
  dict: {
    exactMap: Map<string, DictEntry>;
    collapsedMap: Map<string, DictEntry>;
    bnNormMap: Map<string, DictEntry>;
    phoneticBuckets: Map<string, DictEntry[]>;
    englishEntries: DictEntry[];
    allKnownWordsLower: Set<string>;
    phraseTargets: Map<string, Array<{ parentId: string; subId: string; weight: number }>>;
    validPairSet: Set<string>;
  },
  rawTerm: string,
  canonical: string,
  parentId: string,
  subId: string,
  weight: number,
  isTypoAlias = false
): void {
  const trimmed = (rawTerm || '').trim();
  if (!trimmed || !parentId) return;
  const pairKey = `${parentId}::${subId || 'general'}`;
  if (!dict.validPairSet.has(pairKey)) return;

  const isBn = isBengaliScript(trimmed);
  const termLower = toEnglishDigits(trimmed).toLowerCase();

  if (termLower.includes(' ')) {
    const existingList = dict.phraseTargets.get(termLower) || [];
    const found = existingList.find(
      (t) => t.parentId === parentId && t.subId === subId
    );
    if (found) {
      found.weight = Math.max(found.weight, weight);
    } else {
      existingList.push({ parentId, subId, weight });
      dict.phraseTargets.set(termLower, existingList);
    }
  }

  if (!isBn && !isTypoAlias && canonical) {
    dict.allKnownWordsLower.add(normalizeLatinToken(canonical));
    dict.allKnownWordsLower.add(termLower);
  }

  const termKey = termLower;
  let entry = dict.exactMap.get(termKey);
  if (!entry) {
    const collapsed = isBn ? termKey : collapseRepeated(termKey);
    const bnNorm = isBn ? normalizeBazarSearchText(termKey) : '';
    const pk = isBn ? '' : phoneticKey(termKey);
    entry = {
      termLower: termKey,
      termCollapsed: collapsed,
      termBnNorm: bnNorm,
      phonetic: pk,
      canonical: canonical || (isBn ? trimmed : capitalizeSmart(trimmed)),
      isTypoAlias,
      isBengali: isBn,
      targets: [],
    };
    dict.exactMap.set(termKey, entry);
    if (!isBn) {
      dict.englishEntries.push(entry);
      if (collapsed && !dict.collapsedMap.has(collapsed)) {
        dict.collapsedMap.set(collapsed, entry);
      }
      if (pk) {
        const list = dict.phoneticBuckets.get(pk) || [];
        list.push(entry);
        dict.phoneticBuckets.set(pk, list);
      }
    } else if (bnNorm && !dict.bnNormMap.has(bnNorm)) {
      dict.bnNormMap.set(bnNorm, entry);
    }
  } else if (!isTypoAlias && entry.isTypoAlias && canonical) {
    entry.canonical = canonical;
    entry.isTypoAlias = false;
  }

  const existingTarget = entry.targets.find(
    (t) => t.parentId === parentId && t.subId === subId
  );
  if (existingTarget) {
    existingTarget.weight = Math.max(existingTarget.weight, weight);
  } else {
    entry.targets.push({ parentId, subId, weight });
  }
}

function getOrBuildDict(ctx: OfflineDetectContext): CachedDict {
  const sig = computeSignature(ctx);
  if (
    cachedDict &&
    cachedDict.signature === sig &&
    cachedDict.expensesRef === ctx.expenses
  ) {
    return cachedDict;
  }

  const validPairSet = new Set<string>();
  const parents = getParentCategories(
    ctx.customParentCategories,
    ctx.categoryOverrides,
    [],
    {},
    false,
    true
  );
  for (const p of parents) {
    validPairSet.add(`${p.id}::general`);
    const subs = getSubCategoriesForParent(
      p.id,
      ctx.customCategories,
      ctx.customParentCategories,
      ctx.categoryOverrides,
      [],
      {},
      true
    );
    for (const s of subs) {
      validPairSet.add(`${p.id}::${s.id}`);
    }
  }

  const builder = {
    exactMap: new Map<string, DictEntry>(),
    collapsedMap: new Map<string, DictEntry>(),
    bnNormMap: new Map<string, DictEntry>(),
    phoneticBuckets: new Map<string, DictEntry[]>(),
    englishEntries: [] as DictEntry[],
    allKnownWordsLower: new Set<string>(),
    phraseTargets: new Map<
      string,
      Array<{ parentId: string; subId: string; weight: number }>
    >(),
    validPairSet,
  };

  // 1) Offline seed keywords (first so clean Banglish/English canonical names stay intact)
  for (const seed of OFFLINE_SEED_KEYWORDS) {
    for (const term of seed.terms) {
      const termClean = term.trim();
      const termLower = termClean.toLowerCase();
      const canonicalCleanLower = seed.canonical.toLowerCase();
      const isSingleWord = !termLower.includes(' ');
      const looksLikeStandard =
        termLower === canonicalCleanLower ||
        (isSingleWord &&
          !Object.prototype.hasOwnProperty.call(NOTE_TYPO_MAP, termLower) &&
          !['cofi', 'cofee', 'coffe', 'kofi', 'kafi', 'coffie', 'ricsa', 'ricsha', 'riksha', 'rikshaw', 'ricksha', 'rickshw', 'mobail', 'rechage', 'rechrge', 'internat', 'internt', 'elctricity', 'eletricity', 'medisin', 'medicin', 'medicen', 'docter', 'doctr', 'tuision', 'tution', 'shooping', 'shoping', 'brekfast', 'breakfst', 'luch', 'dinneer', 'diner', 'snaks', 'snak', 'silindar', 'shingara', 'fuska', 'porota', 'parota', 'bas', 'lonch', 'selun', 'gash'].includes(
            termLower
          ));

      const canonicalForTerm = isBengaliScript(termClean)
        ? termClean
        : looksLikeStandard
          ? capitalizeSmart(termClean)
          : seed.canonical;

      addDictTerm(
        builder,
        termClean,
        canonicalForTerm,
        seed.parentId,
        seed.subId,
        seed.priority ?? 9,
        !looksLikeStandard && !isBengaliScript(termClean)
      );
    }
  }

  // 2) Categories, sub-categories, aliases, custom categories, overrides
  for (const p of parents) {
    addDictTerm(builder, p.nameEn, capitalizeSmart(p.nameEn), p.id, 'general', 7);
    addDictTerm(builder, p.nameBn, p.nameBn, p.id, 'general', 7);

    const subs = getSubCategoriesForParent(
      p.id,
      ctx.customCategories,
      ctx.customParentCategories,
      ctx.categoryOverrides,
      [],
      {},
      true
    );
    for (const s of subs) {
      if (s.id !== 'general') {
        addDictTerm(builder, s.nameEn, capitalizeSmart(s.nameEn), p.id, s.id, 9);
        addDictTerm(builder, s.nameBn, s.nameBn, p.id, s.id, 9);
      }
      const builtinDef = BUILTIN_SUBCATEGORIES.find(
        (b) => b.parentId === p.id && b.id === s.id
      );
      if (builtinDef?.aliases) {
        for (const al of builtinDef.aliases) {
          addDictTerm(
            builder,
            al,
            isBengaliScript(al) ? al : capitalizeSmart(al),
            p.id,
            s.id,
            8
          );
        }
      }
    }
  }

  // 3) Bazar catalog L3/L2/L1 items
  for (const l3 of ctx.bazarCatalog.l3) {
    const mapped = mapBazarL1ToTwoLevelCategory(l3.l1Id, l3.l2Id);
    const parentId = mapped.category;
    const subId = mapped.subCategory || 'general';
    if (l3.nameEn) {
      for (const word of l3.nameEn.split(/[/,&()]+/)) {
        const w = word.trim();
        if (w.length >= 3) {
          addDictTerm(builder, w, capitalizeSmart(w), parentId, subId, 7);
        }
      }
    }
    if (l3.nameBn) {
      for (const word of l3.nameBn.split(/[/,&()]+/)) {
        const w = word.trim();
        if (w.length >= 2) {
          addDictTerm(builder, w, w, parentId, subId, 7);
        }
      }
    }
    if (l3.aliases) {
      for (const al of l3.aliases) {
        if (al.trim()) {
          addDictTerm(
            builder,
            al.trim(),
            isBengaliScript(al) ? al.trim() : capitalizeSmart(al.trim()),
            parentId,
            subId,
            6
          );
        }
      }
    }
  }

  // 4) NOTE_TYPO_MAP from smartEntry.ts (only fill entries not already specialized cleanly)
  for (const [typo, fixed] of Object.entries(NOTE_TYPO_MAP)) {
    const typoLower = typo.toLowerCase();
    const fixedLower = fixed.toLowerCase();
    if (builder.exactMap.has(typoLower)) continue;
    const targetFromFixed = builder.exactMap.get(fixedLower)?.targets[0];
    if (targetFromFixed) {
      addDictTerm(
        builder,
        typoLower,
        fixed,
        targetFromFixed.parentId,
        targetFromFixed.subId,
        8,
        true
      );
    } else {
      builder.allKnownWordsLower.add(fixedLower);
    }
  }

  // 5) Last 500 expenses history word/note -> category frequencies + vocabulary
  const historyWordCats = new Map<string, Map<string, number>>();
  const historyNoteCats = new Map<string, Map<string, number>>();
  const recentExpenses = (ctx.expenses || []).slice(-500);
  for (const exp of recentExpenses) {
    if (!exp || !exp.note || !exp.note.trim()) continue;
    if (exp.category === 'system' || exp.category === 'savings') continue;
    const resolved = resolveTwoLevelCategory(
      exp.category,
      exp.subCategory,
      ctx.customCategories,
      ctx.customParentCategories
    );
    const pairKey = `${resolved.category}::${resolved.subCategory}`;
    if (!validPairSet.has(pairKey)) continue;

    const normNote = normalizeLearnText(exp.note);
    if (!normNote) continue;

    let noteMap = historyNoteCats.get(normNote);
    if (!noteMap) {
      noteMap = new Map();
      historyNoteCats.set(normNote, noteMap);
    }
    noteMap.set(pairKey, (noteMap.get(pairKey) || 0) + 1);

    for (const tok of normNote.split(/\s+/)) {
      if (isIgnoredLearnWord(tok)) continue;
      let wMap = historyWordCats.get(tok);
      if (!wMap) {
        wMap = new Map();
        historyWordCats.set(tok, wMap);
      }
      wMap.set(pairKey, (wMap.get(pairKey) || 0) + 1);
      if (!isBengaliScript(tok) && tok.length >= 3) {
        builder.allKnownWordsLower.add(tok);
      }
    }
  }

  // 5b) Plain-English spelling-only seed words (never attached to categories)
  for (const word of SEED_WORDS) {
    const termLower = word.trim().toLowerCase();
    if (!termLower || builder.exactMap.has(termLower)) continue;
    const collapsed = collapseRepeated(termLower);
    const pk = phoneticKey(termLower);
    const entry: DictEntry = {
      termLower,
      termCollapsed: collapsed,
      termBnNorm: '',
      phonetic: pk,
      canonical: capitalizeSmart(termLower),
      isTypoAlias: false,
      isBengali: false,
      targets: [],
    };
    builder.exactMap.set(termLower, entry);
    builder.englishEntries.push(entry);
    builder.allKnownWordsLower.add(termLower);
    if (collapsed && !builder.collapsedMap.has(collapsed)) {
      builder.collapsedMap.set(collapsed, entry);
    }
    if (pk) {
      const list = builder.phoneticBuckets.get(pk) || [];
      list.push(entry);
      builder.phoneticBuckets.set(pk, list);
    }
  }

  cachedDict = {
    signature: sig,
    expensesRef: ctx.expenses,
    ...builder,
    historyWordCats,
    historyNoteCats,
  };
  return cachedDict;
}

export function isDictionaryWord(
  word: string,
  ctx: OfflineDetectContext
): boolean {
  const dict = getOrBuildDict(ctx);
  const clean = normalizeLatinToken(word);
  if (!clean) return false;
  if (dict.allKnownWordsLower.has(clean)) return true;
  if (dict.exactMap.has(clean)) return true;
  if (isBengaliScript(clean) && dict.bnNormMap.has(normalizeBazarSearchText(clean))) {
    return true;
  }
  return false;
}

// =============================================================================
// 3.3 Word matching & spelling correction
// =============================================================================

interface WordMatchResult {
  displayWord: string;
  matchedTerm: string;
  changedSpelling: boolean;
  matchScore: number;
  targets: Array<{ parentId: string; subId: string; weight: number }>;
}

function matchWord(
  rawToken: string,
  dict: CachedDict,
  learnStore: OfflineLearnStore,
  strictMode = false
): WordMatchResult {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return {
      displayWord: '',
      matchedTerm: '',
      changedSpelling: false,
      matchScore: 0,
      targets: [],
    };
  }

  // Never auto-correct Bengali words; match against bn dictionary & norm
  if (isBengaliScript(trimmed)) {
    const cleanBn = trimmed.replace(/[।,.;:!?]+$/u, '');
    const lowerBn = cleanBn.toLowerCase();
    const normBn = normalizeBazarSearchText(lowerBn);
    const hit = dict.exactMap.get(lowerBn) || dict.bnNormMap.get(normBn);
    return {
      displayWord: cleanBn,
      matchedTerm: lowerBn,
      changedSpelling: false,
      matchScore: hit ? 1.0 : 0,
      targets: hit ? hit.targets : [],
    };
  }

  const lower = normalizeLatinToken(trimmed);
  if (!lower || /^\d+(?:\.\d+)?$/.test(lower)) {
    return {
      displayWord: trimmed,
      matchedTerm: lower,
      changedSpelling: false,
      matchScore: 0,
      targets: [],
    };
  }

  // Never auto-correct 1-2 letter words
  if (lower.length < 3) {
    const exactShort = dict.exactMap.get(lower);
    return {
      displayWord: exactShort ? exactShort.canonical : capitalizeSmart(trimmed),
      matchedTerm: lower,
      changedSpelling: false,
      matchScore: exactShort ? 1.0 : 0,
      targets: exactShort ? exactShort.targets : [],
    };
  }

  // 0) Learned user alias (applied first so user corrections always win)
  const learnedAlias = learnStore.aliases[lower];
  if (learnedAlias) {
    const targetCanonicalLower = normalizeLatinToken(learnedAlias);
    const targetEntry = dict.exactMap.get(targetCanonicalLower);
    return {
      displayWord: capitalizeSmart(learnedAlias),
      matchedTerm: targetCanonicalLower,
      changedSpelling: targetCanonicalLower !== lower,
      matchScore: 1.0,
      targets: targetEntry ? targetEntry.targets : [],
    };
  }

  // 1) Exact match
  const exact = dict.exactMap.get(lower);
  if (exact) {
    const canonLower = exact.canonical.toLowerCase();
    const isGenuineCorrection =
      canonLower !== lower && exact.isTypoAlias;
    return {
      displayWord: exact.canonical,
      matchedTerm: exact.termLower,
      changedSpelling: isGenuineCorrection,
      matchScore: 1.0,
      targets: exact.targets,
    };
  }

  // Skip fuzzy matching on pure stop words
  if (STOP_MATCH_WORDS.has(lower)) {
    return {
      displayWord: lower,
      matchedTerm: lower,
      changedSpelling: false,
      matchScore: 0,
      targets: [],
    };
  }

  // 2) Collapsed repeated letters exact match (e.g. "coffeee" -> "Coffee")
  const collapsed = collapseRepeated(lower);
  const collapsedHit = dict.collapsedMap.get(collapsed);
  if (collapsedHit) {
    const canonLower = collapsedHit.canonical.toLowerCase();
    return {
      displayWord: collapsedHit.canonical,
      matchedTerm: collapsedHit.termLower,
      changedSpelling: canonLower !== lower,
      matchScore: 0.95,
      targets: collapsedHit.targets,
    };
  }

  // 3) Combined fuzzy scoring: prefix (0.85), phonetic (0.8), Damerau-Levenshtein, Dice bigram tie-breaker
  const pk = phoneticKey(lower);
  const allowedDist = lower.length <= 4 ? 1 : lower.length <= 7 ? 2 : 3;

  let bestEntry: DictEntry | null = null;
  let bestScore = 0;
  let bestTie = 0;

  // Check candidate pool: dictionary English entries
  for (const cand of dict.englishEntries) {
    const target = cand.termLower;
    if (target.length < 3) continue;
    const isRawPrefix = target.startsWith(lower) && lower.length >= 3;
    const isPrefix = strictMode
      ? isRawPrefix && lower.length >= 5 && lower.length / target.length >= 0.7
      : isRawPrefix;
    const isSamePhonetic = Boolean(pk && cand.phonetic && pk === cand.phonetic);

    const maxLen = Math.max(lower.length, target.length);
    let dist = maxLen;
    if (Math.abs(lower.length - target.length) <= allowedDist) {
      dist = damerauLevenshtein(lower, target);
    }
    const editOk = dist <= allowedDist;
    const editScore = editOk ? 1 - dist / maxLen : 0;

    if (!isPrefix && !isSamePhonetic && !editOk) continue;

    let score = editScore;
    if (isPrefix) score = Math.max(score, 0.85);
    if (isSamePhonetic) score = Math.max(score, 0.8);
    // Boost canonical words over typo aliases when scoring fuzzy matches
    const nonTypoBonus = cand.isTypoAlias ? 0 : 0.03;
    const dice = diceBigramSimilarity(lower, target);
    const phoneticEditBoost = isSamePhonetic && editOk ? 0.05 : 0;
    const tie = dice + phoneticEditBoost + nonTypoBonus;

    if (
      score > bestScore ||
      (Math.abs(score - bestScore) < 0.005 && tie > bestTie)
    ) {
      bestScore = score;
      bestTie = tie;
      bestEntry = cand;
    }
  }

  const minScore = strictMode ? 0.8 : 0.7;
  const allowStrictFuzzy =
    !strictMode ||
    bestScore >= 0.84 ||
    (bestEntry !== null &&
      (lower.length >= 5 ||
        Boolean(pk && bestEntry.phonetic && pk === bestEntry.phonetic)));
  if (bestEntry && bestScore >= minScore && allowStrictFuzzy) {
    const canonLower = bestEntry.canonical.toLowerCase();
    return {
      displayWord: bestEntry.canonical,
      matchedTerm: bestEntry.termLower,
      changedSpelling: canonLower !== lower,
      matchScore: bestScore,
      targets: bestEntry.targets,
    };
  }

  // Fallback: keep user's typed word capitalized (no correction made)
  return {
    displayWord: capitalizeSmart(trimmed),
    matchedTerm: lower,
    changedSpelling: false,
    matchScore: 0,
    targets: [],
  };
}

// =============================================================================
// 3.2 Chunk parsing: date, account, quantity, amount, words
// =============================================================================

interface ParsedChunkFields {
  quantityText?: string;
  amount: number | null;
  missingAmount: boolean;
  explicitAccount: CashAccountId | null;
  date: string;
  itemTokens: string[];
}

function parseChunkFields(rawChunk: string): ParsedChunkFields {
  let working = rawChunk.trim();
  let explicitDate: string | null = null;

  // Support Banglish "kal" / "kaal" / "কাল" -> yesterday
  const kalMatch = working.match(/(?:^|[\s,;])(kal|kaal|কাল)(?=$|[\s,;])/iu);
  if (kalMatch) {
    explicitDate = shiftTodayISO(-1);
    working = working.replace(/(?:^|[\s,;])(kal|kaal|কাল)(?=$|[\s,;])/iu, ' ').trim();
  }

  // Reuse parseAmountAndDate & parseAccount from smartEntry.ts for dates & accounts
  const parsedBase = parseAmountAndDate(working);
  if (!explicitDate && parsedBase.date) {
    explicitDate = parsedBase.date;
  }

  const accRes = parseAccount(working);
  const explicitAccount = accRes.account;

  // Strip matched account tokens from working
  for (const accWord of accRes.matched) {
    const esc = accWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    working = working
      .replace(new RegExp(`(^|[\\s,;])${esc}(?=$|[\\s,;])`, 'giu'), ' ')
      .trim();
  }

  // Strip date words handled by parseAmountAndDate (only non-numeric matchedTokens so quantities/amounts remain)
  for (const tok of parsedBase.matchedTokens) {
    const clean = toEnglishDigits(tok).trim();
    if (!/^\d/.test(clean)) {
      const esc = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      working = working.replace(new RegExp(esc, 'giu'), ' ');
    }
  }
  working = working.replace(/\s+/g, ' ').trim();

  // Extract quantity BEFORE amount ("3kg", "3 kg", "3 ta", "৩ কেজি")
  const qtyRegex = new RegExp(
    `(?:^|\\s)([0-9০-৯]+(?:\\.[0-9০-৯]+)?\\s*(?:${UNIT_PATTERN}))(?=$|[\\s,;])`,
    'giu'
  );
  const qtyParts: string[] = [];
  working = working
    .replace(qtyRegex, (_m, qGroup: string) => {
      const normalizedQ = toEnglishDigits(qGroup).replace(/\s+/g, ' ').trim();
      qtyParts.push(normalizedQ);
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();

  const quantityText = qtyParts.length > 0 ? qtyParts.join(' ') : undefined;

  // Amount rule in priority order:
  // (1) number with tk/taka/৳/টাকা or multiplier (k/hajar/thousand)
  // (2) LAST standalone number (not quantity & not date)
  // (3) single standalone number
  const workingDigits = toEnglishDigits(working);
  const numRegex = /(?:৳\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k|hajar|thousand|হাজার)?/giu;
  interface AmtCandidate {
    amount: number;
    hasCurrency: boolean;
    hasMultiplier: boolean;
    start: number;
    end: number;
  }
  const candidates: AmtCandidate[] = [];
  let match: RegExpExecArray | null;
  while ((match = numRegex.exec(workingDigits))) {
    const rawNum = Number(match[1].replace(/,/g, ''));
    if (!Number.isFinite(rawNum) || rawNum <= 0) continue;
    const hasMultiplier = Boolean(match[2]);
    const val = hasMultiplier ? rawNum * 1000 : rawNum;
    const end = match.index + match[0].length;
    const before = workingDigits.slice(Math.max(0, match.index - 4), match.index).toLowerCase();
    const after = workingDigits.slice(end, end + 10).toLowerCase().trim();
    const hasPrefixSymbol = match[0].trim().startsWith('৳') || before.endsWith('৳');
    const hasAfterCurrency = Array.from(CURRENCY_TOKENS).some((cw) =>
      after.startsWith(cw)
    );
    const hasBeforeCurrency = Array.from(CURRENCY_TOKENS).some((cw) =>
      before.trim().endsWith(cw)
    );
    candidates.push({
      amount: Math.round(val * 100) / 100,
      hasCurrency: hasPrefixSymbol || hasAfterCurrency || hasBeforeCurrency,
      hasMultiplier,
      start: match.index,
      end,
    });
  }

  let amount: number | null = null;
  if (candidates.length > 0) {
    const currencyHit = candidates.find((c) => c.hasCurrency || c.hasMultiplier);
    const chosen = currencyHit || candidates[candidates.length - 1];
    amount = chosen.amount;
    working = `${workingDigits.slice(0, chosen.start)} ${workingDigits.slice(
      chosen.end
    )}`;
  }

  // Strip stray currency words & ৳
  for (const cw of Array.from(CURRENCY_TOKENS).sort((a, b) => b.length - a.length)) {
    if (cw === '৳') continue;
    const esc = cw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    working = working.replace(
      new RegExp(`(?:^|[\\s,;])${esc}(?=$|[\\s,;])`, 'giu'),
      ' '
    );
  }
  working = working.replace(/৳/g, ' ').replace(/\s+/g, ' ').trim();

  const itemTokens = working.split(/\s+/).filter(Boolean);

  return {
    quantityText,
    amount,
    missingAmount: amount === null || amount <= 0,
    explicitAccount,
    date: explicitDate || getTodayISO(),
    itemTokens,
  };
}

// =============================================================================
// 3.4 Category Suggestion Scoring
// =============================================================================

function recencyBonus(lastUsed: number, now: number): number {
  if (!lastUsed) return 0;
  const ageDays = Math.max(0, (now - lastUsed) / 86400000);
  return 1 / (1 + ageDays * 0.05);
}

function buildSuggestions(
  correctedNoteBase: string,
  originalBase: string,
  wordResults: WordMatchResult[],
  dict: CachedDict,
  learnStore: OfflineLearnStore
): { suggestions: CategorySuggestion[]; confidence: number; ambiguous: boolean } {
  const now = Date.now();
  const scoreMap = new Map<
    string,
    { parentId: string; subId: string; score: number; reason: CategorySuggestion['reason'] }
  >();

  const addCandidate = (
    parentId: string,
    subId: string,
    delta: number,
    reason: CategorySuggestion['reason']
  ) => {
    const p = parentId || 'others';
    const s = subId || 'general';
    const key = `${p}::${s}`;
    if (!dict.validPairSet.has(key)) return;
    if (p === 'system' || p === 'savings') return;

    const existing = scoreMap.get(key);
    if (existing) {
      existing.score += delta;
      // Prefer 'learned' or higher-priority reason
      if (reason === 'learned') existing.reason = 'learned';
    } else {
      scoreMap.set(key, { parentId: p, subId: s, score: delta, reason });
    }
  };

  // 1) Learned store: full note match + per-word matches (highest weight)
  const normCorrectedNote = normalizeLearnText(correctedNoteBase);
  const normOrigNote = normalizeLearnText(originalBase);

  const applyLearnedNote = (noteKey: string) => {
    const hit: LearnedCategoryEntry | undefined = noteKey
      ? learnStore.notes[noteKey]
      : undefined;
    if (hit) {
      const s = 55 + Math.min(45, hit.count * 8) + recencyBonus(hit.lastUsed, now) * 6;
      addCandidate(hit.parentId, hit.subId, s, 'learned');
    }
  };
  applyLearnedNote(normCorrectedNote);
  if (normOrigNote && normOrigNote !== normCorrectedNote) {
    applyLearnedNote(normOrigNote);
  }

  const checkedLearnWords = new Set<string>();
  const learnWordCandidates: string[] = [];
  for (const wr of wordResults) {
    if (wr.matchedTerm) learnWordCandidates.push(wr.matchedTerm);
    const dispLower = normalizeLearnText(wr.displayWord);
    if (dispLower) learnWordCandidates.push(dispLower);
  }
  if (normOrigNote) {
    for (const w of normOrigNote.split(/\s+/)) learnWordCandidates.push(w);
  }
  for (const w of learnWordCandidates) {
    if (!w || checkedLearnWords.has(w) || isIgnoredLearnWord(w)) continue;
    checkedLearnWords.add(w);
    const entries = learnStore.words[w];
    if (entries) {
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const rankBoost = i === 0 ? 1 : 0.6;
        const s =
          (30 + Math.min(35, e.count * 7) + recencyBonus(e.lastUsed, now) * 4) *
          rankBoost;
        addCandidate(e.parentId, e.subId, s, 'learned');
      }
    }
  }

  // 2) Phrase & keyword dictionary matches
  if (normCorrectedNote && dict.phraseTargets.has(normCorrectedNote)) {
    for (const t of dict.phraseTargets.get(normCorrectedNote)!) {
      addCandidate(t.parentId, t.subId, 26 + t.weight, 'keyword');
    }
  }
  if (
    normOrigNote &&
    normOrigNote !== normCorrectedNote &&
    dict.phraseTargets.has(normOrigNote)
  ) {
    for (const t of dict.phraseTargets.get(normOrigNote)!) {
      addCandidate(t.parentId, t.subId, 24 + t.weight, 'keyword');
    }
  }

  for (const wr of wordResults) {
    if (wr.matchScore <= 0 || wr.targets.length === 0) continue;
    for (const t of wr.targets) {
      const s = wr.matchScore * 16 + t.weight;
      addCandidate(t.parentId, t.subId, s, 'keyword');
    }
  }

  // 3) Past expense history fallback frequencies
  if (normCorrectedNote && dict.historyNoteCats.has(normCorrectedNote)) {
    const m = dict.historyNoteCats.get(normCorrectedNote)!;
    for (const [pairKey, count] of m.entries()) {
      const [p, s] = pairKey.split('::');
      addCandidate(p, s, Math.min(20, count * 4), 'history');
    }
  }
  for (const w of checkedLearnWords) {
    const m = dict.historyWordCats.get(w);
    if (!m) continue;
    for (const [pairKey, count] of m.entries()) {
      const [p, s] = pairKey.split('::');
      addCandidate(p, s, Math.min(16, count * 3), 'history');
    }
  }

  const ranked = Array.from(scoreMap.values()).sort((a, b) => b.score - a.score);
  const topThree: CategorySuggestion[] = ranked.slice(0, 3);

  // Compute ambiguity before appending fallback placeholders
  const topScore = ranked[0]?.score ?? 0;
  const secondScore = ranked[1]?.score ?? 0;
  const ambiguous =
    ranked.length >= 2 &&
    topScore > 0 &&
    secondScore > 0 &&
    (topScore - secondScore) / topScore <= 0.15;

  // Ensure others > general fallback when no match, or fill up to 3 chips for quick tap
  if (topThree.length === 0) {
    topThree.push({
      parentId: 'others',
      subId: 'general',
      score: 0,
      reason: 'fallback',
    });
  }

  const usedKeys = new Set(topThree.map((s) => `${s.parentId}::${s.subId}`));
  for (const fb of FALLBACK_PAIR_ORDER) {
    if (topThree.length >= 3) break;
    const key = `${fb.parentId}::${fb.subId}`;
    if (!usedKeys.has(key) && dict.validPairSet.has(key)) {
      topThree.push({
        parentId: fb.parentId,
        subId: fb.subId,
        score: 0,
        reason: 'fallback',
      });
      usedKeys.add(key);
    }
  }

  const confidence = topScore <= 0 ? 0 : Math.min(1, Math.round((topScore / 28) * 100) / 100);

  return {
    suggestions: topThree,
    confidence,
    ambiguous,
  };
}

// =============================================================================
// Public API: detectEntries
// =============================================================================

export function detectEntries(
  text: string,
  ctx: OfflineDetectContext
): DetectedItem[] {
  const raw = (text || '').trim();
  if (!raw) return [];

  const chunks = splitInputChunks(raw);
  if (chunks.length === 0) return [];

  const dict = getOrBuildDict(ctx);
  const learnStore = getOfflineLearnSnapshot();

  const defaultAccount: CashAccountId =
    ctx.lastUsedAccount === 'bkash' ||
    ctx.lastUsedAccount === 'bank' ||
    ctx.lastUsedAccount === 'cash'
      ? ctx.lastUsedAccount
      : 'cash';

  const parsedChunks = chunks.map((rawChunk) => ({
    rawChunk,
    fields: parseChunkFields(rawChunk),
  }));

  // Propagate a single trailing/shared explicit account across multi-item lines
  // (e.g. "ruti 20 dim 3 ta 36 bkash" -> both items get bkash)
  const distinctExplicitAccounts = new Set<CashAccountId>();
  for (const pc of parsedChunks) {
    if (pc.fields.explicitAccount) {
      distinctExplicitAccounts.add(pc.fields.explicitAccount);
    }
  }
  const sharedExplicitAccount =
    distinctExplicitAccounts.size === 1
      ? Array.from(distinctExplicitAccounts)[0]
      : null;

  const items: DetectedItem[] = [];

  for (let i = 0; i < parsedChunks.length; i++) {
    const { rawChunk, fields } = parsedChunks[i];

    // Skip empty punctuation chunks that have neither words nor amount
    if (fields.itemTokens.length === 0 && fields.amount === null && !fields.quantityText) {
      continue;
    }

    const wordResults = fields.itemTokens.map((tok) =>
      matchWord(tok, dict, learnStore)
    );

    const correctedWords = wordResults
      .map((w) => w.displayWord)
      .filter(Boolean);
    const originalWords = fields.itemTokens;
    const baseNote = correctedWords.join(' ').replace(/\s+/g, ' ').trim();
    const origBaseNote = originalWords.join(' ').replace(/\s+/g, ' ').trim();

    const corrected = wordResults.some((w) => w.changedSpelling);
    const noteWithQty = [baseNote, fields.quantityText]
      .filter(Boolean)
      .join(' ')
      .trim();

    const { suggestions, confidence, ambiguous } = buildSuggestions(
      baseNote,
      origBaseNote,
      wordResults,
      dict,
      learnStore
    );

    const top = suggestions[0] || {
      parentId: 'others',
      subId: 'general',
    };

    const account =
      fields.explicitAccount || sharedExplicitAccount || defaultAccount;

    items.push({
      key: `det_${i}_${rawChunk.slice(0, 16)}`,
      rawText: rawChunk,
      note: noteWithQty,
      originalText: corrected ? origBaseNote : undefined,
      corrected,
      quantityText: fields.quantityText,
      amount: fields.amount,
      missingAmount: fields.missingAmount,
      account,
      date: fields.date,
      suggestions,
      selected: { parentId: top.parentId, subId: top.subId },
      confidence,
      ambiguous,
    });
  }

  return items;
}

const PERSON_HONORIFICS = new Set([
  'vai',
  'bhai',
  'apu',
  'bhabi',
  'dada',
  'didi',
  'sir',
  'madam',
  'uncle',
  'aunt',
  'auntie',
  'mama',
  'mamu',
  'chacha',
  'kaka',
  'mia',
  'khan',
  'ahmed',
  'rahman',
  'islam',
  'uddin',
  'hossain',
]);

const SMALL_TITLE_WORDS = new Set([
  'for',
  'to',
  'of',
  'and',
  'or',
  'in',
  'on',
  'at',
  'with',
  'from',
  'by',
  'a',
  'an',
  'the',
]);

function isAllCapsLatinWord(word: string): boolean {
  return word.length >= 2 && /[A-Z]/.test(word) && word === word.toUpperCase();
}

/**
 * Corrects obvious misspellings in a saved expense note (100% offline).
 * Stricter threshold (>= 0.8), leaves numbers, units, Bengali script, short (<3)
 * words, friend names, and unknown words untouched, and applies learned aliases first.
 * Also adds a space before '(' after a letter/digit and applies minimal title-style casing:
 * small words stay lowercase unless first word; Bengali and ALL CAPS words stay unchanged;
 * other middle-of-sentence words keep the user's casing.
 */
export function correctNoteSpelling(
  note: string,
  ctx: OfflineDetectContext
): { text: string; changed: boolean } {
  const raw = note || '';
  const trimmed = raw.trim();
  if (!trimmed) {
    return { text: raw, changed: false };
  }

  // Insert a single space before "(" when it directly follows a letter or digit
  const spacedInput = trimmed.replace(/([\p{L}\p{N}])\(/gu, '$1 (');

  const dict = getOrBuildDict(ctx);
  const learnStore = getOfflineLearnSnapshot();

  const friendWordSet = new Set<string>();
  for (const f of ctx.friends || []) {
    const parts = normalizeLearnText(f.name || '')
      .split(/\s+/)
      .filter(Boolean);
    for (const part of parts) {
      friendWordSet.add(part);
    }
  }

  interface TokenFixInfo {
    rawPart: string;
    isSpace: boolean;
    lead: string;
    core: string;
    trail: string;
    hasLetters: boolean;
    isEligibleWord: boolean;
    replacementCore: string | null;
  }

  const parts = spacedInput.split(/(\s+)/);
  const analyzed: TokenFixInfo[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      analyzed.push({
        rawPart: part,
        isSpace: true,
        lead: '',
        core: '',
        trail: '',
        hasLetters: false,
        isEligibleWord: false,
        replacementCore: null,
      });
      continue;
    }

    const tokMatch = part.match(
      /^([^\p{L}\p{N}]*)([\p{L}\p{N}._-]+)([^\p{L}\p{N}]*)$/u
    );
    if (!tokMatch) {
      analyzed.push({
        rawPart: part,
        isSpace: false,
        lead: '',
        core: part,
        trail: '',
        hasLetters: /\p{L}/u.test(part),
        isEligibleWord: false,
        replacementCore: null,
      });
      continue;
    }

    const [, lead, core, trail] = tokMatch;
    const hasLetters = /\p{L}/u.test(core);
    const coreEnDigits = toEnglishDigits(core);
    const lower = normalizeLatinToken(core);

    const shouldSkip =
      isBengaliScript(core) ||
      isAllCapsLatinWord(core) ||
      /\d/.test(coreEnDigits) ||
      !lower ||
      lower.length < 3 ||
      UNIT_SET.has(lower) ||
      CURRENCY_TOKENS.has(lower) ||
      MULTIPLIER_TOKENS.has(lower) ||
      ACCOUNT_TOKEN_SET.has(lower) ||
      RELATIVE_DATE_WORDS.has(lower) ||
      STOP_MATCH_WORDS.has(lower) ||
      PERSON_HONORIFICS.has(lower) ||
      friendWordSet.has(lower);

    if (shouldSkip) {
      analyzed.push({
        rawPart: part,
        isSpace: false,
        lead,
        core,
        trail,
        hasLetters,
        isEligibleWord: false,
        replacementCore: null,
      });
      continue;
    }

    const res = matchWord(core, dict, learnStore, true);
    if (res.changedSpelling && res.matchScore >= 0.8 && res.displayWord) {
      analyzed.push({
        rawPart: part,
        isSpace: false,
        lead,
        core,
        trail,
        hasLetters,
        isEligibleWord: true,
        replacementCore: res.displayWord,
      });
    } else {
      analyzed.push({
        rawPart: part,
        isSpace: false,
        lead,
        core,
        trail,
        hasLetters,
        isEligibleWord: true,
        replacementCore: null,
      });
    }
  }

  let seenFirstWord = false;
  const resultParts = analyzed.map((item) => {
    if (item.isSpace) {
      return item.rawPart;
    }
    const { core, replacementCore, lead, trail, hasLetters } = item;
    if (!hasLetters) {
      return item.rawPart;
    }

    const isFirstWord = !seenFirstWord;
    seenFirstWord = true;

    // Leave Bengali text and ALL CAPS words unchanged
    if (isBengaliScript(core)) {
      return item.rawPart;
    }

    const origAllCaps = isAllCapsLatinWord(core);
    if (origAllCaps) {
      if (replacementCore) {
        return `${lead}${replacementCore.toUpperCase()}${trail}`;
      }
      return item.rawPart;
    }

    if (replacementCore) {
      const replLower = replacementCore.toLowerCase();
      let formatted: string;
      if (SMALL_TITLE_WORDS.has(replLower) && !isFirstWord) {
        formatted = replLower;
      } else if (isFirstWord || core[0] !== core[0].toLowerCase()) {
        formatted = capitalizeSmart(replacementCore);
      } else {
        formatted = replLower;
      }
      return `${lead}${formatted}${trail}`;
    }

    // No spelling change: apply only small-word lowercase & first-word capitalization rules
    const coreLower = core.toLowerCase();
    if (SMALL_TITLE_WORDS.has(coreLower)) {
      const formatted = isFirstWord ? capitalizeSmart(coreLower) : coreLower;
      return `${lead}${formatted}${trail}`;
    }

    if (isFirstWord && /^[a-z]/.test(core)) {
      return `${lead}${core[0].toUpperCase()}${core.slice(1)}${trail}`;
    }

    return item.rawPart;
  });

  const nextText = resultParts.join('');
  return {
    text: nextText,
    changed: nextText !== trimmed,
  };
}

