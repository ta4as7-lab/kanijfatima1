import {
  CategoryGroupId,
  CustomCategory,
  CustomParentCategory,
  ErrandCategory,
  ErrandTemplate,
  HisabData,
} from '../types';
import { computeAccountBalances, roundMoney } from './bengali';
import { BUILTIN_CATEGORIES, getCategoryDef, resolveTwoLevelCategory } from './categories';
import { CATEGORY_EMOJI_MAP, getCategoryEmoji } from './emoji';
import { isErrandCategoryLinkedToDaily } from './errandCategorySync';

export const BUILTIN_ERRAND_ONLY_CATEGORIES: ErrandCategory[] = [
  {
    id: 'err_repair',
    nameBn: 'মেরামত',
    nameEn: 'Repair',
    emoji: '🔧',
    color: '#475569',
    groupId: 'others',
    isBuiltinErrandOnly: true,
  },
];

export const LEGACY_ERRAND_CATEGORY_MAP: Record<string, string> = {
  err_medicine: 'medicine',
  err_gas_cylinder: 'gas_cylinder',
  err_bill_payment: 'bills',
  err_mobile_recharge: 'internet_talktime',
  err_fee_payment: 'tuition_fee',
};

export const STARTER_ERRAND_TEMPLATES: ErrandTemplate[] = [
  {
    id: 'tpl_err_medicine',
    titleBn: 'ওষুধ আনা',
    titleEn: 'Buy Medicine',
    categoryId: 'health',
    subCategoryId: 'medicine',
    emoji: '💊',
    defaultBudget: 0,
    isStarter: true,
    createdAt: 1,
  },
  {
    id: 'tpl_err_gas',
    titleBn: 'গ্যাস সিলিন্ডার আনা',
    titleEn: 'Gas Cylinder',
    categoryId: 'stay',
    subCategoryId: 'gas_cylinder',
    emoji: '🔥',
    defaultBudget: 0,
    isStarter: true,
    createdAt: 2,
  },
  {
    id: 'tpl_err_bill',
    titleBn: 'বিল দেওয়া',
    titleEn: 'Pay Bill',
    categoryId: 'bills',
    subCategoryId: 'general',
    emoji: '🧾',
    defaultBudget: 0,
    isStarter: true,
    createdAt: 3,
  },
  {
    id: 'tpl_err_mobile',
    titleBn: 'মোবাইল রিচার্জ',
    titleEn: 'Mobile Recharge',
    categoryId: 'bills',
    subCategoryId: 'internet_talktime',
    emoji: '📶',
    defaultBudget: 0,
    isStarter: true,
    createdAt: 4,
  },
  {
    id: 'tpl_err_guest',
    titleBn: 'অতিথি/রোগী দেখতে যাওয়া',
    titleEn: 'Visit Guest / Patient',
    categoryId: 'social',
    subCategoryId: 'gifts',
    emoji: '🎁',
    defaultBudget: 0,
    isStarter: true,
    createdAt: 5,
  },
  {
    id: 'tpl_err_fee',
    titleBn: 'ফি জমা দেওয়া',
    titleEn: 'Fee Payment',
    categoryId: 'education',
    subCategoryId: 'tuition_fee',
    emoji: '🎓',
    defaultBudget: 0,
    isStarter: true,
    createdAt: 6,
  },
  {
    id: 'tpl_err_repair',
    titleBn: 'মেরামত',
    titleEn: 'Repair',
    categoryId: 'home_repair',
    subCategoryId: 'repair',
    emoji: '🔧',
    defaultBudget: 0,
    isStarter: true,
    createdAt: 7,
  },
];

// Explicit semantic clusters used to detect non-identical duplicate names for preview confirmation
// ("কোচিং ফি" and "পরীক্ষার ফি" are intentionally NOT included so they stay separate).
const SEMANTIC_ALIAS_CLUSTERS: string[][] = [
  ['ওষুধ', 'ওষুধ আনা', 'মেডিসিন', 'medicine', 'medicine run'],
  ['গ্যাস', 'গ্যাস সিলিন্ডার', 'গ্যাস সিলিন্ডার আনা', 'gas', 'gas cylinder'],
  ['বিল', 'বিল দেওয়া', 'বিল পরিশোধ', 'বিল পেমেন্ট', 'bill', 'bills', 'bill payment'],
  [
    'রিচার্জ',
    'মোবাইল রিচার্জ',
    'ইন্টারনেট ও টকটাইম',
    'recharge',
    'mobile recharge',
    'internet talktime',
    'internet and talktime',
  ],
  ['ফি', 'ফি জমা', 'ফি জমা দেওয়া', 'টিউশন ফি', 'fee', 'fee payment', 'tuition fee'],
  ['মেরামত', 'মিস্ত্রি ও মেরামত', 'মিস্ত্রি', 'রিপেয়ার', 'repair', 'repair service', 'technician'],
];

const BUILTIN_NON_SYSTEM_DAILY_IDS = new Set(
  BUILTIN_CATEGORIES.filter((c) => !c.isSystem).map((c) => c.id)
);

export function normalizeErrandCategoryName(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveErrandCategoryGroupId(
  cat: Pick<ErrandCategory, 'id' | 'groupId' | 'sourceCategoryId'>,
  customCategories: CustomCategory[] = []
): CategoryGroupId {
  if (cat.groupId && cat.groupId !== 'system') {
    return cat.groupId;
  }
  const refId =
    cat.id === 'err_repair'
      ? 'others'
      : cat.sourceCategoryId || LEGACY_ERRAND_CATEGORY_MAP[cat.id] || cat.id;
  const def = getCategoryDef(refId, customCategories);
  return def.groupId === 'system' ? 'others' : def.groupId;
}

export function hasErrandCategoryConflict(
  list: ErrandCategory[],
  candidate: {
    id?: string;
    sourceCategoryId?: string;
    nameBn?: string;
    nameEn?: string;
  },
  excludeId?: string
): ErrandCategory | null {
  const normBn = normalizeErrandCategoryName(candidate.nameBn);
  const normEn = normalizeErrandCategoryName(candidate.nameEn);
  const candSource = candidate.sourceCategoryId?.trim() || '';

  for (const item of list) {
    if (excludeId && item.id === excludeId) continue;
    if (candidate.id && item.id === candidate.id) return item;
    if (candSource) {
      if (item.sourceCategoryId && item.sourceCategoryId === candSource) return item;
      if (item.id === candSource && !item.isBuiltinErrandOnly) return item;
    }
    const itemBn = normalizeErrandCategoryName(item.nameBn);
    const itemEn = normalizeErrandCategoryName(item.nameEn);
    if (normBn && ((itemBn && normBn === itemBn) || (itemEn && normBn === itemEn))) {
      return item;
    }
    if (normEn && ((itemBn && normEn === itemBn) || (itemEn && normEn === itemEn))) {
      return item;
    }
  }
  return null;
}

export function sanitizeErrandCategoryRecord(
  cat: ErrandCategory,
  customCategories: CustomCategory[] = []
): ErrandCategory {
  if (cat.id === 'err_repair') {
    return {
      id: 'err_repair',
      nameBn: cat.nameBn === 'মিস্ত্রি ও মেরামত' || !cat.nameBn ? 'মেরামত' : cat.nameBn,
      nameEn: cat.nameEn === 'Repair & Service' || !cat.nameEn ? 'Repair' : cat.nameEn,
      emoji: cat.emoji || '🔧',
      color: cat.color || '#0891B2',
      groupId: cat.groupId && cat.groupId !== 'others' ? cat.groupId : 'home_repair',
      sourceSubCategoryId: cat.sourceSubCategoryId || 'repair',
      isBuiltinErrandOnly: true,
      createdAt: cat.createdAt ?? 0,
    };
  }
  const resolvedSource = cat.sourceCategoryId || LEGACY_ERRAND_CATEGORY_MAP[cat.id];
  const groupId = resolveErrandCategoryGroupId(
    { ...cat, sourceCategoryId: resolvedSource },
    customCategories
  );
  return {
    ...cat,
    sourceCategoryId: resolvedSource,
    groupId,
  };
}

export function resolveErrandTwoLevelCategory(
  categoryId: string,
  subCategoryId: string | undefined,
  errandCategories: ErrandCategory[] = [],
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = []
): { category: string; subCategory: string } {
  const errMatch = errandCategories.find((c) => c.id === categoryId);
  if (errMatch) {
    if (errMatch.id === 'err_repair') {
      return {
        category: 'home_repair',
        subCategory: subCategoryId || errMatch.sourceSubCategoryId || 'repair',
      };
    }
    if (errMatch.sourceCategoryId) {
      return resolveTwoLevelCategory(
        errMatch.sourceCategoryId,
        subCategoryId || errMatch.sourceSubCategoryId,
        customCategories,
        customParents
      );
    }
    if (!isErrandCategoryLinkedToDaily(errMatch) && errMatch.groupId && errMatch.groupId !== 'system') {
      return {
        category: errMatch.groupId,
        subCategory: subCategoryId || errMatch.id,
      };
    }
    if (errMatch.groupId && errMatch.groupId !== 'system') {
      return resolveTwoLevelCategory(
        errMatch.id,
        subCategoryId || errMatch.sourceSubCategoryId,
        customCategories,
        customParents
      );
    }
  }
  return resolveTwoLevelCategory(
    categoryId,
    subCategoryId,
    customCategories,
    customParents
  );
}

export function buildInitialErrandCategories(
  customCategories: CustomCategory[] = []
): ErrandCategory[] {
  const dailyClones: ErrandCategory[] = BUILTIN_CATEGORIES.filter((c) => !c.isSystem).map((c) => ({
    id: c.id,
    nameBn: c.nameBn,
    nameEn: c.nameEn,
    emoji: c.emoji || CATEGORY_EMOJI_MAP[c.id] || '📦',
    color: c.color,
    groupId: c.groupId === 'system' ? 'others' : c.groupId,
    sourceCategoryId: c.id,
  }));

  const customClones: ErrandCategory[] = customCategories.map((c) => ({
    id: c.id,
    nameBn: c.nameBn,
    nameEn: c.nameEn,
    emoji: c.emoji || CATEGORY_EMOJI_MAP[c.id] || '📦',
    color: c.color,
    groupId: c.groupId === 'system' ? 'others' : c.groupId || 'others',
    sourceCategoryId: c.id,
    createdAt: c.createdAt,
  }));

  const combined: ErrandCategory[] = [];
  for (const item of [...dailyClones, ...customClones, ...BUILTIN_ERRAND_ONLY_CATEGORIES]) {
    if (!hasErrandCategoryConflict(combined, item)) {
      combined.push(item);
    }
  }
  return combined;
}

export function importMissingDailyToErrandCategories(
  existing: ErrandCategory[],
  customCategories: CustomCategory[] = []
): { next: ErrandCategory[]; addedCount: number } {
  const next = existing.map((c) => sanitizeErrandCategoryRecord(c, customCategories));
  let addedCount = 0;

  const dailyAll: ErrandCategory[] = [
    ...BUILTIN_CATEGORIES.filter((c) => !c.isSystem).map((c) => ({
      id: c.id,
      nameBn: c.nameBn,
      nameEn: c.nameEn,
      emoji: c.emoji || CATEGORY_EMOJI_MAP[c.id] || '📦',
      color: c.color,
      groupId: (c.groupId === 'system' ? 'others' : c.groupId) as CategoryGroupId,
      sourceCategoryId: c.id,
    })),
    ...customCategories.map((c) => ({
      id: c.id,
      nameBn: c.nameBn,
      nameEn: c.nameEn,
      emoji: c.emoji || CATEGORY_EMOJI_MAP[c.id] || '📦',
      color: c.color,
      groupId: (c.groupId === 'system' ? 'others' : c.groupId || 'others') as CategoryGroupId,
      sourceCategoryId: c.id,
      createdAt: c.createdAt,
    })),
  ];

  for (const dc of dailyAll) {
    if (!hasErrandCategoryConflict(next, dc)) {
      next.push(dc);
      addedCount++;
    }
  }

  // Also ensure built-in errand-only category ('err_repair') exists if nothing equivalent is present
  for (const extra of BUILTIN_ERRAND_ONLY_CATEGORIES) {
    if (!hasErrandCategoryConflict(next, extra)) {
      next.push(extra);
      addedCount++;
    }
  }

  return { next, addedCount };
}

function getSemanticClusterIndex(cat: ErrandCategory): number {
  const bn = normalizeErrandCategoryName(cat.nameBn);
  const en = normalizeErrandCategoryName(cat.nameEn);
  for (let i = 0; i < SEMANTIC_ALIAS_CLUSTERS.length; i++) {
    const cluster = SEMANTIC_ALIAS_CLUSTERS[i];
    if ((bn && cluster.includes(bn)) || (en && cluster.includes(en))) {
      return i;
    }
  }
  return -1;
}

function areErrandCategoryNamesEqual(a: ErrandCategory, b: ErrandCategory): boolean {
  const aBn = normalizeErrandCategoryName(a.nameBn);
  const bBn = normalizeErrandCategoryName(b.nameBn);
  const aEn = normalizeErrandCategoryName(a.nameEn);
  const bEn = normalizeErrandCategoryName(b.nameEn);
  const bnMatch = !aBn || !bBn || aBn === bBn;
  const enMatch = !aEn || !bEn || aEn === bEn;
  return (aBn === bBn && Boolean(aBn)) && enMatch && bnMatch;
}

function areSemanticDuplicatePair(a: ErrandCategory, b: ErrandCategory): boolean {
  if (a.id === b.id) return false;
  // Never merge two distinct non-system daily built-ins with each other unless they share a cluster
  // (in case of future additions, distinct built-ins like tuition_fee, coaching_fee, exam_fee are disjoint)
  const bothBuiltinDaily =
    BUILTIN_NON_SYSTEM_DAILY_IDS.has(a.id) &&
    BUILTIN_NON_SYSTEM_DAILY_IDS.has(b.id) &&
    a.id !== b.id;
  if (bothBuiltinDaily) return false;

  const cA = getSemanticClusterIndex(a);
  const cB = getSemanticClusterIndex(b);
  if (cA !== -1 && cA === cB) {
    return true;
  }
  return false;
}

function countErrandUsage(
  catId: string,
  errands: HisabData['errands'] = [],
  templates: HisabData['errandTemplates'] = []
): { errandCount: number; lineCount: number; tplCount: number } {
  let errandCount = 0;
  let lineCount = 0;
  let tplCount = 0;
  for (const e of errands || []) {
    if (e.categoryId === catId) errandCount++;
    for (const l of e.lines || []) {
      if (l.categoryId === catId) lineCount++;
    }
  }
  for (const t of templates || []) {
    if (t.categoryId === catId) tplCount++;
  }
  return { errandCount, lineCount, tplCount };
}

function pickKeptCategoryIndex(
  members: { cat: ErrandCategory; index: number }[],
  usageById: Map<string, { errandCount: number; lineCount: number; tplCount: number }>
): { cat: ErrandCategory; index: number } {
  const sorted = [...members].sort((a, b) => {
    const aHasSource = a.cat.sourceCategoryId ? 1 : 0;
    const bHasSource = b.cat.sourceCategoryId ? 1 : 0;
    if (aHasSource !== bHasSource) return bHasSource - aHasSource;

    // If both have sourceCategoryId, prefer canonical daily copy (id === sourceCategoryId && !isBuiltinErrandOnly)
    const aCanon = a.cat.sourceCategoryId && a.cat.id === a.cat.sourceCategoryId && !a.cat.isBuiltinErrandOnly ? 1 : 0;
    const bCanon = b.cat.sourceCategoryId && b.cat.id === b.cat.sourceCategoryId && !b.cat.isBuiltinErrandOnly ? 1 : 0;
    if (aCanon !== bCanon) return bCanon - aCanon;

    const aUse = usageById.get(a.cat.id) || { errandCount: 0, lineCount: 0, tplCount: 0 };
    const bUse = usageById.get(b.cat.id) || { errandCount: 0, lineCount: 0, tplCount: 0 };
    if (aUse.errandCount !== bUse.errandCount) return bUse.errandCount - aUse.errandCount;
    if (aUse.lineCount !== bUse.lineCount) return bUse.lineCount - aUse.lineCount;

    const aAge = a.cat.createdAt ?? a.index;
    const bAge = b.cat.createdAt ?? b.index;
    if (aAge !== bAge) return aAge - bAge;

    return a.index - b.index;
  });
  return sorted[0];
}

export interface DuplicatePreviewPair {
  pairKey: string;
  kept: ErrandCategory;
  duplicate: ErrandCategory;
  keptErrandCount: number;
  duplicateErrandCount: number;
  reason: 'source_id' | 'same_name' | 'similar_name';
  namesEqual: boolean;
}

export interface ErrandDuplicateInspection {
  exactGroupsCount: number;
  pairs: DuplicatePreviewPair[];
  unequalPairs: DuplicatePreviewPair[];
  hasAnyDuplicates: boolean;
  requiresPreview: boolean;
}

export function findErrandCategoryDuplicateIssues(
  rawCategories: ErrandCategory[] | undefined,
  customCategories: CustomCategory[] = []
): {
  duplicateNamesBn: string[];
  duplicateNamesEn: string[];
} {
  if (!rawCategories || rawCategories.length === 0) {
    return { duplicateNamesBn: [], duplicateNamesEn: [] };
  }
  const sanitized = rawCategories.map((c) => sanitizeErrandCategoryRecord(c, customCategories));
  const seenIds = new Set<string>();
  const seenSources = new Set<string>();
  const seenNames = new Set<string>();
  const dupLabelsBn: string[] = [];
  const dupLabelsEn: string[] = [];

  for (const cat of sanitized) {
    let isDup = false;
    if (seenIds.has(cat.id)) isDup = true;
    seenIds.add(cat.id);

    if (cat.sourceCategoryId) {
      if (seenSources.has(cat.sourceCategoryId)) isDup = true;
      seenSources.add(cat.sourceCategoryId);
    }

    const bn = normalizeErrandCategoryName(cat.nameBn);
    const en = normalizeErrandCategoryName(cat.nameEn);
    if (bn && seenNames.has(`bn:${bn}`)) isDup = true;
    if (en && seenNames.has(`en:${en}`)) isDup = true;
    if (bn) seenNames.add(`bn:${bn}`);
    if (en) seenNames.add(`en:${en}`);

    if (isDup) {
      const labelBn = cat.nameBn || cat.nameEn || cat.id;
      const labelEn = cat.nameEn || cat.nameBn || cat.id;
      if (!dupLabelsBn.includes(labelBn)) dupLabelsBn.push(labelBn);
      if (!dupLabelsEn.includes(labelEn)) dupLabelsEn.push(labelEn);
    }
  }

  return { duplicateNamesBn: dupLabelsBn, duplicateNamesEn: dupLabelsEn };
}

export function inspectErrandCategoryDuplicates(
  data: HisabData,
  options: { includeSemanticAliases?: boolean; ignoredPairKeys?: Set<string> } = {}
): ErrandDuplicateInspection {
  const includeSemanticAliases = options.includeSemanticAliases ?? true;
  const ignoredPairKeys = options.ignoredPairKeys;
  const rawCats = data.errandCategories || [];
  if (rawCats.length === 0) {
    return {
      exactGroupsCount: 0,
      pairs: [],
      unequalPairs: [],
      hasAnyDuplicates: false,
      requiresPreview: false,
    };
  }

  const sanitized = rawCats.map((c) => sanitizeErrandCategoryRecord(c, data.customCategories));
  const usageById = new Map<string, { errandCount: number; lineCount: number; tplCount: number }>();
  for (const c of sanitized) {
    usageById.set(c.id, countErrandUsage(c.id, data.errands, data.errandTemplates));
  }

  // Union-Find over array indices
  const n = sanitized.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const edgeReason = new Map<string, 'source_id' | 'same_name' | 'similar_name'>();
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number, reason: 'source_id' | 'same_name' | 'similar_name') => {
    const key = [Math.min(a, b), Math.max(a, b)].join(':');
    if (!edgeReason.has(key)) edgeReason.set(key, reason);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = sanitized[i];
      const b = sanitized[j];
      const pairKey = [a.id, b.id].sort().join('||');
      if (ignoredPairKeys?.has(pairKey)) continue;

      if (a.id === b.id) {
        union(i, j, 'same_name');
        continue;
      }
      if (a.sourceCategoryId && b.sourceCategoryId && a.sourceCategoryId === b.sourceCategoryId) {
        union(i, j, 'source_id');
        continue;
      }
      const aBn = normalizeErrandCategoryName(a.nameBn);
      const bBn = normalizeErrandCategoryName(b.nameBn);
      const aEn = normalizeErrandCategoryName(a.nameEn);
      const bEn = normalizeErrandCategoryName(b.nameEn);
      if (
        (aBn && ((bBn && aBn === bBn) || (bEn && aBn === bEn))) ||
        (aEn && ((bBn && aEn === bBn) || (bEn && aEn === bEn)))
      ) {
        union(i, j, 'same_name');
        continue;
      }
      if (includeSemanticAliases && areSemanticDuplicatePair(a, b)) {
        union(i, j, 'similar_name');
      }
    }
  }

  const byRoot = new Map<number, { cat: ErrandCategory; index: number }[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const arr = byRoot.get(r) || [];
    arr.push({ cat: sanitized[i], index: i });
    byRoot.set(r, arr);
  }

  const pairs: DuplicatePreviewPair[] = [];
  let exactGroupsCount = 0;

  for (const members of byRoot.values()) {
    if (members.length <= 1) continue;
    const keptEntry = pickKeptCategoryIndex(members, usageById);
    let groupHasExact = false;
    for (const m of members) {
      if (m.index === keptEntry.index) continue;
      const key = [Math.min(keptEntry.index, m.index), Math.max(keptEntry.index, m.index)].join(':');
      const reason = edgeReason.get(key) || 'similar_name';
      if (reason !== 'similar_name') groupHasExact = true;
      const pairKey = [keptEntry.cat.id, m.cat.id].sort().join('||');
      pairs.push({
        pairKey,
        kept: keptEntry.cat,
        duplicate: m.cat,
        keptErrandCount: (usageById.get(keptEntry.cat.id)?.errandCount || 0) + (usageById.get(keptEntry.cat.id)?.lineCount || 0),
        duplicateErrandCount: (usageById.get(m.cat.id)?.errandCount || 0) + (usageById.get(m.cat.id)?.lineCount || 0),
        reason,
        namesEqual: areErrandCategoryNamesEqual(keptEntry.cat, m.cat),
      });
    }
    if (groupHasExact) exactGroupsCount++;
  }

  const unequalPairs = pairs.filter((p) => !p.namesEqual);
  return {
    exactGroupsCount,
    pairs,
    unequalPairs,
    hasAnyDuplicates: pairs.length > 0,
    requiresPreview: unequalPairs.length > 0,
  };
}

export interface ErrandCategoryMergeResult {
  data: HisabData;
  mergedCount: number;
  groupsMerged: number;
  remappedIds: Record<string, string>;
  summaryBn: string;
  summaryEn: string;
}

export function mergeErrandCategoryDuplicates(
  rawData: HisabData,
  options: {
    includeSemanticAliases?: boolean;
    ignoredPairKeys?: Set<string>;
    selectedPairKeys?: Set<string>;
  } = {}
): ErrandCategoryMergeResult {
  const rawCats = rawData.errandCategories;
  if (!rawCats || rawCats.length === 0) {
    const initialCats = buildInitialErrandCategories(rawData.customCategories);
    return {
      data: {
        ...rawData,
        errandCategories: initialCats,
        errandTemplates:
          rawData.errandTemplates && rawData.errandTemplates.length > 0
            ? rawData.errandTemplates
            : [...STARTER_ERRAND_TEMPLATES],
      },
      mergedCount: 0,
      groupsMerged: 0,
      remappedIds: {},
      summaryBn: 'কোনো ডুপ্লিকেট ক্যাটাগরি পাওয়া যায়নি',
      summaryEn: 'No duplicate errand categories found',
    };
  }

  const includeSemanticAliases = options.includeSemanticAliases ?? false;
  const ignoredPairKeys = new Set<string>(options.ignoredPairKeys || []);

  // Sanitize records first (clears err_repair bogus sourceCategoryId: 'others')
  const sanitized = rawCats.map((c) => sanitizeErrandCategoryRecord(c, rawData.customCategories));
  const inspection = inspectErrandCategoryDuplicates(
    { ...rawData, errandCategories: sanitized },
    { includeSemanticAliases, ignoredPairKeys }
  );

  // Filter pairs by selectedPairKeys if explicitly provided
  const activePairs = options.selectedPairKeys
    ? inspection.pairs.filter((p) => options.selectedPairKeys!.has(p.pairKey) || p.namesEqual)
    : inspection.pairs;

  const remappedIds: Record<string, string> = {};
  const removedIndices = new Set<number>();

  // Map each pair's duplicate index -> kept id
  // Handle duplicate array slots (even if two objects happen to have the exact same id)
  const indexToCat = sanitized;
  const keptByPairKeptId = new Map<string, number>();
  for (let i = 0; i < indexToCat.length; i++) {
    if (!keptByPairKeptId.has(indexToCat[i].id)) {
      keptByPairKeptId.set(indexToCat[i].id, i);
    }
  }

  const groupLabelsMap = new Map<string, { kept: ErrandCategory; namesBn: string[]; namesEn: string[]; totalCount: number }>();

  for (const p of activePairs) {
    const keptIdx =
      keptByPairKeptId.get(p.kept.id) ??
      indexToCat.findIndex((c, idx) => !removedIndices.has(idx) && c.id === p.kept.id);
    let dupIdx = indexToCat.findIndex(
      (c, idx) => idx !== keptIdx && !removedIndices.has(idx) && c.id === p.duplicate.id
    );
    if (dupIdx === -1) {
      dupIdx = indexToCat.findIndex((c, idx) => !removedIndices.has(idx) && c.id === p.duplicate.id);
    }
    if (dupIdx === -1 || dupIdx === keptIdx) continue;

    removedIndices.add(dupIdx);
    if (p.duplicate.id !== p.kept.id) {
      remappedIds[p.duplicate.id] = p.kept.id;
    }

    const grp = groupLabelsMap.get(p.kept.id) || {
      kept: p.kept,
      namesBn: [p.kept.nameBn || p.kept.nameEn],
      namesEn: [p.kept.nameEn || p.kept.nameBn],
      totalCount: 1,
    };
    const dupBn = p.duplicate.nameBn || p.duplicate.nameEn;
    const dupEn = p.duplicate.nameEn || p.duplicate.nameBn;
    if (dupBn && !grp.namesBn.includes(dupBn)) grp.namesBn.push(dupBn);
    if (dupEn && !grp.namesEn.includes(dupEn)) grp.namesEn.push(dupEn);
    grp.totalCount += 1;
    groupLabelsMap.set(p.kept.id, grp);
  }

  // Also remap any legacy errand category IDs referenced in errands/lines/templates
  // if the target canonical category exists in the resulting list
  const nextCategories = indexToCat.filter((_, idx) => !removedIndices.has(idx));
  const nextIds = new Set(nextCategories.map((c) => c.id));
  for (const [legacyId, canonicalId] of Object.entries(LEGACY_ERRAND_CATEGORY_MAP)) {
    if (!nextIds.has(legacyId) && nextIds.has(canonicalId) && !remappedIds[legacyId]) {
      remappedIds[legacyId] = canonicalId;
    }
  }

  const resolveCatId = (id: string): string => {
    let curr = id;
    const guard = new Set<string>();
    while (remappedIds[curr] && !guard.has(curr)) {
      guard.add(curr);
      curr = remappedIds[curr];
    }
    return curr;
  };

  // Remap errands and spending lines ONLY (never touch any amounts, totals, dates, or other fields)
  let didRemapAnyRef = false;
  const nextErrands = (rawData.errands || []).map((err) => {
    const newErrCatId = resolveCatId(err.categoryId);
    let linesChanged = false;
    const nextLines = (err.lines || []).map((line) => {
      const newLineCatId = resolveCatId(line.categoryId);
      if (newLineCatId !== line.categoryId) {
        linesChanged = true;
        return { ...line, categoryId: newLineCatId };
      }
      return line;
    });
    if (newErrCatId !== err.categoryId || linesChanged) {
      didRemapAnyRef = true;
      return {
        ...err,
        categoryId: newErrCatId,
        lines: nextLines,
      };
    }
    return err;
  });

  // Remap errandTemplates (and ensure starter templates use canonical category IDs)
  const starterById = new Map(STARTER_ERRAND_TEMPLATES.map((s) => [s.id, s]));
  const rawTemplates =
    rawData.errandTemplates && rawData.errandTemplates.length > 0
      ? rawData.errandTemplates
      : [...STARTER_ERRAND_TEMPLATES];
  const seenTplIds = new Set<string>();
  const nextTemplates: ErrandTemplate[] = [];
  for (const tpl of rawTemplates) {
    if (seenTplIds.has(tpl.id)) {
      didRemapAnyRef = true;
      continue;
    }
    seenTplIds.add(tpl.id);
    const starterDef = tpl.isStarter ? starterById.get(tpl.id) : undefined;
    const resolvedCatId = resolveCatId(tpl.categoryId);
    if (starterDef && resolvedCatId !== tpl.categoryId) {
      didRemapAnyRef = true;
      nextTemplates.push({
        ...tpl,
        categoryId: nextIds.has(starterDef.categoryId) ? starterDef.categoryId : resolvedCatId,
        emoji: starterDef.emoji || tpl.emoji,
      });
    } else if (resolvedCatId !== tpl.categoryId) {
      didRemapAnyRef = true;
      const keptCat = nextCategories.find((c) => c.id === resolvedCatId);
      nextTemplates.push({
        ...tpl,
        categoryId: resolvedCatId,
        emoji: keptCat?.emoji || tpl.emoji,
      });
    } else {
      nextTemplates.push(tpl);
    }
  }

  const mergedCount = removedIndices.size;
  const groupsMerged = groupLabelsMap.size;

  const categoriesChanged =
    mergedCount > 0 ||
    nextCategories.length !== rawCats.length ||
    nextCategories.some((c, i) => JSON.stringify(c) !== JSON.stringify(rawCats[i]));

  if (!categoriesChanged && !didRemapAnyRef) {
    return {
      data: rawData,
      mergedCount: 0,
      groupsMerged: 0,
      remappedIds: {},
      summaryBn: 'কোনো ডুপ্লিকেট ক্যাটাগরি পাওয়া যায়নি',
      summaryEn: 'No duplicate errand categories found',
    };
  }

  const toBnDigits = (v: number | string) =>
    String(v).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

  const groupPartsBn = Array.from(groupLabelsMap.values()).map(
    (g) => `${g.namesBn.join('/')} ×${toBnDigits(g.totalCount)}`
  );
  const groupPartsEn = Array.from(groupLabelsMap.values()).map(
    (g) => `${g.namesEn.join('/')} ×${g.totalCount}`
  );

  const summaryBn =
    mergedCount > 0
      ? `${toBnDigits(mergedCount)}টি ডুপ্লিকেট ক্যাটাগরি একত্র করা হয়েছে${groupPartsBn.length > 0 ? `: ${groupPartsBn.join(', ')}` : ''}`
      : 'ক্যাটাগরি ও রেফারেন্স ঠিক করা হয়েছে';
  const summaryEn =
    mergedCount > 0
      ? `Merged ${mergedCount} duplicate categor${mergedCount === 1 ? 'y' : 'ies'}${groupPartsEn.length > 0 ? `: ${groupPartsEn.join(', ')}` : ''}`
      : 'Errand categories normalized';

  return {
    data: {
      ...rawData,
      errandCategories: nextCategories,
      errands: nextErrands,
      errandTemplates: nextTemplates,
    },
    mergedCount,
    groupsMerged,
    remappedIds,
    summaryBn,
    summaryEn,
  };
}

export interface ErrandTwoLevelMigrationResult {
  data: HisabData;
  didMigrate: boolean;
  backupJson: string | null;
  migratedErrands: number;
  migratedLines: number;
  migratedTemplates: number;
  repairedEmojis: number;
  summaryBn: string;
  summaryEn: string;
}

export function needsErrandTwoLevelMigration(data: HisabData): boolean {
  const cats = data.errandCategories || [];
  const customCats = data.customCategories || [];
  const customParents = data.customParentCategories || [];
  const overrides = data.categoryOverrides || {};

  for (const ec of cats) {
    if (!isErrandCategoryLinkedToDaily(ec)) continue;
    const liveEmoji = getCategoryEmoji(
      ec.sourceCategoryId || ec.id,
      customCats,
      [],
      ec.sourceSubCategoryId,
      customParents,
      overrides
    );
    if (ec.emoji !== liveEmoji) return true;
  }

  for (const err of data.errands || []) {
    const pair = resolveErrandTwoLevelCategory(
      err.categoryId,
      err.subCategoryId,
      cats,
      customCats,
      customParents
    );
    if (err.categoryId !== pair.category || err.subCategoryId !== pair.subCategory) {
      return true;
    }
    for (const line of err.lines || []) {
      const linePair = resolveErrandTwoLevelCategory(
        line.categoryId,
        line.subCategoryId,
        cats,
        customCats,
        customParents
      );
      if (line.categoryId !== linePair.category || line.subCategoryId !== linePair.subCategory) {
        return true;
      }
    }
  }

  for (const tpl of data.errandTemplates || []) {
    const pair = resolveErrandTwoLevelCategory(
      tpl.categoryId,
      tpl.subCategoryId,
      cats,
      customCats,
      customParents
    );
    if (tpl.categoryId !== pair.category || tpl.subCategoryId !== pair.subCategory) {
      return true;
    }
  }

  return false;
}

export function migrateErrandsToTwoLevel(
  rawData: HisabData
): ErrandTwoLevelMigrationResult {
  const customCats = rawData.customCategories || [];
  const customParents = rawData.customParentCategories || [];
  const overrides = rawData.categoryOverrides || {};
  const cats =
    rawData.errandCategories && rawData.errandCategories.length > 0
      ? rawData.errandCategories
      : buildInitialErrandCategories(customCats);

  let migratedErrands = 0;
  let migratedLines = 0;
  let migratedTemplates = 0;
  let repairedEmojis = 0;

  const nextCategories = cats.map((ec) => {
    if (!isErrandCategoryLinkedToDaily(ec)) return ec;
    const liveEmoji = getCategoryEmoji(
      ec.sourceCategoryId || ec.id,
      customCats,
      [],
      ec.sourceSubCategoryId,
      customParents,
      overrides
    );
    if (ec.emoji !== liveEmoji) {
      repairedEmojis++;
      return { ...ec, emoji: liveEmoji };
    }
    return ec;
  });

  const nextErrands = (rawData.errands || []).map((err) => {
    const errPair = resolveErrandTwoLevelCategory(
      err.categoryId,
      err.subCategoryId,
      nextCategories,
      customCats,
      customParents
    );
    const errChanged =
      err.categoryId !== errPair.category || err.subCategoryId !== errPair.subCategory;
    if (errChanged) migratedErrands++;

    let anyLineChanged = false;
    const nextLines = (err.lines || []).map((line) => {
      const linePair = resolveErrandTwoLevelCategory(
        line.categoryId,
        line.subCategoryId,
        nextCategories,
        customCats,
        customParents
      );
      if (line.categoryId !== linePair.category || line.subCategoryId !== linePair.subCategory) {
        migratedLines++;
        anyLineChanged = true;
        return {
          ...line,
          categoryId: linePair.category,
          subCategoryId: linePair.subCategory,
        };
      }
      return line;
    });

    if (!errChanged && !anyLineChanged) return err;
    return {
      ...err,
      categoryId: errPair.category,
      subCategoryId: errPair.subCategory,
      lines: nextLines,
    };
  });

  const nextTemplates = (rawData.errandTemplates || []).map((tpl) => {
    const pair = resolveErrandTwoLevelCategory(
      tpl.categoryId,
      tpl.subCategoryId,
      nextCategories,
      customCats,
      customParents
    );
    if (tpl.categoryId !== pair.category || tpl.subCategoryId !== pair.subCategory) {
      migratedTemplates++;
      return {
        ...tpl,
        categoryId: pair.category,
        subCategoryId: pair.subCategory,
      };
    }
    return tpl;
  });

  const totalChanges = migratedErrands + migratedLines + migratedTemplates + repairedEmojis;
  if (totalChanges === 0) {
    return {
      data: rawData,
      didMigrate: false,
      backupJson: null,
      migratedErrands: 0,
      migratedLines: 0,
      migratedTemplates: 0,
      repairedEmojis: 0,
      summaryBn: 'সব কাজের হিসাব আগে থেকেই দুই স্তরে সাজানো আছে',
      summaryEn: 'All errands are already in two-level format',
    };
  }

  const backupJson = JSON.stringify(rawData);
  const candidate: HisabData = {
    ...rawData,
    errandCategories: nextCategories,
    errands: nextErrands,
    errandTemplates: nextTemplates,
    errandCategoryMigrationInfo: {
      doneAt: Date.now(),
      migratedErrands,
      migratedLines,
      migratedTemplates,
      repairedEmojis,
    },
  };

  // Financial invariant guard: received cash, errand spending lines, and account balances stay 100% unchanged
  const sumErrandTotals = (list: HisabData['errands'] = []) =>
    roundMoney(
      list.reduce(
        (acc, e) =>
          acc +
          (e.budgetReceived || 0) +
          (e.extraCashHistory || []).reduce((s, x) => s + x.amount, 0) +
          (e.lines || []).reduce((s, l) => s + l.amount, 0),
        0
      )
    );
  const preBalances = computeAccountBalances(rawData);
  const postBalances = computeAccountBalances(candidate);
  const totalsOk =
    Math.abs(sumErrandTotals(rawData.errands) - sumErrandTotals(candidate.errands)) < 0.01 &&
    Math.abs(preBalances.bkash - postBalances.bkash) < 0.01 &&
    Math.abs(preBalances.bank - postBalances.bank) < 0.01 &&
    Math.abs(preBalances.cash - postBalances.cash) < 0.01 &&
    Math.abs(preBalances.loan - postBalances.loan) < 0.01;

  if (!totalsOk) {
    return {
      data: rawData,
      didMigrate: false,
      backupJson: null,
      migratedErrands: 0,
      migratedLines: 0,
      migratedTemplates: 0,
      repairedEmojis: 0,
      summaryBn: 'কাজের ক্যাটাগরি মাইগ্রেশন বাতিল করা হয়েছে (ব্যালেন্স সুরক্ষিত)',
      summaryEn: 'Errand migration skipped to protect balances',
    };
  }

  const toBnDigits = (v: number) =>
    String(v).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  const fixedEntries = migratedErrands + migratedLines;

  return {
    data: candidate,
    didMigrate: true,
    backupJson,
    migratedErrands,
    migratedLines,
    migratedTemplates,
    repairedEmojis,
    summaryBn: `${toBnDigits(fixedEntries)}টি কাজের এন্ট্রি ও ${toBnDigits(repairedEmojis)}টি ইমোজি দুই স্তরে সাজানো হয়েছে`,
    summaryEn: `Regrouped ${fixedEntries} errand entr${fixedEntries === 1 ? 'y' : 'ies'} and synced ${repairedEmojis} icon${repairedEmojis === 1 ? '' : 's'}`,
  };
}

