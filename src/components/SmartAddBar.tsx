import React, { useMemo, useRef, useState } from 'react';
import { Check, KeyRound, Loader2, Send, Sparkles, X } from 'lucide-react';
import {
  BazarItemMeta,
  BazarListItem,
  BazarUnit,
  CashAccountId,
  CashOrReserveAccountId,
  CategoryGroupId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  DebtPaymentSplitPart,
  DebtTransaction,
  ExpenseEntry,
  ExpensePaymentSource,
  Friend,
  Language,
} from '../types';
import {
  PARENT_CATEGORIES,
  getSubCategoriesForParent,
  getTwoLevelCategoryDisplay,
} from '../utils/categories';
import { formatDigits, formatTaka } from '../utils/bengali';
import { ResolvedBazarCatalog } from '../utils/bazarCatalog';
import { toBazarPayload } from '../utils/bazarSmartAdd';
import { learnMapping } from '../utils/smartAdd';
import { getAiKey, getLastAiModel, hasAnyAiKey, setAiKey } from '../utils/aiClient';
import { normalizeSmartText } from '../utils/smartEntry';
import {
  UniversalIntent,
  UniversalSmartItem,
  needsUniversalAi,
  parseUniversalLocal,
  remapItemIntent,
  smartParseUniversal,
} from '../utils/universalSmartAdd';

interface SmartAddSaveOptions {
  storeId?: string;
  storeName?: string;
  dueDate?: string;
}

interface SmartAddBarProps {
  lang: Language;
  defaultAccount: CashAccountId;
  expenses: ExpenseEntry[];
  customCategories: CustomCategory[];
  customParentCategories: CustomParentCategory[];
  categoryOverrides: Record<string, CategoryOverride>;
  friends?: Friend[];
  bazarCatalog?: ResolvedBazarCatalog;
  bazarItemMeta?: Record<string, BazarItemMeta>;
  bazarActiveList?: BazarListItem[];
  onCreateCustomCategory: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  onSave: (
    entry: Omit<ExpenseEntry, 'id' | 'createdAt' | 'account'> & {
      account: ExpensePaymentSource;
    },
    editId?: string,
    options?: SmartAddSaveOptions
  ) => void | Promise<void>;
  onAddBazarItem?: (
    item: Omit<BazarListItem, 'id' | 'order' | 'bought' | 'createdAt'>
  ) => void;
  onAddFriend?: (name: string) => Friend;
  onSaveDebtTransaction?: (
    tx: Omit<
      DebtTransaction,
      'id' | 'createdAt' | 'linkedExpenseId' | 'linkedIncomeId'
    >,
    editId?: string,
    options?: { paymentParts?: DebtPaymentSplitPart[]; editSplitGroupId?: string }
  ) => void;
  onNotify: (msg: string) => void;
}

const ACCOUNT_LABELS: Record<CashAccountId, { en: string; bn: string }> = {
  bkash: { en: 'bKash', bn: 'বিকাশ' },
  bank: { en: 'Bank', bn: 'ব্যাংক' },
  cash: { en: 'Hand Cash', bn: 'হ্যান্ড ক্যাশ' },
};

const INTENT_META: Record<
  UniversalIntent,
  { en: string; bn: string; badgeClass: string }
> = {
  expense: {
    en: 'Expense',
    bn: 'খরচ',
    badgeClass:
      'bg-[#FDE7F1] text-[#E2136E] dark:bg-[#E2136E]/20 dark:text-[#FF7AB0]',
  },
  bazar: {
    en: 'Bazar',
    bn: 'বাজার',
    badgeClass:
      'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/35 dark:text-emerald-300',
  },
  lent: {
    en: 'Lent',
    bn: 'ধার দিলাম',
    badgeClass:
      'bg-sky-100 text-sky-800 dark:bg-sky-900/35 dark:text-sky-300',
  },
  borrowed: {
    en: 'Borrowed',
    bn: 'ধার নিলাম',
    badgeClass:
      'bg-violet-100 text-violet-800 dark:bg-violet-900/35 dark:text-violet-300',
  },
  repay: {
    en: 'Repay',
    bn: 'পরিশোধ',
    badgeClass:
      'bg-teal-100 text-teal-800 dark:bg-teal-900/35 dark:text-teal-300',
  },
  store_credit: {
    en: 'Store credit',
    bn: 'বাকিতে ক্রয়',
    badgeClass:
      'bg-orange-100 text-orange-800 dark:bg-orange-900/35 dark:text-orange-300',
  },
};

const UNIT_OPTIONS: Array<{ value: BazarUnit; en: string; bn: string }> = [
  { value: 'kg', en: 'kg', bn: 'কেজি' },
  { value: 'g', en: 'g', bn: 'গ্রাম' },
  { value: 'l', en: 'L', bn: 'লিটার' },
  { value: 'ml', en: 'ml', bn: 'মিলি' },
  { value: 'pcs', en: 'pcs', bn: 'পিস' },
  { value: 'hali', en: 'hali', bn: 'হালি' },
  { value: 'dozen', en: 'dozen', bn: 'ডজন' },
  { value: 'packet', en: 'pack', bn: 'প্যাকেট' },
  { value: 'bundle', en: 'bundle', bn: 'বান্ডিল' },
];

const BUILTIN_PARENT_IDS = new Set(PARENT_CATEGORIES.map((p) => p.id));
const INTENT_ORDER: UniversalIntent[] = [
  'expense',
  'bazar',
  'lent',
  'borrowed',
  'repay',
  'store_credit',
];

export const SmartAddBar: React.FC<SmartAddBarProps> = ({
  lang,
  defaultAccount,
  expenses,
  customCategories,
  customParentCategories,
  categoryOverrides,
  friends = [],
  bazarCatalog,
  bazarItemMeta,
  bazarActiveList,
  onCreateCustomCategory,
  onSave,
  onAddBazarItem,
  onAddFriend,
  onSaveDebtTransaction,
  onNotify,
}) => {
  const isEn = lang === 'en';
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<UniversalSmartItem[] | null>(null);
  const [usedAi, setUsedAi] = useState(false);
  const [usedModel, setUsedModel] = useState('');
  const [aiError, setAiError] = useState(false);
  const [aiErrorMessage, setAiErrorMessage] = useState('');
  const [aiImproving, setAiImproving] = useState(false);
  const [showKeyPanel, setShowKeyPanel] = useState(false);
  const [hasKey, setHasKey] = useState<boolean>(() => hasAnyAiKey());
  const [geminiDraft, setGeminiDraft] = useState<string>(() => getAiKey('gemini'));
  const [groqDraft, setGroqDraft] = useState<string>(() => getAiKey('groq'));
  const parseSeqRef = useRef(0);
  const editedIndicesRef = useRef<Set<number>>(new Set());
  const removedIndicesRef = useRef<Set<number>>(new Set());
  const initialKeysRef = useRef<string[]>([]);

  const parentOptions = useMemo(
    () => [
      ...PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings').map(
        (p) => ({
          id: p.id,
          label: `${p.emoji} ${isEn ? p.nameEn : p.nameBn}`,
        })
      ),
      ...customParentCategories.map((p) => ({
        id: p.id,
        label: `${p.emoji || '📦'} ${isEn ? p.nameEn : p.nameBn}`,
      })),
    ],
    [customParentCategories, isEn]
  );

  const subOptions = (parentId: string) =>
    getSubCategoriesForParent(
      parentId,
      customCategories,
      customParentCategories,
      categoryOverrides
    )
      .filter((s) => !s.isSystem)
      .map((s) => ({
        id: s.id,
        label: isEn ? s.nameEn || s.nameBn : s.nameBn || s.nameEn,
      }));

  const handleSaveKey = () => {
    setAiKey('gemini', geminiDraft);
    setAiKey('groq', groqDraft);
    const anySaved = hasAnyAiKey();
    setHasKey(anySaved);
    setShowKeyPanel(false);
    onNotify(
      anySaved
        ? isEn
          ? 'AI key(s) saved on this device'
          : 'AI কী এই ডিভাইসে সেভ হয়েছে'
        : isEn
          ? 'AI keys removed'
          : 'AI কী মুছে ফেলা হয়েছে'
    );
  };

  const handleParse = async () => {
    const t = text.trim();
    if (!t) return;
    const seq = ++parseSeqRef.current;
    editedIndicesRef.current = new Set();
    removedIndicesRef.current = new Set();
    setAiError(false);
    setAiErrorMessage('');
    setUsedAi(false);
    setUsedModel('');

    const ctx = {
      customCategories,
      customParents: customParentCategories,
      expenses,
      defaultAccount,
      friends,
      bazarCatalog,
      bazarItemMeta,
      bazarActiveList,
    };

    // 1) Show offline detection immediately so the user never waits
    const local = parseUniversalLocal(t, ctx);
    initialKeysRef.current = local.map((it) => it.key);
    const shouldRunAi = hasAnyAiKey() && needsUniversalAi(local);

    if (local.length > 0) {
      setItems(local);
      setLoading(false);
    } else if (!shouldRunAi) {
      setLoading(false);
      setAiImproving(false);
      onNotify(
        isEn
          ? 'Nothing detected. Example: coffee 10, tomato 2 kg 120'
          : 'কিছু শনাক্ত হয়নি। উদাহরণ: চা ১০, টমেটো ২ কেজি ১২০'
      );
      return;
    } else {
      setLoading(true);
    }

    if (!shouldRunAi) {
      setAiImproving(false);
      return;
    }

    // 2) Run AI enhancement in the background; never block or overwrite edited items
    setAiImproving(true);
    try {
      const res = await smartParseUniversal(t, ctx);
      if (seq !== parseSeqRef.current) return;
      if (res.usedAi && res.items.length > 0) {
        let updatedAny = false;
        setItems((prev) => {
          if (!prev || prev.length === 0) {
            updatedAny = true;
            initialKeysRef.current = res.items.map((it) => it.key);
            return res.items;
          }
          const next = [...prev];
          const initKeys = initialKeysRef.current;
          // Update only drafts the user has neither edited nor removed
          for (let i = 0; i < res.items.length; i++) {
            if (removedIndicesRef.current.has(i) || editedIndicesRef.current.has(i)) continue;
            if (i < initKeys.length) {
              const targetKey = initKeys[i];
              const idxInPrev = next.findIndex((it) => it.key === targetKey);
              if (idxInPrev >= 0) {
                next[idxInPrev] = { ...res.items[i], key: targetKey };
                updatedAny = true;
              }
            } else if (editedIndicesRef.current.size === 0 && removedIndicesRef.current.size === 0) {
              next.push(res.items[i]);
              updatedAny = true;
            }
          }
          return next;
        });
        if (updatedAny) {
          setUsedAi(true);
          setUsedModel(getLastAiModel());
        }
      } else if (res.aiError) {
        setAiError(true);
        setAiErrorMessage(res.aiErrorMessage || '');
        if (!local.length) {
          onNotify(
            isEn
              ? 'Nothing detected. Example: coffee 10, tomato 2 kg 120'
              : 'কিছু শনাক্ত হয়নি। উদাহরণ: চা ১০, টমেটো ২ কেজি ১২০'
          );
        }
      } else if (!local.length) {
        onNotify(
          isEn
            ? 'Nothing detected. Example: coffee 10, tomato 2 kg 120'
            : 'কিছু শনাক্ত হয়নি। উদাহরণ: চা ১০, টমেটো ২ কেজি ১২০'
        );
      }
    } finally {
      if (seq === parseSeqRef.current) {
        setLoading(false);
        setAiImproving(false);
      }
    }
  };

  const markEdited = (key: string) => {
    const idx = initialKeysRef.current.indexOf(key);
    if (idx >= 0) editedIndicesRef.current.add(idx);
  };

  const patch = (key: string, p: Partial<UniversalSmartItem>) => {
    markEdited(key);
    setItems((prev) =>
      prev
        ? prev.map((i) => (i.key === key ? { ...i, ...p, error: undefined } : i))
        : prev
    );
  };

  const handleChangeIntent = (key: string, nextIntent: UniversalIntent) => {
    markEdited(key);
    setItems((prev) =>
      prev
        ? prev.map((i) =>
            i.key === key ? remapItemIntent(i, nextIntent, friends) : i
          )
        : prev
    );
  };

  const handlePersonNameChange = (key: string, value: string) => {
    const norm = normalizeSmartText(value);
    const existing = norm
      ? friends.find((f) => normalizeSmartText(f.name) === norm)
      : undefined;
    patch(key, {
      personName: value,
      personId: existing ? existing.id : '',
      isNewPerson: Boolean(value.trim()) && !existing,
    });
  };

  const resolveFriendIdForSave = (
    item: UniversalSmartItem,
    friendCache: Map<string, string>
  ): string => {
    if (item.personId) return item.personId;
    const cleanName = item.personName.trim();
    if (!cleanName) {
      throw new Error(
        isEn ? 'Enter a person or store name' : 'ব্যক্তি বা দোকানের নাম লিখুন'
      );
    }
    const norm = normalizeSmartText(cleanName);
    const existing = friends.find((f) => normalizeSmartText(f.name) === norm);
    if (existing) return existing.id;
    const cached = friendCache.get(norm);
    if (cached) return cached;
    if (!onAddFriend) {
      throw new Error(
        isEn ? 'Friend creation unavailable' : 'নতুন বন্ধু যোগ করা যাচ্ছে না'
      );
    }
    const created = onAddFriend(cleanName);
    friendCache.set(norm, created.id);
    return created.id;
  };

  const handleSaveAll = async () => {
    if (!items || saving) return;
    setSaving(true);
    const createdCatCache = new Map<string, string>();
    const createdFriendCache = new Map<string, string>();
    const failed: UniversalSmartItem[] = [];
    let savedCount = 0;

    try {
      for (const it of items) {
        try {
          if (it.intent === 'expense') {
            if (!Number.isFinite(it.amount) || it.amount <= 0) {
              throw new Error(
                isEn ? 'Enter a positive amount' : 'সঠিক টাকার পরিমাণ লিখুন'
              );
            }
            let subId = it.subId;
            if (it.isNewCategory) {
              const nameBn = it.newNameBn.trim() || it.newNameEn.trim();
              const nameEn = it.newNameEn.trim() || nameBn;
              const cacheKey = `${it.parentId}::${nameEn.toLowerCase()}`;
              const cached = createdCatCache.get(cacheKey);
              if (cached) {
                subId = cached;
              } else {
                subId = onCreateCustomCategory({
                  nameBn,
                  nameEn,
                  groupId: (BUILTIN_PARENT_IDS.has(it.parentId)
                    ? it.parentId
                    : 'others') as CategoryGroupId,
                  parentId: it.parentId,
                  emoji: it.newEmoji || undefined,
                });
                createdCatCache.set(cacheKey, subId);
              }
            }
            await Promise.resolve(
              onSave({
                amount: Math.round(it.amount * 100) / 100,
                category: it.parentId,
                subCategory: subId || 'general',
                account: it.account,
                date: it.date,
                note: it.note.trim(),
              })
            );
            if (it.note.trim()) {
              learnMapping(it.note, it.parentId, subId || 'general');
            }
          } else if (it.intent === 'bazar') {
            const name = it.bazarName.trim();
            if (!name) {
              throw new Error(isEn ? 'Enter item name' : 'পণ্যের নাম লিখুন');
            }
            if (!onAddBazarItem) {
              throw new Error(
                isEn ? 'Bazar handler unavailable' : 'বাজার লিস্টে যোগ করা যাচ্ছে না'
              );
            }
            const payload = toBazarPayload(
              {
                name,
                nameText: name,
                nameBn: it.bazarNameBn || name,
                nameEn: it.bazarNameEn || name,
                qty: it.bazarQty > 0 ? it.bazarQty : 1,
                unit: it.bazarUnit || 'pcs',
                price:
                  it.bazarPrice && it.bazarPrice > 0 ? it.bazarPrice : null,
                shopName: it.bazarShopName.trim() || null,
                catalogId: it.bazarCatalogId,
                l1Id: it.bazarL1Id || 'others',
                l2Id: it.bazarL2Id || 'other_general',
              },
              lang
            );
            onAddBazarItem(payload);
          } else if (it.intent === 'store_credit') {
            if (!Number.isFinite(it.amount) || it.amount <= 0) {
              throw new Error(
                isEn ? 'Enter a positive amount' : 'সঠিক টাকার পরিমাণ লিখুন'
              );
            }
            const storeName = it.personName.trim();
            if (!it.personId && !storeName) {
              throw new Error(
                isEn ? 'Enter a store name' : 'দোকানের নাম লিখুন'
              );
            }
            await Promise.resolve(
              onSave(
                {
                  amount: Math.round(it.amount * 100) / 100,
                  category: it.parentId || 'others',
                  subCategory: it.subId || 'general',
                  account: 'credit',
                  date: it.date,
                  note: it.note.trim(),
                },
                undefined,
                {
                  storeId: it.personId || undefined,
                  storeName: storeName || undefined,
                  dueDate: it.dueDate.trim() || undefined,
                }
              )
            );
          } else if (
            it.intent === 'lent' ||
            it.intent === 'borrowed' ||
            it.intent === 'repay'
          ) {
            if (!Number.isFinite(it.amount) || it.amount <= 0) {
              throw new Error(
                isEn ? 'Enter a positive amount' : 'সঠিক টাকার পরিমাণ লিখুন'
              );
            }
            if (!onSaveDebtTransaction) {
              throw new Error(
                isEn ? 'Debt handler unavailable' : 'দেনা-পাওনা সেভ করা যাচ্ছে না'
              );
            }
            const friendId = resolveFriendIdForSave(it, createdFriendCache);
            const txType =
              it.intent === 'lent'
                ? 'gave'
                : it.intent === 'borrowed'
                  ? 'took'
                  : it.repayDirection;
            onSaveDebtTransaction({
              friendId,
              type: txType,
              amount: Math.round(it.amount * 100) / 100,
              account: it.account as CashOrReserveAccountId,
              date: it.date,
              note: it.note.trim(),
            });
          }
          savedCount += 1;
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          failed.push({ ...it, error: msg.slice(0, 100) });
        }
      }

      if (failed.length === 0) {
        parseSeqRef.current += 1;
        setAiImproving(false);
        onNotify(
          isEn
            ? `${savedCount} item(s) saved`
            : `${formatDigits(savedCount, 'bn')}টি আইটেম সেভ হয়েছে`
        );
        setItems(null);
        setText('');
      } else {
        setItems(failed);
        onNotify(
          isEn
            ? `${savedCount} saved, ${failed.length} failed`
            : `${formatDigits(savedCount, 'bn')}টি সেভ হয়েছে, ${formatDigits(failed.length, 'bn')}টি ব্যর্থ`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const intentCounts = useMemo(() => {
    const map = new Map<UniversalIntent, number>();
    if (!items) return [];
    for (const it of items) {
      map.set(it.intent, (map.get(it.intent) || 0) + 1);
    }
    return INTENT_ORDER.filter((k) => (map.get(k) || 0) > 0).map((k) => ({
      intent: k,
      count: map.get(k) || 0,
    }));
  }, [items]);

  const moneyTotal = useMemo(() => {
    if (!items) return 0;
    return items.reduce((sum, it) => {
      if (it.intent === 'bazar') return sum + (it.bazarPrice || 0);
      return sum + (it.amount || 0);
    }, 0);
  }, [items]);

  return (
    <div className="mb-3">
      <div className="flex items-center gap-1.5 rounded-2xl border border-[#E2136E]/25 bg-white dark:bg-slate-800 px-2.5 py-1 shadow-sm min-w-0">
        <Sparkles size={18} className="text-[#E2136E] shrink-0" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleParse();
          }}
          placeholder={
            isEn
              ? 'coffee 10, tomato 2 kg, Karim ke 500 dhar…'
              : 'চা ১০, টমেটো ২ কেজি, করিমকে ৫০০ ধার…'
          }
          className="flex-1 min-w-0 bg-transparent outline-none text-sm min-h-[42px] py-1.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
          enterKeyHint="send"
        />
        <button
          type="button"
          onClick={() => {
            setGeminiDraft(getAiKey('gemini'));
            setGroqDraft(getAiKey('groq'));
            setShowKeyPanel((v) => !v);
          }}
          aria-label={isEn ? 'AI API Keys' : 'AI API কী'}
          title={isEn ? 'Optional AI API Keys (Gemini / Groq)' : 'ঐচ্ছিক AI API কী (Gemini / Groq)'}
          className={`min-h-[44px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors shrink-0 ${
            hasKey
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          <KeyRound size={16} />
        </button>
        <button
          type="button"
          onClick={() => void handleParse()}
          disabled={!text.trim() || loading}
          aria-label="Send"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#E2136E] text-white disabled:opacity-40 shrink-0"
        >
          {loading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Send size={16} />
          )}
        </button>
      </div>

      {showKeyPanel && (
        <div className="mt-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {isEn ? 'Gemini key (AIza…)' : 'Gemini কী (AIza…)'}
            </label>
            <input
              type="password"
              value={geminiDraft}
              onChange={(e) => setGeminiDraft(e.target.value)}
              placeholder={isEn ? 'Gemini key (AIza…)' : 'Gemini কী (AIza…)'}
              autoComplete="off"
              className="w-full min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-transparent text-xs outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {isEn ? 'Groq key (gsk_…) — backup' : 'Groq কী (gsk_…) — ব্যাকআপ'}
            </label>
            <input
              type="password"
              value={groqDraft}
              onChange={(e) => setGroqDraft(e.target.value)}
              placeholder={isEn ? 'Groq key (gsk_…) — backup' : 'Groq কী (gsk_…) — ব্যাকআপ'}
              autoComplete="off"
              className="w-full min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-transparent text-xs outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
          </div>
          <button
            type="button"
            onClick={handleSaveKey}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#E2136E] text-white text-xs font-bold shrink-0"
          >
            {isEn ? 'Save' : 'সেভ'}
          </button>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Optional. Get a free Gemini key at aistudio.google.com and/or a free Groq key at console.groq.com. If one cannot connect, the other is tried automatically. Keys stay only on this device and are not included in backups.'
              : 'ঐচ্ছিক। aistudio.google.com থেকে ফ্রি Gemini কী এবং/অথবা console.groq.com থেকে ফ্রি Groq কী নিন। একটি সংযোগ না পেলে অন্যটি স্বয়ংক্রিয়ভাবে চেষ্টা করা হয়। কীগুলো শুধু এই ডিভাইসেই থাকে এবং ব্যাকআপে যুক্ত হয় না।'}
          </p>
        </div>
      )}

      {items && (
        <div className="mt-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center flex-wrap gap-x-2 gap-y-0.5">
              <span>{isEn ? 'Check & save' : 'দেখে নিয়ে সেভ করুন'}</span>
              <span className="font-normal text-slate-400">
                {usedAi ? (usedModel ? `AI · ${usedModel}` : 'AI') : isEn ? 'Offline' : 'অফলাইন'}
              </span>
              {aiImproving && (
                <span className="inline-flex items-center gap-1 font-normal text-[11px] text-[#E2136E] dark:text-[#FF4D94]">
                  <Loader2 size={11} className="animate-spin" />
                  {isEn ? 'AI is improving this…' : 'AI উন্নত করছে…'}
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                parseSeqRef.current += 1;
                setAiImproving(false);
                setItems(null);
              }}
              aria-label="Close"
              className="min-h-[44px] min-w-[44px] -mr-2 -my-2 flex items-center justify-center text-slate-400"
            >
              <X size={16} />
            </button>
          </div>

          {aiError && (
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                {isEn
                  ? 'AI unavailable, used offline detection.'
                  : 'AI পাওয়া যায়নি, অফলাইন ডিটেকশন ব্যবহার হয়েছে।'}
              </p>
              {(aiErrorMessage || (!hasKey ? 'No API key set' : 'No internet / request blocked'))
                .split(' | ')
                .slice(0, 3)
                .map((line, i) => (
                  <p
                    key={i}
                    className="text-[10px] text-slate-500 dark:text-slate-400 break-words font-mono leading-snug"
                  >
                    {line.slice(0, 220)}
                  </p>
                ))}
            </div>
          )}

          {items.map((it) => {
            const meta = INTENT_META[it.intent];
            const subs = subOptions(it.parentId);
            const display =
              it.isNewCategory || !it.subId
                ? null
                : getTwoLevelCategoryDisplay(
                    it.parentId,
                    it.subId,
                    lang,
                    customCategories,
                    customParentCategories,
                    categoryOverrides
                  );
            const isLowConf = it.confidence < 0.7 || Boolean(it.error);

            return (
              <div
                key={it.key}
                className={`rounded-xl border p-2.5 space-y-2 ${
                  it.error
                    ? 'border-red-400 bg-red-50/50 dark:bg-red-900/10'
                    : isLowConf
                      ? 'border-amber-400 bg-amber-50/60 dark:bg-amber-900/10'
                      : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {/* Header: Intent badge + intent switcher + remove button */}
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${meta.badgeClass}`}
                    >
                      {isEn ? meta.en : meta.bn}
                    </span>
                    <select
                      value={it.intent}
                      onChange={(e) =>
                        handleChangeIntent(
                          it.key,
                          e.target.value as UniversalIntent
                        )
                      }
                      aria-label={isEn ? 'Change type' : 'ধরন বদলান'}
                      className="min-h-[36px] max-w-[140px] rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {INTENT_ORDER.map((opt) => (
                        <option key={opt} value={opt}>
                          {isEn ? INTENT_META[opt].en : INTENT_META[opt].bn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const idx = initialKeysRef.current.indexOf(it.key);
                      if (idx >= 0) removedIndicesRef.current.add(idx);
                      setItems((prev) => {
                        const next = (prev || []).filter((x) => x.key !== it.key);
                        return next.length ? next : null;
                      });
                    }}
                    aria-label={isEn ? 'Remove' : 'বাদ দিন'}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-500 shrink-0"
                  >
                    <X size={14} />
                  </button>
                </div>

                {/* EXPENSE FIELDS */}
                {it.intent === 'expense' && (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="text-lg shrink-0">
                        {display?.emoji || it.newEmoji || '🆕'}
                      </span>
                      <input
                        value={it.note}
                        onChange={(e) => patch(it.key, { note: e.target.value })}
                        className="flex-1 min-w-0 bg-transparent outline-none text-sm font-semibold min-h-[38px]"
                        placeholder={isEn ? 'Note' : 'নোট'}
                      />
                      <div className="flex items-center text-sm font-black text-[#E2136E] shrink-0">
                        ৳
                        <input
                          inputMode="decimal"
                          value={it.amount > 0 ? String(it.amount) : ''}
                          placeholder="0"
                          onChange={(e) => {
                            const n = Number(
                              e.target.value.replace(/[^\d.]/g, '')
                            );
                            patch(it.key, {
                              amount: Number.isFinite(n) ? n : 0,
                            });
                          }}
                          className="w-16 bg-transparent outline-none text-right tabular-nums min-h-[38px]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <select
                        value={it.parentId}
                        onChange={(e) =>
                          patch(it.key, {
                            parentId: e.target.value,
                            subId: 'general',
                            isNewCategory: false,
                            confidence: 1,
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-2 min-h-[44px]"
                      >
                        {parentOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      {it.isNewCategory ? (
                        <input
                          value={isEn ? it.newNameEn : it.newNameBn}
                          onChange={(e) =>
                            patch(
                              it.key,
                              isEn
                                ? { newNameEn: e.target.value }
                                : { newNameBn: e.target.value }
                            )
                          }
                          className="rounded-lg border border-emerald-400 bg-emerald-50/50 dark:bg-emerald-900/10 px-2 py-2 min-h-[44px] outline-none"
                        />
                      ) : (
                        <select
                          value={it.subId}
                          onChange={(e) => {
                            if (e.target.value === '__new__') {
                              patch(it.key, {
                                isNewCategory: true,
                                subId: '',
                                newNameBn: it.note,
                                newNameEn: it.note,
                                confidence: 1,
                              });
                            } else {
                              patch(it.key, {
                                subId: e.target.value,
                                confidence: 1,
                              });
                            }
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-2 min-h-[44px]"
                        >
                          {subs.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                          <option value="__new__">
                            {isEn ? '+ New sub-category' : '+ নতুন সাব-ক্যাটাগরি'}
                          </option>
                        </select>
                      )}
                      <select
                        value={it.account}
                        onChange={(e) =>
                          patch(it.key, {
                            account: e.target.value as CashAccountId,
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-2 min-h-[44px]"
                      >
                        {(Object.keys(ACCOUNT_LABELS) as CashAccountId[]).map(
                          (a) => (
                            <option key={a} value={a}>
                              {isEn
                                ? ACCOUNT_LABELS[a].en
                                : ACCOUNT_LABELS[a].bn}
                            </option>
                          )
                        )}
                      </select>
                      <input
                        type="date"
                        value={it.date}
                        onChange={(e) => patch(it.key, { date: e.target.value })}
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-2 min-h-[44px]"
                      />
                    </div>
                  </>
                )}

                {/* BAZAR FIELDS */}
                {it.intent === 'bazar' && (
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center gap-2">
                      <input
                        value={it.bazarName}
                        onChange={(e) =>
                          patch(it.key, {
                            bazarName: e.target.value,
                            bazarNameBn: e.target.value,
                            bazarNameEn: e.target.value,
                          })
                        }
                        placeholder={isEn ? 'Item name' : 'পণ্যের নাম'}
                        className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2.5 min-h-[44px] font-semibold outline-none"
                      />
                      <div className="flex items-center border border-slate-200 dark:border-slate-600 rounded-lg px-2 min-h-[44px] w-24 shrink-0">
                        <span className="text-slate-400 mr-1">৳</span>
                        <input
                          inputMode="decimal"
                          value={it.bazarPrice ? String(it.bazarPrice) : ''}
                          placeholder={isEn ? 'Price' : 'দাম'}
                          onChange={(e) => {
                            const n = Number(
                              e.target.value.replace(/[^\d.]/g, '')
                            );
                            patch(it.key, {
                              bazarPrice:
                                Number.isFinite(n) && n > 0 ? n : null,
                            });
                          }}
                          className="w-full bg-transparent outline-none text-right font-bold tabular-nums"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        inputMode="decimal"
                        value={String(it.bazarQty)}
                        placeholder={isEn ? 'Qty' : 'পরিমাণ'}
                        onChange={(e) => {
                          const n = Number(
                            e.target.value.replace(/[^\d.]/g, '')
                          );
                          patch(it.key, {
                            bazarQty: Number.isFinite(n) && n > 0 ? n : 1,
                          });
                        }}
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 min-h-[44px] tabular-nums"
                      />
                      <select
                        value={it.bazarUnit}
                        onChange={(e) =>
                          patch(it.key, {
                            bazarUnit: e.target.value as BazarUnit,
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-1.5 min-h-[44px]"
                      >
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u.value} value={u.value}>
                            {isEn ? u.en : u.bn}
                          </option>
                        ))}
                      </select>
                      <input
                        value={it.bazarShopName}
                        onChange={(e) =>
                          patch(it.key, { bazarShopName: e.target.value })
                        }
                        placeholder={isEn ? 'Shop' : 'দোকান'}
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 min-h-[44px] outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* LENT / BORROWED / REPAY FIELDS */}
                {(it.intent === 'lent' ||
                  it.intent === 'borrowed' ||
                  it.intent === 'repay') && (
                  <div className="space-y-2 text-xs">
                    {it.intent === 'repay' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            patch(it.key, { repayDirection: 'repayment_paid' })
                          }
                          className={`min-h-[38px] rounded-lg border font-bold text-[11px] ${
                            it.repayDirection === 'repayment_paid'
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isEn ? 'I repaid' : 'আমি শোধ করেছি'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            patch(it.key, {
                              repayDirection: 'repayment_received',
                            })
                          }
                          className={`min-h-[38px] rounded-lg border font-bold text-[11px] ${
                            it.repayDirection === 'repayment_received'
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isEn ? 'Friend repaid' : 'ফেরত পেয়েছি'}
                        </button>
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <input
                          value={it.personName}
                          onChange={(e) =>
                            handlePersonNameChange(it.key, e.target.value)
                          }
                          list={`smart-friends-${it.key}`}
                          placeholder={isEn ? 'Person name' : 'ব্যক্তির নাম'}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2.5 min-h-[44px] font-semibold outline-none"
                        />
                        <datalist id={`smart-friends-${it.key}`}>
                          {friends.map((f) => (
                            <option key={f.id} value={f.name} />
                          ))}
                        </datalist>
                        {it.isNewPerson && it.personName.trim() && (
                          <span className="inline-block text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            {isEn ? 'New person' : 'নতুন ব্যক্তি'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center border border-slate-200 dark:border-slate-600 rounded-lg px-2 min-h-[44px] w-24 shrink-0 self-start">
                        <span className="text-[#E2136E] font-bold mr-1">৳</span>
                        <input
                          inputMode="decimal"
                          value={it.amount > 0 ? String(it.amount) : ''}
                          placeholder="0"
                          onChange={(e) => {
                            const n = Number(
                              e.target.value.replace(/[^\d.]/g, '')
                            );
                            patch(it.key, {
                              amount: Number.isFinite(n) ? n : 0,
                            });
                          }}
                          className="w-full bg-transparent outline-none text-right font-bold tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={it.account}
                        onChange={(e) =>
                          patch(it.key, {
                            account: e.target.value as CashAccountId,
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 min-h-[44px]"
                      >
                        {(Object.keys(ACCOUNT_LABELS) as CashAccountId[]).map(
                          (a) => (
                            <option key={a} value={a}>
                              {isEn
                                ? ACCOUNT_LABELS[a].en
                                : ACCOUNT_LABELS[a].bn}
                            </option>
                          )
                        )}
                      </select>
                      <input
                        type="date"
                        value={it.date}
                        onChange={(e) => patch(it.key, { date: e.target.value })}
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 min-h-[44px]"
                      />
                    </div>
                    <input
                      value={it.note}
                      onChange={(e) => patch(it.key, { note: e.target.value })}
                      placeholder={isEn ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2.5 min-h-[40px] outline-none"
                    />
                  </div>
                )}

                {/* STORE CREDIT FIELDS */}
                {it.intent === 'store_credit' && (
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <input
                          value={it.personName}
                          onChange={(e) =>
                            handlePersonNameChange(it.key, e.target.value)
                          }
                          list={`smart-stores-${it.key}`}
                          placeholder={isEn ? 'Store name' : 'দোকানের নাম'}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2.5 min-h-[44px] font-semibold outline-none"
                        />
                        <datalist id={`smart-stores-${it.key}`}>
                          {friends.map((f) => (
                            <option key={f.id} value={f.name} />
                          ))}
                        </datalist>
                        {it.isNewPerson && it.personName.trim() && (
                          <span className="inline-block text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            {isEn ? 'New store / person' : 'নতুন দোকান / ব্যক্তি'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center border border-slate-200 dark:border-slate-600 rounded-lg px-2 min-h-[44px] w-24 shrink-0 self-start">
                        <span className="text-[#E8590C] font-bold mr-1">৳</span>
                        <input
                          inputMode="decimal"
                          value={it.amount > 0 ? String(it.amount) : ''}
                          placeholder="0"
                          onChange={(e) => {
                            const n = Number(
                              e.target.value.replace(/[^\d.]/g, '')
                            );
                            patch(it.key, {
                              amount: Number.isFinite(n) ? n : 0,
                            });
                          }}
                          className="w-full bg-transparent outline-none text-right font-bold tabular-nums"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={it.parentId}
                        onChange={(e) =>
                          patch(it.key, {
                            parentId: e.target.value,
                            subId: 'general',
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 min-h-[44px]"
                      >
                        {parentOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={it.subId}
                        onChange={(e) =>
                          patch(it.key, { subId: e.target.value })
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 min-h-[44px]"
                      >
                        {subs.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        value={it.date}
                        onChange={(e) => patch(it.key, { date: e.target.value })}
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 min-h-[44px]"
                      />
                      <input
                        value={it.note}
                        onChange={(e) => patch(it.key, { note: e.target.value })}
                        placeholder={isEn ? 'Item / note' : 'পণ্য / নোট'}
                        className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 min-h-[44px] outline-none"
                      />
                    </div>
                  </div>
                )}

                {it.isNewCategory && it.intent === 'expense' && (
                  <p className="text-[11px] font-bold text-emerald-600">
                    {isEn
                      ? 'New category will be created'
                      : 'নতুন ক্যাটাগরি তৈরি হবে'}
                  </p>
                )}

                {it.error && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                    {it.error}
                  </p>
                )}
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {intentCounts.map(({ intent, count }) => (
                  <span key={intent}>
                    {formatDigits(count, lang)}{' '}
                    {isEn ? INTENT_META[intent].en : INTENT_META[intent].bn}
                  </span>
                ))}
              </div>
              {moneyTotal > 0 && (
                <p className="text-sm font-black text-slate-700 dark:text-slate-200 tabular-nums">
                  {formatTaka(moneyTotal, { lang })}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleSaveAll()}
              disabled={saving || items.length === 0}
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-[#E2136E] text-white text-sm font-bold disabled:opacity-50 shrink-0"
            >
              {saving ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Check size={16} />
              )}
              <span>
                {isEn
                  ? `Save (${items.length})`
                  : `সেভ করুন (${formatDigits(items.length, lang)})`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
