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

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const EMPTY_STORE: BazarLearnStore = { words: {}, aliases: {} };

let learnVersion = 0;
let memoryStore: BazarLearnStore | null = null;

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

function isSameTarget(a: BazarLearnedEntry, b: {
  catalogId?: string;
  l1Id: string;
  l2Id: string;
  nameBn?: string;
  nameEn?: string;
}): boolean {
  if (a.catalogId && b.catalogId) return a.catalogId === b.catalogId;
  if (a.catalogId || b.catalogId) return false;
  return (
    a.l1Id === b.l1Id &&
    a.l2Id === b.l2Id &&
    normalizeBazarLearnText(a.nameBn) === normalizeBazarLearnText(b.nameBn || b.nameEn || '')
  );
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
  weight = 1
): void {
  const key = normalizeBazarLearnText(typedText);
  if (!key || /^\d+(\.\d+)?$/.test(key)) return;
  const safeWeight = Number.isFinite(weight) && weight > 0 ? Math.round(weight) : 1;
  const nameBn = (item.nameBn || item.name || item.nameEn || typedText).trim();
  const nameEn = (item.nameEn || item.name || item.nameBn || typedText).trim();
  if (!nameBn && !nameEn) return;

  const store = readStore();
  const prev = store.words[key];
  const now = Date.now();

  if (!prev) {
    store.words[key] = {
      catalogId: item.catalogId,
      l1Id: item.l1Id || 'others',
      l2Id: item.l2Id || 'other_general',
      nameBn,
      nameEn,
      unit: item.unit,
      count: safeWeight,
      lastUsed: now,
    };
  } else if (isSameTarget(prev, { catalogId: item.catalogId, l1Id: item.l1Id, l2Id: item.l2Id, nameBn, nameEn })) {
    store.words[key] = {
      ...prev,
      catalogId: item.catalogId ?? prev.catalogId,
      nameBn: nameBn || prev.nameBn,
      nameEn: nameEn || prev.nameEn,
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
        nameBn,
        nameEn,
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

  writeStore(store);
}

export function learnBazarAlias(typedWord: string, canonicalWord: string): void {
  const from = normalizeBazarLearnText(typedWord);
  const to = normalizeBazarLearnText(canonicalWord);
  if (!from || !to || from === to) return;
  if (/^\d+(\.\d+)?$/.test(from)) return;
  if (/[\u0980-\u09FF]/.test(from)) return; // never auto-alias Bengali-script words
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
