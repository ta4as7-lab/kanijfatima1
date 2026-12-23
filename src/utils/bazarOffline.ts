import {
  BazarCatalogLevel3,
  BazarItemMeta,
  BazarListItem,
  BazarUnit,
  Language,
} from '../types';
import {
  BUILTIN_L3,
  normalizeBazarSearchText,
  ResolvedBazarCatalog,
} from './bazarCatalog';
import {
  getAllBazarLearned,
  getBazarLearnVersion,
  lookupBazarLearned,
  normalizeBazarLearnText,
} from './bazarLearn';
import { BazarSmartItem, parseBazarLocal } from './bazarSmartAdd';
import { parseBazarSmartInput } from './bazarSmartParser';

export interface BazarSuggestion {
  catalogId?: string;
  l1Id: string;
  l2Id: string;
  nameBn: string;
  nameEn: string;
  defaultUnit: BazarUnit;
  score: number;
}

export interface BazarOfflineItem extends BazarSmartItem {
  corrected?: boolean;
  originalText?: string;
  suggestions?: BazarSuggestion[];
  confidence?: number;
  ambiguous?: boolean;
  /** True when ambiguous with no learned/history preference, so user must pick a chip. */
  needsChoice?: boolean;
  /** Canonical base+qualifier key for learning (e.g. "dhoniya+leaf"). */
  baseQualifierKey?: string;
  /** True when the typed text had no qualifier words. */
  hasQualifier?: boolean;
}

export interface DetectBazarItemsOptions {
  catalog?: ResolvedBazarCatalog | BazarCatalogLevel3[];
  bazarItemMeta?: Record<string, BazarItemMeta>;
  activeList?: BazarListItem[];
  lang?: Language;
  history?: BazarListItem[];
}

export type CanonicalQualifier =
  | 'leaf'
  | 'powder'
  | 'whole'
  | 'raw'
  | 'ripe'
  | 'dried'
  | 'fried'
  | 'oil'
  | 'paste'
  | 'sauce'
  | 'liquid'
  | 'sweet'
  | 'sour'
  | 'red'
  | 'black'
  | 'broiler'
  | 'sonali'
  | 'deshi'
  | 'chicken'
  | 'duck'
  | 'quail'
  | 'soybean'
  | 'mustard'
  | 'olive'
  | 'palm'
  | 'date'
  | 'sugarcane';

/**
 * Qualifier table mapping normalized Bengali, English, and Banglish words
 * to canonical qualifiers. Qualifiers are NEVER fuzzy-matched into other words.
 */
export const QUALIFIERS: Record<string, CanonicalQualifier> = {
  // leaf (form)
  pata: 'leaf',
  patta: 'leaf',
  paata: 'leaf',
  'পাতা': 'leaf',
  leaf: 'leaf',
  leaves: 'leaf',
  // powder (form)
  gura: 'powder',
  guro: 'powder',
  gora: 'powder',
  'গুঁড়া': 'powder',
  'গুড়া': 'powder',
  'গুঁড়ো': 'powder',
  'গুড়ো': 'powder',
  powder: 'powder',
  powdered: 'powder',
  // whole (form)
  gota: 'whole',
  'গোটা': 'whole',
  whole: 'whole',
  dana: 'whole',
  'দানা': 'whole',
  // oil (form)
  tel: 'oil',
  tell: 'oil',
  'তেল': 'oil',
  'তৈল': 'oil',
  oil: 'oil',
  // paste (form)
  bata: 'paste',
  'বাটা': 'paste',
  paste: 'paste',
  // sauce (form)
  sauce: 'sauce',
  ketchup: 'sauce',
  'সস': 'sauce',
  // liquid (form)
  torol: 'liquid',
  'তরল': 'liquid',
  liquid: 'liquid',
  // raw (state)
  kacha: 'raw',
  kancha: 'raw',
  kaca: 'raw',
  'কাঁচা': 'raw',
  'কাচা': 'raw',
  raw: 'raw',
  green: 'raw',
  // ripe (state)
  pakka: 'ripe',
  paka: 'ripe',
  'পাকা': 'ripe',
  ripe: 'ripe',
  // dried (state)
  shukna: 'dried',
  sukna: 'dried',
  'শুকনা': 'dried',
  'শুকনো': 'dried',
  dry: 'dried',
  dried: 'dried',
  // fried (state)
  bhaja: 'fried',
  vaja: 'fried',
  'ভাজা': 'fried',
  fried: 'fried',
  // sweet / sour (taste)
  mishti: 'sweet',
  misti: 'sweet',
  'মিষ্টি': 'sweet',
  sweet: 'sweet',
  tok: 'sour',
  'টক': 'sour',
  sour: 'sour',
  // color
  lal: 'red',
  'লাল': 'red',
  red: 'red',
  kalo: 'black',
  'কালো': 'black',
  black: 'black',
  // poultry / egg / meat origin
  broiler: 'broiler',
  broilar: 'broiler',
  boilar: 'broiler',
  'ব্রয়লার': 'broiler',
  sonali: 'sonali',
  shonali: 'sonali',
  'সোনালী': 'sonali',
  deshi: 'deshi',
  desi: 'deshi',
  'দেশি': 'deshi',
  murgir: 'chicken',
  'মুরগির': 'chicken',
  hasher: 'duck',
  haser: 'duck',
  duck: 'duck',
  'হাঁসের': 'duck',
  koyeler: 'quail',
  quail: 'quail',
  'কোয়েলের': 'quail',
  // oil / jaggery source
  soyabin: 'soybean',
  soybean: 'soybean',
  soabin: 'soybean',
  'সয়াবিন': 'soybean',
  sorisha: 'mustard',
  shorisha: 'mustard',
  sorisa: 'mustard',
  mustard: 'mustard',
  'সরিষার': 'mustard',
  'সরিষা': 'mustard',
  olive: 'olive',
  jaitun: 'olive',
  'অলিভ': 'olive',
  palm: 'palm',
  'পাম': 'palm',
  khejurer: 'date',
  khejur: 'date',
  'খেজুরের': 'date',
  date: 'date',
  akher: 'sugarcane',
  'আখের': 'sugarcane',
  sugarcane: 'sugarcane',
};

const QUALIFIER_GROUP: Record<CanonicalQualifier, string> = {
  leaf: 'form',
  powder: 'form',
  whole: 'form',
  oil: 'form',
  paste: 'form',
  sauce: 'form',
  liquid: 'form',
  raw: 'state',
  ripe: 'state',
  dried: 'state',
  fried: 'state',
  sweet: 'taste',
  sour: 'taste',
  red: 'color',
  black: 'color',
  broiler: 'origin',
  sonali: 'origin',
  deshi: 'origin',
  chicken: 'animal',
  duck: 'animal',
  quail: 'animal',
  soybean: 'source',
  mustard: 'source',
  olive: 'source',
  palm: 'source',
  date: 'source',
  sugarcane: 'source',
};

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const BENGALI_RE = /[\u0980-\u09FF]/;
const PURE_NUMBER_RE = /^\d+(?:\.\d+)?$/;

const UNIT_AND_NOISE_WORDS = new Set([
  'kg', 'kgs', 'kilo', 'kilogram', 'g', 'gm', 'gms', 'gram', 'grams',
  'l', 'ltr', 'liter', 'litre', 'liters', 'litres', 'ml',
  'pcs', 'pc', 'piece', 'pieces', 'hali', 'dozen', 'doz',
  'packet', 'pkt', 'packets', 'bundle', 'bdl', 'tk', 'taka', 'bdt',
  'কেজি', 'কিলো', 'গ্রাম', 'গ্রা', 'লিটার', 'লি', 'মিলি', 'পিস', 'টি', 'টা',
  'হালি', 'ডজন', 'প্যাকেট', 'পাকেট', 'আঁটি', 'আটি', 'বান্ডিল', 'টাকা',
]);

const SHOP_SUFFIX_RE =
  /^(?:store|shop|bazar|mart|supermart|supershop|traders|enterprise|corner|house|point|bhandar|দোকান|স্টোর|বাজার|মার্ট|শপ|সেন্টার|ট্রেডার্স|ভান্ডার|বিতান)$/i;

function normalizeRawToken(raw: string): string {
  return normalizeBazarSearchText(raw)
    .replace(/([a-z])\1{2,}/g, '$1')
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '')
    .trim();
}

// Normalized lookup table so Bengali variants (গুঁড়া / গুড়া / গুঁড়ো) match exactly.
const QUALIFIER_MAP = new Map<string, CanonicalQualifier>();
for (const [k, v] of Object.entries(QUALIFIERS)) {
  const nk = normalizeRawToken(k);
  if (nk) QUALIFIER_MAP.set(nk, v);
}

// Compound suffixes to split words like "dhonepata" -> ["dhone", "pata"], "ধনেপাতা" -> ["ধনে", "পাতা"].
const COMPOUND_QUALIFIER_SUFFIXES: { suffix: string; qual: CanonicalQualifier }[] = (
  [
    { suffix: 'patta', qual: 'leaf' },
    { suffix: 'paata', qual: 'leaf' },
    { suffix: 'pata', qual: 'leaf' },
    { suffix: 'পাতা', qual: 'leaf' },
    { suffix: 'gura', qual: 'powder' },
    { suffix: 'guro', qual: 'powder' },
    { suffix: 'গুড়া', qual: 'powder' },
    { suffix: 'গুড়ো', qual: 'powder' },
    { suffix: 'গুরা', qual: 'powder' },
    { suffix: 'গুরো', qual: 'powder' },
    { suffix: 'bata', qual: 'paste' },
    { suffix: 'বাটা', qual: 'paste' },
    { suffix: 'bhaja', qual: 'fried' },
    { suffix: 'ভাজা', qual: 'fried' },
  ] as const
).map((x) => ({ suffix: normalizeRawToken(x.suffix), qual: x.qual }));

/**
 * Seed map of common Banglish / misspelled words to verified BUILTIN_L3 IDs.
 * Every ID is verified against BUILTIN_L3 at module load and skipped if absent.
 */
const RAW_SEED_MAP: Record<string, string[]> = {
  potato: ['aloo', 'alu', 'aalu', 'aluu', 'allu', 'potato', 'poteto', 'potatos', 'potatoes'],
  onion: ['piyaj', 'piyaz', 'peyaj', 'peyaz', 'piaz', 'piaj', 'peaj', 'peaz', 'piyazz', 'onion', 'onions', 'onin'],
  green_chili: ['kacha morich', 'kacha moric', 'kancha morich', 'kaca morich', 'morich', 'moric', 'morch', 'green chili', 'green chilli', 'chilli', 'chili'],
  chili_powder: ['lal morich', 'morich gura', 'gura morich', 'chili powder', 'chilli powder', 'marich', 'morich'],
  tomato: ['tometo', 'tomato', 'tamato', 'tameto', 'tomatos', 'tomatoes', 'tomoto'],
  garlic: ['rosun', 'roshun', 'roshon', 'roson', 'garlik', 'garlic'],
  ginger: ['ada', 'adda', 'ginger', 'ginjer'],
  soybean_oil: ['tel', 'tell', 'তেল', 'soyabin tel', 'soybean tel', 'soyabin', 'soybean', 'soabin', 'cooking oil', 'oil', 'sada tel'],
  mustard_oil: ['sorisha tel', 'shorisha tel', 'sorisa tel', 'sorisha', 'shorisha', 'mustard oil', 'mustard'],
  sugar: ['chini', 'cini', 'chinii', 'chiny', 'sugar', 'suger'],
  salt: ['lobon', 'labon', 'noon', 'nun', 'loban', 'salt'],
  regular_rice: ['chal', 'chaal', 'chawl', 'rice', 'sadharon chal'],
  miniket: ['miniket', 'minikit', 'meniket', 'miniket chal'],
  nazirshail: ['nazirshail', 'najirshail', 'nazir', 'najir'],
  basmati: ['basmati', 'bashmoti', 'boshmoti', 'basmoti'],
  chinigura: ['chinigura', 'polao', 'polaw', 'polao chal', 'chiniguro'],
  masoor_dal: ['dal', 'daal', 'mosur', 'moshur', 'masoor', 'masur', 'mosur dal', 'moshur dal', 'lentil', 'lentils'],
  moog_dal: ['mug', 'moog', 'mung', 'mug dal', 'moog dal'],
  chana_dal: ['buter dal', 'boot dal', 'chana dal', 'booter dal'],
  chickpeas: ['chola', 'chhola', 'sola', 'chickpea', 'chickpeas'],
  atta: ['atta', 'ata', 'aata', 'flour'],
  maida: ['maida', 'moyda', 'moida'],
  suji: ['suji', 'shuji', 'semolina'],
  besan: ['besan', 'beson'],
  broiler_chicken: ['murgi', 'morgi', 'murgir', 'chicken', 'chiken', 'chikn', 'broiler', 'broilar', 'boilar', 'boiler'],
  sonali_chicken: ['sonali', 'sonali murgi', 'shonali'],
  deshi_chicken: ['deshi murgi', 'desi murgi', 'deshi', 'desi chicken'],
  beef: ['goru', 'gorur mangsho', 'gorur mangso', 'beef', 'gosht', 'mangsho', 'mangso'],
  mutton: ['khasi', 'khashi', 'khasir mangsho', 'mutton', 'motton'],
  rohu: ['mach', 'maach', 'fish', 'rui', 'rui mach', 'rohu'],
  catla: ['katla', 'katal', 'catla', 'katla mach'],
  tilapia: ['telapia', 'tilapia', 'talapia'],
  pangasius: ['pangash', 'pangas', 'pangasius'],
  hilsa: ['ilish', 'elish', 'ilish mach', 'hilsa', 'hilsha'],
  prawn: ['chingri', 'chingri mach', 'prawn', 'shrimp'],
  dried_fish: ['shutki', 'sutki', 'shukti'],
  chicken_eggs: ['dim', 'deem', 'diim', 'egg', 'eggs', 'murgir dim'],
  duck_eggs: ['hasher dim', 'haser dim', 'duck egg', 'duck eggs'],
  liquid_milk: ['dudh', 'doodh', 'dud', 'milk', 'torol dudh'],
  powdered_milk: ['gura dudh', 'guro dudh', 'milk powder', 'powder milk'],
  eggplant: ['begun', 'begoon', 'baigun', 'brinjal', 'eggplant'],
  bottle_gourd: ['lau', 'laau', 'kodu', 'kodoo', 'bottle gourd'],
  cucumber: ['shosha', 'sosa', 'sosha', 'shosa', 'khira', 'cucumber'],
  carrot: ['gajor', 'gajar', 'carrot', 'carot'],
  lemon: ['lebu', 'limu', 'nimbu', 'lemon'],
  coriander_leaves: ['dhonepata', 'dhone pata', 'dhoniapata', 'dhonia pata', 'dhoniya pata', 'dhone', 'dhonia', 'dhoniya', 'coriander leaf', 'coriander leaves'],
  coriander_powder: ['dhonia', 'dhoniya', 'dhone', 'dhone gura', 'dhoniya gura', 'dhonia gura', 'coriander', 'coriander powder'],
  turmeric: ['holud', 'halud', 'holod', 'turmeric', 'turmaric'],
  cumin: ['jira', 'jeera', 'zeera', 'jra', 'cumin'],
  potol: ['potol', 'patol'],
  okra: ['dherosh', 'dheros', 'bhindi', 'bhendi', 'okra'],
  bitter_gourd: ['korola', 'karola', 'uchhe', 'ucche', 'bitter gourd'],
  cabbage: ['badhakopi', 'bandhakopi', 'badha kopi', 'cabbage', 'cabage'],
  cauliflower: ['fulkopi', 'phulkopi', 'ful kopi', 'cauliflower'],
  pumpkin: ['kumra', 'mishti kumra', 'misti kumra', 'pumpkin'],
  green_papaya: ['pepe', 'papaya', 'kacha pepe'],
  spinach: ['palong', 'palong shak', 'spinach'],
  red_amaranth: ['lal shak', 'lalshak'],
  malabar_spinach: ['pui shak', 'puishak'],
  banana: ['kola', 'koola', 'banana', 'bannana'],
  apple: ['apel', 'apple', 'aple'],
  orange: ['komola', 'kamala', 'orange'],
  mango: ['aam', 'am', 'mango'],
  guava: ['peyara', 'piyara', 'peara', 'guava'],
  bread_loaf: ['pauruti', 'pau ruti', 'ruti', 'bread', 'bred'],
  tea_leaves: ['cha', 'cha pata', 'chapata', 'tea', 'tea leaf', 'tea leaves'],
  coffee: ['kofi', 'coffee', 'cofee'],
  noodles: ['noodles', 'nudols', 'nudel', 'maggi', 'megi'],
  vermicelli: ['semai', 'shemai', 'semae', 'vermicelli'],
  biscuits: ['biscuit', 'biskut', 'biscut', 'biskuit', 'biscuits'],
  muri: ['muri', 'moori'],
  chira: ['chira', 'cheera'],
  chanachur: ['chanachur', 'chanachoor'],
  detergent: ['detergent', 'surf', 'wheel', 'rin'],
  bath_soap: ['saban', 'shaban', 'soap', 'lux', 'lifebuoy'],
  shampoo: ['shampoo', 'shampu', 'sunsilk'],
  toothpaste: ['toothpaste', 'paste', 'pepsodent', 'colgate'],
  tissue_paper: ['tissue', 'tisu', 'tissue paper'],
  mosquito_coil: ['coil', 'koyel', 'koel', 'mosquito coil'],
  mineral_water: ['pani', 'water', 'mineral water'],
  gas_lpg_refill: ['gas', 'gash', 'lpg', 'cylinder', 'silinder', 'gas cylinder'],
  candle_match: ['mombati', 'candle', 'mom bati'],
  ghee: ['ghee', 'ghi'],
  butter: ['butter', 'makhon'],
  sweet_yogurt: ['doi', 'mishti doi', 'misti doi', 'yogurt', 'curd'],
  sour_yogurt: ['tok doi', 'sour yogurt'],
};

const BUILTIN_L3_ID_SET = new Set(BUILTIN_L3.map((n) => n.id));
const VERIFIED_SEED_MAP: Record<string, string[]> = {};
for (const [id, words] of Object.entries(RAW_SEED_MAP)) {
  if (BUILTIN_L3_ID_SET.has(id)) {
    VERIFIED_SEED_MAP[id] = words;
  } else if (typeof import.meta !== 'undefined' && import.meta.env?.DEV) {
    console.warn(`[bazarOffline] Seed ID "${id}" not found in BUILTIN_L3; skipping.`);
  }
}

interface DictTerm {
  norm: string;
  baseNorm: string;
  baseWords: string[];
  baseWordPhonetics: string[];
  basePhonetic: string;
  qualifiers: CanonicalQualifier[];
  isBn: boolean;
  isPrimary: boolean;
}

interface DictTarget {
  key: string;
  catalogId?: string;
  l1Id: string;
  l2Id: string;
  nameBn: string;
  nameEn: string;
  defaultUnit: BazarUnit;
  isLearned: boolean;
  order: number;
  qualifiers: Set<CanonicalQualifier>;
  baseWordSet: Set<string>;
  terms: DictTerm[];
}

interface CachedDictionary {
  catalogRef: unknown;
  metaRef: unknown;
  historyCount: number;
  learnVersion: number;
  targets: DictTarget[];
  byKey: Map<string, DictTarget>;
  baseOwners: Map<string, Set<string>>;
}

let cachedDict: CachedDictionary | null = null;

function isBengali(s: string): boolean {
  return BENGALI_RE.test(s);
}

function toAsciiDigits(s: string): string {
  return s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

function normalizePhrase(raw: string): string {
  if (!raw) return '';
  const cleaned = normalizeBazarSearchText(toAsciiDigits(raw))
    .replace(/([a-z])\1{2,}/g, '$1')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const parts = cleaned.split(' ').filter((w) => w && !UNIT_AND_NOISE_WORDS.has(w));
  return parts.join(' ').trim();
}

/**
 * Splits a normalized phrase into non-qualifier base words and canonical qualifier tags.
 * Handles compound words like "dhonepata" -> base "dhone" + qualifier "leaf".
 */
function splitBaseAndQualifiers(normPhrase: string): {
  baseWords: string[];
  qualifiers: CanonicalQualifier[];
} {
  const baseWords: string[] = [];
  const qualSet = new Set<CanonicalQualifier>();
  if (!normPhrase) return { baseWords, qualifiers: [] };

  for (const rawTok of normPhrase.split(' ')) {
    if (!rawTok) continue;
    const direct = QUALIFIER_MAP.get(rawTok);
    if (direct) {
      qualSet.add(direct);
      continue;
    }

    // Check compound suffix (e.g. dhonepata, dhoniapata, ধনেপাতা)
    let splitDone = false;
    for (const { suffix, qual } of COMPOUND_QUALIFIER_SUFFIXES) {
      if (rawTok.length > suffix.length + 1 && rawTok.endsWith(suffix)) {
        const prefix = rawTok.slice(0, rawTok.length - suffix.length);
        // Never split short ambiguous suffixes or non-compound words like "potato"
        if (prefix.length >= 2) {
          baseWords.push(prefix);
          qualSet.add(qual);
          splitDone = true;
          break;
        }
      }
    }
    if (!splitDone) {
      baseWords.push(rawTok);
    }
  }

  return { baseWords, qualifiers: Array.from(qualSet) };
}

function makeBaseQualifierKey(baseWords: string[], qualifiers: CanonicalQualifier[]): string {
  const b = baseWords.join(' ').trim();
  const q = [...new Set(qualifiers)].sort().join('+');
  if (b && q) return `${b} ${q}`;
  return b || q;
}

function phoneticKey(raw: string): string {
  if (!raw || isBengali(raw)) return '';
  const s = raw
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/ck|c|q/g, 'k')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/(.)\1+/g, '$1');
  if (s.length <= 1) return s;
  return s[0] + s.slice(1).replace(/[aeiou]/g, '');
}

// Reusable flat rows for Damerau-Levenshtein (avoids 2D array allocations in hot loops)
let dlPrev2 = new Int32Array(64);
let dlPrev1 = new Int32Array(64);
let dlCurr = new Int32Array(64);

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (a === b) return 0;
  if (m === 0) return n;
  if (n === 0) return m;
  if (n + 1 > dlCurr.length) {
    const cap = Math.max(n + 1, 64);
    dlPrev2 = new Int32Array(cap);
    dlPrev1 = new Int32Array(cap);
    dlCurr = new Int32Array(cap);
  }
  for (let j = 0; j <= n; j++) dlPrev1[j] = j;
  for (let i = 1; i <= m; i++) {
    dlCurr[0] = i;
    const ca = a.charCodeAt(i - 1);
    const prevCa = i > 1 ? a.charCodeAt(i - 2) : -1;
    for (let j = 1; j <= n; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = dlPrev1[j] + 1;
      const ins = dlCurr[j - 1] + 1;
      if (ins < val) val = ins;
      const sub = dlPrev1[j - 1] + cost;
      if (sub < val) val = sub;
      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && prevCa === cb) {
        const trans = dlPrev2[j - 2] + 1;
        if (trans < val) val = trans;
      }
      dlCurr[j] = val;
    }
    const tmp = dlPrev2;
    dlPrev2 = dlPrev1;
    dlPrev1 = dlCurr;
    dlCurr = tmp;
  }
  return dlPrev1[n];
}

function bigramScore(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return 0;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) {
    return 0.45;
  }
  const bigramsA = new Set<string>();
  for (let i = 0; i < a.length - 1; i++) bigramsA.add(a.slice(i, i + 2));
  let hits = 0;
  for (let i = 0; i < b.length - 1; i++) {
    if (bigramsA.has(b.slice(i, i + 2))) hits += 1;
  }
  if (hits === 0) return 0;
  const dice = (2 * hits) / (a.length - 1 + (b.length - 1));
  return Math.min(0.49, dice * 0.6);
}

function allowedEdits(len: number): number {
  if (len >= 8) return 3;
  if (len >= 5) return 2;
  if (len >= 3) return 1;
  return 0;
}

function toTitleCase(s: string): string {
  if (!s || isBengali(s)) return s;
  return s
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

function getCatalogEntries(
  catalog?: ResolvedBazarCatalog | BazarCatalogLevel3[]
): BazarCatalogLevel3[] {
  if (!catalog) return BUILTIN_L3;
  return Array.isArray(catalog) ? catalog : catalog.l3;
}

function getFallbackGroup(
  catalog?: ResolvedBazarCatalog | BazarCatalogLevel3[]
): { l1Id: string; l2Id: string } {
  if (catalog && !Array.isArray(catalog)) {
    const othersL1 =
      catalog.l1.find((n) => n.id === 'others')?.id || catalog.l1[0]?.id || 'others';
    const othersL2 =
      catalog.l2.find((n) => n.l1Id === othersL1)?.id || 'other_general';
    return { l1Id: othersL1, l2Id: othersL2 };
  }
  return { l1Id: 'others', l2Id: 'other_general' };
}

function buildTargetTerms(phrases: { text: string; isPrimary: boolean }[]): {
  terms: DictTerm[];
  qualifiers: Set<CanonicalQualifier>;
  baseWordSet: Set<string>;
} {
  const seen = new Set<string>();
  const terms: DictTerm[] = [];
  const qualifiers = new Set<CanonicalQualifier>();
  const baseWordSet = new Set<string>();

  for (const p of phrases) {
    const norm = normalizePhrase(p.text);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const isBn = isBengali(norm);
    const { baseWords, qualifiers: termQuals } = splitBaseAndQualifiers(norm);
    for (const q of termQuals) qualifiers.add(q);
    for (const bw of baseWords) {
      if (bw.length >= 2) baseWordSet.add(bw);
    }
    const baseNorm = baseWords.join(' ');
    terms.push({
      norm,
      baseNorm,
      baseWords,
      baseWordPhonetics: isBn ? [] : baseWords.map(phoneticKey),
      basePhonetic: isBn || !baseNorm ? '' : phoneticKey(baseNorm),
      qualifiers: termQuals,
      isBn,
      isPrimary: p.isPrimary,
    });
  }

  return { terms, qualifiers, baseWordSet };
}

function getDictionary(opts?: DetectBazarItemsOptions): CachedDictionary {
  const learnVer = getBazarLearnVersion();
  const catalogRef = opts?.catalog ?? BUILTIN_L3;
  const metaRef = opts?.bazarItemMeta ?? null;
  const historyList = opts?.history || opts?.activeList || [];
  const historyCount = historyList.length;

  if (
    cachedDict &&
    cachedDict.catalogRef === catalogRef &&
    cachedDict.metaRef === metaRef &&
    cachedDict.historyCount === historyCount &&
    cachedDict.learnVersion === learnVer
  ) {
    return cachedDict;
  }

  const targets: DictTarget[] = [];
  const byKey = new Map<string, DictTarget>();
  const entries = getCatalogEntries(opts?.catalog);

  const ensureTarget = (
    t: Omit<DictTarget, 'terms' | 'order' | 'qualifiers' | 'baseWordSet'>,
    phrases: { text: string; isPrimary: boolean }[]
  ) => {
    const existing = byKey.get(t.key);
    if (existing) {
      if (t.isLearned) existing.isLearned = true;
      const built = buildTargetTerms(phrases);
      const existingNorms = new Set(existing.terms.map((x) => x.norm));
      for (const nt of built.terms) {
        if (!existingNorms.has(nt.norm)) {
          existing.terms.push(nt);
          existingNorms.add(nt.norm);
        }
      }
      for (const q of built.qualifiers) existing.qualifiers.add(q);
      for (const bw of built.baseWordSet) existing.baseWordSet.add(bw);
      return existing;
    }
    const built = buildTargetTerms(phrases);
    const created: DictTarget = {
      ...t,
      order: targets.length,
      qualifiers: built.qualifiers,
      baseWordSet: built.baseWordSet,
      terms: built.terms,
    };
    targets.push(created);
    byKey.set(t.key, created);
    return created;
  };

  // 1. Catalog L3 items + 4. Verified seed spellings
  for (const node of entries) {
    const seeds = VERIFIED_SEED_MAP[node.id] || [];
    const phrases: { text: string; isPrimary: boolean }[] = [
      { text: node.nameBn, isPrimary: true },
      { text: node.nameEn, isPrimary: true },
      ...(node.aliases || []).map((a) => ({ text: a, isPrimary: false })),
      ...seeds.map((s) => ({ text: s, isPrimary: false })),
    ];
    ensureTarget(
      {
        key: node.id,
        catalogId: node.id,
        l1Id: node.l1Id,
        l2Id: node.l2Id,
        nameBn: node.nameBn,
        nameEn: node.nameEn,
        defaultUnit: node.defaultUnit,
        isLearned: false,
      },
      phrases
    );
  }

  // 2. Past / active bazar list & custom bazarItemMeta keys
  for (const item of [...(opts?.activeList || []), ...(opts?.history || [])]) {
    if (!item.name && !item.nameBn && !item.nameEn) continue;
    const key = item.catalogId
      ? item.catalogId
      : `custom::${item.l1Id || 'others'}::${item.l2Id || 'other_general'}::${normalizePhrase(item.nameBn || item.name || item.nameEn || '')}`;
    ensureTarget(
      {
        key,
        catalogId: item.catalogId,
        l1Id: item.l1Id || 'others',
        l2Id: item.l2Id || 'other_general',
        nameBn: item.nameBn || item.name || item.nameEn || '',
        nameEn: item.nameEn || item.name || item.nameBn || '',
        defaultUnit: item.unit || 'pcs',
        isLearned: false,
      },
      [
        ...(item.nameBn ? [{ text: item.nameBn, isPrimary: true }] : []),
        ...(item.nameEn ? [{ text: item.nameEn, isPrimary: true }] : []),
        ...(item.name ? [{ text: item.name, isPrimary: false }] : []),
      ]
    );
  }

  for (const [metaKey, meta] of Object.entries(opts?.bazarItemMeta || {})) {
    if (metaKey.startsWith('custom::')) {
      const parts = metaKey.split('::');
      if (parts.length >= 4) {
        const l1Id = parts[1] || 'others';
        const l2Id = parts[2] || 'other_general';
        const name = parts.slice(3).join('::').trim();
        if (name) {
          ensureTarget(
            {
              key: metaKey,
              l1Id,
              l2Id,
              nameBn: name,
              nameEn: name,
              defaultUnit: meta.lastUnit || 'pcs',
              isLearned: false,
            },
            [{ text: name, isPrimary: true }]
          );
        }
      }
    }
  }

  // 3. Learned store (words & aliases)
  const learned = getAllBazarLearned();
  for (const [wordKey, entry] of Object.entries(learned.words)) {
    const key = entry.catalogId
      ? entry.catalogId
      : `custom::${entry.l1Id || 'others'}::${entry.l2Id || 'other_general'}::${normalizePhrase(entry.nameBn || entry.nameEn || wordKey)}`;
    ensureTarget(
      {
        key,
        catalogId: entry.catalogId,
        l1Id: entry.l1Id || 'others',
        l2Id: entry.l2Id || 'other_general',
        nameBn: entry.nameBn || entry.nameEn || wordKey,
        nameEn: entry.nameEn || entry.nameBn || wordKey,
        defaultUnit: entry.unit || 'pcs',
        isLearned: true,
      },
      [
        { text: entry.nameBn, isPrimary: true },
        { text: entry.nameEn, isPrimary: true },
      ]
    );
  }

  // Build index of base words -> target keys that own them (for ambiguity detection)
  const baseOwners = new Map<string, Set<string>>();
  for (const target of targets) {
    for (const bw of target.baseWordSet) {
      let set = baseOwners.get(bw);
      if (!set) {
        set = new Set<string>();
        baseOwners.set(bw, set);
      }
      set.add(target.key);
    }
  }

  cachedDict = {
    catalogRef,
    metaRef,
    historyCount,
    learnVersion: learnVer,
    targets,
    byKey,
    baseOwners,
  };
  return cachedDict;
}

/**
 * Scores query base words against a target term's base words.
 * Qualifier words are already stripped so they are NEVER fuzzy-matched!
 */
function scoreBaseTermPair(
  qBaseNorm: string,
  qBaseWords: string[],
  qBasePh: string,
  qIsBn: boolean,
  term: DictTerm
): { score: number; exactBase: boolean } {
  if (!qBaseNorm || !term.baseNorm) return { score: 0, exactBase: false };

  // Pure Bengali rule: exact phrase / exact token match only (never auto-correct Bengali typos)
  if (qIsBn) {
    if (!term.isBn) return { score: 0, exactBase: false };
    if (term.baseNorm === qBaseNorm) {
      return { score: term.isPrimary ? 1.0 : 0.98, exactBase: true };
    }
    if (
      term.baseWords.includes(qBaseNorm) ||
      qBaseWords.some((qw) => qw.length >= 2 && term.baseWords.includes(qw))
    ) {
      return { score: 0.9, exactBase: true };
    }
    return { score: 0, exactBase: false };
  }

  if (term.isBn) return { score: 0, exactBase: false };

  // Whole base-phrase exact match
  if (term.baseNorm === qBaseNorm) {
    return { score: term.isPrimary ? 1.0 : 0.99, exactBase: true };
  }

  let best = 0;
  let exactBase = false;

  // Whole base-phrase prefix (typed >= 3)
  if (qBaseNorm.length >= 3 && term.baseNorm.startsWith(qBaseNorm)) {
    best = Math.max(best, 0.85);
  }

  // Multi-word base similarity
  if (qBaseWords.length > 1 && term.baseWords.length === qBaseWords.length) {
    const qMax = allowedEdits(qBaseNorm.length);
    const d = damerauLevenshtein(qBaseNorm, term.baseNorm);
    if (d > 0 && d <= qMax) {
      best = Math.max(best, 1 - d / Math.max(qBaseNorm.length, term.baseNorm.length));
    }
  }

  // Whole base-phrase phonetic match
  if (qBasePh && term.basePhonetic && qBasePh === term.basePhonetic && qBaseNorm.length >= 3) {
    best = Math.max(best, 0.8);
  }

  // Word-by-word base comparison (never includes qualifier words)
  for (const qw of qBaseWords) {
    if (!qw || QUALIFIER_MAP.has(qw)) continue;
    const qwPh = phoneticKey(qw);
    const maxD = allowedEdits(qw.length);
    for (let wi = 0; wi < term.baseWords.length; wi++) {
      const tw = term.baseWords[wi];
      if (!tw || QUALIFIER_MAP.has(tw)) continue;
      if (qw === tw) {
        exactBase = true;
        best = Math.max(best, term.baseWords.length === 1 ? 0.96 : 0.88);
        continue;
      }
      if (qw.length >= 3 && tw.startsWith(qw)) {
        best = Math.max(best, 0.85);
        continue;
      }
      if (maxD > 0 && Math.abs(qw.length - tw.length) <= maxD) {
        const d = damerauLevenshtein(qw, tw);
        if (d > 0 && d <= maxD) {
          const sim = 1 - d / Math.max(qw.length, tw.length);
          best = Math.max(best, sim);
        }
      }
      if (qw.length >= 3 && qwPh.length >= 2) {
        const twPh = term.baseWordPhonetics[wi];
        if (twPh && qwPh === twPh) {
          best = Math.max(best, 0.8);
        }
      }
    }
  }

  return { score: best, exactBase };
}

function applyQualifierScore(
  baseScore: number,
  typedQuals: CanonicalQualifier[],
  targetQuals: Set<CanonicalQualifier>
): { score: number; disqualified: boolean; qualMatched: boolean } {
  if (typedQuals.length === 0) {
    return { score: baseScore, disqualified: false, qualMatched: false };
  }
  let delta = 0;
  let disqualified = false;
  let qualMatched = false;

  for (const tq of typedQuals) {
    if (targetQuals.has(tq)) {
      delta += 0.25;
      qualMatched = true;
    } else {
      const tGroup = QUALIFIER_GROUP[tq];
      let conflict = false;
      for (const cq of targetQuals) {
        if (cq !== tq && QUALIFIER_GROUP[cq] === tGroup) {
          conflict = true;
          break;
        }
      }
      if (conflict) {
        delta -= 0.5;
        disqualified = true;
      }
    }
  }

  return {
    score: baseScore + delta,
    disqualified,
    qualMatched,
  };
}

function extractTrailingShop(
  rawLine: string,
  existingShop: string | null
): { cleanedLine: string; shopName: string | null } {
  if (existingShop) return { cleanedLine: rawLine, shopName: existingShop };
  const s = rawLine.trim();
  if (!s) return { cleanedLine: '', shopName: null };

  const tokens = s.split(/\s+/).filter(Boolean);
  if (tokens.length < 3) return { cleanedLine: s, shopName: null };

  const last = tokens[tokens.length - 1].replace(/[,.;:]+$/g, '');
  if (!SHOP_SUFFIX_RE.test(last)) return { cleanedLine: s, shopName: null };

  const isBoundary = (tok: string) => {
    const clean = toAsciiDigits(tok.toLowerCase()).replace(/[,.;:]+$/g, '');
    return /\d/.test(clean) || UNIT_AND_NOISE_WORDS.has(clean) || clean === '৳';
  };
  let shopStart = tokens.length - 1;
  let steps = 0;
  while (shopStart > 1 && steps < 2 && !isBoundary(tokens[shopStart - 1])) {
    shopStart -= 1;
    steps += 1;
  }

  const cleanedLine = tokens.slice(0, shopStart).join(' ').trim();
  const shopName = tokens
    .slice(shopStart)
    .join(' ')
    .replace(/[,.;:]+$/g, '')
    .trim();
  if (!cleanedLine || !shopName) return { cleanedLine: s, shopName: null };
  return { cleanedLine, shopName };
}

function isDuplicateInActiveList(
  item: { catalogId?: string; name: string; nameBn?: string; nameEn?: string },
  activeList: BazarListItem[] = []
): boolean {
  const unbought = activeList.filter((x) => !x.bought);
  if (!unbought.length) return false;
  if (item.catalogId && unbought.some((x) => x.catalogId === item.catalogId)) {
    return true;
  }
  const names = [item.name, item.nameBn, item.nameEn]
    .map((n) => normalizePhrase(n || ''))
    .filter(Boolean);
  if (!names.length) return false;
  return unbought.some((x) => {
    const xNames = [x.name, x.nameBn, x.nameEn]
      .map((n) => normalizePhrase(n || ''))
      .filter(Boolean);
    return xNames.some((xn) => names.includes(xn));
  });
}

export function detectBazarItems(
  text: string,
  opts: DetectBazarItemsOptions = {}
): BazarOfflineItem[] {
  if (!text || !text.trim()) return [];
  const lang: Language = opts.lang || 'bn';
  const metaMap = opts.bazarItemMeta || {};
  const activeList = opts.activeList || [];
  const dict = getDictionary(opts);

  // 3.1 Reuse existing parseBazarLocal to split and extract qty, unit, price, shopName.
  const baseItems = parseBazarLocal(text, {
    catalog: opts.catalog,
    bazarItemMeta: metaMap,
    activeList,
  });

  if (!baseItems.length) return [];

  const results: BazarOfflineItem[] = [];

  for (const base of baseItems) {
    const rawLine = base.raw || base.nameText || base.name || '';
    const { cleanedLine, shopName } = extractTrailingShop(rawLine, base.shopName || null);

    // Recover the true typed nameText (parseBazarLocal overwrites base.nameText with catalog match)
    const reparsedLine = parseBazarSmartInput(cleanedLine)[0];
    const originalTypedName = (reparsedLine?.nameText || base.nameText || base.name || '').trim();
    const userQty = reparsedLine?.qty ?? null;
    const userUnit = reparsedLine?.unit ?? null;
    const userPrice = reparsedLine?.price ?? null;

    if (!originalTypedName) continue;

    // Never auto-correct pure numbers
    if (PURE_NUMBER_RE.test(toAsciiDigits(originalTypedName))) {
      results.push({
        ...base,
        name: originalTypedName,
        nameText: originalTypedName,
        nameBn: originalTypedName,
        nameEn: originalTypedName,
        qty: userQty ?? base.qty ?? 1,
        unit: userUnit ?? base.unit ?? 'pcs',
        price: userPrice ?? base.price ?? null,
        shopName,
        catalogId: undefined,
        isNew: true,
        corrected: false,
        originalText: originalTypedName,
        suggestions: [],
        confidence: 0,
      });
      continue;
    }

    const qNorm = normalizePhrase(originalTypedName);
    const qLearnNorm = normalizeBazarLearnText(originalTypedName);
    const qIsBn = isBengali(qNorm);
    const { baseWords: qBaseWords, qualifiers: qQualifiers } = splitBaseAndQualifiers(qNorm);
    const qBaseNorm = qBaseWords.join(' ');
    const qBasePh = qIsBn || !qBaseNorm ? '' : phoneticKey(qBaseNorm);
    const hasQualifier = qQualifiers.length > 0;
    const baseQualifierKey = makeBaseQualifierKey(qBaseWords, qQualifiers);

    // Full-phrase learned mapping wins over base-word ambiguity rule!
    const learnedExact =
      lookupBazarLearned(originalTypedName) ||
      (baseQualifierKey && baseQualifierKey !== qNorm ? lookupBazarLearned(baseQualifierKey) : null);
    const learnedTargetKey = learnedExact
      ? learnedExact.catalogId ||
        `custom::${learnedExact.l1Id || 'others'}::${learnedExact.l2Id || 'other_general'}::${normalizePhrase(learnedExact.nameBn || learnedExact.nameEn || qLearnNorm)}`
      : null;

    interface ScoredCandidate {
      target: DictTarget;
      rawBaseScore: number;
      score: number;
      exactBase: boolean;
      exactUnqualifiedPrimary: boolean;
      disqualified: boolean;
      qualMatched: boolean;
      learnedBoost: number;
      buyCount: number;
      lastBoughtAt: number;
    }

    const scored: ScoredCandidate[] = [];

    for (const target of dict.targets) {
      const isLearnedHit = Boolean(learnedTargetKey && target.key === learnedTargetKey);
      let rawBaseScore = 0;
      let exactBase = false;
      let exactUnqualifiedPrimary = false;
      let exactFullTermMatch = false;

      if (qBaseWords.length === 0 && hasQualifier) {
        // Query is qualifier-only (e.g. "তেল" / "oil"): match items owning that qualifier
        if (qQualifiers.every((q) => target.qualifiers.has(q))) {
          rawBaseScore = 0.9;
          exactBase = true;
        }
      } else {
        for (const term of target.terms) {
          if (term.norm === qNorm && term.isPrimary && !qIsBn && term.qualifiers.length === 0) {
            exactUnqualifiedPrimary = true;
          }
          if (term.norm === qNorm && qIsBn && term.isPrimary && term.qualifiers.length === 0) {
            exactUnqualifiedPrimary = true;
          }
          if (term.norm === qNorm) {
            exactFullTermMatch = true;
          }
          const res = scoreBaseTermPair(qBaseNorm, qBaseWords, qBasePh, qIsBn, term);
          if (res.score > rawBaseScore) {
            rawBaseScore = res.score;
          }
          if (res.exactBase) exactBase = true;
        }
      }

      if (rawBaseScore <= 0 && !isLearnedHit) continue;

      // Exact full-term qualifier check + bonus/penalty
      const { score: qualAdjusted, disqualified, qualMatched } =
        qBaseWords.length === 0 && hasQualifier
          ? { score: rawBaseScore, disqualified: false, qualMatched: true }
          : applyQualifierScore(rawBaseScore, qQualifiers, target.qualifiers);

      // Small tie-breaker when full phrase matched verbatim (e.g. "kacha morich" exact phrase)
      const finalScore = isLearnedHit
        ? 1.5
        : qualAdjusted + (exactFullTermMatch && !disqualified ? 0.02 : 0);

      const meta = metaMap[target.key];
      scored.push({
        target,
        rawBaseScore,
        score: finalScore,
        exactBase,
        exactUnqualifiedPrimary,
        disqualified,
        qualMatched,
        learnedBoost: isLearnedHit ? 1 : 0,
        buyCount: meta?.buyCount || 0,
        lastBoughtAt: meta?.lastBoughtAt || 0,
      });
    }

    // Rank: learned mapping first, never put disqualified items above eligible ones,
    // then qualifier match, score, buy frequency, recency, catalog order.
    scored.sort((a, b) => {
      if (b.learnedBoost !== a.learnedBoost) return b.learnedBoost - a.learnedBoost;
      if (a.disqualified !== b.disqualified) return a.disqualified ? 1 : -1;
      if (b.qualMatched !== a.qualMatched && Math.abs(b.score - a.score) < 0.3) {
        return b.qualMatched ? 1 : -1;
      }
      if (Math.abs(b.score - a.score) > 0.001) return b.score - a.score;
      if (b.buyCount !== a.buyCount) return b.buyCount - a.buyCount;
      if (b.lastBoughtAt !== a.lastBoughtAt) return b.lastBoughtAt - a.lastBoughtAt;
      return a.target.order - b.target.order;
    });

    // Check ambiguity:
    // If typed text has NO qualifier (and isn't just a qualifier word itself like "তেল"),
    // and 2+ catalog items share the same base word (and no single item is an exact
    // unqualified primary match like "tomato"), mark ambiguous = true.
    let isAmbiguous = false;
    let ambiguousCandidates: ScoredCandidate[] = [];
    if (!hasQualifier && qBaseWords.length > 0) {
      const hasExactUnqualified = scored.some(
        (s) => s.exactUnqualifiedPrimary && s.target.qualifiers.size === 0
      );
      if (!hasExactUnqualified) {
        const sharedKeys = new Set<string>();
        for (const bw of qBaseWords) {
          const owners = dict.baseOwners.get(bw);
          if (owners && owners.size >= 2) {
            for (const k of owners) sharedKeys.add(k);
          }
        }
        if (sharedKeys.size >= 2) {
          ambiguousCandidates = scored.filter(
            (s) => sharedKeys.has(s.target.key) && s.exactBase && !s.disqualified
          );
          if (ambiguousCandidates.length >= 2) {
            isAmbiguous = true;
          }
        }
      }
    }

    // Build suggestion list (up to 4 exact variants when ambiguous, else top 3 unique)
    const maxSug = isAmbiguous ? 4 : 3;
    const suggestions: BazarSuggestion[] = [];
    const seenSug = new Set<string>();
    const suggestionPool = isAmbiguous ? ambiguousCandidates : scored;

    for (const s of suggestionPool) {
      // Never offer a disqualified item as the top suggestion
      if (s.disqualified && suggestions.length === 0 && scored.some((x) => !x.disqualified)) {
        continue;
      }
      if (seenSug.has(s.target.key)) continue;
      seenSug.add(s.target.key);
      suggestions.push({
        catalogId: s.target.catalogId,
        l1Id: s.target.l1Id,
        l2Id: s.target.l2Id,
        nameBn: s.target.nameBn,
        nameEn: s.target.nameEn,
        defaultUnit: s.target.defaultUnit,
        score: Math.round(Math.max(0, Math.min(1, s.score)) * 100) / 100,
      });
      if (suggestions.length >= maxSug) break;
    }

    if (!isAmbiguous && suggestions.length < 3 && qBaseNorm.length >= 2) {
      const near: { target: DictTarget; sim: number; buyCount: number; lastBoughtAt: number }[] = [];
      for (const target of dict.targets) {
        if (seenSug.has(target.key)) continue;
        let maxSim = 0;
        for (const term of target.terms) {
          if (term.isBn !== qIsBn || !term.baseNorm) continue;
          const sim = bigramScore(qBaseNorm, term.baseNorm);
          if (sim > maxSim) maxSim = sim;
        }
        if (maxSim > 0) {
          const meta = metaMap[target.key];
          near.push({
            target,
            sim: maxSim,
            buyCount: meta?.buyCount || 0,
            lastBoughtAt: meta?.lastBoughtAt || 0,
          });
        }
      }
      near.sort(
        (a, b) =>
          b.sim - a.sim ||
          b.buyCount - a.buyCount ||
          b.lastBoughtAt - a.lastBoughtAt ||
          a.target.order - b.target.order
      );
      for (const n of near) {
        if (suggestions.length >= maxSug) break;
        if (seenSug.has(n.target.key)) continue;
        seenSug.add(n.target.key);
        suggestions.push({
          catalogId: n.target.catalogId,
          l1Id: n.target.l1Id,
          l2Id: n.target.l2Id,
          nameBn: n.target.nameBn,
          nameEn: n.target.nameEn,
          defaultUnit: n.target.defaultUnit,
          score: Math.round(n.sim * 100) / 100,
        });
      }
    }

    // Determine best candidate (if ambiguous, only preselect via learned or history weight!)
    const eligible = scored.filter((s) => !s.disqualified);
    const topEligible = eligible[0];

    let chosen: ScoredCandidate | null = null;
    let needsChoice = false;

    if (isAmbiguous) {
      const learnedHit = ambiguousCandidates.find((s) => s.learnedBoost > 0);
      if (learnedHit) {
        chosen = learnedHit;
      } else {
        const withHistory = [...ambiguousCandidates]
          .filter((s) => s.buyCount > 0 || s.lastBoughtAt > 0)
          .sort((a, b) => b.buyCount - a.buyCount || b.lastBoughtAt - a.lastBoughtAt);
        if (withHistory.length > 0) {
          chosen = withHistory[0];
        } else {
          // Do NOT auto-pick by fuzzy score — user must choose a chip.
          chosen = null;
          needsChoice = true;
        }
      }
    } else if (topEligible && (topEligible.learnedBoost > 0 || topEligible.rawBaseScore >= 0.7)) {
      chosen = topEligible;
    }

    if (chosen) {
      const target = chosen.target;
      const meta = target.catalogId ? metaMap[target.catalogId] : metaMap[target.key];
      const qty = userQty ?? meta?.lastQty ?? 1;
      const unit: BazarUnit = userUnit ?? meta?.lastUnit ?? target.defaultUnit ?? 'pcs';
      let price = userPrice;
      if (price === null) {
        if (meta?.lastPrice && meta.lastPrice > 0) {
          price = Math.round(meta.lastPrice);
        } else if (meta?.lastPricePerUnit && meta.lastPricePerUnit > 0) {
          price = Math.round(meta.lastPricePerUnit * qty);
        }
      }
      const resolvedShop = shopName || meta?.lastShop || null;
      const displayName = lang === 'en' ? target.nameEn || target.nameBn : target.nameBn || target.nameEn;

      const typedNormForDiff = normalizeBazarLearnText(originalTypedName);
      const canonBnNorm = normalizeBazarLearnText(target.nameBn);
      const canonEnNorm = normalizeBazarLearnText(target.nameEn);
      const corrected =
        !qIsBn &&
        typedNormForDiff !== canonBnNorm &&
        typedNormForDiff !== canonEnNorm;

      const item: BazarOfflineItem = {
        raw: rawLine,
        name: displayName,
        nameText: originalTypedName,
        nameBn: target.nameBn,
        nameEn: target.nameEn,
        qty: Math.round(qty * 1000) / 1000,
        unit,
        price,
        shopName: resolvedShop,
        catalogId: target.catalogId,
        l1Id: target.l1Id,
        l2Id: target.l2Id,
        isNew: false,
        corrected,
        originalText: originalTypedName,
        suggestions,
        confidence: Math.round(Math.min(1, chosen.rawBaseScore + (chosen.qualMatched ? 0.25 : 0)) * 100) / 100,
        ambiguous: isAmbiguous,
        needsChoice: false,
        baseQualifierKey,
        hasQualifier,
      };
      item.isDuplicate = isDuplicateInActiveList(item, activeList);
      results.push(item);
    } else if (isAmbiguous && needsChoice) {
      const fallback = getFallbackGroup(opts.catalog);
      const display = toTitleCase(originalTypedName);
      const item: BazarOfflineItem = {
        raw: rawLine,
        name: display,
        nameText: originalTypedName,
        nameBn: display,
        nameEn: display,
        qty: userQty !== null ? Math.round(userQty * 1000) / 1000 : 1,
        unit: userUnit ?? 'pcs',
        price: userPrice,
        shopName: shopName || null,
        catalogId: undefined,
        l1Id: suggestions[0]?.l1Id || fallback.l1Id,
        l2Id: suggestions[0]?.l2Id || fallback.l2Id,
        isNew: false,
        corrected: false,
        originalText: originalTypedName,
        suggestions,
        confidence: 0,
        ambiguous: true,
        needsChoice: true,
        baseQualifierKey,
        hasQualifier: false,
      };
      item.isDuplicate = isDuplicateInActiveList(item, activeList);
      results.push(item);
    } else {
      const fallback = getFallbackGroup(opts.catalog);
      const topSug = suggestions[0];
      const display = toTitleCase(originalTypedName);
      const item: BazarOfflineItem = {
        raw: rawLine,
        name: display,
        nameText: originalTypedName,
        nameBn: display,
        nameEn: display,
        qty: userQty !== null ? Math.round(userQty * 1000) / 1000 : 1,
        unit: userUnit ?? 'pcs',
        price: userPrice,
        shopName: shopName || null,
        catalogId: undefined,
        l1Id: topSug?.l1Id || fallback.l1Id,
        l2Id: topSug?.l2Id || fallback.l2Id,
        isNew: true,
        corrected: false,
        originalText: originalTypedName,
        suggestions,
        confidence: topEligible ? Math.round(Math.max(0, topEligible.rawBaseScore) * 100) / 100 : 0,
        ambiguous: false,
        needsChoice: false,
        baseQualifierKey,
        hasQualifier,
      };
      item.isDuplicate = isDuplicateInActiveList(item, activeList);
      results.push(item);
    }
  }

  return results;
}
