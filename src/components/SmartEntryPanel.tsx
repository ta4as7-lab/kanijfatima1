import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, X, Trash2, AlertTriangle, CheckCircle2, History, Loader2 } from 'lucide-react';
import { CategoryPicker } from './CategoryPicker';
import {
  CashAccountId,
  CashOrReserveAccountId,
  CategoryGroupId,
  CategoryOverride,
  CustomCategory,
  CustomParentCategory,
  ExpenseEntry,
  Language,
} from '../types';
import { formatTaka, getTodayISO } from '../utils/bengali';
import {
  parseSmartEntries,
  SmartEntryContext,
  SmartEntryDraft,
  suggestCategoriesWithAi,
} from '../utils/smartEntryParser';

interface SmartEntryPanelProps {
  lang: Language;
  defaultAccount: CashOrReserveAccountId;
  balances: Record<string, number>;
  expenses: ExpenseEntry[];
  customCategories: CustomCategory[];
  customParentCategories: CustomParentCategory[];
  categoryOverrides: Record<string, CategoryOverride>;
  hiddenCategoryIds: string[];
  categoryOrder: Record<string, string[]>;
  recentCategoryIds: string[];
  lastSubByParent: Record<string, string>;
  onCreateCustomCategory?: (input: {
    nameBn: string;
    nameEn: string;
    groupId: CategoryGroupId;
    parentId?: string;
    emoji?: string;
  }) => string;
  /** Saves one plain expense through the normal save path. */
  onSaveOne: (entry: {
    amount: number;
    category: string;
    subCategory: string;
    account: CashAccountId;
    date: string;
    note: string;
  }) => void | Promise<void>;
  /** Called after every draft has been saved. */
  onSaved: (count: number) => void;
  /** Lets the sheet hide the manual form while drafts are on screen. */
  onActiveChange?: (active: boolean) => void;
}

interface DraftOverride {
  // Snapshot of the parsed values this override was made for; it is dropped when the typed text changes them.
  forNote: string;
  forAmount: number | null;
  note?: string;
  amount?: number | null;
  category?: string;
  subCategory?: string;
  account?: CashAccountId;
  date?: string;
}

const ACCOUNT_OPTIONS: { id: CashAccountId; en: string; bn: string }[] = [
  { id: 'cash', en: 'Hand Cash', bn: 'হ্যান্ড ক্যাশ' },
  { id: 'bkash', en: 'bKash', bn: 'বিকাশ' },
  { id: 'bank', en: 'Bank', bn: 'ব্যাংক' },
];

const EXAMPLES_EN = ['coffee 10', 'rickshaw 20 bkash', 'yesterday lunch 150'];
const EXAMPLES_BN = ['চা ১০', 'রিকশা ২০ বিকাশ', 'গতকাল ভাত ১৫০'];

export const SmartEntryPanel: React.FC<SmartEntryPanelProps> = ({
  lang,
  defaultAccount,
  balances,
  expenses,
  customCategories,
  customParentCategories,
  categoryOverrides,
  hiddenCategoryIds,
  categoryOrder,
  recentCategoryIds,
  lastSubByParent,
  onCreateCustomCategory,
  onSaveOne,
  onSaved,
  onActiveChange,
}) => {
  const isEn = lang === 'en';
  const [text, setText] = useState('');
  const [overrides, setOverrides] = useState<Record<number, DraftOverride>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const cashDefault: CashAccountId = defaultAccount === 'reserve' ? 'cash' : defaultAccount;

  const smartCtx: SmartEntryContext = useMemo(
    () => ({
      today: getTodayISO(),
      defaultAccount: cashDefault,
      expenses,
      customCategories,
      customParentCategories,
      categoryOverrides,
      hiddenCategoryIds,
    }),
    [cashDefault, expenses, customCategories, customParentCategories, categoryOverrides, hiddenCategoryIds]
  );

  const parsed = useMemo(() => parseSmartEntries(text, smartCtx), [text, smartCtx]);

  // Step (d): AI suggestions keyed by `${id}::${normalizedNote}` — used ONLY when (a)/(b)/(c) found nothing.
  const [aiSuggestions, setAiSuggestions] = useState<
    Record<string, { category: string; subCategory: string }>
  >({});
  const [aiCheckingKeys, setAiCheckingKeys] = useState<Record<string, true>>({});
  const aiSeqRef = useRef(0);

  const uncertainKey = useMemo(
    () =>
      parsed
        .filter((d) => d.needsCategory && d.note.trim().length >= 2)
        .map((d) => `${d.id}::${d.note.trim().toLowerCase()}`)
        .join('|'),
    [parsed]
  );

  useEffect(() => {
    const targets = parsed.filter(
      (d) =>
        d.needsCategory &&
        d.note.trim().length >= 2 &&
        !aiSuggestions[`${d.id}::${d.note.trim().toLowerCase()}`]
    );
    if (targets.length === 0) {
      setAiCheckingKeys({});
      return;
    }

    const seq = ++aiSeqRef.current;
    const timer = window.setTimeout(async () => {
      const pendingMap: Record<string, true> = {};
      targets.forEach((d) => {
        pendingMap[`${d.id}::${d.note.trim().toLowerCase()}`] = true;
      });
      setAiCheckingKeys(pendingMap);
      try {
        const result = await suggestCategoriesWithAi(targets, smartCtx);
        if (seq !== aiSeqRef.current) return;
        if (Object.keys(result).length > 0) {
          setAiSuggestions((prev) => {
            const next = { ...prev };
            for (const d of targets) {
              const hit = result[d.id];
              if (hit) next[`${d.id}::${d.note.trim().toLowerCase()}`] = hit;
            }
            return next;
          });
        }
      } catch {
        // Keep offline "Not sure — choose a category" fallback silently
      } finally {
        if (seq === aiSeqRef.current) {
          setAiCheckingKeys({});
        }
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uncertainKey, smartCtx]);

  // Merge user edits and (only when (a)/(b)/(c) found nothing) AI suggestions on top of parsed drafts.
  const drafts: (SmartEntryDraft & { edited: boolean; aiPending: boolean })[] = useMemo(
    () =>
      parsed.map((p, i) => {
        const aiKey = `${p.id}::${p.note.trim().toLowerCase()}`;
        const aiHit = p.needsCategory ? aiSuggestions[aiKey] : undefined;
        const base: SmartEntryDraft = aiHit
          ? {
              ...p,
              category: aiHit.category,
              subCategory: aiHit.subCategory,
              source: 'ai',
              needsCategory: false,
            }
          : p;
        const aiPending = Boolean(p.needsCategory && !aiHit && aiCheckingKeys[aiKey]);

        const o = overrides[i];
        if (!o || o.forNote !== p.note || o.forAmount !== p.amount) {
          return { ...base, edited: false, aiPending };
        }
        const categoryChanged = o.category !== undefined;
        return {
          ...base,
          note: o.note ?? base.note,
          amount: o.amount !== undefined ? o.amount : base.amount,
          category: o.category ?? base.category,
          subCategory: o.subCategory ?? base.subCategory,
          account: o.account ?? base.account,
          date: o.date ?? base.date,
          needsCategory: categoryChanged ? false : base.needsCategory,
          source: categoryChanged ? 'none' : base.source,
          edited: true,
          aiPending: categoryChanged ? false : aiPending,
        };
      }),
    [parsed, overrides, aiSuggestions, aiCheckingKeys]
  );

  const active = text.trim().length > 0;
  useEffect(() => {
    onActiveChange?.(active && drafts.length > 0);
  }, [active, drafts.length, onActiveChange]);
  useEffect(() => () => onActiveChange?.(false), [onActiveChange]);

  const [removed, setRemoved] = useState<Record<string, true>>({});
  useEffect(() => {
    setRemoved({});
    setError('');
  }, [text]);

  const visible = drafts.filter((d) => !removed[d.id]);
  const total = visible.reduce((sum, d) => sum + (d.amount || 0), 0);
  const blocking = visible.filter((d) => d.amount === null || d.amount <= 0 || d.needsCategory);
  const canSave = visible.length > 0 && blocking.length === 0 && !saving;

  const patch = (index: number, change: Partial<DraftOverride>) => {
    const base = parsed[index];
    if (!base) return;
    setOverrides((prev) => {
      const cur = prev[index];
      const keep = cur && cur.forNote === base.note && cur.forAmount === base.amount ? cur : undefined;
      return {
        ...prev,
        [index]: { ...(keep || { forNote: base.note, forAmount: base.amount }), ...change },
      };
    });
  };

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setError('');
    try {
      for (const d of visible) {
        await Promise.resolve(
          onSaveOne({
            amount: Math.round((d.amount as number) * 100) / 100,
            category: d.category,
            subCategory: d.subCategory,
            account: d.account,
            date: d.date,
            note: d.note.trim(),
          })
        );
      }
      onSaved(visible.length);
    } catch {
      setError(isEn ? 'Could not save. Please try again.' : 'সেভ করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setSaving(false);
    }
  };

  const examples = isEn ? EXAMPLES_EN : EXAMPLES_BN;

  return (
    <div className="rounded-[18px] border border-[#E2136E]/25 bg-white dark:bg-[#1C1923] p-3 mb-3 space-y-2.5">
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
        <span className="text-sm font-extrabold text-[#1F2430] dark:text-[#F1EEF5]">
          {isEn ? 'Smart entry' : 'স্মার্ট এন্ট্রি'}
        </span>
      </div>

      <div className="relative">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          placeholder={
            isEn ? 'e.g. coffee 10, rickshaw 20 bkash' : 'যেমন: চা ১০, রিকশা ২০ বিকাশ'
          }
          aria-label={isEn ? 'Smart entry' : 'স্মার্ট এন্ট্রি'}
          className="w-full min-h-[46px] rounded-[14px] border border-[#E2E5EC] dark:border-[#2A2536] bg-[#F7F8FB] dark:bg-[#14111A] px-3 pr-10 text-sm text-[#1F2430] dark:text-[#F1EEF5] placeholder:text-[#9AA1AF] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/40"
        />
        {text && (
          <button
            type="button"
            onClick={() => setText('')}
            aria-label={isEn ? 'Clear' : 'মুছুন'}
            className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[#7A8190]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {!active && (
        <div className="flex flex-wrap gap-1.5">
          {examples.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setText(ex)}
              className="min-h-[32px] px-2.5 rounded-full bg-[#FDE7F1] dark:bg-[#E2136E]/15 text-[11px] font-semibold text-[#E2136E] dark:text-[#FF4D94]"
            >
              {ex}
            </button>
          ))}
        </div>
      )}

      {active && visible.length === 0 && (
        <p className="text-xs text-[#7A8190]">
          {isEn
            ? 'Type an item and amount, like "coffee 10".'
            : 'জিনিস আর টাকা লিখুন, যেমন "চা ১০"।'}
        </p>
      )}

      {active &&
        drafts.map((d, index) => {
          if (removed[d.id]) return null;
          const lowBalance = d.amount !== null && d.amount > (balances[d.account] ?? 0);
          const missingAmount = d.amount === null || d.amount <= 0;
          return (
            <div
              key={d.id}
              className={`rounded-[14px] border p-2.5 space-y-2 ${
                d.needsCategory || missingAmount
                  ? 'border-amber-300 dark:border-amber-500/50 bg-amber-50/60 dark:bg-amber-500/10'
                  : 'border-[#E2E5EC] dark:border-[#2A2536] bg-[#F7F8FB] dark:bg-[#14111A]'
              }`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={d.note}
                  onChange={(e) => patch(index, { note: e.target.value })}
                  placeholder={isEn ? 'What was it for?' : 'কীসের খরচ?'}
                  className="flex-1 min-w-0 min-h-[40px] rounded-[10px] border border-[#E2E5EC] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] px-2.5 text-sm text-[#1F2430] dark:text-[#F1EEF5]"
                />
                <div className="relative w-[96px] shrink-0">
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-sm font-bold text-[#E2136E] dark:text-[#FF4D94]">৳</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={d.amount === null ? '' : d.amount}
                    onChange={(e) =>
                      patch(index, {
                        amount: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    aria-label={isEn ? 'Amount' : 'পরিমাণ'}
                    className="w-full min-h-[40px] rounded-[10px] border border-[#E2E5EC] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] pl-6 pr-2 text-sm font-bold text-right text-[#1F2430] dark:text-[#F1EEF5]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setRemoved((prev) => ({ ...prev, [d.id]: true }))}
                  aria-label={isEn ? 'Remove' : 'বাদ দিন'}
                  className="min-h-[40px] min-w-[36px] flex items-center justify-center text-[#9AA1AF] hover:text-red-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <CategoryPicker
                value={d.category}
                subCategoryValue={d.subCategory}
                onChange={(c) => patch(index, { category: c })}
                onChangePair={(c, s) => patch(index, { category: c, subCategory: s })}
                customCategories={customCategories}
                customParentCategories={customParentCategories}
                categoryOverrides={categoryOverrides}
                hiddenCategoryIds={hiddenCategoryIds}
                categoryOrder={categoryOrder}
                recentCategoryIds={recentCategoryIds}
                lastSubByParent={lastSubByParent}
                onCreateCustomCategory={onCreateCustomCategory}
                lang={lang}
              />

              <div className="flex items-center gap-2">
                <select
                  value={d.account}
                  onChange={(e) => patch(index, { account: e.target.value as CashAccountId })}
                  aria-label={isEn ? 'Account' : 'অ্যাকাউন্ট'}
                  className="flex-1 min-w-0 min-h-[38px] rounded-[10px] border border-[#E2E5EC] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] px-2 text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
                >
                  {ACCOUNT_OPTIONS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {isEn ? a.en : a.bn}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={d.date}
                  max={getTodayISO()}
                  onChange={(e) => e.target.value && patch(index, { date: e.target.value })}
                  aria-label={isEn ? 'Date' : 'তারিখ'}
                  className="flex-1 min-w-0 min-h-[38px] rounded-[10px] border border-[#E2E5EC] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] px-2 text-xs font-semibold text-[#1F2430] dark:text-[#F1EEF5]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
                {d.needsCategory ? (
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                    {d.aiPending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    )}
                    {isEn ? 'Not sure — choose a category' : 'বুঝতে পারিনি — ক্যাটাগরি বেছে নিন'}
                  </span>
                ) : d.source === 'history' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                    <History className="w-3.5 h-3.5" />
                    {isEn ? 'From your earlier entries' : 'আপনার আগের এন্ট্রি থেকে'}
                  </span>
                ) : d.source === 'alias' || d.source === 'keyword' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isEn ? 'Matched automatically' : 'নিজে থেকে মিলেছে'}
                  </span>
                ) : d.source === 'ai' ? (
                  <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                    <Sparkles className="w-3.5 h-3.5" />
                    {isEn ? 'AI suggestion' : 'AI সাজেশন'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#7A8190]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isEn ? 'Category chosen by you' : 'আপনার বেছে নেওয়া ক্যাটাগরি'}
                  </span>
                )}
                {missingAmount && (
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {isEn ? 'Enter the amount' : 'টাকার পরিমাণ দিন'}
                  </span>
                )}
                {lowBalance && !missingAmount && (
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {isEn ? 'More than this account has' : 'এই অ্যাকাউন্টে এত টাকা নেই'}
                  </span>
                )}
              </div>
            </div>
          );
        })}

      {active && visible.length > 0 && (
        <div className="space-y-2 pt-1">
          {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="w-full wallet-btn-primary min-h-[48px] text-sm font-bold disabled:opacity-50"
          >
            {saving
              ? isEn
                ? 'Saving…'
                : 'সেভ হচ্ছে…'
              : isEn
                ? `Save ${visible.length} ${visible.length === 1 ? 'expense' : 'expenses'} · ${formatTaka(total, { lang })}`
                : `${visible.length}টি খরচ সেভ করুন · ${formatTaka(total, { lang })}`}
          </button>
          {blocking.length > 0 && (
            <p className="text-[11px] text-[#7A8190] text-center">
              {isEn
                ? `${blocking.length} item${blocking.length === 1 ? '' : 's'} need a category or amount before saving`
                : `${blocking.length}টির ক্যাটাগরি বা টাকা দেওয়া বাকি`}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
