import {
  BazarCatalogLevel1,
  BazarCatalogLevel2,
  BazarCatalogLevel3,
  BazarCustomNodes,
  BazarUnit,
  Language,
} from '../types';

export const BAZAR_UNITS: {
  id: BazarUnit;
  bn: string;
  en: string;
  shortBn: string;
  shortEn: string;
  family?: 'weight' | 'volume' | 'count';
  toBase?: number;
}[] = [
  { id: 'kg', bn: 'কেজি', en: 'kg', shortBn: 'কেজি', shortEn: 'kg', family: 'weight', toBase: 1000 },
  { id: 'g', bn: 'গ্রাম', en: 'g', shortBn: 'গ্রাম', shortEn: 'g', family: 'weight', toBase: 1 },
  { id: 'l', bn: 'লিটার', en: 'L', shortBn: 'লিটার', shortEn: 'L', family: 'volume', toBase: 1000 },
  { id: 'ml', bn: 'মিলি', en: 'ml', shortBn: 'মিলি', shortEn: 'ml', family: 'volume', toBase: 1 },
  { id: 'pcs', bn: 'পিস / টি', en: 'pcs', shortBn: 'পিস', shortEn: 'pcs', family: 'count', toBase: 1 },
  { id: 'hali', bn: 'হালি (৪টি)', en: 'hali (4)', shortBn: 'হালি', shortEn: 'hali', family: 'count', toBase: 4 },
  { id: 'dozen', bn: 'ডজন (১২টি)', en: 'dozen (12)', shortBn: 'ডজন', shortEn: 'doz', family: 'count', toBase: 12 },
  { id: 'packet', bn: 'প্যাকেট', en: 'packet', shortBn: 'প্যাকেট', shortEn: 'pkt' },
  { id: 'bundle', bn: 'আঁটি / বান্ডিল', en: 'bundle', shortBn: 'আঁটি', shortEn: 'bdl' },
  { id: 'service', bn: 'সার্ভিস', en: 'service', shortBn: 'সার্ভিস', shortEn: 'svc' },
];

export function getBazarUnitLabel(unit: BazarUnit, lang: Language = 'bn', short = true): string {
  const found = BAZAR_UNITS.find((u) => u.id === unit);
  if (!found) return unit;
  if (lang === 'en') return short ? found.shortEn : found.en;
  return short ? found.shortBn : found.bn;
}

export function getUnitFamily(unit: BazarUnit): 'weight' | 'volume' | 'count' | null {
  return BAZAR_UNITS.find((u) => u.id === unit)?.family ?? null;
}

export function convertBazarQty(
  qty: number,
  fromUnit: BazarUnit,
  toUnit: BazarUnit
): number | null {
  if (fromUnit === toUnit) return qty;
  const fromDef = BAZAR_UNITS.find((u) => u.id === fromUnit);
  const toDef = BAZAR_UNITS.find((u) => u.id === toUnit);
  if (!fromDef?.family || !toDef?.family || fromDef.family !== toDef.family) {
    return null;
  }
  if (!fromDef.toBase || !toDef.toBase) return null;
  return (qty * fromDef.toBase) / toDef.toBase;
}

/**
 * Normalizes unit price to a comparable base unit (per kg, per L, or per pcs)
 * when comparing or charting prices across g/kg, ml/l, pcs/hali/dozen.
 */
export function getNormalizedUnitPrice(
  totalPrice: number,
  qty: number,
  unit: BazarUnit
): { unitPrice: number; normalizedUnit: BazarUnit } {
  if (qty <= 0) return { unitPrice: 0, normalizedUnit: unit };
  if (unit === 'g') {
    return { unitPrice: (totalPrice / qty) * 1000, normalizedUnit: 'kg' };
  }
  if (unit === 'ml') {
    return { unitPrice: (totalPrice / qty) * 1000, normalizedUnit: 'l' };
  }
  if (unit === 'hali') {
    return { unitPrice: totalPrice / (qty * 4), normalizedUnit: 'pcs' };
  }
  if (unit === 'dozen') {
    return { unitPrice: totalPrice / (qty * 12), normalizedUnit: 'pcs' };
  }
  return { unitPrice: totalPrice / qty, normalizedUnit: unit };
}

/**
 * Formats accumulated quantity in human-friendly canonical unit (e.g. 1500 g -> 1.5 kg).
 */
export function formatAccumulatedQty(
  items: { quantity: number; unit: BazarUnit }[],
  lang: Language = 'bn'
): string {
  if (items.length === 0) return '';
  const byFamily: Record<string, number> = {};
  const byOther: Record<string, number> = {};

  for (const item of items) {
    const def = BAZAR_UNITS.find((u) => u.id === item.unit);
    if (def?.family && def.toBase) {
      byFamily[def.family] = (byFamily[def.family] || 0) + item.quantity * def.toBase;
    } else {
      byOther[item.unit] = (byOther[item.unit] || 0) + item.quantity;
    }
  }

  const parts: string[] = [];
  if (byFamily.weight) {
    const gTotal = byFamily.weight;
    if (gTotal >= 1000) {
      const kg = Math.round((gTotal / 1000) * 100) / 100;
      parts.push(`${formatBnNum(kg, lang)} ${getBazarUnitLabel('kg', lang)}`);
    } else {
      parts.push(`${formatBnNum(Math.round(gTotal), lang)} ${getBazarUnitLabel('g', lang)}`);
    }
  }
  if (byFamily.volume) {
    const mlTotal = byFamily.volume;
    if (mlTotal >= 1000) {
      const l = Math.round((mlTotal / 1000) * 100) / 100;
      parts.push(`${formatBnNum(l, lang)} ${getBazarUnitLabel('l', lang)}`);
    } else {
      parts.push(`${formatBnNum(Math.round(mlTotal), lang)} ${getBazarUnitLabel('ml', lang)}`);
    }
  }
  if (byFamily.count) {
    const pcsTotal = Math.round(byFamily.count * 100) / 100;
    parts.push(`${formatBnNum(pcsTotal, lang)} ${getBazarUnitLabel('pcs', lang)}`);
  }
  for (const [u, qty] of Object.entries(byOther)) {
    const rounded = Math.round(qty * 100) / 100;
    parts.push(`${formatBnNum(rounded, lang)} ${getBazarUnitLabel(u as BazarUnit, lang)}`);
  }
  return parts.join(' + ');
}

function formatBnNum(n: number, lang: Language): string {
  const s = Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
  if (lang === 'en') return s;
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return s.replace(/\d/g, (d) => bn[Number(d)]);
}

// =============================================================================
// BUILT-IN 3-LEVEL BILINGUAL BAZAR CATALOG
// =============================================================================

export const BUILTIN_L1: BazarCatalogLevel1[] = [
  { id: 'grocery', nameBn: 'মুদি', nameEn: 'Grocery / Pantry', order: 1 },
  { id: 'vegetables', nameBn: 'সবজি', nameEn: 'Vegetables', order: 2 },
  { id: 'fish_meat', nameBn: 'মাছ-মাংস', nameEn: 'Fish & Meat', order: 3 },
  { id: 'eggs_dairy', nameBn: 'ডিম-দুধ', nameEn: 'Eggs & Dairy', order: 4 },
  { id: 'fruits', nameBn: 'ফলমূল', nameEn: 'Fruits', order: 5 },
  { id: 'snacks', nameBn: 'নাস্তা', nameEn: 'Bakery & Snacks', order: 6 },
  { id: 'cleaning', nameBn: 'পরিষ্কার-পরিচ্ছন্নতা', nameEn: 'Household & Personal', order: 7 },
  { id: 'services', nameBn: 'সার্ভিস', nameEn: 'Bazar Services', order: 8 },
  { id: 'others', nameBn: 'অন্যান্য', nameEn: 'Others', order: 9 },
];

export const BUILTIN_L2: BazarCatalogLevel2[] = [
  // মুদি
  { id: 'grocery_rice', l1Id: 'grocery', nameBn: 'চাল', nameEn: 'Rice' },
  { id: 'grocery_lentils', l1Id: 'grocery', nameBn: 'ডাল', nameEn: 'Lentils' },
  { id: 'grocery_oil_ghee', l1Id: 'grocery', nameBn: 'তেল ও ঘি', nameEn: 'Oil & Ghee' },
  { id: 'grocery_spices', l1Id: 'grocery', nameBn: 'মশলা', nameEn: 'Spices' },
  { id: 'grocery_flour', l1Id: 'grocery', nameBn: 'আটা-ময়দা-সুজি', nameEn: 'Flour & Semolina' },
  { id: 'grocery_sugar_salt', l1Id: 'grocery', nameBn: 'চিনি-লবণ-গুড়', nameEn: 'Sugar, Salt & Jaggery' },
  { id: 'grocery_tea_coffee', l1Id: 'grocery', nameBn: 'চা-কফি', nameEn: 'Tea & Coffee' },
  { id: 'grocery_noodles_sauce', l1Id: 'grocery', nameBn: 'নুডলস-সেমাই-সস', nameEn: 'Noodles, Vermicelli & Sauces' },
  { id: 'grocery_dry_snacks', l1Id: 'grocery', nameBn: 'চিড়া-মুড়ি-বিস্কুট', nameEn: 'Dry Snacks' },

  // সবজি
  { id: 'veg_daily', l1Id: 'vegetables', nameBn: 'প্রতিদিনের সবজি', nameEn: 'Daily Veggies' },
  { id: 'veg_seasonal', l1Id: 'vegetables', nameBn: 'মৌসুমি সবজি', nameEn: 'Seasonal' },
  { id: 'veg_leafy', l1Id: 'vegetables', nameBn: 'শাক', nameEn: 'Leafy Greens' },

  // মাছ-মাংস
  { id: 'fm_fish', l1Id: 'fish_meat', nameBn: 'মাছ', nameEn: 'Fish' },
  { id: 'fm_meat', l1Id: 'fish_meat', nameBn: 'মাংস', nameEn: 'Meat' },

  // ডিম-দুধ
  { id: 'ed_eggs', l1Id: 'eggs_dairy', nameBn: 'ডিম', nameEn: 'Eggs' },
  { id: 'ed_milk_yogurt', l1Id: 'eggs_dairy', nameBn: 'দুধ ও দই', nameEn: 'Milk & Yogurt' },

  // ফলমূল
  { id: 'fruit_daily', l1Id: 'fruits', nameBn: 'প্রতিদিনের ফল', nameEn: 'Daily Fruits' },
  { id: 'fruit_seasonal', l1Id: 'fruits', nameBn: 'মৌসুমি ফল', nameEn: 'Seasonal Fruits' },

  // নাস্তা
  { id: 'snack_bread', l1Id: 'snacks', nameBn: 'রুটি-পাউরুটি', nameEn: 'Bread' },
  { id: 'snack_packaged', l1Id: 'snacks', nameBn: 'প্যাকেট ও পানীয়', nameEn: 'Packaged & Drinks' },

  // পরিষ্কার-পরিচ্ছন্নতা
  { id: 'clean_laundry', l1Id: 'cleaning', nameBn: 'কাপড় ধোয়া ও বাসন', nameEn: 'Laundry & Dish' },
  { id: 'clean_personal', l1Id: 'cleaning', nameBn: 'ব্যক্তিগত প্রসাধনী', nameEn: 'Personal Care' },

  // সার্ভিস
  { id: 'svc_market', l1Id: 'services', nameBn: 'বাজার সার্ভিস', nameEn: 'Market Services' },
  { id: 'svc_gas_fuel', l1Id: 'services', nameBn: 'গ্যাস ও জ্বালানি', nameEn: 'Gas & Fuel' },

  // অন্যান্য
  { id: 'other_general', l1Id: 'others', nameBn: 'সাধারণ', nameEn: 'General' },
];

export const BUILTIN_L3: BazarCatalogLevel3[] = [
  // মুদি > চাল
  { id: 'miniket', l1Id: 'grocery', l2Id: 'grocery_rice', nameBn: 'মিনিকেট', nameEn: 'Miniket', defaultUnit: 'kg', aliases: ['miniket', 'chal', 'chaal', 'rice'] },
  { id: 'nazirshail', l1Id: 'grocery', l2Id: 'grocery_rice', nameBn: 'নাজিরশাইল', nameEn: 'Nazirshail', defaultUnit: 'kg', aliases: ['nazirshail', 'nazir', 'najirshail', 'chal'] },
  { id: 'basmati', l1Id: 'grocery', l2Id: 'grocery_rice', nameBn: 'বাসমতি', nameEn: 'Basmati', defaultUnit: 'kg', aliases: ['basmati', 'bashmoti', 'boshmoti'] },
  { id: 'chinigura', l1Id: 'grocery', l2Id: 'grocery_rice', nameBn: 'চিনিগুড়া', nameEn: 'Chinigura', defaultUnit: 'kg', aliases: ['chinigura', 'polao', 'polaw'] },
  { id: 'atap', l1Id: 'grocery', l2Id: 'grocery_rice', nameBn: 'আতপ', nameEn: 'Atap', defaultUnit: 'kg', aliases: ['atap', 'atop'] },
  { id: 'regular_rice', l1Id: 'grocery', l2Id: 'grocery_rice', nameBn: 'সাধারণ চাল', nameEn: 'Regular Rice', defaultUnit: 'kg', aliases: ['chal', 'chaal', 'sadharon chal'] },

  // মুদি > ডাল
  { id: 'masoor_dal', l1Id: 'grocery', l2Id: 'grocery_lentils', nameBn: 'মসুর ডাল', nameEn: 'Masoor', defaultUnit: 'kg', aliases: ['mosur', 'masoor', 'moshur', 'dal', 'daal'] },
  { id: 'moog_dal', l1Id: 'grocery', l2Id: 'grocery_lentils', nameBn: 'মুগ ডাল', nameEn: 'Moog', defaultUnit: 'kg', aliases: ['mug', 'moog', 'mung', 'dal'] },
  { id: 'chana_dal', l1Id: 'grocery', l2Id: 'grocery_lentils', nameBn: 'বুটের ডাল', nameEn: 'Chana', defaultUnit: 'kg', aliases: ['buter', 'chana', 'boot', 'dal'] },
  { id: 'khesari_dal', l1Id: 'grocery', l2Id: 'grocery_lentils', nameBn: 'খেসারি', nameEn: 'Khesari', defaultUnit: 'kg', aliases: ['khesari', 'dal'] },
  { id: 'mashkalai_dal', l1Id: 'grocery', l2Id: 'grocery_lentils', nameBn: 'মাসকলাই', nameEn: 'Mashkalai', defaultUnit: 'kg', aliases: ['mashkalai', 'maskalai', 'dal'] },
  { id: 'chickpeas', l1Id: 'grocery', l2Id: 'grocery_lentils', nameBn: 'ছোলা', nameEn: 'Chickpeas', defaultUnit: 'kg', aliases: ['chola', 'chhola', 'boot'] },

  // মুদি > তেল ও ঘি
  { id: 'soybean_oil', l1Id: 'grocery', l2Id: 'grocery_oil_ghee', nameBn: 'সয়াবিন তেল', nameEn: 'Soybean Oil', defaultUnit: 'l', aliases: ['soybean', 'soyabin', 'tel', 'cooking oil'] },
  { id: 'mustard_oil', l1Id: 'grocery', l2Id: 'grocery_oil_ghee', nameBn: 'সরিষার তেল', nameEn: 'Mustard Oil', defaultUnit: 'l', aliases: ['sorisha', 'shorisha', 'tel', 'mustard'] },
  { id: 'olive_oil', l1Id: 'grocery', l2Id: 'grocery_oil_ghee', nameBn: 'অলিভ অয়েল', nameEn: 'Olive Oil', defaultUnit: 'ml', aliases: ['olive', 'jaitun', 'tel'] },
  { id: 'palm_oil', l1Id: 'grocery', l2Id: 'grocery_oil_ghee', nameBn: 'পাম অয়েল', nameEn: 'Palm Oil', defaultUnit: 'l', aliases: ['palm', 'tel'] },
  { id: 'ghee', l1Id: 'grocery', l2Id: 'grocery_oil_ghee', nameBn: 'ঘি', nameEn: 'Ghee', defaultUnit: 'g', aliases: ['ghee', 'ghi'] },
  { id: 'butter', l1Id: 'grocery', l2Id: 'grocery_oil_ghee', nameBn: 'মাখন', nameEn: 'Butter', defaultUnit: 'g', aliases: ['butter', 'makhon'] },

  // মুদি > মশলা
  { id: 'turmeric', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'হলুদ গুঁড়া', nameEn: 'Turmeric', defaultUnit: 'g', aliases: ['holud', 'halud', 'moshla'] },
  { id: 'chili_powder', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'মরিচ গুঁড়া', nameEn: 'Chili Powder', defaultUnit: 'g', aliases: ['morich', 'marich', 'lal morich'] },
  { id: 'coriander_powder', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'ধনিয়া গুঁড়া', nameEn: 'Coriander Powder', defaultUnit: 'g', aliases: ['dhoniya', 'dhonia', 'dhone'] },
  { id: 'cumin', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'জিরা', nameEn: 'Cumin', defaultUnit: 'g', aliases: ['jira', 'jeera', 'zeera'] },
  { id: 'garam_masala', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'গরম মশলা', nameEn: 'Garam Masala', defaultUnit: 'g', aliases: ['gorom moshla', 'garam masala'] },
  { id: 'cardamom', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'এলাচ', nameEn: 'Cardamom', defaultUnit: 'g', aliases: ['elach', 'elachi'] },
  { id: 'cinnamon', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'দারচিনি', nameEn: 'Cinnamon', defaultUnit: 'g', aliases: ['darchini', 'daruchini'] },
  { id: 'cloves', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'লবঙ্গ', nameEn: 'Cloves', defaultUnit: 'g', aliases: ['lobongo', 'laung'] },
  { id: 'black_pepper', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'কালো গোলমরিচ', nameEn: 'Black Pepper', defaultUnit: 'g', aliases: ['golmorich', 'gol morich', 'pepper'] },
  { id: 'bay_leaf', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'তেজপাতা', nameEn: 'Bay Leaf', defaultUnit: 'g', aliases: ['tejpata', 'tej pata'] },
  { id: 'panch_phoron', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'পাঁচফোড়ন', nameEn: 'Panch Phoron', defaultUnit: 'g', aliases: ['pachphoron', 'panchphoron'] },
  { id: 'spice_ginger', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'আদা (মশলা)', nameEn: 'Ginger (Spice)', defaultUnit: 'g', aliases: ['ada', 'ginger'] },
  { id: 'spice_garlic', l1Id: 'grocery', l2Id: 'grocery_spices', nameBn: 'রসুন (মশলা)', nameEn: 'Garlic (Spice)', defaultUnit: 'g', aliases: ['roshun', 'rosun', 'garlic'] },

  // মুদি > আটা-ময়দা-সুজি
  { id: 'atta', l1Id: 'grocery', l2Id: 'grocery_flour', nameBn: 'আটা', nameEn: 'Atta', defaultUnit: 'kg', aliases: ['ata', 'aata'] },
  { id: 'maida', l1Id: 'grocery', l2Id: 'grocery_flour', nameBn: 'ময়দা', nameEn: 'Maida', defaultUnit: 'kg', aliases: ['moyda', 'moida'] },
  { id: 'suji', l1Id: 'grocery', l2Id: 'grocery_flour', nameBn: 'সুজি', nameEn: 'Semolina', defaultUnit: 'g', aliases: ['suji', 'shuji'] },
  { id: 'cornflour', l1Id: 'grocery', l2Id: 'grocery_flour', nameBn: 'কর্নফ্লাওয়ার', nameEn: 'Cornflour', defaultUnit: 'g', aliases: ['cornflour', 'corn flour'] },
  { id: 'besan', l1Id: 'grocery', l2Id: 'grocery_flour', nameBn: 'বেসন', nameEn: 'Besan', defaultUnit: 'g', aliases: ['beson', 'besan'] },

  // মুদি > চিনি-লবণ-গুড়
  { id: 'sugar', l1Id: 'grocery', l2Id: 'grocery_sugar_salt', nameBn: 'চিনি', nameEn: 'Sugar', defaultUnit: 'kg', aliases: ['chini', 'sugar'] },
  { id: 'salt', l1Id: 'grocery', l2Id: 'grocery_sugar_salt', nameBn: 'লবণ', nameEn: 'Salt', defaultUnit: 'kg', aliases: ['lobon', 'labon', 'nun', 'noon'] },
  { id: 'sugarcane_jaggery', l1Id: 'grocery', l2Id: 'grocery_sugar_salt', nameBn: 'আখের গুড়', nameEn: 'Sugarcane Jaggery', defaultUnit: 'kg', aliases: ['akher gur', 'gur'] },
  { id: 'date_jaggery', l1Id: 'grocery', l2Id: 'grocery_sugar_salt', nameBn: 'খেজুরের গুড়', nameEn: 'Date Jaggery', defaultUnit: 'kg', aliases: ['khejurer gur', 'patali', 'gur'] },

  // মুদি > চা-কফি
  { id: 'tea_leaves', l1Id: 'grocery', l2Id: 'grocery_tea_coffee', nameBn: 'চা পাতা', nameEn: 'Tea Leaves', defaultUnit: 'g', aliases: ['cha pata', 'cha', 'tea'] },
  { id: 'tea_bags', l1Id: 'grocery', l2Id: 'grocery_tea_coffee', nameBn: 'টি ব্যাগ', nameEn: 'Tea Bags', defaultUnit: 'packet', aliases: ['tea bag', 'teabag'] },
  { id: 'coffee', l1Id: 'grocery', l2Id: 'grocery_tea_coffee', nameBn: 'কফি', nameEn: 'Coffee', defaultUnit: 'g', aliases: ['coffee', 'kofi'] },
  { id: 'condensed_milk', l1Id: 'grocery', l2Id: 'grocery_tea_coffee', nameBn: 'কনডেন্সড মিল্ক', nameEn: 'Condensed Milk', defaultUnit: 'pcs', aliases: ['condensed', 'milkmaid'] },
  { id: 'powder_milk_tea', l1Id: 'grocery', l2Id: 'grocery_tea_coffee', nameBn: 'গুঁড়া দুধ', nameEn: 'Powdered Milk', defaultUnit: 'g', aliases: ['gura dudh', 'dud', 'milk powder'] },

  // মুদি > নুডলস-সেমাই-সস
  { id: 'noodles', l1Id: 'grocery', l2Id: 'grocery_noodles_sauce', nameBn: 'নুডলস', nameEn: 'Noodles', defaultUnit: 'packet', aliases: ['noodles', 'maggi'] },
  { id: 'pasta', l1Id: 'grocery', l2Id: 'grocery_noodles_sauce', nameBn: 'পাস্তা', nameEn: 'Pasta', defaultUnit: 'packet', aliases: ['pasta'] },
  { id: 'vermicelli', l1Id: 'grocery', l2Id: 'grocery_noodles_sauce', nameBn: 'সেমাই', nameEn: 'Vermicelli', defaultUnit: 'packet', aliases: ['semai', 'shemai'] },
  { id: 'soy_sauce', l1Id: 'grocery', l2Id: 'grocery_noodles_sauce', nameBn: 'সয়া সস', nameEn: 'Soy Sauce', defaultUnit: 'pcs', aliases: ['soya sauce', 'soy sauce'] },
  { id: 'tomato_sauce', l1Id: 'grocery', l2Id: 'grocery_noodles_sauce', nameBn: 'টমেটো সস', nameEn: 'Tomato Sauce', defaultUnit: 'pcs', aliases: ['tomato sauce', 'ketchup'] },
  { id: 'vinegar', l1Id: 'grocery', l2Id: 'grocery_noodles_sauce', nameBn: 'ভিনেগার', nameEn: 'Vinegar', defaultUnit: 'pcs', aliases: ['vinegar', 'sirka'] },

  // মুদি > চিড়া-মুড়ি-বিস্কুট
  { id: 'chira', l1Id: 'grocery', l2Id: 'grocery_dry_snacks', nameBn: 'চিড়া', nameEn: 'Flattened Rice', defaultUnit: 'kg', aliases: ['chira', 'cheera'] },
  { id: 'muri', l1Id: 'grocery', l2Id: 'grocery_dry_snacks', nameBn: 'মুড়ি', nameEn: 'Puffed Rice', defaultUnit: 'kg', aliases: ['muri', 'moori'] },
  { id: 'biscuits', l1Id: 'grocery', l2Id: 'grocery_dry_snacks', nameBn: 'বিস্কুট', nameEn: 'Biscuits', defaultUnit: 'packet', aliases: ['biscuit', 'biskut'] },
  { id: 'chanachur', l1Id: 'grocery', l2Id: 'grocery_dry_snacks', nameBn: 'চানাচুর', nameEn: 'Chanachur', defaultUnit: 'packet', aliases: ['chanachur'] },

  // সবজি > প্রতিদিনের সবজি
  { id: 'potato', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'আলু', nameEn: 'Potato', defaultUnit: 'kg', aliases: ['alu', 'aaloo', 'potato'] },
  { id: 'onion', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'পেঁয়াজ', nameEn: 'Onion', defaultUnit: 'kg', aliases: ['piyaj', 'peyaj', 'piaj', 'peaj', 'onion'] },
  { id: 'green_chili', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'কাঁচা মরিচ', nameEn: 'Green Chili', defaultUnit: 'g', aliases: ['kacha morich', 'morich', 'chili'] },
  { id: 'tomato', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'টমেটো', nameEn: 'Tomato', defaultUnit: 'kg', aliases: ['tomato', 'tometo'] },
  { id: 'carrot', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'গাজর', nameEn: 'Carrot', defaultUnit: 'kg', aliases: ['gajor', 'gajar'] },
  { id: 'cucumber', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'শসা', nameEn: 'Cucumber', defaultUnit: 'kg', aliases: ['shosha', 'sosa', 'khira'] },
  { id: 'lemon', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'লেবু', nameEn: 'Lemon', defaultUnit: 'hali', aliases: ['lebu', 'limu', 'lemon'] },
  { id: 'ginger', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'আদা', nameEn: 'Ginger', defaultUnit: 'g', aliases: ['ada', 'ginger'] },
  { id: 'garlic', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'রসুন', nameEn: 'Garlic', defaultUnit: 'g', aliases: ['roshun', 'rosun', 'garlic'] },
  { id: 'coriander_leaves', l1Id: 'vegetables', l2Id: 'veg_daily', nameBn: 'ধনেপাতা', nameEn: 'Coriander Leaves', defaultUnit: 'bundle', aliases: ['dhonepata', 'dhoniapata', 'dhone pata'] },

  // সবজি > মৌসুমি সবজি
  { id: 'potol', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'পটল', nameEn: 'Pointed Gourd', defaultUnit: 'kg', aliases: ['potol', 'patol'] },
  { id: 'eggplant', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'বেগুন', nameEn: 'Eggplant', defaultUnit: 'kg', aliases: ['begun', 'brinjal'] },
  { id: 'okra', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'ঢেঁড়স', nameEn: 'Okra', defaultUnit: 'kg', aliases: ['dherosh', 'dheros', 'bhindi'] },
  { id: 'bitter_gourd', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'করলা', nameEn: 'Bitter Gourd', defaultUnit: 'kg', aliases: ['korola', 'karola', 'uchhe'] },
  { id: 'snake_gourd', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'চিচিঙ্গা', nameEn: 'Snake Gourd', defaultUnit: 'kg', aliases: ['chichinga'] },
  { id: 'ridge_gourd', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'ঝিঙা', nameEn: 'Ridge Gourd', defaultUnit: 'kg', aliases: ['jhinga', 'jhinge'] },
  { id: 'cabbage', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'বাঁধাকপি', nameEn: 'Cabbage', defaultUnit: 'pcs', aliases: ['badhakopi', 'bandhakopi'] },
  { id: 'cauliflower', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'ফুলকপি', nameEn: 'Cauliflower', defaultUnit: 'pcs', aliases: ['fulkopi', 'phulkopi'] },
  { id: 'radish', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'মূলা', nameEn: 'Radish', defaultUnit: 'kg', aliases: ['mula', 'moola'] },
  { id: 'flat_beans', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'শিম', nameEn: 'Flat Beans', defaultUnit: 'kg', aliases: ['shim', 'sim'] },
  { id: 'yardlong_beans', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'বরবটি', nameEn: 'Yardlong Beans', defaultUnit: 'kg', aliases: ['borboti'] },
  { id: 'pumpkin', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'মিষ্টি কুমড়া', nameEn: 'Pumpkin', defaultUnit: 'kg', aliases: ['mishti kumra', 'kumra'] },
  { id: 'bottle_gourd', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'লাউ', nameEn: 'Bottle Gourd', defaultUnit: 'pcs', aliases: ['lau', 'kodu'] },
  { id: 'wax_gourd', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'চাল কুমড়া', nameEn: 'Wax Gourd', defaultUnit: 'pcs', aliases: ['chal kumra'] },
  { id: 'green_banana', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'কাঁচকলা', nameEn: 'Green Banana', defaultUnit: 'hali', aliases: ['kachkola', 'kanchkola'] },
  { id: 'green_papaya', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'পেঁপে', nameEn: 'Papaya', defaultUnit: 'kg', aliases: ['pepe'] },
  { id: 'taro', l1Id: 'vegetables', l2Id: 'veg_seasonal', nameBn: 'কচু', nameEn: 'Taro', defaultUnit: 'kg', aliases: ['kochu', 'mukhi'] },

  // সবজি > শাক
  { id: 'spinach', l1Id: 'vegetables', l2Id: 'veg_leafy', nameBn: 'পালং শাক', nameEn: 'Spinach', defaultUnit: 'bundle', aliases: ['palong shak', 'shak'] },
  { id: 'red_amaranth', l1Id: 'vegetables', l2Id: 'veg_leafy', nameBn: 'লাল শাক', nameEn: 'Red Amaranth', defaultUnit: 'bundle', aliases: ['lal shak', 'shak'] },
  { id: 'malabar_spinach', l1Id: 'vegetables', l2Id: 'veg_leafy', nameBn: 'পুঁই শাক', nameEn: 'Malabar Spinach', defaultUnit: 'bundle', aliases: ['pui shak', 'shak'] },
  { id: 'lau_shak', l1Id: 'vegetables', l2Id: 'veg_leafy', nameBn: 'লাউ শাক', nameEn: 'Bottle Gourd Greens', defaultUnit: 'bundle', aliases: ['lau shak', 'shak'] },
  { id: 'kalmi_shak', l1Id: 'vegetables', l2Id: 'veg_leafy', nameBn: 'কলমি শাক', nameEn: 'Water Spinach', defaultUnit: 'bundle', aliases: ['kolmi shak', 'kalmi shak'] },
  { id: 'jute_leaves', l1Id: 'vegetables', l2Id: 'veg_leafy', nameBn: 'পাট শাক', nameEn: 'Jute Leaves', defaultUnit: 'bundle', aliases: ['pat shak', 'paat shak'] },

  // মাছ-মাংস > মাছ
  { id: 'rohu', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'রুই', nameEn: 'Rohu', defaultUnit: 'kg', aliases: ['rui', 'rohu', 'mach'] },
  { id: 'catla', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'কাতলা', nameEn: 'Catla', defaultUnit: 'kg', aliases: ['katla', 'katal', 'mach'] },
  { id: 'tilapia', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'তেলাপিয়া', nameEn: 'Tilapia', defaultUnit: 'kg', aliases: ['telapia', 'tilapia', 'mach'] },
  { id: 'pangasius', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'পাঙাশ', nameEn: 'Pangasius', defaultUnit: 'kg', aliases: ['pangash', 'pangas', 'mach'] },
  { id: 'hilsa', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'ইলিশ', nameEn: 'Hilsa', defaultUnit: 'kg', aliases: ['ilish', 'elish', 'hilsa', 'mach'] },
  { id: 'koi', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'কৈ', nameEn: 'Climbing Perch', defaultUnit: 'kg', aliases: ['koi', 'mach'] },
  { id: 'shing', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'শিং', nameEn: 'Stinging Catfish', defaultUnit: 'kg', aliases: ['shing', 'sing', 'mach'] },
  { id: 'magur', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'মাগুর', nameEn: 'Walking Catfish', defaultUnit: 'kg', aliases: ['magur', 'mach'] },
  { id: 'pabda', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'পাবদা', nameEn: 'Pabda', defaultUnit: 'kg', aliases: ['pabda', 'mach'] },
  { id: 'tengra', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'ট্যাংরা', nameEn: 'Tengra', defaultUnit: 'kg', aliases: ['tengra', 'tangra', 'mach'] },
  { id: 'boal', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'বোয়াল', nameEn: 'Boal', defaultUnit: 'kg', aliases: ['boal', 'boyal', 'mach'] },
  { id: 'prawn', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'চিংড়ি', nameEn: 'Prawn/Shrimp', defaultUnit: 'kg', aliases: ['chingri', 'chingri mach', 'prawn', 'shrimp'] },
  { id: 'puti', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'পুঁটি', nameEn: 'Puti', defaultUnit: 'kg', aliases: ['puti', 'mach'] },
  { id: 'chital', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'চিতল', nameEn: 'Chital', defaultUnit: 'kg', aliases: ['chital', 'mach'] },
  { id: 'small_fish', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'মলা/ঢেলা', nameEn: 'Small Fish', defaultUnit: 'kg', aliases: ['mola', 'dhela', 'choto mach'] },
  { id: 'dried_fish', l1Id: 'fish_meat', l2Id: 'fm_fish', nameBn: 'শুঁটকি', nameEn: 'Dried Fish', defaultUnit: 'g', aliases: ['shutki', 'sutki', 'mach'] },

  // মাছ-মাংস > মাংস
  { id: 'broiler_chicken', l1Id: 'fish_meat', l2Id: 'fm_meat', nameBn: 'ব্রয়লার মুরগি', nameEn: 'Broiler Chicken', defaultUnit: 'kg', aliases: ['broiler', 'murgi', 'morgi', 'chicken', 'mangsho'] },
  { id: 'sonali_chicken', l1Id: 'fish_meat', l2Id: 'fm_meat', nameBn: 'সোনালী মুরগি', nameEn: 'Sonali Chicken', defaultUnit: 'kg', aliases: ['sonali', 'murgi', 'chicken'] },
  { id: 'deshi_chicken', l1Id: 'fish_meat', l2Id: 'fm_meat', nameBn: 'দেশি মুরগি', nameEn: 'Deshi Chicken', defaultUnit: 'kg', aliases: ['deshi', 'desi', 'murgi', 'chicken'] },
  { id: 'beef', l1Id: 'fish_meat', l2Id: 'fm_meat', nameBn: 'গরুর মাংস', nameEn: 'Beef', defaultUnit: 'kg', aliases: ['goru', 'gorur mangsho', 'beef', 'gosht'] },
  { id: 'mutton', l1Id: 'fish_meat', l2Id: 'fm_meat', nameBn: 'খাসির মাংস', nameEn: 'Mutton', defaultUnit: 'kg', aliases: ['khasi', 'khashi', 'khasir mangsho', 'mutton'] },
  { id: 'duck', l1Id: 'fish_meat', l2Id: 'fm_meat', nameBn: 'হাঁস', nameEn: 'Duck', defaultUnit: 'pcs', aliases: ['hash', 'has', 'duck'] },
  { id: 'liver', l1Id: 'fish_meat', l2Id: 'fm_meat', nameBn: 'কলিজা', nameEn: 'Liver', defaultUnit: 'g', aliases: ['kolija', 'kalija', 'liver'] },

  // ডিম-দুধ > ডিম
  { id: 'chicken_eggs', l1Id: 'eggs_dairy', l2Id: 'ed_eggs', nameBn: 'মুরগির ডিম', nameEn: 'Chicken Eggs', defaultUnit: 'hali', aliases: ['dim', 'deem', 'murgir dim', 'egg'] },
  { id: 'duck_eggs', l1Id: 'eggs_dairy', l2Id: 'ed_eggs', nameBn: 'হাঁসের ডিম', nameEn: 'Duck Eggs', defaultUnit: 'hali', aliases: ['hasher dim', 'dim', 'duck egg'] },
  { id: 'quail_eggs', l1Id: 'eggs_dairy', l2Id: 'ed_eggs', nameBn: 'কোয়েলের ডিম', nameEn: 'Quail Eggs', defaultUnit: 'dozen', aliases: ['koyeler dim', 'quail', 'dim'] },

  // ডিম-দুধ > দুধ ও দই
  { id: 'liquid_milk', l1Id: 'eggs_dairy', l2Id: 'ed_milk_yogurt', nameBn: 'তরল দুধ', nameEn: 'Liquid Milk', defaultUnit: 'l', aliases: ['dud', 'dudh', 'milk', 'torol dudh'] },
  { id: 'powdered_milk', l1Id: 'eggs_dairy', l2Id: 'ed_milk_yogurt', nameBn: 'গুঁড়া দুধ', nameEn: 'Powdered Milk', defaultUnit: 'g', aliases: ['gura dudh', 'milk powder'] },
  { id: 'sweet_yogurt', l1Id: 'eggs_dairy', l2Id: 'ed_milk_yogurt', nameBn: 'মিষ্টি দই', nameEn: 'Sweet Yogurt', defaultUnit: 'kg', aliases: ['mishti doi', 'doi'] },
  { id: 'sour_yogurt', l1Id: 'eggs_dairy', l2Id: 'ed_milk_yogurt', nameBn: 'টক দই', nameEn: 'Sour Yogurt', defaultUnit: 'g', aliases: ['tok doi', 'doi'] },
  { id: 'cheese_paneer', l1Id: 'eggs_dairy', l2Id: 'ed_milk_yogurt', nameBn: 'পনির', nameEn: 'Cheese/Paneer', defaultUnit: 'g', aliases: ['ponir', 'paneer', 'cheese'] },
  { id: 'chhana', l1Id: 'eggs_dairy', l2Id: 'ed_milk_yogurt', nameBn: 'ছানা', nameEn: 'Chhana', defaultUnit: 'g', aliases: ['chana', 'chhana'] },

  // ফলমূল > প্রতিদিনের ফল
  { id: 'banana', l1Id: 'fruits', l2Id: 'fruit_daily', nameBn: 'কলা', nameEn: 'Banana', defaultUnit: 'dozen', aliases: ['kola', 'banana'] },
  { id: 'apple', l1Id: 'fruits', l2Id: 'fruit_daily', nameBn: 'আপেল', nameEn: 'Apple', defaultUnit: 'kg', aliases: ['apel', 'apple'] },
  { id: 'orange', l1Id: 'fruits', l2Id: 'fruit_daily', nameBn: 'কমলা', nameEn: 'Orange', defaultUnit: 'kg', aliases: ['komola', 'kamala', 'orange'] },
  { id: 'malta', l1Id: 'fruits', l2Id: 'fruit_daily', nameBn: 'মাল্টা', nameEn: 'Malta', defaultUnit: 'kg', aliases: ['malta'] },
  { id: 'grapes', l1Id: 'fruits', l2Id: 'fruit_daily', nameBn: 'আঙুর', nameEn: 'Grapes', defaultUnit: 'g', aliases: ['angur', 'angoor'] },
  { id: 'guava', l1Id: 'fruits', l2Id: 'fruit_daily', nameBn: 'পেয়ারা', nameEn: 'Guava', defaultUnit: 'kg', aliases: ['peyara', 'piyara'] },
  { id: 'fruit_papaya', l1Id: 'fruits', l2Id: 'fruit_daily', nameBn: 'পেঁপে (পাকা)', nameEn: 'Papaya (Ripe)', defaultUnit: 'kg', aliases: ['pepe', 'papaya'] },
  { id: 'pomegranate', l1Id: 'fruits', l2Id: 'fruit_daily', nameBn: 'ডালিম', nameEn: 'Pomegranate', defaultUnit: 'kg', aliases: ['dalim', 'bedana'] },
  { id: 'green_coconut', l1Id: 'fruits', l2Id: 'fruit_daily', nameBn: 'ডাব', nameEn: 'Green Coconut', defaultUnit: 'pcs', aliases: ['dab', 'daab', 'coconut'] },

  // ফলমূল > মৌসুমি ফল
  { id: 'mango', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'আম', nameEn: 'Mango', defaultUnit: 'kg', aliases: ['aam', 'am', 'mango'] },
  { id: 'jackfruit', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'কাঁঠাল', nameEn: 'Jackfruit', defaultUnit: 'pcs', aliases: ['kathal'] },
  { id: 'lychee', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'লিচু', nameEn: 'Lychee', defaultUnit: 'pcs', aliases: ['lichu'] },
  { id: 'watermelon', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'তরমুজ', nameEn: 'Watermelon', defaultUnit: 'pcs', aliases: ['tormuj', 'tarmuj'] },
  { id: 'melon', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'বাঙ্গি', nameEn: 'Melon', defaultUnit: 'pcs', aliases: ['bangi'] },
  { id: 'pineapple', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'আনারস', nameEn: 'Pineapple', defaultUnit: 'pcs', aliases: ['anarosh', 'anaros'] },
  { id: 'blackberry', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'জাম', nameEn: 'Blackberry', defaultUnit: 'g', aliases: ['jaam', 'jam'] },
  { id: 'jujube', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'কুল/বরই', nameEn: 'Jujube', defaultUnit: 'kg', aliases: ['kul', 'boroi'] },
  { id: 'hog_plum', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'আমড়া', nameEn: 'Hog Plum', defaultUnit: 'kg', aliases: ['amra'] },
  { id: 'palm_fruit', l1Id: 'fruits', l2Id: 'fruit_seasonal', nameBn: 'তাল', nameEn: 'Palm', defaultUnit: 'pcs', aliases: ['taal', 'tal'] },

  // নাস্তা > রুটি-পাউরুটি
  { id: 'bread_loaf', l1Id: 'snacks', l2Id: 'snack_bread', nameBn: 'পাউরুটি', nameEn: 'Bread Loaf', defaultUnit: 'pcs', aliases: ['pauruti', 'ruti', 'bread'] },
  { id: 'bun', l1Id: 'snacks', l2Id: 'snack_bread', nameBn: 'বনরুটি', nameEn: 'Bun', defaultUnit: 'pcs', aliases: ['bonruti', 'bun'] },
  { id: 'paratha', l1Id: 'snacks', l2Id: 'snack_bread', nameBn: 'পরোটা', nameEn: 'Paratha', defaultUnit: 'pcs', aliases: ['porota', 'paratha'] },
  { id: 'cake', l1Id: 'snacks', l2Id: 'snack_bread', nameBn: 'কেক', nameEn: 'Cake', defaultUnit: 'pcs', aliases: ['cake'] },
  { id: 'toast_biscuit', l1Id: 'snacks', l2Id: 'snack_bread', nameBn: 'টোস্ট বিস্কুট', nameEn: 'Toast Biscuit', defaultUnit: 'packet', aliases: ['toast', 'tost'] },

  // নাস্তা > প্যাকেট ও পানীয়
  { id: 'chips', l1Id: 'snacks', l2Id: 'snack_packaged', nameBn: 'চিপস', nameEn: 'Chips', defaultUnit: 'packet', aliases: ['chips'] },
  { id: 'chocolate', l1Id: 'snacks', l2Id: 'snack_packaged', nameBn: 'চকলেট', nameEn: 'Chocolate', defaultUnit: 'pcs', aliases: ['chocolate'] },
  { id: 'juice', l1Id: 'snacks', l2Id: 'snack_packaged', nameBn: 'জুস', nameEn: 'Juice', defaultUnit: 'pcs', aliases: ['juice', 'jus'] },
  { id: 'cold_drinks', l1Id: 'snacks', l2Id: 'snack_packaged', nameBn: 'কোল্ড ড্রিংকস', nameEn: 'Cold Drinks', defaultUnit: 'pcs', aliases: ['coke', 'pepsi', 'cold drink', 'soda'] },
  { id: 'mineral_water', l1Id: 'snacks', l2Id: 'snack_packaged', nameBn: 'মিনারেল ওয়াটার', nameEn: 'Mineral Water', defaultUnit: 'pcs', aliases: ['pani', 'water', 'mineral water'] },
  { id: 'ice_cream', l1Id: 'snacks', l2Id: 'snack_packaged', nameBn: 'আইসক্রিম', nameEn: 'Ice Cream', defaultUnit: 'pcs', aliases: ['ice cream', 'icecream'] },

  // পরিষ্কার-পরিচ্ছন্নতা > কাপড় ধোয়া ও বাসন
  { id: 'detergent', l1Id: 'cleaning', l2Id: 'clean_laundry', nameBn: 'ডিটারজেন্ট', nameEn: 'Detergent Powder', defaultUnit: 'packet', aliases: ['detergent', 'surf', 'wheel', 'rin'] },
  { id: 'laundry_soap', l1Id: 'cleaning', l2Id: 'clean_laundry', nameBn: 'লন্ড্রি সাবান', nameEn: 'Laundry Soap', defaultUnit: 'pcs', aliases: ['saban', 'kapor kacha saban'] },
  { id: 'dishwash', l1Id: 'cleaning', l2Id: 'clean_laundry', nameBn: 'ডিশওয়াশ', nameEn: 'Dishwash Liquid/Bar', defaultUnit: 'pcs', aliases: ['vim', 'dishwash', 'trix'] },
  { id: 'scrubber', l1Id: 'cleaning', l2Id: 'clean_laundry', nameBn: 'মাজুনি', nameEn: 'Scrubber', defaultUnit: 'pcs', aliases: ['majuni', 'scrubber'] },
  { id: 'floor_cleaner', l1Id: 'cleaning', l2Id: 'clean_laundry', nameBn: 'ফ্লোর ক্লিনার', nameEn: 'Floor Cleaner', defaultUnit: 'pcs', aliases: ['floor cleaner', 'lizol', 'savlon'] },
  { id: 'toilet_cleaner', l1Id: 'cleaning', l2Id: 'clean_laundry', nameBn: 'হারপিক/টয়লেট ক্লিনার', nameEn: 'Toilet Cleaner', defaultUnit: 'pcs', aliases: ['harpic', 'toilet cleaner'] },
  { id: 'air_freshener', l1Id: 'cleaning', l2Id: 'clean_laundry', nameBn: 'এয়ার ফ্রেশনার', nameEn: 'Air Freshener', defaultUnit: 'pcs', aliases: ['air freshener'] },
  { id: 'trash_bags', l1Id: 'cleaning', l2Id: 'clean_laundry', nameBn: 'পলিথিন/গার্বেজ ব্যাগ', nameEn: 'Trash Bags', defaultUnit: 'packet', aliases: ['polythene', 'garbage bag', 'trash bag'] },

  // পরিষ্কার-পরিচ্ছন্নতা > ব্যক্তিগত প্রসাধনী
  { id: 'bath_soap', l1Id: 'cleaning', l2Id: 'clean_personal', nameBn: 'গোসলের সাবান', nameEn: 'Bath Soap', defaultUnit: 'pcs', aliases: ['saban', 'shaban', 'soap', 'lux', 'lifebuoy'] },
  { id: 'shampoo', l1Id: 'cleaning', l2Id: 'clean_personal', nameBn: 'শ্যাম্পু', nameEn: 'Shampoo', defaultUnit: 'pcs', aliases: ['shampoo', 'sunsilk'] },
  { id: 'toothpaste', l1Id: 'cleaning', l2Id: 'clean_personal', nameBn: 'টুথপেস্ট', nameEn: 'Toothpaste', defaultUnit: 'pcs', aliases: ['toothpaste', 'pepsodent', 'colgate'] },
  { id: 'toothbrush', l1Id: 'cleaning', l2Id: 'clean_personal', nameBn: 'টুথব্রাশ', nameEn: 'Toothbrush', defaultUnit: 'pcs', aliases: ['toothbrush', 'brush'] },
  { id: 'facewash', l1Id: 'cleaning', l2Id: 'clean_personal', nameBn: 'ফেসওয়াশ', nameEn: 'Facewash', defaultUnit: 'pcs', aliases: ['facewash'] },
  { id: 'hair_oil_lotion', l1Id: 'cleaning', l2Id: 'clean_personal', nameBn: 'তেল/লোশন', nameEn: 'Hair Oil / Lotion', defaultUnit: 'pcs', aliases: ['narikel tel', 'lotion', 'parachute'] },
  { id: 'razor', l1Id: 'cleaning', l2Id: 'clean_personal', nameBn: 'রেজার', nameEn: 'Razor', defaultUnit: 'pcs', aliases: ['razor', 'blade'] },
  { id: 'tissue_paper', l1Id: 'cleaning', l2Id: 'clean_personal', nameBn: 'টিস্যু পেপার', nameEn: 'Tissue Paper', defaultUnit: 'pcs', aliases: ['tissue', 'bashundhara tissue'] },
  { id: 'mosquito_coil', l1Id: 'cleaning', l2Id: 'clean_personal', nameBn: 'মশার কয়েল/স্প্রে', nameEn: 'Mosquito Coil/Spray', defaultUnit: 'packet', aliases: ['coil', 'koyel', 'mosquito', 'aci'] },

  // সার্ভিস > বাজার সার্ভিস
  { id: 'svc_fish_cut', l1Id: 'services', l2Id: 'svc_market', nameBn: 'মাছ কাটানো', nameEn: 'Fish Cleaning/Cutting', defaultUnit: 'service', aliases: ['mach katano', 'fish cut', 'cleaning'], isService: true },
  { id: 'svc_chicken_cut', l1Id: 'services', l2Id: 'svc_market', nameBn: 'মুরগি কাটানো', nameEn: 'Chicken Dressing', defaultUnit: 'service', aliases: ['murgi katano', 'chicken cut'], isService: true },
  { id: 'svc_meat_cut', l1Id: 'services', l2Id: 'svc_market', nameBn: 'মাংস কাটানো', nameEn: 'Meat Cutting', defaultUnit: 'service', aliases: ['mangsho katano', 'meat cut'], isService: true },
  { id: 'svc_spice_grind', l1Id: 'services', l2Id: 'svc_market', nameBn: 'মশলা ভাঙ্গানো', nameEn: 'Spice Grinding', defaultUnit: 'service', aliases: ['moshla bhangano', 'spice grind'], isService: true },
  { id: 'svc_van_fare', l1Id: 'services', l2Id: 'svc_market', nameBn: 'রিকশা/ভ্যান ভাড়া — বাজার', nameEn: 'Bazar Transport/Van', defaultUnit: 'service', aliases: ['rickshaw', 'van bhara', 'vara', 'bazar transport'], isService: true },
  { id: 'svc_delivery', l1Id: 'services', l2Id: 'svc_market', nameBn: 'ডেলিভারি চার্জ', nameEn: 'Delivery Charge', defaultUnit: 'service', aliases: ['delivery'], isService: true },
  { id: 'svc_bag', l1Id: 'services', l2Id: 'svc_market', nameBn: 'ব্যাগ/প্যাকেজিং', nameEn: 'Carry Bag/Packaging', defaultUnit: 'pcs', aliases: ['bag', 'thonga', 'packaging'], isService: true },

  // সার্ভিস > গ্যাস ও জ্বালানি
  { id: 'gas_lpg_refill', l1Id: 'services', l2Id: 'svc_gas_fuel', nameBn: 'এলপিজি সিলিন্ডার রিফিল', nameEn: 'LPG Cylinder Refill', defaultUnit: 'pcs', aliases: ['gas', 'gash', 'lpg', 'cylinder', 'refill', 'gas cylinder', 'গ্যাস', 'সিলিন্ডার', 'গ্যাস সিলিন্ডার'] },
  { id: 'gas_new_cylinder', l1Id: 'services', l2Id: 'svc_gas_fuel', nameBn: 'নতুন সিলিন্ডার', nameEn: 'New Cylinder', defaultUnit: 'pcs', aliases: ['gas', 'gash', 'lpg', 'cylinder', 'new cylinder', 'গ্যাস', 'সিলিন্ডার', 'নতুন সিলিন্ডার'] },
  { id: 'gas_regulator', l1Id: 'services', l2Id: 'svc_gas_fuel', nameBn: 'রেগুলেটর', nameEn: 'Gas Regulator', defaultUnit: 'pcs', aliases: ['gas', 'gash', 'regulator', 'cylinder', 'গ্যাস', 'রেগুলেটর'] },
  { id: 'gas_pipe', l1Id: 'services', l2Id: 'svc_gas_fuel', nameBn: 'গ্যাসের পাইপ', nameEn: 'Gas Pipe / Hose', defaultUnit: 'pcs', aliases: ['gas', 'gash', 'pipe', 'hose', 'gas pipe', 'গ্যাস', 'পাইপ'] },
  { id: 'gas_lighter', l1Id: 'services', l2Id: 'svc_gas_fuel', nameBn: 'লাইটার', nameEn: 'Gas Lighter', defaultUnit: 'pcs', aliases: ['lighter', 'gas lighter', 'লাইটার', 'গ্যাস লাইটার'] },
  { id: 'gas_match', l1Id: 'services', l2Id: 'svc_gas_fuel', nameBn: 'ম্যাচ', nameEn: 'Matchbox', defaultUnit: 'pcs', aliases: ['match', 'matchbox', 'দেশলাই', 'ম্যাচ'] },
  { id: 'gas_kerosene', l1Id: 'services', l2Id: 'svc_gas_fuel', nameBn: 'কেরোসিন', nameEn: 'Kerosene', defaultUnit: 'l', aliases: ['kerosene', 'keroshin', 'কেরোসিন', 'তেল'] },
  { id: 'gas_charcoal', l1Id: 'services', l2Id: 'svc_gas_fuel', nameBn: 'কাঠ-কয়লা', nameEn: 'Wood & Charcoal', defaultUnit: 'kg', aliases: ['charcoal', 'wood', 'koyla', 'কাঠ', 'কয়লা'] },

  // অন্যান্য > সাধারণ
  { id: 'candle_match', l1Id: 'others', l2Id: 'other_general', nameBn: 'মোমবাতি/ম্যাচ', nameEn: 'Candle/Match', defaultUnit: 'pcs', aliases: ['mombati', 'match', 'gas lighter'] },
  { id: 'battery', l1Id: 'others', l2Id: 'other_general', nameBn: 'ব্যাটারি', nameEn: 'Battery', defaultUnit: 'pcs', aliases: ['battery'] },
  { id: 'super_glue', l1Id: 'others', l2Id: 'other_general', nameBn: 'সুপার গ্লু', nameEn: 'Super Glue', defaultUnit: 'pcs', aliases: ['super glue', 'gum', 'fevikwik'] },
  { id: 'foil_paper', l1Id: 'others', l2Id: 'other_general', nameBn: 'ফয়েল/টিফিন পেপার', nameEn: 'Foil/Paper', defaultUnit: 'pcs', aliases: ['foil paper', 'tiffin paper'] },
  { id: 'other_item', l1Id: 'others', l2Id: 'other_general', nameBn: 'অন্যান্য', nameEn: 'Other Bazar Item', defaultUnit: 'pcs', aliases: ['onnanno', 'other'] },
];

// =============================================================================
// CATALOG RESOLUTION WITH CUSTOM / RENAMED / HIDDEN NODES
// =============================================================================

export interface ResolvedBazarCatalog {
  l1: BazarCatalogLevel1[];
  l2: BazarCatalogLevel2[];
  l3: BazarCatalogLevel3[];
  l1Map: Map<string, BazarCatalogLevel1>;
  l2Map: Map<string, BazarCatalogLevel2>;
  l3Map: Map<string, BazarCatalogLevel3>;
}

export function resolveBazarCatalog(
  customNodes?: BazarCustomNodes,
  includeHidden = false
): ResolvedBazarCatalog {
  const hidden = new Set(customNodes?.hiddenNodeIds || []);
  const renamed = customNodes?.renamedNodes || {};

  const applyRename = <T extends { id: string; nameBn: string; nameEn: string }>(node: T): T => {
    const r = renamed[node.id];
    if (!r) return node;
    return {
      ...node,
      nameBn: r.nameBn || node.nameBn,
      nameEn: r.nameEn || node.nameEn,
    };
  };

  const l1 = [...BUILTIN_L1, ...(customNodes?.customL1 || [])]
    .filter((n) => includeHidden || !hidden.has(n.id))
    .map(applyRename)
    .sort((a, b) => a.order - b.order);

  const l1Ids = new Set(l1.map((n) => n.id));
  const l2 = [...BUILTIN_L2, ...(customNodes?.customL2 || [])]
    .filter((n) => (includeHidden || !hidden.has(n.id)) && l1Ids.has(n.l1Id))
    .map(applyRename);

  const l2Ids = new Set(l2.map((n) => n.id));
  const l3 = [...BUILTIN_L3, ...(customNodes?.customL3 || [])]
    .filter((n) => (includeHidden || !hidden.has(n.id)) && l1Ids.has(n.l1Id) && l2Ids.has(n.l2Id))
    .map(applyRename);

  return {
    l1,
    l2,
    l3,
    l1Map: new Map(l1.map((x) => [x.id, x])),
    l2Map: new Map(l2.map((x) => [x.id, x])),
    l3Map: new Map(l3.map((x) => [x.id, x])),
  };
}

export function getBazarNodeName(
  node: { nameBn: string; nameEn: string } | undefined,
  lang: Language,
  fallback = ''
): string {
  if (!node) return fallback;
  return lang === 'en' ? node.nameEn || node.nameBn : node.nameBn || node.nameEn;
}

export function makeBazarItemKey(input: {
  catalogId?: string;
  l1Id: string;
  l2Id: string;
  name: string;
}): string {
  if (input.catalogId) return input.catalogId;
  return `custom::${input.l1Id}::${input.l2Id}::${input.name.trim().toLowerCase()}`;
}

export function mapBazarL1ToTwoLevelCategory(
  l1Id: string,
  l2Id?: string
): { category: string; subCategory: string } {
  if (l2Id === 'svc_gas_fuel') {
    return { category: 'stay', subCategory: 'gas_cylinder' };
  }
  switch (l1Id) {
    case 'grocery':
    case 'vegetables':
    case 'fish_meat':
    case 'eggs_dairy':
    case 'fruits':
      return { category: 'food', subCategory: 'groceries' };
    case 'snacks':
      return { category: 'food', subCategory: 'breakfast_snacks' };
    case 'cleaning':
      return { category: 'personal', subCategory: 'toiletries' };
    default:
      return { category: 'others', subCategory: 'general' };
  }
}

export function mapBazarL1ToExpenseCategory(l1Id: string, l2Id?: string): string {
  const mapped = mapBazarL1ToTwoLevelCategory(l1Id, l2Id);
  return mapped.subCategory === 'general' ? mapped.category : mapped.subCategory;
}

export function isGasCylinderBazarItem(input: {
  l2Id?: string;
  catalogId?: string;
  name?: string;
  nameBn?: string;
  nameEn?: string;
}): boolean {
  if (input.l2Id === 'svc_gas_fuel') return true;
  if (input.catalogId === 'gas_lpg_refill' || input.catalogId === 'gas_new_cylinder') return true;
  const combined = `${input.name || ''} ${input.nameBn || ''} ${input.nameEn || ''}`.toLowerCase();
  return (
    combined.includes('সিলিন্ডার') ||
    combined.includes('cylinder') ||
    combined.includes('lpg')
  );
}

// =============================================================================
// BILINGUAL + BANGLISH + BENGALI SPELLING VARIANT SEARCH
// =============================================================================

const BANGLISH_SYNONYMS: [RegExp, string[]][] = [
  [/\b(alu|aaloo)\b/g, ['আলু', 'potato']],
  [/\b(piyaj|peyaj|piaj|peaj)\b/g, ['পেঁয়াজ', 'onion']],
  [/\b(mosur|masoor|moshur)\b/g, ['মসুর']],
  [/\b(dal|daal)\b/g, ['ডাল', 'lentils']],
  [/\b(murgi|morgi)\b/g, ['মুরগি', 'chicken']],
  [/\b(dim|deem)\b/g, ['ডিম', 'egg']],
  [/\b(tel)\b/g, ['তেল', 'oil']],
  [/\b(chal|chaal)\b/g, ['চাল', 'rice']],
  [/\b(mach|maach)\b/g, ['মাছ', 'fish']],
  [/\b(mangsho|mangso|gosht)\b/g, ['মাংস', 'meat']],
  [/\b(dud|dudh)\b/g, ['দুধ', 'milk']],
  [/\b(lobon|labon|nun|noon)\b/g, ['লবণ', 'salt']],
  [/\b(chini)\b/g, ['চিনি', 'sugar']],
  [/\b(morich|marich)\b/g, ['মরিচ', 'chili']],
  [/\b(holud|halud)\b/g, ['হলুদ', 'turmeric']],
  [/\b(roshun|rosun)\b/g, ['রসুন', 'garlic']],
  [/\b(ada)\b/g, ['আদা', 'ginger']],
  [/\b(saban|shaban)\b/g, ['সাবান', 'soap']],
  [/\b(biskut)\b/g, ['বিস্কুট', 'biscuits']],
  [/\b(shak|shobji|sobji)\b/g, ['শাক', 'সবজি']],
  [/\b(gas|gash|lpg)\b/g, ['গ্যাস', 'সিলিন্ডার', 'cylinder', 'lpg']],
  [/\b(cylinder|silindar|silinder)\b/g, ['সিলিন্ডার', 'গ্যাস', 'lpg', 'gas']],
  [/\b(regulator)\b/g, ['রেগুলেটর']],
  [/\b(kerosene|keroshin)\b/g, ['কেরোসিন']],
  [/\b(koyla|charcoal)\b/g, ['কয়লা', 'কাঠ']],
  [/\b(lighter)\b/g, ['লাইটার']],
];

/**
 * Strips Bengali diacritic variations (chandrabindu, short/long vowels, ya/antostho-ya,
 * ra/rra, sha/ssha/sa) so spelling variants like পেয়াজ / পিঁয়াজ / পেঁয়াজ all match cleanly.
 */
export function normalizeBazarSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/\u200c|\u200d/g, '') // ZWNJ/ZWJ
    .replace(/ঁ/g, '')
    .replace(/য়/g, 'য')
    .replace(/য়/g, 'য')
    .replace(/ড়/g, 'র')
    .replace(/ঢ়/g, 'র')
    .replace(/ড়/g, 'র')
    .replace(/ঢ়/g, 'র')
    .replace(/ী/g, 'ি')
    .replace(/ূ/g, 'ু')
    .replace(/[শষ]/g, 'স')
    .replace(/ঙ/g, 'ং')
    .replace(/পেযাজ|পিযাজ|পিঁযাজ/g, 'পেযাজ')
    .replace(/\s+/g, ' ');
}

export function buildQueryVariants(query: string): string[] {
  const lower = query.toLowerCase().trim();
  if (!lower) return [];
  const norm = normalizeBazarSearchText(lower);
  const variants = new Set<string>([lower, norm]);

  for (const [regex, expansions] of BANGLISH_SYNONYMS) {
    if (regex.test(lower)) {
      for (const exp of expansions) {
        variants.add(exp);
        variants.add(normalizeBazarSearchText(exp));
      }
    }
    regex.lastIndex = 0;
  }

  // Handle common পে/পি interchange in Bengali
  if (norm.includes('পিযাজ')) variants.add(norm.replace(/পিযাজ/g, 'পেযাজ'));
  if (norm.includes('পেযাজ')) variants.add(norm.replace(/পেযাজ/g, 'পিযাজ'));

  return Array.from(variants).filter(Boolean);
}

export function matchesBazarQuery(haystackParts: (string | undefined)[], query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const rawCombined = haystackParts.filter(Boolean).join(' ').toLowerCase();
  const normCombined = normalizeBazarSearchText(rawCombined);

  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => {
    const variants = buildQueryVariants(tok);
    return variants.some((v) => rawCombined.includes(v) || normCombined.includes(v));
  });
}

export interface BazarSearchCandidate {
  l3: BazarCatalogLevel3;
  l2?: BazarCatalogLevel2;
  l1?: BazarCatalogLevel1;
  itemKey: string;
  pathBn: string;
  pathEn: string;
  score: number;
}

export function searchBazarCatalog(
  query: string,
  catalog: ResolvedBazarCatalog,
  metaMap: Record<string, { buyCount?: number; lastBoughtAt?: number; favorite?: boolean }>
): BazarSearchCandidate[] {
  const q = query.trim();
  const results: BazarSearchCandidate[] = [];

  for (const l3 of catalog.l3) {
    const l2 = catalog.l2Map.get(l3.l2Id);
    const l1 = catalog.l1Map.get(l3.l1Id);

    const hay = [
      l3.nameBn,
      l3.nameEn,
      ...(l3.aliases || []),
      l2?.nameBn,
      l2?.nameEn,
      l1?.nameBn,
      l1?.nameEn,
    ];

    if (q && !matchesBazarQuery(hay, q)) continue;

    const key = l3.id;
    const meta = metaMap[key];
    let score = 0;
    if (meta?.lastBoughtAt) score += 40;
    if (meta?.buyCount) score += Math.min(30, meta.buyCount * 5);
    if (meta?.favorite) score += 20;

    if (q) {
      const nq = normalizeBazarSearchText(q);
      const nBn = normalizeBazarSearchText(l3.nameBn);
      const nEn = l3.nameEn.toLowerCase();
      if (nBn === nq || nEn === nq) score += 100;
      else if (nBn.startsWith(nq) || nEn.startsWith(nq)) score += 60;
      else if (nBn.includes(nq) || nEn.includes(nq)) score += 30;
    }

    results.push({
      l3,
      l2,
      l1,
      itemKey: key,
      pathBn: `${l1?.nameBn || ''} › ${l2?.nameBn || ''} › ${l3.nameBn}`,
      pathEn: `${l1?.nameEn || ''} › ${l2?.nameEn || ''} › ${l3.nameEn}`,
      score,
    });
  }

  return results.sort((a, b) => b.score - a.score || a.l3.nameBn.localeCompare(b.l3.nameBn));
}
