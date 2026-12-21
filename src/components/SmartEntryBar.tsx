import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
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
import { PARENT_CATEGORIES, getParentCategoryDef } from '../utils/categories';
import { formatDigits, formatTaka, toEnglishDigits } from '../utils/bengali';
import { learnMapping } from '../utils/smartAdd';
import {
  SmartEngineContext,
  SmartItem,
  isSmartItemUnknown,
  parseSmartItemsOffline,
  resolveUnknownItemsWithAi,
} from '../utils/smartEngine';
import {
  classifyAiError,
  getUserGeminiKey,
  hasAnyAiKey,
} from '../utils/aiClient';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { CategoryPicker } from './CategoryPicker';

interface SmartEntrySaveOptions {
  storeId?: string;
  storeName?: string;
  dueDate?: string;
}

interface SmartEntryBarProps {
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
    entry: Omit<ExpenseEntry, 'id' | 'createdAt' | 'account'> & {
      account: ExpensePaymentSource;
    },
    editId?: string,
    options?: SmartEntrySaveOptions
  ) => void | Promise<void>;
  onNotify: (msg: string) => void;
}

const BUILTIN_PARENT_IDS = new Set(PARENT_CATEGORIES.map((p) => p.id));

const ACCOUNT_OPTIONS: Array<{ id: CashAccountId; en: string; bn: string }> = [
  { id: 'cash', en: 'Hand Cash', bn: 'হ্যান্ড ক্যাশ' },
  { id: 'bkash', en: 'bKash', bn: 'বিকাশ' },
  { id: 'bank', en: 'Bank', bn: 'ব্যাংক' },
];

const shortAiReason = (raw: string): string => {
  const cleaned = raw.replace(/^gemini:\s*/i, '').trim();
  const primary = cleaned.split(' · ')[0]?.trim() || cleaned;
  if (/VITE_API_BASE|Server returned HTML|Server endpoint not configured/i.test(primary)) {
    return 'AI service is unavailable in this app';
  }
  return (primary || 'AI request failed').slice(0, 100);
};

export const SmartEntryBar: React.FC<SmartEntryBarProps> = ({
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
  const isOnline = useOnlineStatus();

  const [text, setText] = useState('');
  const [items, setItems] = useState<SmartItem[] | null>(null);
  const [pendingAiKeys, setPendingAiKeys] = useState<Set<string>>(() => new Set());
  const [aiSkippedReason, setAiSkippedReason] = useState<'no-key' | 'error' | 'offline' | null>(null);
  const [rowAiErrors, setRowAiErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  const seqRef = useRef(0);
  const savingRef = useRef(false);
  const editedKeysRef = useRef<Set<string>>(new Set());
  const removedKeysRef = useRef<Set<string>>(new Set());

  const missingAmountCount = useMemo(() => {
    if (!items) return 0;
    return items.filter((it) => !Number.isFinite(it.amount) || it.amount <= 0).length;
  }, [items]);

  const totalAmount = useMemo(() => {
    if (!items) return 0;
    return items.reduce(
      (sum, it) => sum + (Number.isFinite(it.amount) && it.amount > 0 ? it.amount : 0),
      0
    );
  }, [items]);

  const buildCtx = (): SmartEngineContext => ({
    customCategories,
    customParents: customParentCategories,
    expenses,
    defaultAccount,
    categoryOverrides,
  });

  const handleSubmit = async () => {
    const raw = text.trim();
    if (!raw) return;

    const seq = ++seqRef.current;
    editedKeysRef.current = new Set();
    removedKeysRef.current = new Set();
    setAiSkippedReason(null);
    setRowAiErrors({});
    setPendingAiKeys(new Set());
    setRowErrors({});

    const ctx = buildCtx();

    // Step A: Instant offline parsing
    const offline = parseSmartItemsOffline(raw, ctx);
    if (offline.length === 0) {
      setItems(null);
      onNotify(
        isEn
          ? 'Nothing detected. Example: rice 600, rickshaw 40'
          : 'কিছু শনাক্ত হয়নি। উদাহরণ: চাল ৬০০, রিকশা ৪০'
      );
      return;
    }

    setItems(offline);

    // Step B: Identify unknown items only (known items never trigger network calls)
    const unknown = offline.filter(isSmartItemUnknown);
    if (unknown.length === 0) {
      return;
    }

    // If offline, skip Step C silently (no error, no key hint, no spinner)
    if (!isOnline) {
      setAiSkippedReason('offline');
      return;
    }

    if (!hasAnyAiKey()) {
      setAiSkippedReason('no-key');
      return;
    }

    const unknownKeySet = new Set(unknown.map((u) => u.key));
    setPendingAiKeys(unknownKeySet);

    // Step C: One batched online server AI check for unknown items only
    try {
      const res = await resolveUnknownItemsWithAi(offline, ctx, { isOnline });
      if (seq !== seqRef.current) return;

      if (res.aiSkippedReason === 'offline') {
        setAiSkippedReason('offline');
        return;
      }

      if (res.aiSkippedReason === 'no-key') {
        setAiSkippedReason('no-key');
        return;
      }

      if (res.aiSkippedReason === 'error') {
        const reason = shortAiReason(
          res.aiError || classifyAiError(new Error('AI request failed'))
        );
        setAiSkippedReason('error');
        setRowAiErrors(() => {
          const next: Record<string, string> = {};
          unknownKeySet.forEach((k) => {
            if (!editedKeysRef.current.has(k) && !removedKeysRef.current.has(k)) {
              next[k] = reason;
            }
          });
          return next;
        });
        return;
      }

      if (res.usedAi) {
        setAiSkippedReason(null);
        const byKey = new Map(res.items.map((it) => [it.key, it]));
        setItems((prev) => {
          if (!prev) return prev;
          return prev.map((cur) => {
            if (
              !unknownKeySet.has(cur.key) ||
              editedKeysRef.current.has(cur.key) ||
              removedKeysRef.current.has(cur.key)
            ) {
              return cur;
            }
            const updated = byKey.get(cur.key);
            if (!updated || updated.source !== 'ai') return cur;
            // Never allow AI to override amount, date, or account
            return {
              ...updated,
              amount: cur.amount,
              date: cur.date,
              account: cur.account,
              missingAmount: cur.missingAmount,
            };
          });
        });
      }
    } catch (err: unknown) {
      if (seq !== seqRef.current) return;
      const classified = classifyAiError(err);
      if (
        !getUserGeminiKey() &&
        /VITE_API_BASE|Server returned HTML|Server endpoint not configured|Server route not available|Server endpoint not reachable/i.test(
          classified
        )
      ) {
        setAiSkippedReason('no-key');
        return;
      }
      const reason = shortAiReason(classified);
      setAiSkippedReason('error');
      setRowAiErrors(() => {
        const next: Record<string, string> = {};
        unknownKeySet.forEach((k) => {
          if (!editedKeysRef.current.has(k) && !removedKeysRef.current.has(k)) {
            next[k] = reason;
          }
        });
        return next;
      });
    } finally {
      if (seq === seqRef.current) {
        setPendingAiKeys(new Set());
      }
    }
  };

  const handleRetryRow = async (key: string) => {
    const target = items?.find((it) => it.key === key);
    if (!target || pendingAiKeys.has(key)) return;

    const batchSeq = seqRef.current;
    if (!isOnline) {
      setAiSkippedReason('offline');
      setRowAiErrors((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }

    if (!hasAnyAiKey()) {
      setAiSkippedReason('no-key');
      setRowAiErrors((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }

    setRowAiErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setPendingAiKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });

    try {
      const ctx = buildCtx();
      const res = await resolveUnknownItemsWithAi([target], ctx, { isOnline });
      if (batchSeq !== seqRef.current || removedKeysRef.current.has(key)) return;

      if (res.aiSkippedReason === 'offline') {
        setAiSkippedReason('offline');
        return;
      }

      if (res.aiSkippedReason === 'no-key') {
        setAiSkippedReason('no-key');
        return;
      }

      if (res.aiSkippedReason === 'error') {
        const reason = shortAiReason(
          res.aiError || classifyAiError(new Error('AI request failed'))
        );
        setAiSkippedReason('error');
        setRowAiErrors((prev) => ({ ...prev, [key]: reason }));
        return;
      }

      if (res.usedAi) {
        const updated = res.items.find((it) => it.key === key);
        if (updated && updated.source === 'ai') {
          setItems((prev) =>
            prev
              ? prev.map((cur) =>
                  cur.key === key && !removedKeysRef.current.has(key)
                    ? {
                        ...updated,
                        amount: cur.amount,
                        date: cur.date,
                        account: cur.account,
                        missingAmount: cur.missingAmount,
                      }
                    : cur
                )
              : prev
          );
          setRowAiErrors((prev) => {
            if (!prev[key]) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
          });
        }
      }
    } catch (err: unknown) {
      if (batchSeq !== seqRef.current || removedKeysRef.current.has(key)) return;
      const classified = classifyAiError(err);
      if (
        !getUserGeminiKey() &&
        /VITE_API_BASE|Server returned HTML|Server endpoint not configured|Server route not available|Server endpoint not reachable/i.test(
          classified
        )
      ) {
        setAiSkippedReason('no-key');
        return;
      }
      const reason = shortAiReason(classified);
      setAiSkippedReason('error');
      setRowAiErrors((prev) => ({ ...prev, [key]: reason }));
    } finally {
      if (batchSeq === seqRef.current) {
        setPendingAiKeys((prev) => {
          if (!prev.has(key)) return prev;
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    }
  };

  const patchItem = (key: string, patch: Partial<SmartItem>) => {
    editedKeysRef.current.add(key);
    setItems((prev) =>
      prev ? prev.map((it) => (it.key === key ? { ...it, ...patch } : it)) : prev
    );
    if (patch.parentId !== undefined || patch.subId !== undefined) {
      setRowAiErrors((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (patch.amount !== undefined && Number.isFinite(patch.amount) && patch.amount > 0) {
      setRowErrors((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const removeItem = (key: string) => {
    removedKeysRef.current.add(key);
    setPendingAiKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    setRowAiErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setItems((prev) => {
      if (!prev) return null;
      const next = prev.filter((it) => it.key !== key);
      return next.length > 0 ? next : null;
    });
  };

  const handleCancel = () => {
    seqRef.current += 1;
    setItems(null);
    setPendingAiKeys(new Set());
    setAiSkippedReason(null);
    setRowAiErrors({});
    setRowErrors({});
  };

  const handleSaveAll = async () => {
    if (!items || items.length === 0 || savingRef.current) return;

    // Block save if any row is missing a valid positive amount
    const errors: Record<string, string> = {};
    for (const it of items) {
      if (!Number.isFinite(it.amount) || it.amount <= 0) {
        errors[it.key] = isEn ? 'Enter amount' : 'টাকার পরিমাণ লিখুন';
      }
    }
    if (Object.keys(errors).length > 0) {
      setRowErrors(errors);
      onNotify(
        isEn
          ? 'Please enter an amount for highlighted items'
          : 'চিহ্নিত আইটেমের টাকার পরিমাণ লিখুন'
      );
      return;
    }

    savingRef.current = true;
    setSaving(true);
    const createdCatCache = new Map<string, string>();
    let savedCount = 0;

    try {
      for (const it of items) {
        let subId = it.subId || 'general';
        if (it.isNew) {
          const nameBn = it.newNameBn.trim() || it.newNameEn.trim();
          const nameEn = it.newNameEn.trim() || nameBn;
          if (nameBn || nameEn) {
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
        }

        const finalNote = it.note.trim();
        await Promise.resolve(
          onSave({
            amount: Math.round(it.amount * 100) / 100,
            category: it.parentId,
            subCategory: subId || 'general',
            account: it.account,
            date: it.date,
            note: finalNote,
          })
        );

        // Step D: Learn mapping so future entries resolve offline
        if (finalNote) {
          learnMapping(finalNote, it.parentId, subId || 'general');
        }
        if (it.originalText && it.originalText.trim() !== finalNote) {
          const cleanOrig = toEnglishDigits(it.originalText)
            .replace(/\b\d+(?:\.\d+)?\s*(?:ta|ti|pc|pcs|kg|g|gm|l|ltr|ml|dozen|hali|টা|টি|কেজি|গ্রাম|লিটার|পিস|ডজন|হালি)\b/giu, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (cleanOrig) {
            learnMapping(cleanOrig, it.parentId, subId || 'general');
          }
        }

        savedCount += 1;
      }

      setText('');
      setItems(null);
      setPendingAiKeys(new Set());
      setAiSkippedReason(null);
      setRowAiErrors({});
      setRowErrors({});
      onNotify(
        isEn
          ? `Added ${savedCount} expense${savedCount > 1 ? 's' : ''}`
          : `${formatDigits(savedCount, lang)}টি খরচ যোগ হয়েছে`
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="mb-3 space-y-2">
      {/* Compact single-line input bar */}
      <div className="flex items-center gap-1.5 rounded-[18px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] px-2.5 py-1 shadow-xs focus-within:border-[#E2136E]/60 transition-colors">
        <Sparkles className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0 ml-0.5" />
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder={
            isEn
              ? 'Type: rice 600, rickshaw 40...'
              : 'লিখুন: চাল ৬০০, রিকশা ৪০...'
          }
          className="flex-1 min-w-0 min-h-[42px] py-1.5 bg-transparent outline-none text-sm text-[#1F2430] dark:text-[#F1EEF5] placeholder:text-slate-400"
          enterKeyHint="send"
          autoComplete="off"
        />
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={!text.trim()}
          aria-label={isEn ? 'Detect entries' : 'শনাক্ত করুন'}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#E2136E] text-white disabled:opacity-40 shrink-0 active:scale-95 transition-transform"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>

      {/* Preview cards */}
      {items && items.length > 0 && (
        <div className="rounded-[18px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-3 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'Check & save' : 'দেখে নিয়ে সেভ করুন'}
              </span>
              <span className="text-[11px] text-[#7A8190] dark:text-slate-400">
                {formatDigits(items.length, lang)} {isEn ? 'item(s)' : 'টি আইটেম'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancel}
              aria-label={isEn ? 'Cancel' : 'বাতিল'}
              className="min-h-[32px] min-w-[32px] -mr-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {aiSkippedReason === 'no-key' && (
            <p className="text-[11px] font-medium text-[#7A8190] dark:text-slate-400 px-1">
              {isEn
                ? 'Add an AI key in Settings to improve detection'
                : 'আরও ভালো শনাক্তের জন্য সেটিংসে AI কী যোগ করুন'}
            </p>
          )}

          <div className="space-y-2">
            {items.map((it) => {
              const isAiChecking = pendingAiKeys.has(it.key);
              const rowAiErr =
                aiSkippedReason === 'error' ? rowAiErrors[it.key] : undefined;
              const hasMissingAmt = !Number.isFinite(it.amount) || it.amount <= 0;
              const rowErr = rowErrors[it.key];
              const parentDef = getParentCategoryDef(
                it.parentId,
                customParentCategories,
                categoryOverrides
              );
              const parentLabel = isEn
                ? parentDef.nameEn || parentDef.nameBn
                : parentDef.nameBn || parentDef.nameEn;

              return (
                <div
                  key={it.key}
                  className={`rounded-[16px] p-2.5 space-y-2 border transition-colors ${
                    hasMissingAmt || rowErr
                      ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-300 dark:border-amber-700/70'
                      : 'bg-[#F8F8FA] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536]'
                  }`}
                >
                  {/* Top row: note + amount + remove */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={it.note}
                      onChange={(e) => patchItem(it.key, { note: e.target.value })}
                      placeholder={isEn ? 'Item name' : 'খরচের নাম'}
                      className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5] outline-none focus:border-[#E2136E]"
                    />
                    <div className="relative w-24 shrink-0">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#7A8190]">
                        ৳
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={it.amount > 0 ? String(it.amount) : ''}
                        onChange={(e) => {
                          const parsed = Number(toEnglishDigits(e.target.value));
                          patchItem(it.key, {
                            amount: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
                            missingAmount: !Number.isFinite(parsed) || parsed <= 0,
                          });
                        }}
                        placeholder="0"
                        className={`w-full min-h-[38px] pl-6 pr-2 rounded-xl bg-white dark:bg-[#1C1923] border text-sm font-bold text-right tabular-nums text-[#1F2430] dark:text-[#F1EEF5] outline-none focus:border-[#E2136E] ${
                          hasMissingAmt || rowErr
                            ? 'border-amber-400 dark:border-amber-600'
                            : 'border-[#ECECF1] dark:border-[#2A2536]'
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(it.key)}
                      aria-label={isEn ? 'Remove item' : 'মুছুন'}
                      className="min-h-[38px] min-w-[34px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Status badges: AI spinner, AI error + retry, spelling corrected, new sub-category, missing amount */}
                  {(isAiChecking || rowAiErr || it.corrected || it.isNew || hasMissingAmt || rowErr) && (
                    <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                      {isAiChecking && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E2136E] dark:text-[#FF4D94]">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          {isEn ? 'Checking with AI…' : 'AI যাচাই করছে...'}
                        </span>
                      )}
                      {!isAiChecking && rowAiErr && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>
                              {isEn
                                ? `AI check failed: ${rowAiErr}`
                                : `AI যাচাই ব্যর্থ: ${rowAiErr}`}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleRetryRow(it.key)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#E2136E]/10 text-[#E2136E] dark:text-[#FF7AB0] hover:bg-[#E2136E]/20 transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{isEn ? 'Retry' : 'আবার চেষ্টা'}</span>
                          </button>
                        </div>
                      )}
                      {it.corrected && it.originalText && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                          {isEn ? 'Corrected' : 'ঠিক করা হয়েছে'}: {it.originalText}
                        </span>
                      )}
                      {it.isNew && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#E2136E]/10 text-[#E2136E] dark:text-[#FF7AB0]">
                          {isEn ? 'New' : 'নতুন'}
                        </span>
                      )}
                      {(hasMissingAmt || rowErr) && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          {rowErr || (isEn ? 'Amount missing' : 'টাকার পরিমাণ দিন')}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Category selector (or proposed new sub-category card) */}
                  {it.isNew ? (
                    <div className="rounded-xl bg-white dark:bg-[#1C1923] border border-[#E2136E]/30 p-2 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span>{it.newEmoji || parentDef.emoji || '📦'}</span>
                        <span className="font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
                          {parentLabel} ›{' '}
                        </span>
                        <input
                          type="text"
                          value={isEn ? it.newNameEn : it.newNameBn}
                          onChange={(e) => {
                            const val = e.target.value;
                            patchItem(
                              it.key,
                              isEn ? { newNameEn: val } : { newNameBn: val }
                            );
                          }}
                          className="flex-1 min-w-0 bg-transparent border-b border-dashed border-[#E2136E]/50 outline-none text-xs font-semibold text-[#E2136E] dark:text-[#FF7AB0]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            patchItem(it.key, {
                              isNew: false,
                              subId: 'general',
                              newNameBn: '',
                              newNameEn: '',
                              newEmoji: '',
                            })
                          }
                          className="text-[11px] font-semibold text-[#7A8190] hover:text-[#1F2430] dark:hover:text-white shrink-0"
                        >
                          {isEn ? 'Pick existing' : 'পরিবর্তন'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <CategoryPicker
                      value={it.parentId}
                      subCategoryValue={it.subId || 'general'}
                      onChange={(catId) =>
                        patchItem(it.key, {
                          parentId: catId,
                          subId: 'general',
                          isNew: false,
                        })
                      }
                      onChangePair={(catId, subId) =>
                        patchItem(it.key, {
                          parentId: catId,
                          subId,
                          isNew: false,
                        })
                      }
                      customCategories={customCategories}
                      customParentCategories={customParentCategories}
                      categoryOverrides={categoryOverrides}
                      onCreateCustomCategory={onCreateCustomCategory}
                      lang={lang}
                    />
                  )}

                  {/* Account + Date row */}
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={it.account}
                      onChange={(e) =>
                        patchItem(it.key, {
                          account: e.target.value as CashAccountId,
                        })
                      }
                      aria-label={isEn ? 'Account' : 'অ্যাকাউন্ট'}
                      className="min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-[#F1EEF5] outline-none focus:border-[#E2136E]"
                    >
                      {ACCOUNT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {isEn ? opt.en : opt.bn}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={it.date}
                      onChange={(e) =>
                        patchItem(it.key, { date: e.target.value })
                      }
                      aria-label={isEn ? 'Date' : 'তারিখ'}
                      className="min-h-[38px] px-2.5 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-medium text-[#1F2430] dark:text-[#F1EEF5] outline-none focus:border-[#E2136E]"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer: total + Cancel + Save all */}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#ECECF1] dark:border-[#2A2536]">
            <div className="min-w-0">
              {totalAmount > 0 && (
                <p className="text-sm font-black text-[#1F2430] dark:text-[#F5EFF4] tabular-nums">
                  {formatTaka(totalAmount, { lang })}
                </p>
              )}
              {missingAmountCount > 0 && (
                <p className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                  {isEn
                    ? `${missingAmountCount} missing amount`
                    : `${formatDigits(missingAmountCount, lang)}টিতে পরিমাণ নেই`}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCancel}
                disabled={saving}
                className="min-h-[40px] px-3 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-semibold text-[#7A8190] dark:text-slate-300 disabled:opacity-50"
              >
                {isEn ? 'Cancel' : 'বাতিল'}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAll()}
                disabled={saving || missingAmountCount > 0}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#E2136E] text-white text-xs font-bold disabled:opacity-50 active:scale-[0.98] transition-transform"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>{isEn ? 'Save all' : 'সব যোগ করুন'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
