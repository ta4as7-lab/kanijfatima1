import { CategoryOverride, CustomCategory, CustomParentCategory } from '../types';
import { getTodayISO, toEnglishDigits } from './bengali';
import {
  callAiJson,
  classifyAiError,
  getUserGeminiKey,
  hasAnyAiKey,
} from './aiClient';
import {
  BUILTIN_SUBCATEGORIES,
  PARENT_CATEGORIES,
  detectSuggestedCategoryFromNote,
  getParentCategories,
  getSubCategoriesForParent,
  resolveTwoLevelCategory,
  searchTwoLevelCategories,
} from './categories';
import { SmartAddContext, SmartAddItem, readLearned } from './smartAdd';
import {
  ACCOUNT_WORDS,
  NOTE_TYPO_MAP,
  capitalizeSmart,
  fixNoteSpelling,
  isBengaliScript,
  levenshtein,
  normalizeSmartText,
  parseAccount,
  parseAmountAndDate,
} from './smartEntry';
import { lookupBazarAndKeywordCategory } from './smartEntryParser';

export interface SmartItem extends SmartAddItem {
  corrected?: boolean;
  originalText?: string;
  missingAmount?: boolean;
}

export interface SmartEngineContext extends SmartAddContext {
  categoryOverrides?: Record<string, CategoryOverride>;
}

export interface SmartEngineOptions {
  isOnline?: boolean;
  skipAi?: boolean;
}

export interface SmartEngineResult {
  items: SmartItem[];
  usedAi: boolean;
  aiSkippedReason?: 'no-key' | 'error' | 'offline';
  aiError?: string;
}

const QTY_UNIT_WORDS = new Set([
  'ta',
  'ti',
  'টা',
  'টি',
  'pc',
  'pcs',
  'piece',
  'pieces',
  'পিস',
  'kg',
  'kgs',
  'কেজি',
  'g',
  'gm',
  'gms',
  'gram',
  'grams',
  'গ্রাম',
  'l',
  'ltr',
  'liter',
  'litre',
  'লিটার',
  'ml',
  'মিলি',
  'dozen',
  'ডজন',
  'hali',
  'হালি',
  'pack',
  'packet',
  'প্যাকেট',
  'bundle',
  'আঁটি',
  'jon',
  'জন',
]);

const CURRENCY_TOKENS = new Set(['tk', 'tk.', 'taka', 'bdt', 'টাকা', 'টাকায়', 'takay', '৳', '/-']);

const DATE_META_WORDS = new Set([
  'today',
  'aj',
  'ajke',
  'আজ',
  'আজকে',
  'yesterday',
  'kal',
  'gotokal',
  'gotokaal',
  'কাল',
  'গতকাল',
  'tomorrow',
  'agamikal',
  'আগামীকাল',
]);

const YESTERDAY_KAL_RE = /(?:^|[\s,;])(kal|কাল)(?=$|[\s,;])/iu;

const ALL_ACCOUNT_TOKENS = new Set<string>(
  (['bkash', 'bank', 'cash'] as const).flatMap((acc) =>
    ACCOUNT_WORDS[acc].flatMap((w) => w.toLowerCase().split(/\s+/))
  )
);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function shiftDaysFromToday(days: number): string {
  const [y, m, d] = getTodayISO().split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function isPureNumberToken(tok: string): boolean {
  const ascii = toEnglishDigits(tok).replace(/[,৳]/g, '').replace(/\/-$/, '');
  return /^\d+(?:\.\d+)?(?:k|hajar|thousand|হাজার)?$/i.test(ascii);
}

function isNumberWithAttachedCurrencyOrUnit(tok: string): { isPrice: boolean; isQty: boolean } {
  const ascii = toEnglishDigits(tok).replace(/,/g, '').toLowerCase();
  const m = /^(\d+(?:\.\d+)?)(tk\.?|taka|bdt|টাকা|৳|\/-)$/iu.exec(ascii);
  if (m) return { isPrice: true, isQty: false };
  const mq = /^(\d+(?:\.\d+)?)([a-z\u0980-\u09FF]+)$/iu.exec(ascii);
  if (mq && QTY_UNIT_WORDS.has(mq[2])) return { isPrice: false, isQty: true };
  if (/^৳\d+(?:\.\d+)?$/u.test(ascii)) return { isPrice: true, isQty: false };
  return { isPrice: false, isQty: false };
}

function isMetaToken(tok: string): boolean {
  const low = toEnglishDigits(tok).toLowerCase().replace(/^[,.;:]+|[,.;:]+$/g, '');
  if (!low) return true;
  return CURRENCY_TOKENS.has(low) || ALL_ACCOUNT_TOKENS.has(low) || DATE_META_WORDS.has(low);
}

function isQtyPair(tokens: string[], idx: number): boolean {
  const cur = tokens[idx];
  const next = tokens[idx + 1];
  if (!cur || !next) return false;
  const ascii = toEnglishDigits(cur).replace(/,/g, '');
  if (!/^\d+(?:\.\d+)?$/.test(ascii)) return false;
  const nextLow = next.toLowerCase().replace(/^[,.;:]+|[,.;:]+$/g, '');
  return QTY_UNIT_WORDS.has(nextLow);
}

/**
 * Splits a single comma-less line like "ruti 20 dim 3 ta 36 bkash"
 * into ["ruti 20", "dim 3 ta 36 bkash"] without splitting on quantity tokens like "3 ta".
 */
function splitLineByAmounts(line: string): string[] {
  const tokens = line.split(/\s+/).filter(Boolean);
  if (tokens.length <= 2) return [line.trim()].filter(Boolean);

  const chunks: string[] = [];
  let current: string[] = [];
  let sawWord = false;
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];
    const cleanLow = toEnglishDigits(tok).toLowerCase().replace(/^[,.;:]+|[,.;:]+$/g, '');

    if (isQtyPair(tokens, i)) {
      current.push(tok, tokens[i + 1]);
      i += 2;
      continue;
    }

    const attached = isNumberWithAttachedCurrencyOrUnit(tok);
    if (attached.isQty) {
      current.push(tok);
      i += 1;
      continue;
    }

    const isPrice = isPureNumberToken(tok) || attached.isPrice;
    if (isPrice && sawWord) {
      current.push(tok);
      i += 1;
      // Attach an immediate trailing currency token (e.g. "20 tk")
      while (i < tokens.length) {
        const nextLow = toEnglishDigits(tokens[i]).toLowerCase().replace(/^[,.;:]+|[,.;:]+$/g, '');
        if (CURRENCY_TOKENS.has(nextLow)) {
          current.push(tokens[i]);
          i += 1;
        } else {
          break;
        }
      }
      // If remaining tokens contain at least one non-meta word, start a new chunk here
      const rest = tokens.slice(i);
      const hasMoreItems = rest.some((rt) => !isMetaToken(rt));
      if (hasMoreItems) {
        chunks.push(current.join(' ').trim());
        current = [];
        sawWord = false;
        continue;
      }
      // Otherwise keep trailing account/date/currency metadata on this last chunk
      while (i < tokens.length) {
        current.push(tokens[i]);
        i += 1;
      }
      break;
    }

    current.push(tok);
    if (!isMetaToken(cleanLow) && !isPureNumberToken(tok) && !attached.isPrice) {
      sawWord = true;
    }
    i += 1;
  }

  if (current.length > 0) {
    chunks.push(current.join(' ').trim());
  }

  return chunks.filter(Boolean);
}

interface RawChunk {
  text: string;
  groupIdx: number;
}

function splitInputIntoChunks(input: string): RawChunk[] {
  const segments = input
    .split(/(?:\n|,|;|،|।|\s+(?:and|এবং|আর)\s+|\s*&\s*)/iu)
    .map((s) => s.trim())
    .filter(Boolean);

  const out: RawChunk[] = [];
  segments.forEach((seg, groupIdx) => {
    const parts = splitLineByAmounts(seg);
    parts.forEach((p) => {
      if (p) out.push({ text: p, groupIdx });
    });
  });
  return out;
}

/**
 * Extracts quantity phrases like "3 ta", "2 kg", "500 gm" so parseAmountAndDate
 * picks the real price instead of the quantity count.
 */
function stripQuantityPhrases(segment: string): {
  withoutQty: string;
  qtyParts: string[];
} {
  const tokens = segment.split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  const qtyParts: string[] = [];
  let i = 0;

  while (i < tokens.length) {
    if (isQtyPair(tokens, i)) {
      qtyParts.push(`${tokens[i]} ${tokens[i + 1]}`);
      i += 2;
      continue;
    }
    if (isNumberWithAttachedCurrencyOrUnit(tokens[i]).isQty) {
      qtyParts.push(tokens[i]);
      i += 1;
      continue;
    }
    kept.push(tokens[i]);
    i += 1;
  }

  return {
    withoutQty: kept.join(' ').trim(),
    qtyParts,
  };
}

function extractBanglishKalDate(text: string): { text: string; date: string | null } {
  const m = text.match(YESTERDAY_KAL_RE);
  if (!m) return { text, date: null };
  // Skip if parseAmountAndDate already recognizes gotokal/গতকাল
  if (/(?:^|[\s,;])(?:yesterday|gotokal|gotokaal|গতকাল|today|ajke|aj|আজকে|আজ|tomorrow|agamikal|আগামীকাল)(?=$|[\s,;])/iu.test(text)) {
    return { text, date: null };
  }
  return {
    text: text.replace(new RegExp(`(^|[\\s,;])${escapeRegExp(m[1])}(?=$|[\\s,;])`, 'giu'), ' ').replace(/\s+/g, ' ').trim(),
    date: shiftDaysFromToday(-1),
  };
}

function buildKnownWordIndex(ctx: SmartEngineContext): Map<string, string> {
  // lower-case normalized key -> preferred display spelling
  const dict = new Map<string, string>();
  const addWord = (raw: string) => {
    const t = String(raw || '').trim();
    if (!t || isBengaliScript(t) || /^\d/.test(t) || t.length < 4) return;
    if (!/^[a-zA-Z]+$/.test(t)) return;
    const low = t.toLowerCase();
    if (!dict.has(low)) {
      dict.set(low, capitalizeSmart(t));
    }
  };

  // NOTE_TYPO_MAP targets (known clean spellings)
  Object.values(NOTE_TYPO_MAP).forEach((val) => {
    val.split(/\s+/).forEach(addWord);
  });

  // Category & sub-category names and aliases
  const parents = getParentCategories(
    ctx.customParents,
    ctx.categoryOverrides || {},
    [],
    {},
    false,
    false
  );
  for (const p of parents) {
    p.nameEn.split(/[\s/&,-]+/).forEach(addWord);
    const subs = getSubCategoriesForParent(
      p.id,
      ctx.customCategories,
      ctx.customParents,
      ctx.categoryOverrides || {},
      [],
      {},
      false
    );
    for (const s of subs) {
      s.nameEn.split(/[\s/&,-]+/).forEach(addWord);
      (s.aliases || []).forEach((a) => {
        a.split(/[\s/&,-]+/).forEach(addWord);
      });
    }
  }

  // User's own past expense notes (Latin words only)
  for (const exp of ctx.expenses) {
    if (!exp.note || exp.noteMeta) continue;
    exp.note.split(/[\s/&,-]+/).forEach(addWord);
  }

  return dict;
}

function spellCorrectNote(
  rawNote: string,
  knownWords: Map<string, string>
): { note: string; corrected: boolean } {
  const trimmed = rawNote.replace(/\s+/g, ' ').trim();
  if (!trimmed) return { note: '', corrected: false };

  // Step 1: exact typo map via existing fixNoteSpelling (never touches Bengali-script strings)
  const afterTypoMap = fixNoteSpelling(trimmed);

  // Step 2: per-word fuzzy match for Latin words only (never auto-correct Bengali or numbers)
  const tokens = afterTypoMap.split(/\s+/).filter(Boolean);
  let didFuzzyFix = false;

  const fixedTokens = tokens.map((tok) => {
    if (isBengaliScript(tok) || /^\d/.test(tok)) return tok;
    const m = /^([^a-zA-Z]*)([a-zA-Z]+)([^a-zA-Z]*)$/.exec(tok);
    if (!m) return tok;
    const [, pre, word, post] = m;
    const low = word.toLowerCase();
    if (low.length < 4 || knownWords.has(low)) return tok;

    // Also skip if NOTE_TYPO_MAP already mapped this exact word
    if (NOTE_TYPO_MAP[low]) {
      return `${pre}${NOTE_TYPO_MAP[low]}${post}`;
    }

    const maxDist = low.length >= 6 ? 2 : 1;
    let bestTarget: string | null = null;
    let bestDist = Infinity;
    let bestLenDiff = Infinity;

    for (const [candLow, candDisplay] of knownWords.entries()) {
      if (candLow.length < 4) continue;
      if (candLow[0] !== low[0]) continue;
      const lenDiff = Math.abs(candLow.length - low.length);
      if (lenDiff > maxDist) continue;
      const dist = levenshtein(low, candLow);
      if (dist > 0 && dist <= maxDist) {
        if (dist < bestDist || (dist === bestDist && lenDiff < bestLenDiff)) {
          bestDist = dist;
          bestLenDiff = lenDiff;
          bestTarget = candDisplay;
        }
      }
    }

    if (bestTarget) {
      didFuzzyFix = true;
      return `${pre}${bestTarget}${post}`;
    }
    return tok;
  });

  const finalNote = isBengaliScript(trimmed)
    ? fixedTokens.join(' ')
    : capitalizeSmart(fixedTokens.join(' '));

  const corrected =
    didFuzzyFix ||
    normalizeSmartText(finalNote) !== normalizeSmartText(trimmed);

  return { note: finalNote, corrected };
}

function isValidExpensePair(
  parentId: string,
  subId: string,
  customCategories: CustomCategory[],
  customParents: CustomParentCategory[]
): { parentId: string; subId: string } | null {
  if (!parentId || parentId === 'system' || parentId === 'savings') return null;
  const resolved = resolveTwoLevelCategory(
    parentId,
    subId || 'general',
    customCategories,
    customParents
  );
  if (resolved.category === 'system' || resolved.category === 'savings') return null;
  return { parentId: resolved.category, subId: resolved.subCategory };
}

function matchCategoryOffline(
  noteForMatch: string,
  rawNoteForMatch: string,
  ctx: SmartEngineContext
): {
  parentId: string;
  subId: string;
  confidence: number;
  source: 'history' | 'local' | 'none';
} {
  const candidates = Array.from(
    new Set(
      [noteForMatch, rawNoteForMatch]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  const learned = readLearned();

  // (a1) Learned mapping store (learnMapping in smartAdd.ts)
  for (const cand of candidates) {
    const key = normalizeSmartText(cand);
    if (!key) continue;
    const hit = learned[key];
    if (hit) {
      const valid = isValidExpensePair(
        hit.parentId,
        hit.subId,
        ctx.customCategories,
        ctx.customParents
      );
      if (valid) {
        return { ...valid, confidence: 0.97, source: 'history' };
      }
    }
  }

  // (a2) Past expenses with same normalized note (most recent wins)
  const sortedExpenses = [...ctx.expenses].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  for (const cand of candidates) {
    const key = normalizeSmartText(cand);
    if (!key || key.length < 2) continue;
    const hist = sortedExpenses.find(
      (e) =>
        e.note &&
        !e.noteMeta &&
        e.category !== 'system' &&
        e.category !== 'savings' &&
        normalizeSmartText(e.note) === key
    );
    if (hist) {
      const valid = isValidExpensePair(
        hist.category,
        hist.subCategory || 'general',
        ctx.customCategories,
        ctx.customParents
      );
      if (valid) {
        return { ...valid, confidence: 0.95, source: 'history' };
      }
    }
  }

  // (b1) searchTwoLevelCategories (including custom categories & overrides)
  const overrides = ctx.categoryOverrides || {};
  for (const cand of candidates) {
    const hits = searchTwoLevelCategories(
      cand,
      ctx.customCategories,
      ctx.customParents,
      overrides,
      [],
      false
    ).filter((r) => r.categoryId !== 'system' && r.categoryId !== 'savings');

    if (hits.length > 0) {
      const top = hits[0];
      if (top.categoryId === 'others') {
        return {
          parentId: top.categoryId,
          subId: top.subCategoryId,
          confidence: 0.4,
          source: 'local',
        };
      }
      const confidence =
        top.score >= 90 ? 0.92 : top.score >= 75 ? 0.85 : top.score >= 70 ? 0.78 : 0.5;
      return {
        parentId: top.categoryId,
        subId: top.subCategoryId,
        confidence,
        source: 'local',
      };
    }
  }

  // (b2) detectSuggestedCategoryFromNote (handles multi-word phrases & tokens)
  for (const cand of candidates) {
    const suggested = detectSuggestedCategoryFromNote(
      cand,
      ctx.customCategories,
      ctx.customParents
    );
    if (suggested) {
      const valid = isValidExpensePair(
        suggested.category,
        suggested.subCategory,
        ctx.customCategories,
        ctx.customParents
      );
      if (valid && valid.parentId !== 'others') {
        return { ...valid, confidence: 0.84, source: 'local' };
      }
    }
  }

  // (c) Bazar item catalog & everyday keyword rules (handles ruti, egg, chicken, fish, rice, etc.)
  for (const cand of candidates) {
    const bazarOrKw = lookupBazarAndKeywordCategory(cand);
    if (bazarOrKw) {
      const valid = isValidExpensePair(
        bazarOrKw.category,
        bazarOrKw.subCategory,
        ctx.customCategories,
        ctx.customParents
      );
      if (valid && valid.parentId !== 'others') {
        return { ...valid, confidence: 0.86, source: 'local' };
      }
    }
  }

  return {
    parentId: 'others',
    subId: 'general',
    confidence: 0.2,
    source: 'none',
  };
}

export function isSmartItemUnknown(item: SmartItem): boolean {
  return (
    item.source === 'none' ||
    item.confidence < 0.7 ||
    item.parentId === 'others' ||
    !item.parentId ||
    !item.subId
  );
}

/**
 * Step A (offline-first): instantly parses text into SmartItem rows with no network calls.
 */
export function parseSmartItemsOffline(text: string, ctx: SmartEngineContext): SmartItem[] {
  const input = (text || '').trim();
  if (!input) return [];

  const chunks = splitInputIntoChunks(input);
  if (chunks.length === 0) return [];

  const knownWords = buildKnownWordIndex(ctx);
  const today = getTodayISO();

  interface IntermediateChunk {
    rawText: string;
    groupIdx: number;
    amount: number | null;
    explicitDate: string | null;
    explicitAccount: 'bkash' | 'bank' | 'cash' | null;
    rawNote: string;
    qtyParts: string[];
  }

  const parsedChunks: IntermediateChunk[] = chunks.map((ch) => {
    const { withoutQty, qtyParts } = stripQuantityPhrases(ch.text);
    const kalRes = extractBanglishKalDate(withoutQty);
    const parsed = parseAmountAndDate(kalRes.text);
    // Double-check account on original chunk text (parseAccount handles bkash/bank/cash words)
    const accRes = parseAccount(ch.text);
    const explicitAccount = parsed.account || accRes.account || null;
    const explicitDate = parsed.date || kalRes.date || null;
    const rawNote = parsed.remainder
      .replace(/^[,.;:\-+/]+|[,.;:\-+/]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      rawText: ch.text,
      groupIdx: ch.groupIdx,
      amount: parsed.amount,
      explicitDate,
      explicitAccount,
      rawNote,
      qtyParts,
    };
  });

  // Propagate shared trailing account/date within the same comma-less line group
  // (e.g. "ruti 20 dim 3 ta 36 bkash" applies bkash to both items)
  const groupAccount = new Map<number, 'bkash' | 'bank' | 'cash'>();
  const groupDate = new Map<number, string>();
  for (const ch of parsedChunks) {
    if (ch.explicitAccount && !groupAccount.has(ch.groupIdx)) {
      groupAccount.set(ch.groupIdx, ch.explicitAccount);
    }
    if (ch.explicitDate && !groupDate.has(ch.groupIdx)) {
      groupDate.set(ch.groupIdx, ch.explicitDate);
    }
  }
  // If multiple comma-separated items have a trailing date only on the final chunk (e.g. "... kal"),
  // apply that trailing date to earlier chunks that have no explicit date.
  const anyEarlierExplicitDate = parsedChunks.slice(0, -1).some((c) => Boolean(c.explicitDate));
  const trailingDate =
    !anyEarlierExplicitDate && parsedChunks.length > 1
      ? parsedChunks[parsedChunks.length - 1].explicitDate
      : null;

  const now = Date.now();
  const items: SmartItem[] = [];

  parsedChunks.forEach((ch, idx) => {
    // Skip pure empty/metadata chunks that carry neither a note nor an amount
    if (!ch.rawNote && !ch.amount) return;

    const account = ch.explicitAccount || groupAccount.get(ch.groupIdx) || ctx.defaultAccount;
    const date = ch.explicitDate || groupDate.get(ch.groupIdx) || trailingDate || today;

    const baseRawNote = ch.rawNote || '';
    const originalDisplay = [baseRawNote, ...ch.qtyParts].filter(Boolean).join(' ').trim();
    const { note: correctedBase, corrected } = spellCorrectNote(baseRawNote, knownWords);
    const displayNote = [correctedBase, ...ch.qtyParts].filter(Boolean).join(' ').trim();

    const match = matchCategoryOffline(correctedBase, baseRawNote, ctx);
    const missingAmount = ch.amount === null || !Number.isFinite(ch.amount) || ch.amount <= 0;

    items.push({
      key: `se_${idx}_${now}`,
      amount: missingAmount ? 0 : ch.amount!,
      parentId: match.parentId,
      subId: match.subId,
      isNew: false,
      newNameBn: '',
      newNameEn: '',
      newEmoji: '',
      account,
      date,
      note: displayNote || originalDisplay,
      confidence: match.confidence,
      source: match.source,
      corrected: corrected && Boolean(originalDisplay),
      originalText: originalDisplay || undefined,
      missingAmount,
    });
  });

  return items;
}

const SMART_ENTRY_TIMEOUT_MS = 12_000;

const SMART_ENGINE_AI_SCHEMA = {
  type: 'OBJECT',
  properties: {
    results: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          note: { type: 'STRING' },
          parentId: { type: 'STRING' },
          subId: { type: 'STRING' },
          isNew: { type: 'BOOLEAN' },
          newNameBn: { type: 'STRING' },
          newNameEn: { type: 'STRING' },
          newEmoji: { type: 'STRING' },
          confidence: { type: 'NUMBER' },
        },
        required: [
          'note',
          'parentId',
          'subId',
          'isNew',
          'newNameBn',
          'newNameEn',
          'newEmoji',
          'confidence',
        ],
      },
    },
  },
  required: ['results'],
};

interface AiCategoryResult {
  note?: unknown;
  parentId?: unknown;
  subId?: unknown;
  isNew?: unknown;
  newNameBn?: unknown;
  newNameEn?: unknown;
  newEmoji?: unknown;
  confidence?: unknown;
}

/**
 * Step C: Sends ONLY unknown items together in a single fast server AI request (12s timeout, no retry).
 * Never alters amount, date, or account, and validates every returned parentId/subId.
 */
export async function resolveUnknownItemsWithAi(
  offlineItems: SmartItem[],
  ctx: SmartEngineContext,
  opts?: SmartEngineOptions
): Promise<SmartEngineResult> {
  const unknownItems = offlineItems.filter(isSmartItemUnknown);
  if (unknownItems.length === 0) {
    return { items: offlineItems, usedAi: false };
  }

  if (opts?.skipAi) {
    return { items: offlineItems, usedAi: false };
  }

  if (opts?.isOnline === false) {
    return { items: offlineItems, usedAi: false, aiSkippedReason: 'offline' };
  }

  if (!hasAnyAiKey()) {
    return { items: offlineItems, usedAi: false, aiSkippedReason: 'no-key' };
  }

  const overrides = ctx.categoryOverrides || {};
  const parents = PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings');
  const allParents = [
    ...parents.map((p) => ({
      id: p.id,
      nameEn: overrides[p.id]?.nameEn || p.nameEn,
      nameBn: overrides[p.id]?.nameBn || p.nameBn,
    })),
    ...ctx.customParents.map((p) => ({
      id: p.id,
      nameEn: p.nameEn || p.nameBn,
      nameBn: p.nameBn || p.nameEn,
    })),
  ];

  const validParents = new Set(allParents.map((p) => p.id));
  const validPairs = new Set<string>();
  const subLines: string[] = [];

  for (const p of allParents) {
    const subs = getSubCategoriesForParent(
      p.id,
      ctx.customCategories,
      ctx.customParents,
      overrides,
      [],
      {},
      false
    ).filter((s) => !s.isSystem);

    for (const s of subs) {
      validPairs.add(`${p.id}::${s.id}`);
      const def = BUILTIN_SUBCATEGORIES.find((b) => b.parentId === p.id && b.id === s.id);
      const en = s.nameEn || def?.nameEn || s.id;
      const bn = s.nameBn || def?.nameBn || '';
      subLines.push(`${p.id}/${s.id}=${en}/${bn}`);
    }
  }

  // Send ONLY the unknown items' raw text in order (no amounts, dates, accounts, or history).
  const payloadItems = unknownItems.map((it) => (it.originalText || it.note || '').trim());

  const prompt = [
    'Classify Bangladesh personal expense items into JSON {"results":[...]} in the SAME order.',
    'Each item object has ONLY: note, parentId, subId, isNew, newNameBn, newNameEn, newEmoji, confidence.',
    'Rules: fix typos (keep Bengali script if Bengali); pick best existing parentId & subId (isNew=false, new*="") or only if none fits set isNew=true, subId="", short newNameBn/newNameEn, one emoji. confidence 0..1.',
    `Parents: ${allParents.map((p) => `${p.id}=${p.nameEn}/${p.nameBn}`).join(', ')}`,
    `Subs: ${subLines.join(', ')}`,
    `Items: ${JSON.stringify(payloadItems)}`,
  ].join('\n');

  const maxOutputTokens = Math.min(600, Math.max(256, unknownItems.length * 140));

  const isServerUnavailableMsg = (raw: string): boolean =>
    /VITE_API_BASE|Server returned HTML|Server endpoint not configured|Server route not available|Server endpoint not reachable|AI service is unavailable/i.test(
      raw
    );

  const formatSmartAiError = (err: unknown): string => {
    const classified = classifyAiError(err);
    if (isServerUnavailableMsg(classified)) {
      return 'AI service is unavailable in this app';
    }
    return classified;
  };

  try {
    const res = await callAiJson(prompt, SMART_ENGINE_AI_SCHEMA, {
      timeoutMs: SMART_ENTRY_TIMEOUT_MS,
      maxRetries: 0,
      maxOutputTokens,
    });

    const cleaned = String(res.text || '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let parsed: { results?: AiCategoryResult[] };
    try {
      if (!cleaned) {
        throw new Error('Empty AI reply');
      }
      parsed = JSON.parse(cleaned) as { results?: AiCategoryResult[] };
    } catch {
      return {
        items: offlineItems,
        usedAi: false,
        aiSkippedReason: 'error',
        aiError: 'AI reply was not understood',
      };
    }

    const results = Array.isArray(parsed?.results) ? parsed.results : [];
    if (results.length === 0) {
      return {
        items: offlineItems,
        usedAi: false,
        aiSkippedReason: 'error',
        aiError: 'AI reply was not understood',
      };
    }

    const byKey = new Map<string, AiCategoryResult>();
    unknownItems.forEach((u, idx) => {
      const r = results[idx];
      if (r && typeof r === 'object') {
        byKey.set(u.key, r);
      }
    });

    const unknownKeys = new Set(unknownItems.map((u) => u.key));
    let usedAnyAi = false;

    const updated = offlineItems.map((item) => {
      if (!unknownKeys.has(item.key)) return item;
      const ai = byKey.get(item.key);
      if (!ai) return item;

      const rawParent = typeof ai.parentId === 'string' ? ai.parentId.trim() : '';
      const rawSub = typeof ai.subId === 'string' ? ai.subId.trim() : '';
      const isNew = Boolean(ai.isNew);
      if (!validParents.has(rawParent)) return item;

      const newNameBn = typeof ai.newNameBn === 'string' ? ai.newNameBn.trim() : '';
      const newNameEn = typeof ai.newNameEn === 'string' ? ai.newNameEn.trim() : '';
      const newEmoji = typeof ai.newEmoji === 'string' ? ai.newEmoji.trim() : '';

      if (isNew) {
        if (!newNameBn && !newNameEn) return item;
      } else {
        if (!validPairs.has(`${rawParent}::${rawSub}`)) return item;
      }

      const rawConf =
        typeof ai.confidence === 'number' && Number.isFinite(ai.confidence)
          ? ai.confidence
          : 0.75;
      const confidence = Math.max(0, Math.min(1, rawConf));

      const rawAiNote = typeof ai.note === 'string' ? ai.note.trim() : '';
      const finalNote = rawAiNote || item.note;
      const origText = item.originalText || item.note;
      const corrected =
        item.corrected ||
        (Boolean(rawAiNote) && normalizeSmartText(rawAiNote) !== normalizeSmartText(origText));

      usedAnyAi = true;
      return {
        ...item,
        note: finalNote,
        parentId: rawParent,
        subId: isNew ? '' : rawSub,
        isNew,
        newNameBn: isNew ? newNameBn || newNameEn : '',
        newNameEn: isNew ? newNameEn || newNameBn : '',
        newEmoji: isNew ? newEmoji || '📦' : '',
        confidence,
        source: 'ai' as const,
        corrected,
        originalText: origText || undefined,
      };
    });

    if (!usedAnyAi) {
      return {
        items: offlineItems,
        usedAi: false,
        aiSkippedReason: 'error',
        aiError: 'AI reply was not understood',
      };
    }

    return { items: updated, usedAi: true };
  } catch (err: unknown) {
    const classified = classifyAiError(err);
    if (!getUserGeminiKey() && isServerUnavailableMsg(classified)) {
      return { items: offlineItems, usedAi: false, aiSkippedReason: 'no-key' };
    }
    return {
      items: offlineItems,
      usedAi: false,
      aiSkippedReason: 'error',
      aiError: formatSmartAiError(err),
    };
  }
}

/**
 * Full offline-first Smart Entry pipeline:
 * Step A (offline) -> Step B (detect unknown items) -> Step C (single batched AI call for unknown items only).
 */
export async function runSmartEngine(
  text: string,
  ctx: SmartEngineContext,
  opts?: SmartEngineOptions
): Promise<SmartEngineResult> {
  const offlineItems = parseSmartItemsOffline(text, ctx);
  if (offlineItems.length === 0) {
    return { items: [], usedAi: false };
  }
  return resolveUnknownItemsWithAi(offlineItems, ctx, opts);
}
