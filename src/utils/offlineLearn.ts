import { ExpenseEntry } from '../types';
import { toEnglishDigits } from './bengali';
import { ACCOUNT_WORDS } from './smartEntry';

const LEARN_STORAGE_KEY = 'hisab_offline_learn_v2';
const BOOTSTRAP_FLAG_KEY = 'hisab_offline_learn_bootstrapped';
const MAX_TOTAL_ENTRIES = 1500;
const MAX_CATS_PER_WORD = 5;

export interface LearnedCategoryEntry {
  parentId: string;
  subId: string;
  count: number;
  lastUsed: number;
}

export interface OfflineLearnStore {
  words: Record<string, LearnedCategoryEntry[]>;
  notes: Record<string, LearnedCategoryEntry>;
  aliases: Record<string, string>;
}

const STOP_WORDS = new Set([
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
  'theke',
  'diye',
  'jonno',
  'jonyo',
  'er',
  'ta',
  'ti',
  'tk',
  'taka',
  'bdt',
  'আজ',
  'আজকে',
  'কাল',
  'গতকাল',
  'আগামীকাল',
  'টাকা',
  'টাকায়',
  'এবং',
  'আর',
  'থেকে',
  'দিয়ে',
  'জন্য',
  'এর',
  'নিয়ে',
  'today',
  'yesterday',
  'tomorrow',
  'kal',
  'kaal',
  'gotokal',
  'gotokaal',
  'aj',
  'ajke',
]);

const UNIT_WORDS = new Set([
  'kg',
  'g',
  'gm',
  'gram',
  'ltr',
  'l',
  'litre',
  'liter',
  'ml',
  'pcs',
  'pc',
  'piece',
  'pieces',
  'ta',
  'ti',
  'pis',
  'dozen',
  'dz',
  'hali',
  'packet',
  'pkt',
  'কেজি',
  'গ্রাম',
  'লিটার',
  'পিস',
  'টা',
  'টি',
  'ডজন',
  'হালি',
  'প্যাকেট',
]);

const ACCOUNT_TOKEN_SET = new Set(
  Object.values(ACCOUNT_WORDS)
    .flat()
    .flatMap((phrase) => phrase.toLowerCase().split(/\s+/))
    .filter(Boolean)
);

function emptyStore(): OfflineLearnStore {
  return { words: {}, notes: {}, aliases: {} };
}

export function normalizeLearnText(raw: string): string {
  return toEnglishDigits(raw || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isIgnoredLearnWord(word: string): boolean {
  const w = normalizeLearnText(word);
  if (!w) return true;
  if (w.length < 3) return true;
  if (/^\d+(?:\.\d+)?$/.test(w)) return true;
  if (/^\d+(?:\.\d+)?[a-z\u0980-\u09FF]+$/u.test(w)) return true;
  if (STOP_WORDS.has(w)) return true;
  if (UNIT_WORDS.has(w)) return true;
  if (ACCOUNT_TOKEN_SET.has(w)) return true;
  return false;
}

function isNonSubstantiveNote(normNote: string): boolean {
  if (!normNote) return true;
  if (/^\d+(?:\.\d+)?$/.test(normNote)) return true;
  if (STOP_WORDS.has(normNote) || UNIT_WORDS.has(normNote) || ACCOUNT_TOKEN_SET.has(normNote)) {
    return true;
  }
  return false;
}

let cachedStore: OfflineLearnStore | null = null;

function readStore(): OfflineLearnStore {
  if (cachedStore) return cachedStore;
  try {
    if (typeof localStorage === 'undefined') {
      cachedStore = emptyStore();
      return cachedStore;
    }
    const raw = localStorage.getItem(LEARN_STORAGE_KEY);
    if (!raw) {
      cachedStore = emptyStore();
      return cachedStore;
    }
    const parsed = JSON.parse(raw) as Partial<OfflineLearnStore>;
    const words: Record<string, LearnedCategoryEntry[]> = {};
    if (parsed.words && typeof parsed.words === 'object') {
      for (const [k, v] of Object.entries(parsed.words)) {
        if (Array.isArray(v)) {
          const valid = v.filter(
            (e): e is LearnedCategoryEntry =>
              Boolean(e) &&
              typeof e.parentId === 'string' &&
              typeof e.subId === 'string' &&
              typeof e.count === 'number'
          );
          if (valid.length > 0) words[k] = valid;
        }
      }
    }
    const notes: Record<string, LearnedCategoryEntry> = {};
    if (parsed.notes && typeof parsed.notes === 'object') {
      for (const [k, v] of Object.entries(parsed.notes)) {
        if (
          v &&
          typeof v.parentId === 'string' &&
          typeof v.subId === 'string' &&
          typeof v.count === 'number'
        ) {
          notes[k] = v;
        }
      }
    }
    const aliases: Record<string, string> = {};
    if (parsed.aliases && typeof parsed.aliases === 'object') {
      for (const [k, v] of Object.entries(parsed.aliases)) {
        if (typeof v === 'string' && v.trim()) {
          aliases[k] = v;
        }
      }
    }
    cachedStore = { words, notes, aliases };
    return cachedStore;
  } catch {
    cachedStore = emptyStore();
    return cachedStore;
  }
}

function entryScore(e: LearnedCategoryEntry, now: number): number {
  const ageDays = Math.max(0, (now - (e.lastUsed || 0)) / 86400000);
  const recencyBoost = 1 / (1 + ageDays * 0.05);
  return e.count + recencyBoost * 0.5;
}

function pruneIfNeeded(store: OfflineLearnStore): void {
  const wordKeys = Object.keys(store.words);
  const noteKeys = Object.keys(store.notes);
  const aliasKeys = Object.keys(store.aliases);
  const total = wordKeys.length + noteKeys.length + aliasKeys.length;
  if (total <= MAX_TOTAL_ENTRIES) return;

  type Candidate = { kind: 'word' | 'note' | 'alias'; key: string; lastUsed: number };
  const candidates: Candidate[] = [];
  for (const k of wordKeys) {
    const list = store.words[k];
    const newest = list.reduce((m, x) => Math.max(m, x.lastUsed || 0), 0);
    candidates.push({ kind: 'word', key: k, lastUsed: newest });
  }
  for (const k of noteKeys) {
    candidates.push({ kind: 'note', key: k, lastUsed: store.notes[k].lastUsed || 0 });
  }
  for (const k of aliasKeys) {
    candidates.push({ kind: 'alias', key: k, lastUsed: 0 });
  }

  candidates.sort((a, b) => a.lastUsed - b.lastUsed);
  let removeCount = total - MAX_TOTAL_ENTRIES;
  for (const c of candidates) {
    if (removeCount <= 0) break;
    if (c.kind === 'word') delete store.words[c.key];
    else if (c.kind === 'note') delete store.notes[c.key];
    else delete store.aliases[c.key];
    removeCount -= 1;
  }
}

function writeStore(store: OfflineLearnStore): void {
  pruneIfNeeded(store);
  cachedStore = store;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LEARN_STORAGE_KEY, JSON.stringify(store));
    }
  } catch {
    // Ignore quota or storage unavailability errors
  }
}

function upsertWordList(
  store: OfflineLearnStore,
  word: string,
  parentId: string,
  subId: string,
  weight: number,
  now: number,
  doNotOverwriteStronger = false
): void {
  const existing = store.words[word] ? [...store.words[word]] : [];
  const idx = existing.findIndex(
    (e) => e.parentId === parentId && e.subId === subId
  );

  if (doNotOverwriteStronger && existing.length > 0 && idx === -1) {
    // Keep existing stronger preference intact during history bootstrap; still append at end if space
    if (existing.length < MAX_CATS_PER_WORD) {
      existing.push({ parentId, subId, count: weight, lastUsed: now });
      existing.sort((a, b) => entryScore(b, now) - entryScore(a, now));
      store.words[word] = existing;
    }
    return;
  }

  if (existing.length > 0 && idx === -1 && !doNotOverwriteStronger) {
    // Choosing a different category decays old entries (halve old counts)
    for (const item of existing) {
      item.count = Math.max(0.25, Math.round(item.count * 0.5 * 100) / 100);
    }
  }

  if (idx >= 0) {
    existing[idx] = {
      ...existing[idx],
      count: Math.round((existing[idx].count + weight) * 100) / 100,
      lastUsed: now,
    };
  } else {
    let targetCount = weight;
    if (weight >= 3 && existing.length > 0) {
      const topOther = existing.reduce((m, x) => Math.max(m, x.count), 0);
      targetCount = Math.max(weight, Math.ceil(topOther) + 1);
    }
    existing.push({
      parentId,
      subId,
      count: targetCount,
      lastUsed: now,
    });
  }

  existing.sort((a, b) => entryScore(b, now) - entryScore(a, now));
  store.words[word] = existing.slice(0, MAX_CATS_PER_WORD);
}

function upsertNoteEntry(
  store: OfflineLearnStore,
  normNote: string,
  parentId: string,
  subId: string,
  weight: number,
  now: number,
  doNotOverwriteStronger = false
): void {
  const cur = store.notes[normNote];
  if (!cur) {
    store.notes[normNote] = { parentId, subId, count: weight, lastUsed: now };
    return;
  }

  if (cur.parentId === parentId && cur.subId === subId) {
    store.notes[normNote] = {
      parentId,
      subId,
      count: Math.round((cur.count + weight) * 100) / 100,
      lastUsed: Math.max(cur.lastUsed || 0, now),
    };
    return;
  }

  if (doNotOverwriteStronger) {
    return;
  }

  // Decay old count when choosing a different category
  const decayed = Math.max(0.25, Math.round(cur.count * 0.5 * 100) / 100);
  if (weight >= 3 || weight >= decayed) {
    store.notes[normNote] = {
      parentId,
      subId,
      count: weight >= 3 ? Math.max(weight, Math.ceil(decayed) + 1) : weight,
      lastUsed: now,
    };
  } else {
    store.notes[normNote] = {
      ...cur,
      count: decayed,
    };
  }
}

function learnIntoStore(
  store: OfflineLearnStore,
  note: string,
  parentId: string,
  subId: string,
  weight: number,
  now: number,
  doNotOverwriteStronger = false
): boolean {
  const cleanParent = (parentId || '').trim();
  const cleanSub = (subId || 'general').trim() || 'general';
  if (!cleanParent || cleanParent === 'system' || cleanParent === 'savings') {
    return false;
  }

  const normNote = normalizeLearnText(note);
  if (isNonSubstantiveNote(normNote)) return false;

  upsertNoteEntry(
    store,
    normNote,
    cleanParent,
    cleanSub,
    weight,
    now,
    doNotOverwriteStronger
  );

  const tokens = normNote.split(/\s+/);
  for (const tok of tokens) {
    if (isIgnoredLearnWord(tok)) continue;
    upsertWordList(
      store,
      tok,
      cleanParent,
      cleanSub,
      weight,
      now,
      doNotOverwriteStronger
    );
  }
  return true;
}

export function learnFromExpense(
  note: string,
  parentId: string,
  subId: string,
  weight = 1
): void {
  const cleanNote = (note || '').trim();
  if (!cleanNote) return;
  const store = readStore();
  const changed = learnIntoStore(
    store,
    cleanNote,
    parentId,
    subId,
    Math.max(1, weight),
    Date.now(),
    false
  );
  if (changed) {
    writeStore(store);
  }
}

export function learnAlias(typed: string, canonical: string): void {
  const t = normalizeLearnText(typed);
  const c = (canonical || '').trim();
  if (!t || !c || t.length < 3 || isIgnoredLearnWord(t)) return;
  if (t === normalizeLearnText(c)) return;
  const store = readStore();
  store.aliases[t] = c;
  writeStore(store);
}

export interface LearnedLookupResult {
  noteMatch: LearnedCategoryEntry | null;
  wordMatches: LearnedCategoryEntry[];
  alias: string | null;
  store: OfflineLearnStore;
}

export function lookupLearned(wordOrNote: string): LearnedLookupResult {
  const store = readStore();
  const norm = normalizeLearnText(wordOrNote);
  const noteMatch = norm ? store.notes[norm] || null : null;
  const wordMatches: LearnedCategoryEntry[] = [];
  if (norm) {
    if (store.words[norm]) {
      wordMatches.push(...store.words[norm]);
    } else {
      for (const tok of norm.split(/\s+/)) {
        if (store.words[tok]) {
          wordMatches.push(...store.words[tok]);
        }
      }
    }
  }
  const alias = norm ? store.aliases[norm] || null : null;
  return {
    noteMatch,
    wordMatches,
    alias,
    store,
  };
}

export function getOfflineLearnSnapshot(): OfflineLearnStore {
  return readStore();
}

export function bootstrapFromHistory(expenses: ExpenseEntry[]): void {
  if (!Array.isArray(expenses) || expenses.length === 0) return;
  try {
    if (typeof localStorage !== 'undefined') {
      if (localStorage.getItem(BOOTSTRAP_FLAG_KEY) === '1') return;
    }
  } catch {
    return;
  }

  const store = readStore();
  const recent = expenses.slice(-500);
  let learnedAny = false;
  for (const exp of recent) {
    if (!exp || !exp.note || !exp.note.trim()) continue;
    if (exp.category === 'system' || exp.category === 'savings') continue;
    if (exp.linkedDebtTxId || exp.linkedDebtSettlementId || exp.isStoreCreditPayment) {
      continue;
    }
    const ts = exp.createdAt || Date.parse(exp.date) || Date.now();
    const ok = learnIntoStore(
      store,
      exp.note,
      exp.category,
      exp.subCategory || 'general',
      1,
      ts,
      true
    );
    if (ok) learnedAny = true;
  }

  if (learnedAny) {
    writeStore(store);
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BOOTSTRAP_FLAG_KEY, '1');
    }
  } catch {
    // Ignore storage flag failures
  }
}

export function clearLearned(): void {
  cachedStore = emptyStore();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEARN_STORAGE_KEY);
      localStorage.removeItem(BOOTSTRAP_FLAG_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}
