import { BazarItemMeta, BazarListItem, BazarUnit } from '../types';
import { BUILTIN_L3, normalizeBazarSearchText } from './bazarCatalog';

export const BAZAR_LEARN_STORAGE_KEY = 'hisab_bazar_learn_v1';
export const BAZAR_LEARN_BOOTSTRAP_FLAG = 'hisab_bazar_learn_bootstrapped';
const MAX_LEARN_ENTRIES = 1500;

export interface BazarLearnedEntry {
  catalogId?: string;
  l1Id: string;
  l2Id: string;
  nameBn: string;
  nameEn: string;
  unit?: BazarUnit;
  count: number;
  lastUsed: number;
}

export interface BazarLearnStore {
  words: Record<string, BazarLearnedEntry>;
  aliases: Record<string, string>;
}

export interface LearnBazarOptions {
  /** True when the user explicitly typed this exact phrase and selected a variant chip. */
  explicitPhrase?: boolean;
  /** Optional base+qualifier combination key to store alongside the full phrase. */
  baseQualifierKey?: string;
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const EMPTY_STORE: BazarLearnStore = { words: {}, aliases: {} };

// Minimal qualifier strip list for detecting shared bare base words in bazarLearn
// (kept self-contained so bazarLearn has zero circular dependency on bazarOffline).
const QUALIFIER_TOKENS = new Set(
  [
    'pata', 'patta', 'paata', 'leaf', 'leaves', 'পাতা',
    'gura', 'guro', 'gora', 'powder', 'গুঁড়া', 'গুড়া', 'গুঁড়ো', 'গুড়ো',
    'gota', 'whole', 'dana', 'গোটা', 'দানা',
    'kacha', 'kancha', 'kaca', 'raw', 'green', 'কাঁচা', 'কাচা',
    'pakka', 'paka', 'ripe', 'পাকা',
    'shukna', 'sukna', 'dry', 'dried', 'শুকনা', 'শুকনো',
    'bhaja', 'vaja', 'fried', 'ভাজা',
    'tel', 'oil', 'তেল', 'তৈল',
    'bata', 'paste', 'বাটা',
    'sauce', 'ketchup', 'সস',
    'mishti', 'misti', 'sweet', 'মিষ্টি',
    'tok', 'sour', 'টক',
    'torol', 'liquid', 'তরল',
    'lal', 'red', 'লাল',
    'kalo', 'black', 'কালো',
    'murgir', 'hasher', 'haser', 'koyeler', 'duck', 'quail', 'মুরগির', 'হাঁসের', 'কোয়েলের',
    'broiler', 'broilar', 'sonali', 'shonali', 'deshi', 'desi', 'ব্রয়লার', 'সোনালী', 'দেশি',
    'sorisha', 'shorisha', 'mustard', 'soyabin', 'soybean', 'olive', 'palm', 'সরিষার', 'সয়াবিন', 'অলিভ', 'পাম',
    'akher', 'khejurer', 'date', 'sugarcane', 'আখের', 'খেজুরের',
  ].map((w) => normalizeBazarSearchText(w))
);

// Known Banglish spelling equivalents that share the same catalog base concept.
const SHARED_EXTRA_BASE: Record<string, string[]> = {
  coriander_leaves: ['dhoniya', 'dhonia', 'dhone', 'coriander', 'ধনিয়া', 'ধনে'],
  coriander_powder: ['dhoniya', 'dhonia', 'dhone', 'coriander', 'ধনিয়া', 'ধনে'],
  green_chili: ['morich', 'chili', 'chilli', 'মরিচ'],
  chili_powder: ['morich', 'chili', 'chilli', 'মরিচ'],
};

let learnVersion = 0;
let memoryStore: BazarLearnStore | null = null;
let sharedBaseWordCache: Set<string> | null = null;

export function getBazarLearnVersion(): number {
  return learnVersion;
}

export function normalizeBazarLearnText(raw: string): string {
  if (!raw) return '';
  const asciiDigits = raw.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
  return normalizeBazarSearchText(asciiDigits)
    .replace(/([a-z])\1{2,}/g, '$1')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSharedBaseWords(): Set<string> {
  if (sharedBaseWordCache) return sharedBaseWordCache;
  const owners = new Map<string, Set<string>>();
  const addOwner = (raw: string, id: string) => {
    const norm = normalizeBazarLearnText(raw);
    if (!norm) return;
    for (const w of norm.split(' ')) {
      if (!w || w.length < 2 || QUALIFIER_TOKENS.has(w)) continue;
      let set = owners.get(w);
      if (!set) {
        set = new Set<string>();
        owners.set(w, set);
      }
      set.add(id);
    }
  };
  for (const node of BUILTIN_L3) {
    addOwner(node.nameBn, node.id);
    addOwner(node.nameEn, node.id);
    for (const a of node.aliases || []) addOwner(a, node.id);
    const extra = SHARED_EXTRA_BASE[node.id];
    if (extra) {
      for (const e of extra) addOwner(e, node.id);
    }
  }
  const shared = new Set<string>();
  for (const [w, set] of owners) {
    if (set.size >= 2) shared.add(w);
  }
  sharedBaseWordCache = shared;
  return shared;
}

export function isSharedBazarBaseWord(raw: string): boolean {
  const norm = normalizeBazarLearnText(raw);
  if (!norm || norm.includes(' ')) return false;
  return getSharedBaseWords().has(norm);
}

function cloneEmpty(): BazarLearnStore {
  return { words: {}, aliases: {} };
}

function readStore(): BazarLearnStore {
  if (memoryStore) return memoryStore;
  if (typeof localStorage === 'undefined') {
    memoryStore = cloneEmpty();
    return memoryStore;
  }
  try {
    const raw = localStorage.getItem(BAZAR_LEARN_STORAGE_KEY);
    if (!raw) {
      memoryStore = cloneEmpty();
      return memoryStore;
    }
    const parsed = JSON.parse(raw) as Partial<BazarLearnStore> | null;
    memoryStore = {
      words:
        parsed && parsed.words && typeof parsed.words === 'object'
          ? { ...parsed.words }
          : {},
      aliases:
        parsed && parsed.aliases && typeof parsed.aliases === 'object'
          ? { ...parsed.aliases }
          : {},
    };
    return memoryStore;
  } catch {
    memoryStore = cloneEmpty();
    return memoryStore;
  }
}

function pruneStore(store: BazarLearnStore): void {
  const keys = Object.keys(store.words);
  if (keys.length > MAX_LEARN_ENTRIES) {
    keys.sort((a, b) => (store.words[a].lastUsed || 0) - (store.words[b].lastUsed || 0));
    const dropCount = keys.length - MAX_LEARN_ENTRIES;
    for (let i = 0; i < dropCount; i++) {
      delete store.words[keys[i]];
    }
  }
  const aliasKeys = Object.keys(store.aliases);
  if (aliasKeys.length > MAX_LEARN_ENTRIES) {
    const dropCount = aliasKeys.length - MAX_LEARN_ENTRIES;
    for (let i = 0; i < dropCount; i++) {
      delete store.aliases[aliasKeys[i]];
    }
  }
}

function writeStore(store: BazarLearnStore): void {
  pruneStore(store);
  memoryStore = store;
  learnVersion += 1;
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(BAZAR_LEARN_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Quota exceeded or storage unavailable — keep in memory only.
  }
}

function isSameTarget(
  a: BazarLearnedEntry,
  b: {
    catalogId?: string;
    l1Id: string;
    l2Id: string;
    nameBn?: string;
    nameEn?: string;
  }
): boolean {
  if (a.catalogId && b.catalogId) return a.catalogId === b.catalogId;
  if (a.catalogId || b.catalogId) return false;
  return (
    a.l1Id === b.l1Id &&
    a.l2Id === b.l2Id &&
    normalizeBazarLearnText(a.nameBn) === normalizeBazarLearnText(b.nameBn || b.nameEn || '')
  );
}

function upsertWord(
  store: BazarLearnStore,
  key: string,
  item: {
    catalogId?: string;
    l1Id: string;
    l2Id: string;
    nameBn: string;
    nameEn: string;
    unit?: BazarUnit;
  },
  safeWeight: number,
  now: number
): void {
  const prev = store.words[key];
  if (!prev) {
    store.words[key] = {
      catalogId: item.catalogId,
      l1Id: item.l1Id || 'others',
      l2Id: item.l2Id || 'other_general',
      nameBn: item.nameBn,
      nameEn: item.nameEn,
      unit: item.unit,
      count: safeWeight,
      lastUsed: now,
    };
  } else if (isSameTarget(prev, item)) {
    store.words[key] = {
      ...prev,
      catalogId: item.catalogId ?? prev.catalogId,
      nameBn: item.nameBn || prev.nameBn,
      nameEn: item.nameEn || prev.nameEn,
      unit: item.unit ?? prev.unit,
      count: prev.count + safeWeight,
      lastUsed: now,
    };
  } else {
    // Newer choice: halve the old count so updated preferences win over stale ones.
    const halved = Math.floor(prev.count / 2);
    if (safeWeight >= halved || safeWeight >= 3) {
      store.words[key] = {
        catalogId: item.catalogId,
        l1Id: item.l1Id || 'others',
        l2Id: item.l2Id || 'other_general',
        nameBn: item.nameBn,
        nameEn: item.nameEn,
        unit: item.unit,
        count: Math.max(safeWeight, halved > 0 && safeWeight >= 3 ? halved + 1 : safeWeight),
        lastUsed: now,
      };
    } else {
      store.words[key] = {
        ...prev,
        count: Math.max(1, halved),
        lastUsed: now,
      };
    }
  }
}

export function learnBazarItem(
  typedText: string,
  item: {
    catalogId?: string;
    l1Id: string;
    l2Id: string;
    name?: string;
    nameBn?: string;
    nameEn?: string;
    unit?: BazarUnit;
  },
  weight = 1,
  options?: LearnBazarOptions
): void {
  const key = normalizeBazarLearnText(typedText);
  if (!key || /^\d+(\.\d+)?$/.test(key)) return;

  // Never store a bare shared base word (e.g. "dhoniya") from passive/qualified saves.
  // Only store it when the user explicitly picked a variant for that exact phrase.
  if (!options?.explicitPhrase && isSharedBazarBaseWord(key)) return;

  const safeWeight = Number.isFinite(weight) && weight > 0 ? Math.round(weight) : 1;
  const nameBn = (item.nameBn || item.name || item.nameEn || typedText).trim();
  const nameEn = (item.nameEn || item.name || item.nameBn || typedText).trim();
  if (!nameBn && !nameEn) return;

  const payload = {
    catalogId: item.catalogId,
    l1Id: item.l1Id || 'others',
    l2Id: item.l2Id || 'other_general',
    nameBn,
    nameEn,
    unit: item.unit,
  };

  const store = readStore();
  const now = Date.now();
  upsertWord(store, key, payload, safeWeight, now);

  if (options?.baseQualifierKey) {
    const bqKey = normalizeBazarLearnText(options.baseQualifierKey);
    if (bqKey && bqKey !== key && !isSharedBazarBaseWord(bqKey)) {
      upsertWord(store, bqKey, payload, safeWeight, now);
    }
  }

  writeStore(store);
}

export function learnBazarAlias(
  typedWord: string,
  canonicalWord: string,
  options?: { explicitPhrase?: boolean }
): void {
  const from = normalizeBazarLearnText(typedWord);
  const to = normalizeBazarLearnText(canonicalWord);
  if (!from || !to || from === to) return;
  if (/^\d+(\.\d+)?$/.test(from)) return;
  if (/[\u0980-\u09FF]/.test(from)) return; // never auto-alias Bengali-script words
  // Never alias a bare shared base word to a single item implicitly.
  if (!options?.explicitPhrase && isSharedBazarBaseWord(from)) return;
  const store = readStore();
  // Move key to end for basic LRU order
  delete store.aliases[from];
  store.aliases[from] = to;
  writeStore(store);
}

export function lookupBazarLearned(text: string): BazarLearnedEntry | null {
  const key = normalizeBazarLearnText(text);
  if (!key) return null;
  const store = readStore();
  if (store.words[key]) return store.words[key];
  const aliased = store.aliases[key];
  if (aliased && store.words[aliased]) return store.words[aliased];
  return null;
}

export function getAllBazarLearned(): BazarLearnStore {
  return memoryStore ? memoryStore : readStore() || EMPTY_STORE;
}

export function bootstrapBazarLearn(
  bazarItemMeta?: Record<string, BazarItemMeta>,
  bazarList?: BazarListItem[]
): void {
  if (typeof localStorage !== 'undefined') {
    try {
      if (localStorage.getItem(BAZAR_LEARN_BOOTSTRAP_FLAG) === '1') return;
    } catch {
      return;
    }
  }

  const metaEntries = Object.entries(bazarItemMeta || {});
  const listEntries = bazarList || [];
  if (metaEntries.length === 0 && listEntries.length === 0) return;

  const builtinById = new Map(BUILTIN_L3.map((n) => [n.id, n]));
  const store = readStore();
  const now = Date.now();
  let mutated = false;

  const seedEntry = (
    rawText: string | undefined,
    entry: Omit<BazarLearnedEntry, 'count' | 'lastUsed'>,
    seedCount: number,
    lastUsed: number
  ) => {
    const key = normalizeBazarLearnText(rawText || '');
    if (!key || /^\d+(\.\d+)?$/.test(key)) return;
    // Never seed a bare shared base word to a single item during bootstrap.
    if (isSharedBazarBaseWord(key)) return;
    const existing = store.words[key];
    if (existing && existing.count >= seedCount) return;
    store.words[key] = {
      ...entry,
      count: seedCount,
      lastUsed,
    };
    mutated = true;
  };

  for (const [metaKey, meta] of metaEntries) {
    const node = builtinById.get(metaKey);
    const seedCount = Math.max(1, Math.min(5, meta.buyCount || 1));
    const lastUsed = meta.lastBoughtAt || now;
    if (node) {
      const payload = {
        catalogId: node.id,
        l1Id: node.l1Id,
        l2Id: node.l2Id,
        nameBn: node.nameBn,
        nameEn: node.nameEn,
        unit: meta.lastUnit || node.defaultUnit,
      };
      seedEntry(node.nameBn, payload, seedCount, lastUsed);
      seedEntry(node.nameEn, payload, seedCount, lastUsed);
    } else if (metaKey.startsWith('custom::')) {
      const parts = metaKey.split('::');
      if (parts.length >= 4) {
        const l1Id = parts[1] || 'others';
        const l2Id = parts[2] || 'other_general';
        const name = parts.slice(3).join('::').trim();
        if (name) {
          seedEntry(
            name,
            {
              l1Id,
              l2Id,
              nameBn: name,
              nameEn: name,
              unit: meta.lastUnit,
            },
            seedCount,
            lastUsed
          );
        }
      }
    }
  }

  for (const item of listEntries) {
    const payload = {
      catalogId: item.catalogId,
      l1Id: item.l1Id || 'others',
      l2Id: item.l2Id || 'other_general',
      nameBn: (item.nameBn || item.name || item.nameEn || '').trim(),
      nameEn: (item.nameEn || item.name || item.nameBn || '').trim(),
      unit: item.unit,
    };
    const ts = item.createdAt || now;
    seedEntry(item.nameBn, payload, 1, ts);
    seedEntry(item.nameEn, payload, 1, ts);
    seedEntry(item.name, payload, 1, ts);
  }

  if (mutated) {
    writeStore(store);
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(BAZAR_LEARN_BOOTSTRAP_FLAG, '1');
    } catch {
      // ignore storage errors
    }
  }
}

export function clearBazarLearned(): void {
  memoryStore = cloneEmpty();
  learnVersion += 1;
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(BAZAR_LEARN_STORAGE_KEY);
    localStorage.removeItem(BAZAR_LEARN_BOOTSTRAP_FLAG);
  } catch {
    // ignore storage errors
  }
}
