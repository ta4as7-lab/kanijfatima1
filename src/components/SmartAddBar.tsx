import React, { useMemo, useState } from 'react';
import { Check, KeyRound, Loader2, Send, Sparkles, X } from 'lucide-react';
import {
  CashAccountId,
  CategoryGroupId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  ExpenseEntry,
  ExpensePaymentSource,
  Language,
} from '../types';
import { PARENT_CATEGORIES, getSubCategoriesForParent, getTwoLevelCategoryDisplay } from '../utils/categories';
import { formatDigits, formatTaka } from '../utils/bengali';
import {
  SmartAddItem,
  getGeminiKey,
  learnMapping,
  setGeminiKey,
  smartParse,
} from '../utils/smartAdd';

interface SmartAddBarProps {
  lang: Language;
  defaultAccount: CashAccountId;
  expenses: ExpenseEntry[];
  customCategories: CustomCategory[];
  customParentCategories: CustomParentCategory[];
  categoryOverrides: Record<string, CategoryOverride>;
  onCreateCustomCategory: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  onSave: (
    entry: Omit<ExpenseEntry, 'id' | 'createdAt' | 'account'> & { account: ExpensePaymentSource }
  ) => void | Promise<void>;
  onNotify: (msg: string) => void;
}

const ACCOUNT_LABELS: Record<CashAccountId, { en: string; bn: string }> = {
  bkash: { en: 'bKash', bn: 'বিকাশ' },
  bank: { en: 'Bank', bn: 'ব্যাংক' },
  cash: { en: 'Hand Cash', bn: 'হ্যান্ড ক্যাশ' },
};

const BUILTIN_PARENT_IDS = new Set(PARENT_CATEGORIES.map((p) => p.id));

export const SmartAddBar: React.FC<SmartAddBarProps> = ({
  lang,
  defaultAccount,
  expenses,
  customCategories,
  customParentCategories,
  categoryOverrides,
  onCreateCustomCategory,
  onSave,
  onNotify,
}) => {
  const isEn = lang === 'en';
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<SmartAddItem[] | null>(null);
  const [usedAi, setUsedAi] = useState(false);
  const [aiError, setAiError] = useState(false);
  const [aiErrorMessage, setAiErrorMessage] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [keyInput, setKeyInput] = useState(getGeminiKey());
  const [hasKey, setHasKey] = useState(Boolean(getGeminiKey().trim()));

  const parentOptions = useMemo(
    () => [
      ...PARENT_CATEGORIES.filter((p) => !p.isSystem && p.id !== 'savings').map((p) => ({
        id: p.id,
        label: `${p.emoji} ${isEn ? p.nameEn : p.nameBn}`,
      })),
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
      .map((s) => ({ id: s.id, label: isEn ? s.nameEn || s.nameBn : s.nameBn || s.nameEn }));

  const handleParse = async () => {
    const t = text.trim();
    if (!t || loading) return;
    setLoading(true);
    setAiError(false);
    setAiErrorMessage('');
    try {
      const res = await smartParse(t, {
        customCategories,
        customParents: customParentCategories,
        expenses,
        defaultAccount,
      });
      if (!res.items.length) {
        onNotify(
          isEn
            ? 'No amount found. Example: coffee 10'
            : 'টাকার পরিমাণ পাওয়া যায়নি। উদাহরণ: চা ১০'
        );
      } else {
        setItems(res.items);
        setUsedAi(res.usedAi);
        setAiError(Boolean(res.aiError));
        setAiErrorMessage(res.aiErrorMessage || '');
      }
    } finally {
      setLoading(false);
    }
  };

  const patch = (key: string, p: Partial<SmartAddItem>) =>
    setItems((prev) => (prev ? prev.map((i) => (i.key === key ? { ...i, ...p } : i)) : prev));

  const handleSaveAll = async () => {
    if (!items || saving) return;
    setSaving(true);
    try {
      const createdCache = new Map<string, string>();
      for (const it of items) {
        let subId = it.subId;
        if (it.isNew) {
          const nameBn = it.newNameBn.trim() || it.newNameEn.trim();
          const nameEn = it.newNameEn.trim() || nameBn;
          const cacheKey = `${it.parentId}::${nameEn.toLowerCase()}`;
          const cached = createdCache.get(cacheKey);
          if (cached) {
            subId = cached;
          } else {
            subId = onCreateCustomCategory({
              nameBn,
              nameEn,
              groupId: (BUILTIN_PARENT_IDS.has(it.parentId) ? it.parentId : 'others') as CategoryGroupId,
              parentId: it.parentId,
              emoji: it.newEmoji || undefined,
            });
            createdCache.set(cacheKey, subId);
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
        if (it.note.trim()) learnMapping(it.note, it.parentId, subId || 'general');
      }
      onNotify(
        isEn
          ? `${items.length} expense(s) saved`
          : `${formatDigits(String(items.length), 'bn')} টি খরচ সেভ হয়েছে`
      );
      setItems(null);
      setText('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : isEn ? 'Could not save' : 'সেভ করা যায়নি');
    } finally {
      setSaving(false);
    }
  };

  const total = items ? items.reduce((s, i) => s + i.amount, 0) : 0;

  return (
    <div className="mb-3">
      <div className="flex items-center gap-2 rounded-2xl border border-[#E2136E]/25 bg-white dark:bg-slate-800 px-3 py-1.5 shadow-sm">
        <Sparkles size={18} className="text-[#E2136E] shrink-0" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleParse();
          }}
          placeholder={isEn ? 'coffee 10, auto 30 bkash…' : 'চা ১০, অটো ৩০ বিকাশ…'}
          className="flex-1 min-w-0 bg-transparent outline-none text-sm py-2 text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
          enterKeyHint="send"
        />
        <button
          type="button"
          onClick={() => {
            setKeyInput(getGeminiKey());
            setShowKey((v) => !v);
          }}
          aria-label="AI key"
          className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full ${
            hasKey ? 'text-emerald-600' : 'text-slate-400'
          }`}
        >
          <KeyRound size={16} />
        </button>
        <button
          type="button"
          onClick={() => void handleParse()}
          disabled={!text.trim() || loading}
          aria-label="Send"
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-[#E2136E] text-white disabled:opacity-40"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
        </button>
      </div>

      {showKey && (
        <div className="mt-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-xs space-y-2">
          <p className="text-slate-600 dark:text-slate-300">
            {isEn
              ? 'Optional: paste your free Gemini API key from aistudio.google.com. Saved only on this device.'
              : 'ঐচ্ছিক: aistudio.google.com থেকে আপনার ফ্রি Gemini API key পেস্ট করুন। এটি শুধু এই ডিভাইসে সেভ থাকবে।'}
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="AIza…"
              className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-600 bg-transparent px-3 py-2 outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setGeminiKey(keyInput);
                setHasKey(Boolean(keyInput.trim()));
                setShowKey(false);
                onNotify(isEn ? 'Saved' : 'সেভ হয়েছে');
              }}
              className="px-3 rounded-xl bg-[#E2136E] text-white font-bold"
            >
              {isEn ? 'Save' : 'সেভ'}
            </button>
          </div>
        </div>
      )}

      {items && (
        <div className="mt-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              {isEn ? 'Check & save' : 'দেখে নিয়ে সেভ করুন'}
              <span className="ml-2 font-normal text-slate-400">
                {usedAi ? 'AI' : isEn ? 'Offline' : 'অফলাইন'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setItems(null)}
              aria-label="Close"
              className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400"
            >
              <X size={16} />
            </button>
          </div>
          {aiError && (
            <div>
              <p className="text-[11px] text-amber-600">
                {isEn ? 'AI unavailable, used offline detection.' : 'AI পাওয়া যায়নি, অফলাইন ডিটেকশন ব্যবহার হয়েছে।'}
              </p>
              {aiErrorMessage && (
                <p className="text-[10px] text-slate-400 dark:text-slate-500 break-words font-mono mt-0.5">
                  {aiErrorMessage.slice(0, 120)}
                </p>
              )}
            </div>
          )}

          {items.map((it) => {
            const subs = subOptions(it.parentId);
            const display =
              it.isNew || !it.subId
                ? null
                : getTwoLevelCategoryDisplay(
                    it.parentId,
                    it.subId,
                    lang,
                    customCategories,
                    customParentCategories,
                    categoryOverrides
                  );
            return (
              <div
                key={it.key}
                className={`rounded-xl border p-2.5 space-y-2 ${
                  it.confidence < 0.6
                    ? 'border-amber-400 bg-amber-50/60 dark:bg-amber-900/10'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="text-lg">{display?.emoji || it.newEmoji || '🆕'}</span>
                  <input
                    value={it.note}
                    onChange={(e) => patch(it.key, { note: e.target.value })}
                    className="flex-1 min-w-0 bg-transparent outline-none text-sm font-semibold"
                    placeholder={isEn ? 'Note' : 'নোট'}
                  />
                  <div className="flex items-center text-sm font-black text-[#E2136E]">
                    ৳
                    <input
                      inputMode="decimal"
                      value={String(it.amount)}
                      onChange={(e) => {
                        const n = Number(e.target.value.replace(/[^\d.]/g, ''));
                        patch(it.key, { amount: Number.isFinite(n) ? n : 0 });
                      }}
                      className="w-16 bg-transparent outline-none text-right"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <select
                    value={it.parentId}
                    onChange={(e) =>
                      patch(it.key, { parentId: e.target.value, subId: 'general', isNew: false, confidence: 1 })
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-2 min-h-[36px]"
                  >
                    {parentOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  {it.isNew ? (
                    <input
                      value={isEn ? it.newNameEn : it.newNameBn}
                      onChange={(e) =>
                        patch(it.key, isEn ? { newNameEn: e.target.value } : { newNameBn: e.target.value })
                      }
                      className="rounded-lg border border-emerald-400 bg-emerald-50/50 dark:bg-emerald-900/10 px-2 py-2 min-h-[36px] outline-none"
                    />
                  ) : (
                    <select
                      value={it.subId}
                      onChange={(e) => {
                        if (e.target.value === '__new__') {
                          patch(it.key, { isNew: true, subId: '', newNameBn: it.note, newNameEn: it.note, confidence: 1 });
                        } else {
                          patch(it.key, { subId: e.target.value, confidence: 1 });
                        }
                      }}
                      className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-2 min-h-[36px]"
                    >
                      {subs.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                      <option value="__new__">{isEn ? '+ New sub-category' : '+ নতুন সাব-ক্যাটাগরি'}</option>
                    </select>
                  )}
                  <select
                    value={it.account}
                    onChange={(e) => patch(it.key, { account: e.target.value as CashAccountId })}
                    className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-2 min-h-[36px]"
                  >
                    {(Object.keys(ACCOUNT_LABELS) as CashAccountId[]).map((a) => (
                      <option key={a} value={a}>
                        {isEn ? ACCOUNT_LABELS[a].en : ACCOUNT_LABELS[a].bn}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={it.date}
                    onChange={(e) => patch(it.key, { date: e.target.value })}
                    className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-2 min-h-[36px]"
                  />
                </div>
                {it.isNew && (
                  <p className="text-[11px] font-bold text-emerald-600">
                    {isEn ? 'New category will be created' : 'নতুন ক্যাটাগরি তৈরি হবে'}
                  </p>
                )}
              </div>
            );
          })}

          <div className="flex items-center justify-between pt-1">
            <span className="text-sm font-black text-slate-700 dark:text-slate-200">
              {formatTaka(total, { lang })}
            </span>
            <button
              type="button"
              onClick={() => void handleSaveAll()}
              disabled={saving || items.some((i) => i.amount <= 0)}
              className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl bg-[#E2136E] text-white text-sm font-bold disabled:opacity-50"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              {isEn ? 'Save' : 'সেভ করুন'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
