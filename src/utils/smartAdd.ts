import {
  CashAccountId,
  CustomCategory,
  CustomParentCategory,
  ExpenseEntry,
} from '../types';
import {
  BUILTIN_SUBCATEGORIES,
  PARENT_CATEGORIES,
  getSubCategoriesForParent,
  resolveTwoLevelCategory,
} from './categories';
import { getTodayISO, toEnglishDigits } from './bengali';
import { callAiJson, getAiKey, hasAnyAiKey, setAiKey } from './aiClient';
import {
  CATEGORY_CLASSIFICATION_RULE,
  lookupBazarAndKeywordCategory,
} from './smartEntryParser';

export function getGeminiKey(): string {
  return getAiKey('gemini');
}

export function setGeminiKey(key: string): void {
  setAiKey('gemini', key);
}

export interface SmartAddItem {
  key: string;
  amount: number;
  parentId: string;
  /** existing sub-category id, or '' when a new one should be created */
  subId: string;
  isNew: boolean;
  newNameBn: string;
  newNameEn: string;
  newEmoji: string;
  account: CashAccountId;
  date: string;
  note: string;
  confidence: number;
  source: 'history' | 'local' | 'ai' | 'none';
}

export interface SmartAddContext {
  customCategories: CustomCategory[];
  customParents: CustomParentCategory[];
  expenses: ExpenseEntry[];
  defaultAccount: CashAccountId;
}

const LEARN_STORAGE = 'hisab_smart_add_learned';

type Learned = Record<string, { parentId: string; subId: string }>;

export function readLearned(): Learned {
  try {
    return JSON.parse(localStorage.getItem(LEARN_STORAGE) || '{}') as Learned;
  } catch {
    return {};
  }
}

export function learnMapping(note: string, parentId: string, subId: string): void {
  const k = normalizeWord(note);
  if (!k) return;
  try {
    const all = readLearned();
    all[k] = { parentId, subId };
    const keys = Object.keys(all);
    if (keys.length > 300) delete all[keys[0]];
    localStorage.setItem(LEARN_STORAGE, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

function normalizeWord(s: string): string {
  return toEnglishDigits(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CURRENCY_WORDS = ['taka', 'tk', 'টাকা', '৳', 'bdt', 'tk.', 'টাকায়', 'takay'];
const ACCOUNT_WORDS: Record<CashAccountId, string[]> = {
  bkash: ['bkash', 'bikash', 'বিকাশ', 'বিকাশে'],
  bank: ['bank', 'ব্যাংক', 'ব্যাংকে', 'card', 'কার্ড'],
  cash: ['cash', 'hand cash', 'নগদ', 'ক্যাশ', 'হ্যান্ড ক্যাশ'],
};
const TODAY_WORDS = ['today', 'aj', 'আজ', 'আজকে'];
const YESTERDAY_WORDS = ['yesterday', 'gotokal', 'gotokaal', 'গতকাল', 'কাল'];

function shiftDate(days: number): string {
  const [y, m, d] = getTodayISO().split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

function splitSegments(text: string): string[] {
  return text
    .split(/[\n,;،]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

interface AmountHit {
  amount: number;
  start: number;
  end: number;
}

function findAmount(segment: string): AmountHit | null {
  const s = toEnglishDigits(segment);
  const re = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k|হাজার|hajar|thousand)?/gi;
  const hits: AmountHit[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    let n = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(n) || n <= 0) continue;
    if (m[2]) n *= 1000;
    hits.push({ amount: n, start: m.index, end: m.index + m[0].length });
  }
  if (!hits.length) return null;
  // prefer the number that touches a currency word
  const lower = s.toLowerCase();
  for (const h of hits) {
    const after = lower.slice(h.end, h.end + 8).trim();
    const before = lower.slice(Math.max(0, h.start - 3), h.start).trim();
    if (CURRENCY_WORDS.some((w) => after.startsWith(w) || before.endsWith(w))) return h;
  }
  return hits[hits.length - 1];
}

function stripWords(text: string, words: string[]): string {
  let out = ` ${text} `;
  for (const w of [...words].sort((a, b) => b.length - a.length)) {
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(^|\\s)${esc}(?=\\s|$)`, 'giu'), ' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

function isBengali(s: string): boolean {
  return /[\u0980-\u09FF]/.test(s);
}

function levenshtein(a: string, b: string): number {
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

interface SubCandidate {
  parentId: string;
  subId: string;
  nameBn: string;
  nameEn: string;
  names: string[];
  rawNames: string[];
  rawWords: { raw: string; norm: string }[];
  isGeneral: boolean;
}

function buildCandidates(ctx: SmartAddContext): SubCandidate[] {
  const parents = [
    ...PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings').map((p) => p.id),
    ...ctx.customParents.map((p) => p.id),
  ];
  const out: SubCandidate[] = [];
  for (const pid of parents) {
    const subs = getSubCategoriesForParent(pid, ctx.customCategories, ctx.customParents);
    for (const s of subs) {
      if (s.isSystem) continue;
      const rawNames = [s.nameBn, s.nameEn, ...(s.aliases || [])]
        .map((n) => String(n || '').trim())
        .filter(Boolean);
      const names = rawNames.map((n) => normalizeWord(n)).filter(Boolean);
      const rawWords: { raw: string; norm: string }[] = [];
      const seenNorm = new Set<string>();
      for (const rn of rawNames) {
        const clean = rn.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
        for (const tok of clean.split(' ')) {
          const norm = normalizeWord(tok);
          if (norm.length >= 2 && !seenNorm.has(norm)) {
            seenNorm.add(norm);
            rawWords.push({ raw: tok, norm });
          }
        }
      }
      out.push({
        parentId: pid,
        subId: s.id,
        nameBn: s.nameBn || '',
        nameEn: s.nameEn || '',
        names,
        rawNames,
        rawWords,
        isGeneral: Boolean(s.isGeneral),
      });
    }
  }
  return out;
}

function pickAliasInScript(
  cand: SubCandidate,
  typedWord: string,
  matchedRaw: string
): string {
  const wantBn = isBengali(typedWord);
  if (matchedRaw && isBengali(matchedRaw) === wantBn) {
    return wantBn ? matchedRaw : capitalize(matchedRaw);
  }
  const fallback = wantBn ? cand.nameBn : cand.nameEn;
  if (fallback && isBengali(fallback) === wantBn) {
    return wantBn ? fallback : capitalize(fallback);
  }
  const sameScript = cand.rawNames.find((n) => isBengali(n) === wantBn);
  if (sameScript) return wantBn ? sameScript : capitalize(sameScript);
  return wantBn ? typedWord : capitalize(typedWord);
}

function applyMatchedCorrection(
  originalNote: string,
  matchedWord?: string,
  replacement?: string
): string {
  if (!replacement) return capitalize(originalNote);
  const trimmed = originalNote.trim();
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) {
    return isBengali(trimmed) ? replacement : capitalize(replacement);
  }
  if (!matchedWord) return capitalize(trimmed);
  const targetNorm = normalizeWord(matchedWord);
  const fixed = tokens.map((tok) =>
    normalizeWord(tok) === targetNorm
      ? isBengali(tok)
        ? replacement
        : capitalize(replacement)
      : tok
  );
  return capitalize(fixed.join(' '));
}

function matchCategory(
  note: string,
  ctx: SmartAddContext,
  cands: SubCandidate[]
): {
  parentId: string;
  subId: string;
  confidence: number;
  source: 'history' | 'local';
  matchedWord?: string;
  replacement?: string;
} | null {
  const text = normalizeWord(note);
  if (!text) return null;

  // 1) learned from user's own corrections
  const learned = readLearned()[text];
  if (learned) return { ...learned, confidence: 0.97, source: 'history' };

  // 2) previous expenses with the same note
  const hist = ctx.expenses.filter((e) => normalizeWord(e.note || '') === text);
  if (hist.length) {
    const last = [...hist].sort((a, b) => b.createdAt - a.createdAt)[0];
    const r = resolveTwoLevelCategory(
      last.category,
      last.subCategory,
      ctx.customCategories,
      ctx.customParents
    );
    if (r.category !== 'system') {
      return { parentId: r.category, subId: r.subCategory, confidence: 0.95, source: 'history' };
    }
  }

  // 3) alias / name matching
  const words = text.split(' ');
  let best: { c: SubCandidate; score: number; matchedWord?: string; matchedRaw?: string } | null = null;
  for (const c of cands) {
    let score = 0;
    let matchedWord: string | undefined;
    let matchedRaw: string | undefined;
    for (let i = 0; i < c.names.length; i++) {
      const n = c.names[i];
      const raw = c.rawNames[i];
      if (n === text) {
        if (1 > score) {
          score = 1;
          matchedWord = words.length === 1 ? words[0] : undefined;
          matchedRaw = raw;
        }
      } else {
        const hitWord = words.find((w) => w === n);
        if (hitWord) {
          if (0.85 > score) {
            score = 0.85;
            matchedWord = hitWord;
            matchedRaw = raw;
          }
        } else if (n.length >= 3 && text.includes(n)) {
          if (0.7 > score) {
            score = 0.7;
            matchedWord = undefined;
            matchedRaw = raw;
          }
        } else if (n.length >= 4) {
          const partWord = words.find((w) => w.length >= 4 && n.includes(w));
          if (partWord && 0.55 > score) {
            score = 0.55;
            matchedWord = partWord;
            matchedRaw = raw;
          }
        }
      }
    }
    if (score > 0 && c.isGeneral) score -= 0.05;
    if (score > 0 && (!best || score > best.score)) {
      best = { c, score, matchedWord, matchedRaw };
    }
  }
  if (best && best.score >= 0.8) {
    const replacement =
      best.matchedWord && best.matchedRaw
        ? pickAliasInScript(best.c, best.matchedWord, best.matchedRaw)
        : undefined;
    return {
      parentId: best.c.parentId,
      subId: best.c.subId,
      confidence: Math.min(best.score, 0.9),
      source: 'local',
      matchedWord: best.matchedWord,
      replacement,
    };
  }

  // (c) Bazar item catalog and keyword rules (shared with smartEntryParser.ts)
  const bazarOrKw = lookupBazarAndKeywordCategory(note);
  if (bazarOrKw) {
    return {
      parentId: bazarOrKw.category,
      subId: bazarOrKw.subCategory,
      confidence: 0.9,
      source: 'local',
    };
  }

  // 3a) fuzzy matching (Levenshtein distance <= 1, or <= 2 for words with >= 7 letters)
  let fuzzyBest: {
    c: SubCandidate;
    dist: number;
    matchedWord: string;
    matchedRaw: string;
    lenDiff: number;
  } | null = null;
  for (const w of words) {
    const wIsBn = isBengali(w);
    // One-letter differences change the meaning of short words (honey/money, আচার/আঠার,
    // তিল/তেল), so typo matching only applies to longer words.
    if (w.length < (wIsBn ? 7 : 5)) continue;
    const maxDist = !wIsBn && w.length >= 7 ? 2 : 1;
    for (const c of cands) {
      for (const rw of c.rawWords) {
        if (rw.norm.length < 4) continue;
        if (isBengali(rw.norm) !== wIsBn) continue;
        // Typos rarely change the first letter; this also stops honey -> money style matches.
        if (!wIsBn && w[0] !== rw.norm[0]) continue;
        if (Math.abs(w.length - rw.norm.length) > maxDist) continue;
        const dist = levenshtein(w, rw.norm);
        if (dist > 0 && dist <= maxDist) {
          const lenDiff = Math.abs(w.length - rw.norm.length);
          const isBetter =
            !fuzzyBest ||
            dist < fuzzyBest.dist ||
            (dist === fuzzyBest.dist &&
              ((fuzzyBest.c.isGeneral && !c.isGeneral) ||
                (fuzzyBest.c.isGeneral === c.isGeneral && lenDiff < fuzzyBest.lenDiff)));
          if (isBetter) {
            fuzzyBest = {
              c,
              dist,
              matchedWord: w,
              matchedRaw: rw.raw,
              lenDiff,
            };
          }
        }
      }
    }
  }
  if (fuzzyBest) {
    return {
      parentId: fuzzyBest.c.parentId,
      subId: fuzzyBest.c.subId,
      confidence: 0.75,
      source: 'local',
      matchedWord: fuzzyBest.matchedWord,
      replacement: pickAliasInScript(fuzzyBest.c, fuzzyBest.matchedWord, fuzzyBest.matchedRaw),
    };
  }

  if (best && best.score >= 0.5) {
    const replacement =
      best.matchedWord && best.matchedRaw
        ? pickAliasInScript(best.c, best.matchedWord, best.matchedRaw)
        : undefined;
    return {
      parentId: best.c.parentId,
      subId: best.c.subId,
      confidence: Math.min(best.score, 0.9),
      source: 'local',
      matchedWord: best.matchedWord,
      replacement,
    };
  }

  // 3b) common words that map to a parent category
  const PARENT_HINTS: Record<string, string> = {
    lunch: 'food', dinner: 'food', breakfast: 'food', meal: 'food', biryani: 'food', খাবার: 'food',
    দুপুরের: 'food', রাতের: 'food', ভাত: 'food', বিরিয়ানি: 'food',
    fare: 'transport', ভাড়া: 'transport', uber: 'transport', pathao: 'transport', ubar: 'transport',
  };
  for (const w of words) {
    const pid = PARENT_HINTS[w];
    if (pid) return { parentId: pid, subId: 'general', confidence: 0.65, source: 'local' };
  }

  // 4) notes of previous expenses that share a word
  for (const w of words.filter((x) => x.length >= 3)) {
    const h = ctx.expenses.find((e) => normalizeWord(e.note || '').split(' ').includes(w));
    if (h) {
      const r = resolveTwoLevelCategory(h.category, h.subCategory, ctx.customCategories, ctx.customParents);
      if (r.category !== 'system') {
        return { parentId: r.category, subId: r.subCategory, confidence: 0.6, source: 'history' };
      }
    }
  }
  return null;
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export function parseLocal(text: string, ctx: SmartAddContext): SmartAddItem[] {
  const cands = buildCandidates(ctx);
  const items: SmartAddItem[] = [];
  splitSegments(text).forEach((seg, idx) => {
    const hit = findAmount(seg);
    if (!hit) return;
    const s = toEnglishDigits(seg);
    const rest = (s.slice(0, hit.start) + ' ' + s.slice(hit.end)).replace(/\s+/g, ' ').trim();
    const lower = rest.toLowerCase();

    let account: CashAccountId = ctx.defaultAccount;
    const accWords: string[] = [];
    (Object.keys(ACCOUNT_WORDS) as CashAccountId[]).forEach((acc) => {
      for (const w of ACCOUNT_WORDS[acc]) {
        if (new RegExp(`(^|\\s)${w}(?=\\s|$)`, 'iu').test(lower)) {
          account = acc;
          accWords.push(w);
        }
      }
    });

    let date = getTodayISO();
    const dateWords: string[] = [];
    if (YESTERDAY_WORDS.some((w) => new RegExp(`(^|\\s)${w}(?=\\s|$)`, 'iu').test(lower))) {
      date = shiftDate(-1);
      dateWords.push(...YESTERDAY_WORDS);
    }
    if (TODAY_WORDS.some((w) => new RegExp(`(^|\\s)${w}(?=\\s|$)`, 'iu').test(lower))) {
      dateWords.push(...TODAY_WORDS);
    }

    const note = stripWords(rest, [...CURRENCY_WORDS, ...accWords, ...dateWords]);
    const m = matchCategory(note, ctx, cands);

    if (m) {
      const finalNote =
        m.source === 'local' && m.replacement
          ? applyMatchedCorrection(note, m.matchedWord, m.replacement)
          : capitalize(note);
      items.push({
        key: `i${idx}_${Date.now()}`,
        amount: hit.amount,
        parentId: m.parentId,
        subId: m.subId,
        isNew: false,
        newNameBn: '',
        newNameEn: '',
        newEmoji: '',
        account,
        date,
        note: finalNote,
        confidence: m.confidence,
        source: m.source,
      });
    } else {
      items.push({
        key: `i${idx}_${Date.now()}`,
        amount: hit.amount,
        parentId: 'others',
        subId: 'general',
        isNew: false,
        newNameBn: '',
        newNameEn: '',
        newEmoji: '',
        account,
        date,
        note: capitalize(note),
        confidence: 0.2,
        source: 'none',
      });
    }
  });
  return items;
}

// ----------------------------------------------------------------------------
// AI parsing (delegates to shared aiClient with automatic provider fallback)
// ----------------------------------------------------------------------------

interface AiRawItem {
  amount?: number;
  parentId?: string;
  subId?: string;
  newNameBn?: string;
  newNameEn?: string;
  emoji?: string;
  account?: string;
  date?: string;
  note?: string;
}

const SMART_ADD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          amount: { type: 'NUMBER' },
          parentId: { type: 'STRING' },
          subId: { type: 'STRING' },
          newNameBn: { type: 'STRING', nullable: true },
          newNameEn: { type: 'STRING', nullable: true },
          emoji: { type: 'STRING', nullable: true },
          account: { type: 'STRING', enum: ['bkash', 'bank', 'cash'] },
          date: { type: 'STRING' },
          note: { type: 'STRING' },
        },
        required: ['amount', 'parentId', 'subId', 'account', 'date', 'note'],
      },
    },
  },
  required: ['items'],
};

function sanitizeErrorMessage(msg: string): string {
  let out = String(msg || '')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/gsk_[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
  const geminiKey = getAiKey('gemini');
  const groqKey = getAiKey('groq');
  if (geminiKey) out = out.split(geminiKey).join('[REDACTED]');
  if (groqKey) out = out.split(groqKey).join('[REDACTED]');
  return out;
}

export async function parseWithGemini(
  text: string,
  ctx: SmartAddContext
): Promise<SmartAddItem[]> {
  if (!hasAnyAiKey()) {
    throw new Error('No AI key saved');
  }

  const cands = buildCandidates(ctx);
  const parentList = [
    ...PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings').map(
      (p) => `${p.id} = ${p.nameEn} / ${p.nameBn}`
    ),
    ...ctx.customParents.map((p) => `${p.id} = ${p.nameEn} / ${p.nameBn}`),
  ];
  const validParents = new Set([
    ...PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings').map((p) => p.id),
    ...ctx.customParents.map((p) => p.id),
  ]);
  const validPairs = new Set(cands.map((c) => `${c.parentId}::${c.subId}`));
  const subList = cands.map((c) => {
    const def = [
      ...BUILTIN_SUBCATEGORIES,
      ...ctx.customCategories.map((x) => ({ ...x, parentId: x.parentId || x.groupId })),
    ].find((s) => s.id === c.subId && s.parentId === c.parentId) as
      | { nameEn?: string; nameBn?: string }
      | undefined;
    return `${c.parentId}/${c.subId} = ${def?.nameEn || c.subId} / ${def?.nameBn || ''}`;
  });

  const prompt = [
    `Parse expenses (en/bn/banglish) to JSON {items}. Today: ${getTodayISO()}. Default account: "${ctx.defaultAccount}".`,
    'Answer with ONLY one of the allowed parentId and subId ids listed below. Never invent new ids or categories.',
    CATEGORY_CLASSIFICATION_RULE,
    `Allowed parents (id = English / Bengali): ${parentList.join(', ')}`,
    `Allowed subs (parentId/subId = English / Bengali): ${subList.join(', ')}`,
    'Fix typos in note keeping the same script.',
    `Input: ${JSON.stringify(text)}`,
  ].join('\n');

  const strictSchema = {
    type: 'OBJECT',
    properties: {
      items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            amount: { type: 'NUMBER' },
            parentId: { type: 'STRING', enum: Array.from(validParents) },
            subId: { type: 'STRING' },
            account: { type: 'STRING', enum: ['bkash', 'bank', 'cash'] },
            date: { type: 'STRING' },
            note: { type: 'STRING' },
          },
          required: ['amount', 'parentId', 'subId', 'account', 'date', 'note'],
        },
      },
    },
    required: ['items'],
  };

  const { text: aiText } = await callAiJson(prompt, strictSchema);
  const cleaned = aiText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const json = (cleaned ? JSON.parse(cleaned) : {}) as { items?: AiRawItem[] };

  const out: SmartAddItem[] = [];
  (json.items || []).forEach((it, idx) => {
    const amount = Number(it.amount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const rawParent = String(it.parentId || '').trim();
    const rawSub = String(it.subId || '').trim();
    const parentId = validParents.has(rawParent) ? rawParent : 'others';
    const subExists = validPairs.has(`${parentId}::${rawSub}`);
    const acc =
      (['bkash', 'bank', 'cash'] as const).find((a) => a === it.account) || ctx.defaultAccount;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(it.date)) ? String(it.date) : getTodayISO();
    out.push({
      key: `ai${idx}_${Date.now()}`,
      amount,
      parentId,
      subId: subExists ? rawSub : 'general',
      isNew: false,
      newNameBn: '',
      newNameEn: '',
      newEmoji: '',
      account: acc,
      date,
      note: capitalize((it.note || '').trim()),
      confidence: 0.85,
      source: 'ai',
    });
  });
  return out;
}

/** Local rules first (history -> aliases -> Bazar/keywords); asks AI ONLY for unmatched items and never overrides matched categories. */
export async function smartParse(
  text: string,
  ctx: SmartAddContext
): Promise<{
  items: SmartAddItem[];
  usedAi: boolean;
  aiError?: boolean;
  aiErrorMessage?: string;
}> {
  const local = parseLocal(text, ctx);
  const needsAi = local.length === 0 || local.some((i) => i.source === 'none');
  if (needsAi && hasAnyAiKey()) {
    try {
      const ai = await parseWithGemini(text, ctx);
      if (ai.length) {
        if (local.length === 0) {
          return { items: ai, usedAi: true };
        }
        let usedAnyAi = false;
        const merged = local.map((item, idx) => {
          if (item.source === 'history' || item.source === 'local') {
            return item;
          }
          const aiItem = ai[idx];
          if (!aiItem) return item;
          usedAnyAi = true;
          return {
            ...item,
            parentId: aiItem.parentId,
            subId: aiItem.subId,
            isNew: false,
            confidence: aiItem.confidence,
            source: 'ai' as const,
          };
        });
        return { items: merged, usedAi: usedAnyAi };
      }
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      return {
        items: local,
        usedAi: false,
        aiError: true,
        aiErrorMessage: sanitizeErrorMessage(rawMsg),
      };
    }
  }
  return { items: local, usedAi: false };
}
