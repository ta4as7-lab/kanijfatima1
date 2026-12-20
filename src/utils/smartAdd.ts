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
  source: 'history' | 'local' | 'ai';
}

export interface SmartAddContext {
  customCategories: CustomCategory[];
  customParents: CustomParentCategory[];
  expenses: ExpenseEntry[];
  defaultAccount: CashAccountId;
}

const GEMINI_KEY_STORAGE = 'hisab_smart_add_gemini_key';
const LEARN_STORAGE = 'hisab_smart_add_learned';

export function getGeminiKey(): string {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setGeminiKey(key: string): void {
  try {
    if (key.trim()) localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    /* ignore */
  }
}

type Learned = Record<string, { parentId: string; subId: string }>;

function readLearned(): Learned {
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
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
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

interface SubCandidate {
  parentId: string;
  subId: string;
  names: string[];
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
      const names = [s.nameBn, s.nameEn, ...(s.aliases || [])]
        .map((n) => normalizeWord(n))
        .filter(Boolean);
      out.push({ parentId: pid, subId: s.id, names, isGeneral: Boolean(s.isGeneral) });
    }
  }
  return out;
}

function matchCategory(
  note: string,
  ctx: SmartAddContext,
  cands: SubCandidate[]
): { parentId: string; subId: string; confidence: number; source: 'history' | 'local' } | null {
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
  let best: { c: SubCandidate; score: number } | null = null;
  for (const c of cands) {
    let score = 0;
    for (const n of c.names) {
      if (n === text) score = Math.max(score, 1);
      else if (words.includes(n)) score = Math.max(score, 0.85);
      else if (n.length >= 3 && text.includes(n)) score = Math.max(score, 0.7);
      else if (n.length >= 4 && words.some((w) => w.length >= 4 && n.includes(w))) {
        score = Math.max(score, 0.55);
      }
    }
    if (score > 0 && c.isGeneral) score -= 0.05;
    if (score > 0 && (!best || score > best.score)) best = { c, score };
  }
  if (best && best.score >= 0.5) {
    return {
      parentId: best.c.parentId,
      subId: best.c.subId,
      confidence: Math.min(best.score, 0.9),
      source: 'local',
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
        note: capitalize(note),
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
        source: 'local',
      });
    }
  });
  return items;
}

// ----------------------------------------------------------------------------
// Gemini (direct device-side fetch using user's own key from localStorage)
// ----------------------------------------------------------------------------

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];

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

function sanitizeErrorMessage(msg: string, apiKey: string): string {
  let out = msg;
  if (apiKey) out = out.split(apiKey).join('[REDACTED]');
  out = out.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
  return out;
}

export async function parseWithGemini(
  text: string,
  ctx: SmartAddContext,
  apiKey?: string
): Promise<SmartAddItem[]> {
  const key = (apiKey ?? getGeminiKey()).trim();
  if (!key) {
    throw new Error('HTTP 400: API key is required');
  }

  const cands = buildCandidates(ctx);
  const parentList = [
    ...PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings').map(
      (p) => `${p.id} = ${p.nameEn} / ${p.nameBn}`
    ),
    ...ctx.customParents.map((p) => `${p.id} = ${p.nameEn} / ${p.nameBn}`),
  ];
  const subList = cands.map((c) => {
    const def = [
      ...BUILTIN_SUBCATEGORIES,
      ...ctx.customCategories.map((x) => ({ ...x, parentId: x.parentId || x.groupId })),
    ].find((s) => s.id === c.subId && s.parentId === c.parentId) as
      | { nameEn?: string; nameBn?: string }
      | undefined;
    return `${c.parentId}/${c.subId} = ${def?.nameEn || c.subId} / ${def?.nameBn || ''}`;
  });

  const prompt = `You parse personal expense sentences (Bengali, English or mixed) for a budgeting app in Bangladesh (currency Taka).
Today is ${getTodayISO()}. Split the text into one item per expense.
For each item return: amount (number, Taka), parentId, subId, account (bkash|bank|cash), date (YYYY-MM-DD), note (short, in the user's language).
Rules:
- Prefer an EXISTING parentId and subId from the lists below. Use subId "general" if only the parent fits.
- If no sub-category fits well, keep the best parentId, set subId to "" and fill newNameBn, newNameEn and a single emoji.
- account defaults to ${ctx.defaultAccount}. date defaults to today.
- Ignore text that is not an expense.

PARENT CATEGORIES:
${parentList.join('\n')}

SUB-CATEGORIES (parentId/subId = English / Bengali):
${subList.join('\n')}

TEXT:
${text}`;

  const body = {
    contents: [
      {
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
    },
  };

  let lastError: Error = new Error('Network/timeout');

  for (const model of GEMINI_MODELS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      let res: Response;
      try {
        res = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key,
            },
            body: JSON.stringify(body),
            signal: ctrl.signal,
          }
        );
      } catch {
        lastError = new Error('Network/timeout');
        continue;
      }

      if (!res.ok) {
        const ct = res.headers.get('content-type') || '';
        const errJson = ct.toLowerCase().includes('json')
          ? await res.json().catch(() => null)
          : null;
        const msg = sanitizeErrorMessage(String(errJson?.error?.message || ''), key);
        const err = new Error(`HTTP ${res.status}: ${msg}`);
        if (res.status === 400 || res.status === 403) {
          throw err;
        }
        if ([404, 429, 500, 503].includes(res.status)) {
          lastError = err;
          continue;
        }
        throw err;
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('json')) {
        throw new Error('Unexpected non-JSON response');
      }

      const data = await res.json();
      const rawText = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      const cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        parsed = { items: [] };
      }
      const rawItems: AiRawItem[] = Array.isArray(parsed)
        ? (parsed as AiRawItem[])
        : Array.isArray((parsed as { items?: unknown })?.items)
          ? ((parsed as { items: AiRawItem[] }).items)
          : [];

      const validParents = new Set([
        ...PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings').map((p) => p.id),
        ...ctx.customParents.map((p) => p.id),
      ]);
      const out: SmartAddItem[] = [];
      rawItems.forEach((it, idx) => {
        const amount = Number(it.amount);
        if (!Number.isFinite(amount) || amount <= 0) return;
        const parentId = validParents.has(String(it.parentId)) ? String(it.parentId) : 'others';
        const subExists = cands.some((c) => c.parentId === parentId && c.subId === it.subId);
        const wantsNew = !subExists && Boolean((it.newNameBn || it.newNameEn || '').trim());
        const acc =
          (['bkash', 'bank', 'cash'] as const).find((a) => a === it.account) || ctx.defaultAccount;
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(it.date)) ? String(it.date) : getTodayISO();
        out.push({
          key: `ai${idx}_${Date.now()}`,
          amount,
          parentId,
          subId: subExists ? String(it.subId) : wantsNew ? '' : 'general',
          isNew: wantsNew,
          newNameBn: (it.newNameBn || it.newNameEn || '').trim(),
          newNameEn: (it.newNameEn || it.newNameBn || '').trim(),
          newEmoji: (it.emoji || '').trim().slice(0, 4),
          account: acc,
          date,
          note: capitalize((it.note || '').trim()),
          confidence: wantsNew ? 0.7 : 0.85,
          source: 'ai',
        });
      });
      return out;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

/** Local parse first; calls Gemini directly from the device if a user key is saved and local is unsure. */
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
  const key = getGeminiKey().trim();
  const unsure = local.length === 0 || local.some((i) => i.confidence < 0.8);
  if (key && unsure) {
    try {
      const ai = await parseWithGemini(text, ctx, key);
      if (ai.length) return { items: ai, usedAi: true };
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      return {
        items: local,
        usedAi: false,
        aiError: true,
        aiErrorMessage: sanitizeErrorMessage(rawMsg, key),
      };
    }
  }
  return { items: local, usedAi: false };
}
