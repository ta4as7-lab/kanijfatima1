import {
  BazarItemMeta,
  BazarListItem,
  BazarUnit,
  CashAccountId,
  CustomCategory,
  CustomParentCategory,
  ExpenseEntry,
  Friend,
} from '../types';
import { getTodayISO, toEnglishDigits } from './bengali';
import {
  BUILTIN_SUBCATEGORIES,
  PARENT_CATEGORIES,
  getSubCategoriesForParent,
} from './categories';
import { ResolvedBazarCatalog } from './bazarCatalog';
import { BazarSmartItem, parseBazarLocal } from './bazarSmartAdd';
import { SmartAddContext, parseLocal } from './smartAdd';
import { getAiKey, hasAnyAiKey } from './aiClient';
import {
  callGeminiJson,
  fixNoteSpelling,
  normalizeSmartText,
  parseDebtLocal,
  parsePerson,
} from './smartEntry';
import { CATEGORY_CLASSIFICATION_RULE } from './smartEntryParser';

export type UniversalIntent =
  | 'expense'
  | 'bazar'
  | 'lent'
  | 'borrowed'
  | 'repay'
  | 'store_credit';

export interface UniversalSmartItem {
  key: string;
  raw: string;
  intent: UniversalIntent;
  amount: number;
  // Expense & store credit category fields
  parentId: string;
  subId: string;
  isNewCategory: boolean;
  newNameBn: string;
  newNameEn: string;
  newEmoji: string;
  account: CashAccountId;
  date: string;
  dueDate: string;
  note: string;
  // Debt / repay / store credit person fields
  personId: string;
  personName: string;
  isNewPerson: boolean;
  repayDirection: 'repayment_paid' | 'repayment_received';
  // Bazar fields
  bazarName: string;
  bazarNameBn: string;
  bazarNameEn: string;
  bazarQty: number;
  bazarUnit: BazarUnit;
  bazarPrice: number | null;
  bazarShopName: string;
  bazarCatalogId?: string;
  bazarL1Id: string;
  bazarL2Id: string;
  // Metadata
  confidence: number;
  source: 'local' | 'history' | 'ai' | 'none' | 'user';
  error?: string;
}

export interface UniversalSmartContext {
  customCategories: CustomCategory[];
  customParents: CustomParentCategory[];
  expenses: ExpenseEntry[];
  defaultAccount: CashAccountId;
  friends: Friend[];
  bazarCatalog?: ResolvedBazarCatalog;
  bazarItemMeta?: Record<string, BazarItemMeta>;
  bazarActiveList?: BazarListItem[];
}

export interface UniversalParseResult {
  items: UniversalSmartItem[];
  usedAi: boolean;
  aiError?: boolean;
  aiErrorMessage?: string;
}

const VALID_INTENTS = new Set<UniversalIntent>([
  'expense',
  'bazar',
  'lent',
  'borrowed',
  'repay',
  'store_credit',
]);

const VALID_ACCOUNTS = new Set<CashAccountId>(['bkash', 'bank', 'cash']);

const VALID_UNITS = new Set<BazarUnit>([
  'g',
  'kg',
  'l',
  'ml',
  'pcs',
  'hali',
  'dozen',
  'packet',
  'bundle',
  'service',
]);

const BAZAR_UNIT_RE =
  /(?:(?:\d|[০-৯])\s*(?:kg|kilo|kilos|g|gm|gms|gram|grams|l|ltr|liter|litre|ml|pcs?|piece|pieces|hali|dozen|doz|pkt|packet|pack|bundle|কেজি|কি\.?জি|গ্রাম|লিটার|লি\.?|মিলি|পিস|টি|টা|হালি|ডজন|প্যাকেট|প্যাক|বান্ডিল|আঁটি|আটি)(?=$|[\s,;।])|\b(?:kg|kilo|gram|liter|litre|ml|dozen|hali|packet|bundle)\b|কেজি|গ্রাম|লিটার|মিলি|হালি|ডজন|প্যাকেট|বান্ডিল|আঁটি)/iu;

const STORE_CREDIT_RE =
  /(?:\bcredit\b|\bcrdit\b|\bcredt\b|\bbaki\b|\bbakite\b|বাকি|বাকিতে|ক্রেডিট)/iu;

const REPAY_RE =
  /(?:\bferot\b|\bferat\b|\bphert\b|\brepaid\b|\brepay\b|\bpaid\s+back\b|\bpay\s+back\b|\breturned\b|\bshodh\b|\bshod\b|ফেরত|পরিশোধ|শোধ)/iu;

const REPAY_RECEIVED_RE =
  /(?:\bferot\s*(?:dilo|diloo|diyechhe|diyeche|pelam|peyechi|pailam|pisi|palam)\b|\breturned\b|\breceived\s+back\b|ফেরত\s*(?:দিল|দিয়েছে|দিছে|পেলাম|পেয়েছি|পাইসি))/iu;

const BORROWED_RE =
  /(?:\bloan\b|\blone\b|\bborrow(?:ed)?\b|\btook\b|\bnilam\b|\bnisi\b|\bnichi\b|\bniyechi\b|\bdhar\s+(?:nilam|nisi|nichi|niyechi)\b|লোন|ঋণ|ধার\s*(?:নিলাম|নিয়েছি|নিছি)|নিলাম|নিয়েছি|নিছি)/iu;

const LENT_RE =
  /(?:\blent\b|\blend\b|\bgave\b|\bdhar\s*(?:dilam|disi|dichi|diyechi)\b|ধার\s*(?:দিলাম|দিয়েছি|দিছি)|(?:কে|ke)\s+.*?(?:dilam|disi|diyechi|দিলাম|দিয়েছি|দিছি)|(?:dilam|disi|diyechi|দিলাম|দিয়েছি|দিছি)\s+.*?(?:dhar|ধার))/iu;

const LENT_LOOSE_RE =
  /(?:\bdhar\b|ধার|\bdilam\b|\bdisi\b|\bdiyechi\b|দিলাম|দিয়েছি|দিছি)/iu;

const THEKE_RE = /(?:\btheke\b|\bthake\b|\bfrom\b|থেকে|হতে)/iu;
const KE_RE = /(?:\bke\b|\bto\b|কে)(?=$|\s)/iu;

function splitSegments(text: string): string[] {
  return (text || '')
    .split(/[\n;]+|(?<!\d)[,،]|[,،](?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function makeKey(prefix: string, idx: number): string {
  return `${prefix}_${idx}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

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

function matchFriend(
  personName: string | null | undefined,
  friends: Friend[]
): { id: string; name: string; isNew: boolean } {
  const clean = (personName || '').trim();
  if (!clean) return { id: '', name: '', isNew: false };
  const exact = friends.find(
    (f) => normalizeSmartText(f.name) === normalizeSmartText(clean)
  );
  if (exact) return { id: exact.id, name: exact.name, isNew: false };
  const fuzzy = parsePerson(
    clean,
    friends.map((f) => f.name)
  );
  if (fuzzy?.matched) {
    const matched = friends.find((f) => f.name === fuzzy.name);
    if (matched) return { id: matched.id, name: matched.name, isNew: false };
  }
  return { id: '', name: clean, isNew: true };
}

function baseItem(
  key: string,
  raw: string,
  intent: UniversalIntent,
  defaultAccount: CashAccountId
): UniversalSmartItem {
  return {
    key,
    raw,
    intent,
    amount: 0,
    parentId: 'others',
    subId: 'general',
    isNewCategory: false,
    newNameBn: '',
    newNameEn: '',
    newEmoji: '',
    account: defaultAccount,
    date: getTodayISO(),
    dueDate: '',
    note: '',
    personId: '',
    personName: '',
    isNewPerson: false,
    repayDirection: 'repayment_paid',
    bazarName: '',
    bazarNameBn: '',
    bazarNameEn: '',
    bazarQty: 1,
    bazarUnit: 'pcs',
    bazarPrice: null,
    bazarShopName: '',
    bazarCatalogId: undefined,
    bazarL1Id: 'others',
    bazarL2Id: 'other_general',
    confidence: 0.5,
    source: 'local',
  };
}

function fromBazarItem(
  key: string,
  raw: string,
  b: BazarSmartItem,
  defaultAccount: CashAccountId
): UniversalSmartItem {
  const item = baseItem(key, raw, 'bazar', defaultAccount);
  item.bazarName = b.name || b.nameText || '';
  item.bazarNameBn = b.nameBn || item.bazarName;
  item.bazarNameEn = b.nameEn || item.bazarName;
  item.bazarQty = b.qty && b.qty > 0 ? b.qty : 1;
  item.bazarUnit = b.unit || 'pcs';
  item.bazarPrice = b.price && b.price > 0 ? b.price : null;
  item.bazarShopName = (b.shopName || '').trim();
  item.bazarCatalogId = b.catalogId;
  item.bazarL1Id = b.l1Id || 'others';
  item.bazarL2Id = b.l2Id || 'other_general';
  item.amount = b.price && b.price > 0 ? b.price : 0;
  item.note = item.bazarName;
  item.confidence = b.isNew ? 0.68 : 0.9;
  item.source = 'local';
  return item;
}

function detectIntentForSegment(seg: string): UniversalIntent {
  const s = toEnglishDigits(seg || '').trim();
  if (!s) return 'expense';

  if (STORE_CREDIT_RE.test(s)) return 'store_credit';
  if (REPAY_RE.test(s)) return 'repay';
  if (BORROWED_RE.test(s)) return 'borrowed';
  if (LENT_RE.test(s)) return 'lent';
  if (LENT_LOOSE_RE.test(s)) {
    if (THEKE_RE.test(s)) return 'borrowed';
    if (KE_RE.test(s) || /dhar|ধার|dilam|disi|diyechi|দিলাম|দিয়েছি|দিছি/iu.test(s)) {
      return 'lent';
    }
  }
  if (BAZAR_UNIT_RE.test(s)) return 'bazar';
  return 'expense';
}

function guessExpenseCategoryForNote(
  note: string,
  amount: number,
  expenseCtx: SmartAddContext
): { parentId: string; subId: string; confidence: number; source: 'local' | 'history' | 'ai' | 'none' } {
  const text = `${note} ${amount > 0 ? amount : 1}`.trim();
  const parsed = parseLocal(text, expenseCtx);
  if (parsed.length > 0) {
    return {
      parentId: parsed[0].parentId,
      subId: parsed[0].subId,
      confidence: parsed[0].confidence,
      source: parsed[0].source,
    };
  }
  return { parentId: 'others', subId: 'general', confidence: 0.5, source: 'none' };
}

export function parseUniversalLocal(
  text: string,
  ctx: UniversalSmartContext
): UniversalSmartItem[] {
  const expenseCtx: SmartAddContext = {
    customCategories: ctx.customCategories,
    customParents: ctx.customParents,
    expenses: ctx.expenses,
    defaultAccount: ctx.defaultAccount,
  };
  const knownNames = ctx.friends.map((f) => f.name);
  const items: UniversalSmartItem[] = [];

  splitSegments(text).forEach((seg, idx) => {
    const intent = detectIntentForSegment(seg);
    const key = makeKey(intent, idx);

    if (intent === 'bazar') {
      const bItems = parseBazarLocal(seg, {
        catalog: ctx.bazarCatalog,
        bazarItemMeta: ctx.bazarItemMeta,
        activeList: ctx.bazarActiveList,
      });
      if (bItems.length > 0) {
        bItems.forEach((b, bIdx) => {
          items.push(fromBazarItem(`${key}_${bIdx}`, seg, b, ctx.defaultAccount));
        });
        return;
      }
      // Fall through to expense if no bazar item parsed
    }

    if (
      intent === 'lent' ||
      intent === 'borrowed' ||
      intent === 'repay' ||
      intent === 'store_credit'
    ) {
      const d = parseDebtLocal(seg, knownNames);
      const item = baseItem(key, seg, intent, ctx.defaultAccount);
      item.amount = d.amount && d.amount > 0 ? d.amount : 0;
      item.date = d.date || getTodayISO();
      item.dueDate = d.dueDate || '';
      item.account = d.account || ctx.defaultAccount;
      item.note = fixNoteSpelling(d.note || '');

      const fMatch = matchFriend(d.personName, ctx.friends);
      item.personId = fMatch.id;
      item.personName = fMatch.name;
      item.isNewPerson = fMatch.isNew;

      if (intent === 'repay') {
        item.repayDirection = REPAY_RECEIVED_RE.test(seg)
          ? 'repayment_received'
          : 'repayment_paid';
        // Handle "Rahim ferot dilo 200" where Rahim precedes "ferot"
        if (!item.personName) {
          const mBefore = seg.match(/^([\p{L}\p{M}\s]{2,24}?)\s+(?:ferot|ফেরত|paid|returned)/iu);
          if (mBefore?.[1]) {
            const fm = matchFriend(mBefore[1].trim(), ctx.friends);
            item.personId = fm.id;
            item.personName = fm.name;
            item.isNewPerson = fm.isNew;
          }
        }
      }

      if (intent === 'store_credit') {
        const cat = guessExpenseCategoryForNote(item.note || seg, item.amount, expenseCtx);
        item.parentId = cat.parentId;
        item.subId = cat.subId;
        item.source = cat.source;
      }

      if (!item.amount) {
        item.confidence = 0.25;
      } else if (!item.personName) {
        item.confidence = 0.5;
      } else if (item.isNewPerson) {
        item.confidence = 0.72;
      } else {
        item.confidence = Math.max(0.8, d.confidence);
      }
      items.push(item);
      return;
    }

    // Default: expense (exact existing behavior via smartAdd.parseLocal)
    const expItems = parseLocal(seg, expenseCtx);
    if (expItems.length > 0) {
      expItems.forEach((e, eIdx) => {
        const item = baseItem(`${key}_${eIdx}`, seg, 'expense', ctx.defaultAccount);
        item.amount = e.amount;
        item.parentId = e.parentId;
        item.subId = e.subId;
        item.isNewCategory = e.isNew;
        item.newNameBn = e.newNameBn;
        item.newNameEn = e.newNameEn;
        item.newEmoji = e.newEmoji;
        item.account = e.account;
        item.date = e.date;
        item.note = fixNoteSpelling(e.note);
        item.confidence = e.confidence;
        item.source = e.source;
        items.push(item);
      });
    }
  });

  return items;
}

const UNIVERSAL_GEMINI_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          intent: {
            type: 'STRING',
            enum: ['expense', 'bazar', 'lent', 'borrowed', 'repay', 'store_credit'],
          },
          amount: { type: 'NUMBER', nullable: true },
          name: { type: 'STRING', nullable: true },
          person: { type: 'STRING', nullable: true },
          repayDirection: {
            type: 'STRING',
            nullable: true,
            enum: ['repayment_paid', 'repayment_received'],
          },
          qty: { type: 'NUMBER', nullable: true },
          unit: { type: 'STRING', nullable: true },
          date: { type: 'STRING', nullable: true },
          repeat: { type: 'STRING', nullable: true },
          categoryId: { type: 'STRING', nullable: true },
          subCategoryId: { type: 'STRING', nullable: true },
          account: {
            type: 'STRING',
            nullable: true,
            enum: ['bkash', 'bank', 'cash'],
          },
          note: { type: 'STRING', nullable: true },
        },
        required: ['intent'],
      },
    },
  },
  required: ['items'],
};

interface GeminiUniversalRawItem {
  intent?: string;
  amount?: number | null;
  name?: string | null;
  person?: string | null;
  repayDirection?: string | null;
  qty?: number | null;
  unit?: string | null;
  date?: string | null;
  repeat?: string | null;
  categoryId?: string | null;
  subCategoryId?: string | null;
  account?: string | null;
  note?: string | null;
}

function buildCategoryLists(ctx: UniversalSmartContext) {
  const parents = [
    ...PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings').map((p) => ({
      id: p.id,
      label: `${p.id}=${p.nameEn}/${p.nameBn}`,
    })),
    ...ctx.customParents.map((p) => ({
      id: p.id,
      label: `${p.id}=${p.nameEn}/${p.nameBn}`,
    })),
  ];
  const validParents = new Set(parents.map((p) => p.id));
  const validSubSet = new Set<string>();
  const subLabels: string[] = [];
  for (const pid of validParents) {
    const subs = getSubCategoriesForParent(pid, ctx.customCategories, ctx.customParents);
    for (const s of subs) {
      if (s.isSystem) continue;
      validSubSet.add(`${pid}::${s.id}`);
      const def = BUILTIN_SUBCATEGORIES.find((b) => b.id === s.id && b.parentId === pid);
      const en = s.nameEn || def?.nameEn || s.id;
      const bn = s.nameBn || def?.nameBn || en;
      subLabels.push(`${pid}/${s.id}=${en} / ${bn}`);
    }
  }
  return { parents, validParents, validSubSet, subLabels };
}

export function needsUniversalAi(local: UniversalSmartItem[]): boolean {
  return (
    local.length === 0 ||
    local.some(
      (it) =>
        ((it.intent === 'expense' || it.intent === 'store_credit') && it.source === 'none') ||
        (it.intent !== 'bazar' && it.amount <= 0) ||
        (['lent', 'borrowed', 'repay', 'store_credit'].includes(it.intent) && !it.personName)
    )
  );
}

export async function smartParseUniversal(
  text: string,
  ctx: UniversalSmartContext
): Promise<UniversalParseResult> {
  const local = parseUniversalLocal(text, ctx);
  if (!needsUniversalAi(local) || !hasAnyAiKey()) {
    return { items: local, usedAi: false };
  }

  const { parents, validParents, validSubSet, subLabels } = buildCategoryLists(ctx);
  const friendNames = ctx.friends.map((f) => f.name).slice(0, 40);
  const today = getTodayISO();

  const prompt = [
    `Parse personal finance items (en/bn/banglish) to JSON. Today: ${today}.`,
    'Answer with ONLY one of the allowed categoryId and subCategoryId ids listed below. Never invent new ids.',
    CATEGORY_CLASSIFICATION_RULE,
    `Allowed parents (id = English / Bengali): ${parents.map((p) => p.label).join(', ')}`,
    `Allowed subs (parentId/subId = English / Bengali): ${subLabels.join(', ')}`,
    friendNames.length ? `People: ${friendNames.join(', ')}` : '',
    'Intents: expense (default), bazar (qty/unit grocery), lent, borrowed, repay (repayDirection: repayment_paid|repayment_received), store_credit (baki).',
    'Fix typos in same script. date=YYYY-MM-DD|null, account=bkash|bank|cash|null.',
    `Input: ${JSON.stringify(text)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const strictSchema: Record<string, unknown> = {
    ...UNIVERSAL_GEMINI_SCHEMA,
    properties: {
      items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            ...((UNIVERSAL_GEMINI_SCHEMA.properties as { items: { items: { properties: Record<string, unknown> } } }).items.items.properties),
            categoryId: {
              type: 'STRING',
              nullable: true,
              enum: Array.from(validParents),
            },
          },
          required: ['intent'],
        },
      },
    },
  };

  try {
    const json = await callGeminiJson<{ items?: GeminiUniversalRawItem[] }>(
      prompt,
      strictSchema
    );
    const rawItems = Array.isArray(json?.items) ? json.items : [];
    const parsed: UniversalSmartItem[] = [];

    rawItems.forEach((raw, idx) => {
      const intentRaw = String(raw?.intent || '').trim() as UniversalIntent;
      if (!VALID_INTENTS.has(intentRaw)) return;

      const amtNum =
        raw.amount !== null && raw.amount !== undefined ? Number(raw.amount) : NaN;
      const amount = Number.isFinite(amtNum) && amtNum > 0 ? Math.round(amtNum * 100) / 100 : 0;

      // Ignore non-bazar items without positive amount
      if (intentRaw !== 'bazar' && amount <= 0) return;

      const item = baseItem(makeKey(`ai_${intentRaw}`, idx), text, intentRaw, ctx.defaultAccount);
      item.source = 'ai';
      item.confidence = 0.88;
      item.amount = amount;
      item.date =
        typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date)
          ? raw.date
          : today;
      item.account =
        raw.account && VALID_ACCOUNTS.has(raw.account as CashAccountId)
          ? (raw.account as CashAccountId)
          : ctx.defaultAccount;
      item.note = fixNoteSpelling(String(raw.note || raw.name || '').trim());

      const pid =
        raw.categoryId && validParents.has(raw.categoryId) ? raw.categoryId : 'others';
      const sid =
        raw.subCategoryId && validSubSet.has(`${pid}::${raw.subCategoryId}`)
          ? raw.subCategoryId
          : 'general';
      item.parentId = pid;
      item.subId = sid;

      if (intentRaw === 'bazar') {
        const bName = fixNoteSpelling(String(raw.name || raw.note || '').trim());
        const bMatches = bName
          ? parseBazarLocal(bName, {
              catalog: ctx.bazarCatalog,
              bazarItemMeta: ctx.bazarItemMeta,
              activeList: ctx.bazarActiveList,
            })
          : [];
        const matched = bMatches[0];
        if (matched && !matched.isNew) {
          item.bazarName = matched.name;
          item.bazarNameBn = matched.nameBn || matched.name;
          item.bazarNameEn = matched.nameEn || matched.name;
          item.bazarCatalogId = matched.catalogId;
          item.bazarL1Id = matched.l1Id || 'others';
          item.bazarL2Id = matched.l2Id || 'other_general';
        } else {
          item.bazarName = bName;
          item.bazarNameBn = bName;
          item.bazarNameEn = bName;
        }
        const qtyNum = raw.qty !== null && raw.qty !== undefined ? Number(raw.qty) : NaN;
        item.bazarQty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1;
        const unitRaw = String(raw.unit || '').toLowerCase().trim() as BazarUnit;
        item.bazarUnit = VALID_UNITS.has(unitRaw) ? unitRaw : matched?.unit || 'pcs';
        item.bazarPrice = amount > 0 ? amount : null;
        item.bazarShopName = String(raw.person || '').trim();
        item.note = item.bazarName;
        if (!item.bazarName) return;
      } else if (
        intentRaw === 'lent' ||
        intentRaw === 'borrowed' ||
        intentRaw === 'repay' ||
        intentRaw === 'store_credit'
      ) {
        const fm = matchFriend(raw.person, ctx.friends);
        item.personId = fm.id;
        item.personName = fm.name;
        item.isNewPerson = fm.isNew;
        if (intentRaw === 'repay') {
          item.repayDirection =
            raw.repayDirection === 'repayment_received'
              ? 'repayment_received'
              : 'repayment_paid';
        }
        if (!item.personName) {
          item.confidence = 0.55;
        } else if (item.isNewPerson) {
          item.confidence = 0.72;
        }
      }

      parsed.push(item);
    });

    if (parsed.length > 0) {
      if (local.length === 0) {
        return { items: parsed, usedAi: true };
      }
      // Never let AI replace a category already found by (a) history, (b) aliases, or (c) Bazar/keyword rules.
      let usedAnyAi = false;
      const merged = local.map((localItem, idx) => {
        const aiItem = parsed[idx];
        if (!aiItem) return localItem;
        const hasReliableCategory =
          (localItem.intent === 'expense' || localItem.intent === 'store_credit') &&
          (localItem.source === 'history' || localItem.source === 'local');
        if (localItem.intent === 'expense' || localItem.intent === 'store_credit') {
          if (hasReliableCategory) {
            // Keep reliable local category & source; only fill missing amount/person if needed
            const filledAmount = localItem.amount > 0 ? localItem.amount : aiItem.amount;
            const filledPerson = localItem.personName || aiItem.personName;
            const filledPersonId = localItem.personId || aiItem.personId;
            return {
              ...localItem,
              amount: filledAmount,
              personName: filledPerson,
              personId: filledPersonId,
              isNewPerson: localItem.personName ? localItem.isNewPerson : aiItem.isNewPerson,
            };
          }
          usedAnyAi = true;
          return {
            ...localItem,
            parentId: aiItem.parentId,
            subId: aiItem.subId,
            amount: localItem.amount > 0 ? localItem.amount : aiItem.amount,
            personName: localItem.personName || aiItem.personName,
            personId: localItem.personId || aiItem.personId,
            isNewPerson: localItem.personName ? localItem.isNewPerson : aiItem.isNewPerson,
            confidence: aiItem.confidence,
            source: 'ai' as const,
          };
        }
        // Debt / repay / bazar: only use AI if missing required field
        if (localItem.amount <= 0 || (localItem.intent !== 'bazar' && !localItem.personName)) {
          usedAnyAi = true;
          return aiItem;
        }
        return localItem;
      });
      return { items: merged, usedAi: usedAnyAi };
    }
    return { items: local, usedAi: false };
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      items: local,
      usedAi: false,
      aiError: true,
      aiErrorMessage: sanitizeErrorMessage(rawMsg).slice(0, 420),
    };
  }
}

export function remapItemIntent(
  item: UniversalSmartItem,
  nextIntent: UniversalIntent,
  friends: Friend[]
): UniversalSmartItem {
  if (item.intent === nextIntent) return item;
  const updated: UniversalSmartItem = {
    ...item,
    intent: nextIntent,
    error: undefined,
  };

  if (nextIntent === 'bazar') {
    if (!updated.bazarName) {
      updated.bazarName = updated.note || updated.raw;
      updated.bazarNameBn = updated.bazarName;
      updated.bazarNameEn = updated.bazarName;
    }
    if (updated.bazarPrice === null && updated.amount > 0) {
      updated.bazarPrice = updated.amount;
    }
  } else if (
    nextIntent === 'lent' ||
    nextIntent === 'borrowed' ||
    nextIntent === 'repay' ||
    nextIntent === 'store_credit'
  ) {
    if (updated.amount <= 0 && updated.bazarPrice && updated.bazarPrice > 0) {
      updated.amount = updated.bazarPrice;
    }
    if (!updated.personName && updated.bazarShopName) {
      const fm = matchFriend(updated.bazarShopName, friends);
      updated.personId = fm.id;
      updated.personName = fm.name;
      updated.isNewPerson = fm.isNew;
    }
  } else if (nextIntent === 'expense') {
    if (updated.amount <= 0 && updated.bazarPrice && updated.bazarPrice > 0) {
      updated.amount = updated.bazarPrice;
    }
    if (!updated.note && updated.bazarName) {
      updated.note = updated.bazarName;
    }
  }

  return updated;
}
