import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronRight,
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
import { ResolvedBazarCatalog } from '../utils/bazarCatalog';
import { formatDigits, formatTaka, toEnglishDigits } from '../utils/bengali';
import { getTwoLevelCategoryDisplay } from '../utils/categories';
import { getTwoLevelCategoryEmoji } from '../utils/emoji';
import {
  CategorySuggestion,
  DetectedItem,
  detectEntries,
  isDictionaryWord,
  OfflineDetectContext,
} from '../utils/offlineDetect';
import {
  learnAlias,
  learnFromExpense,
  normalizeLearnText,
} from '../utils/offlineLearn';
import { CategoryPicker } from './CategoryPicker';

export interface SmartEntrySaveOptions {
  storeId?: string;
  storeName?: string;
  dueDate?: string;
  learnWeight?: number;
}

interface SmartEntryBarProps {
  lang: Language;
  defaultAccount: CashAccountId;
  expenses: ExpenseEntry[];
  customCategories: CustomCategory[];
  customParentCategories: CustomParentCategory[];
  categoryOverrides: Record<string, CategoryOverride>;
  bazarCatalog: ResolvedBazarCatalog;
  onCreateCustomCategory?: (input: {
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

interface PreviewRow extends DetectedItem {
  initialSelected: { parentId: string; subId: string };
  initialNote: string;
  categoryChanged: boolean;
}

const ACCOUNT_OPTIONS: Array<{ id: CashAccountId; en: string; bn: string }> = [
  { id: 'cash', en: 'Hand Cash', bn: 'হ্যান্ড ক্যাশ' },
  { id: 'bkash', en: 'bKash', bn: 'বিকাশ' },
  { id: 'bank', en: 'Bank', bn: 'ব্যাংক' },
];

function toPreviewRow(d: DetectedItem): PreviewRow {
  return {
    ...d,
    initialSelected: { ...d.selected },
    initialNote: d.note,
    categoryChanged: false,
  };
}

export const SmartEntryBar: React.FC<SmartEntryBarProps> = ({
  lang,
  defaultAccount,
  expenses,
  customCategories,
  customParentCategories,
  categoryOverrides,
  bazarCatalog,
  onCreateCustomCategory,
  onSave,
  onNotify,
}) => {
  const isEn = lang === 'en';

  const [text, setText] = useState('');
  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const savingRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSubmittedTextRef = useRef<string>('');
  const pickerHostRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const ctx = useMemo<OfflineDetectContext>(
    () => ({
      expenses,
      customCategories,
      customParentCategories,
      categoryOverrides,
      bazarCatalog,
      lastUsedAccount: defaultAccount,
      lang,
    }),
    [
      expenses,
      customCategories,
      customParentCategories,
      categoryOverrides,
      bazarCatalog,
      defaultAccount,
      lang,
    ]
  );

  const ctxRef = useRef<OfflineDetectContext>(ctx);
  ctxRef.current = ctx;

  // Live 150ms debounced detection while typing
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      lastSubmittedTextRef.current = '';
      setRows(null);
      setRowErrors({});
      return;
    }

    // Avoid re-running if already synchronously detected via Enter/Send for exact same text
    if (lastSubmittedTextRef.current === trimmed) {
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      const detected = detectEntries(trimmed, ctxRef.current);
      if (detected.length > 0) {
        setRows(detected.map(toPreviewRow));
        setRowErrors({});
      } else {
        setRows(null);
        setRowErrors({});
      }
    }, 150);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [text]);

  const validRowCount = useMemo(() => {
    if (!rows) return 0;
    return rows.filter(
      (r) => r.amount !== null && Number.isFinite(r.amount) && r.amount > 0
    ).length;
  }, [rows]);

  const missingAmountCount = useMemo(() => {
    if (!rows) return 0;
    return rows.filter(
      (r) => r.amount === null || !Number.isFinite(r.amount) || r.amount <= 0
    ).length;
  }, [rows]);

  const totalAmount = useMemo(() => {
    if (!rows) return 0;
    return rows.reduce(
      (sum, r) =>
        sum +
        (r.amount !== null && Number.isFinite(r.amount) && r.amount > 0
          ? r.amount
          : 0),
      0
    );
  }, [rows]);

  const handleSubmitImmediate = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    lastSubmittedTextRef.current = trimmed;
    const detected = detectEntries(trimmed, ctx);
    if (detected.length === 0) {
      setRows(null);
      onNotify(
        isEn
          ? 'Nothing detected. Example: cofi 30, ruti 20'
          : 'কিছু শনাক্ত হয়নি। উদাহরণ: cofi 30, ruti 20'
      );
      return;
    }
    setRows(detected.map(toPreviewRow));
    setRowErrors({});
  };

  const patchRow = (key: string, updater: (cur: PreviewRow) => PreviewRow) => {
    setRows((prev) =>
      prev ? prev.map((r) => (r.key === key ? updater(r) : r)) : prev
    );
  };

  const selectCategoryForRow = (
    key: string,
    parentId: string,
    subId: string
  ) => {
    patchRow(key, (cur) => {
      const cleanSub = subId || 'general';
      const changed =
        parentId !== cur.initialSelected.parentId ||
        cleanSub !== cur.initialSelected.subId;

      const existsInSuggestions = cur.suggestions.some(
        (s) => s.parentId === parentId && s.subId === cleanSub
      );
      let nextSuggestions: CategorySuggestion[] = cur.suggestions;
      if (!existsInSuggestions) {
        const picked: CategorySuggestion = {
          parentId,
          subId: cleanSub,
          score: 100,
          reason: 'learned',
        };
        nextSuggestions = [picked, ...cur.suggestions.slice(0, 2)];
      }

      return {
        ...cur,
        selected: { parentId, subId: cleanSub },
        suggestions: nextSuggestions,
        categoryChanged: changed,
      };
    });
  };

  const removeRow = (key: string) => {
    setRowErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setRows((prev) => {
      if (!prev) return null;
      const next = prev.filter((r) => r.key !== key);
      return next.length > 0 ? next : null;
    });
  };

  const handleCancel = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    lastSubmittedTextRef.current = '';
    setText('');
    setRows(null);
    setRowErrors({});
  };

  const learnEditedNoteAliases = (row: PreviewRow, finalNote: string) => {
    const sourceText = row.originalText || row.initialNote;
    if (!sourceText || finalNote === row.initialNote) return;

    const oldWords = normalizeLearnText(sourceText).split(/\s+/).filter(Boolean);
    const newWords = normalizeLearnText(finalNote).split(/\s+/).filter(Boolean);

    if (oldWords.length === newWords.length) {
      for (let i = 0; i < newWords.length; i++) {
        const oldW = oldWords[i];
        const newW = newWords[i];
        if (
          oldW &&
          newW &&
          oldW !== newW &&
          oldW.length >= 3 &&
          isDictionaryWord(newW, ctx)
        ) {
          learnAlias(oldW, newW);
        }
      }
      return;
    }

    if (oldWords.length === 1 && newWords.length === 1) {
      const oldW = oldWords[0];
      const newW = newWords[0];
      if (oldW !== newW && oldW.length >= 3 && isDictionaryWord(newW, ctx)) {
        learnAlias(oldW, newW);
      }
    }
  };

  const handleSaveAll = async () => {
    if (!rows || rows.length === 0 || savingRef.current) return;

    const missingErrors: Record<string, string> = {};
    const validRows: PreviewRow[] = [];
    const blockedRows: PreviewRow[] = [];

    for (const r of rows) {
      if (r.amount === null || !Number.isFinite(r.amount) || r.amount <= 0) {
        missingErrors[r.key] = isEn ? 'Enter amount' : 'টাকার পরিমাণ লিখুন';
        blockedRows.push(r);
      } else {
        validRows.push(r);
      }
    }

    if (validRows.length === 0) {
      setRowErrors(missingErrors);
      onNotify(
        isEn
          ? 'Please enter an amount for highlighted items'
          : 'চিহ্নিত আইটেমের টাকার পরিমাণ লিখুন'
      );
      return;
    }

    savingRef.current = true;
    setSaving(true);
    let savedCount = 0;

    try {
      for (const r of validRows) {
        const amt = Math.round((r.amount as number) * 100) / 100;
        const finalNote = r.note.trim();
        const catId = r.selected.parentId || 'others';
        const subId = r.selected.subId || 'general';
        const weight = r.categoryChanged ? 3 : 1;

        await Promise.resolve(
          onSave(
            {
              amount: amt,
              category: catId,
              subCategory: subId,
              account: r.account,
              date: r.date,
              note: finalNote,
            },
            undefined,
            { learnWeight: weight }
          )
        );

        // Learn note aliases & original typed words when corrected/changed
        learnEditedNoteAliases(r, finalNote);
        if (r.categoryChanged && r.originalText && r.originalText !== finalNote) {
          learnFromExpense(r.originalText, catId, subId, 3);
        }

        savedCount += 1;
      }

      if (blockedRows.length > 0) {
        setRows(blockedRows);
        setRowErrors(missingErrors);
        onNotify(
          isEn
            ? `Saved ${savedCount}. Enter amount for remaining item(s).`
            : `${formatDigits(savedCount, lang)}টি সেভ হয়েছে; বাকিগুলোর টাকার পরিমাণ দিন`
        );
      } else {
        lastSubmittedTextRef.current = '';
        setText('');
        setRows(null);
        setRowErrors({});
        onNotify(
          isEn
            ? `Added ${savedCount} expense${savedCount > 1 ? 's' : ''}`
            : `${formatDigits(savedCount, lang)}টি খরচ যোগ হয়েছে`
        );
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="mb-3 space-y-2">
      {/* Compact single-line offline Smart Entry bar */}
      <div className="flex items-center gap-1.5 rounded-[18px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] px-2.5 py-1 shadow-xs focus-within:border-[#E2136E]/60 transition-colors">
        <Sparkles className="w-4 h-4 text-[#E2136E] dark:text-[#FF4D94] shrink-0 ml-0.5" />
        <input
          type="text"
          value={text}
          onChange={(e) => {
            lastSubmittedTextRef.current = '';
            setText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmitImmediate();
            }
          }}
          placeholder={
            isEn ? 'Type: cofi 30, ruti 20...' : 'লিখুন: cofi 30, ruti 20...'
          }
          className="flex-1 min-w-0 min-h-[42px] py-1.5 bg-transparent outline-none text-sm text-[#1F2430] dark:text-[#F1EEF5] placeholder:text-slate-400"
          enterKeyHint="send"
          autoComplete="off"
        />
        <button
          type="button"
          onClick={handleSubmitImmediate}
          disabled={!text.trim()}
          aria-label={isEn ? 'Detect entries' : 'শনাক্ত করুন'}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#E2136E] text-white disabled:opacity-40 shrink-0 active:scale-95 transition-transform"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>

      {/* Preview card */}
      {rows && rows.length > 0 && (
        <div className="rounded-[18px] bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] p-3 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-[#1F2430] dark:text-[#F5EFF4]">
                {isEn ? 'Check & save' : 'দেখে নিয়ে সেভ করুন'}
              </span>
              <span className="text-[11px] text-[#7A8190] dark:text-slate-400">
                {formatDigits(rows.length, lang)}{' '}
                {isEn ? 'item(s)' : 'টি আইটেম'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancel}
              aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
              className="min-h-[32px] min-w-[32px] -mr-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            {rows.map((row) => {
              const hasMissingAmt =
                row.amount === null ||
                !Number.isFinite(row.amount) ||
                row.amount <= 0;
              const rowErr = rowErrors[row.key];
              const selectedEmoji = getTwoLevelCategoryEmoji(
                row.selected.parentId,
                row.selected.subId || 'general',
                customCategories,
                customParentCategories,
                categoryOverrides
              );

              return (
                <div
                  key={row.key}
                  className={`rounded-[16px] p-2.5 space-y-2 border transition-colors ${
                    hasMissingAmt || rowErr
                      ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-300 dark:border-amber-700/70'
                      : 'bg-[#F8F8FA] dark:bg-[#121018] border-[#ECECF1] dark:border-[#2A2536]'
                  }`}
                >
                  {/* Top row: selected category emoji box + editable note + editable amount + remove */}
                  <div className="flex items-center gap-2">
                    <span
                      className="w-9 h-[38px] rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-center text-base shrink-0"
                      aria-hidden="true"
                    >
                      {selectedEmoji}
                    </span>
                    <input
                      type="text"
                      value={row.note}
                      onChange={(e) =>
                        patchRow(row.key, (cur) => ({
                          ...cur,
                          note: e.target.value,
                        }))
                      }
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
                        value={
                          row.amount !== null && row.amount > 0
                            ? String(row.amount)
                            : ''
                        }
                        onChange={(e) => {
                          const parsed = Number(toEnglishDigits(e.target.value));
                          const valid = Number.isFinite(parsed) && parsed > 0;
                          patchRow(row.key, (cur) => ({
                            ...cur,
                            amount: valid ? parsed : null,
                            missingAmount: !valid,
                          }));
                          if (valid) {
                            setRowErrors((prev) => {
                              if (!prev[row.key]) return prev;
                              const next = { ...prev };
                              delete next[row.key];
                              return next;
                            });
                          }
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
                      onClick={() => removeRow(row.key)}
                      aria-label={isEn ? 'Remove item' : 'মুছুন'}
                      className="min-h-[38px] min-w-[34px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Badges row: spelling corrected badge + original grey text, quantity chip, missing amount */}
                  {(row.corrected ||
                    row.quantityText ||
                    hasMissingAmt ||
                    rowErr) && (
                    <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                      {row.corrected && row.originalText && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                          <span>
                            {isEn ? 'Corrected' : 'ঠিক করা হয়েছে'}
                          </span>
                          <span className="text-[#7A8190] dark:text-slate-400 font-normal">
                            ({row.originalText})
                          </span>
                        </span>
                      )}
                      {row.quantityText && (
                        <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#E2136E]/10 text-[#E2136E] dark:text-[#FF7AB0]">
                          {row.quantityText}
                        </span>
                      )}
                      {(hasMissingAmt || rowErr) && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          {rowErr ||
                            (isEn ? 'Amount missing' : 'টাকার পরিমাণ দিন')}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Category suggestions (3 chips) + More (CategoryPicker) */}
                  <div className="space-y-1">
                    {row.ambiguous && (
                      <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300 px-0.5">
                        {isEn
                          ? 'Multiple matches found — choose category'
                          : 'একাধিক মিল পাওয়া গেছে'}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.suggestions.slice(0, 3).map((sug) => {
                        const isSel =
                          row.selected.parentId === sug.parentId &&
                          row.selected.subId === sug.subId;
                        const disp = getTwoLevelCategoryDisplay(
                          sug.parentId,
                          sug.subId,
                          lang,
                          customCategories,
                          customParentCategories,
                          categoryOverrides
                        );
                        const chipEmoji = getTwoLevelCategoryEmoji(
                          sug.parentId,
                          sug.subId || 'general',
                          customCategories,
                          customParentCategories,
                          categoryOverrides
                        );
                        const label = disp.isGeneral
                          ? disp.categoryLabel
                          : `${disp.categoryLabel} › ${disp.subCategoryLabel}`;

                        return (
                          <button
                            key={`${sug.parentId}::${sug.subId}`}
                            type="button"
                            onClick={() =>
                              selectCategoryForRow(
                                row.key,
                                sug.parentId,
                                sug.subId
                              )
                            }
                            className={`inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                              isSel
                                ? 'bg-[#E2136E] text-white border-[#E2136E]'
                                : 'bg-white dark:bg-[#1C1923] text-[#1F2430] dark:text-[#F1EEF5] border-[#ECECF1] dark:border-[#2A2536] hover:border-[#E2136E]/50'
                            }`}
                          >
                            <span>{chipEmoji}</span>
                            <span className="truncate max-w-[175px]">
                              {label}
                            </span>
                          </button>
                        );
                      })}

                      {/* More button opening existing CategoryPicker */}
                      <button
                        type="button"
                        onClick={() => {
                          const host = pickerHostRefs.current[row.key];
                          const btn = host?.querySelector(
                            'button'
                          ) as HTMLButtonElement | null;
                          btn?.click();
                        }}
                        className="inline-flex items-center gap-0.5 min-h-[30px] px-2.5 py-1 rounded-xl text-[11px] font-semibold border border-dashed border-[#E2136E]/40 text-[#E2136E] dark:text-[#FF7AB0] bg-white/70 dark:bg-[#1C1923]/70 hover:bg-[#E2136E]/10 transition-colors"
                      >
                        <span>{isEn ? 'More' : 'আরও'}</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Hidden-trigger host for existing CategoryPicker modal */}
                    <div
                      ref={(el) => {
                        pickerHostRefs.current[row.key] = el;
                      }}
                      className="[&>div>button]:hidden"
                    >
                      <CategoryPicker
                        value={row.selected.parentId}
                        subCategoryValue={row.selected.subId || 'general'}
                        onChange={(catId) =>
                          selectCategoryForRow(row.key, catId, 'general')
                        }
                        onChangePair={(catId, subId) =>
                          selectCategoryForRow(row.key, catId, subId)
                        }
                        customCategories={customCategories}
                        customParentCategories={customParentCategories}
                        categoryOverrides={categoryOverrides}
                        onCreateCustomCategory={onCreateCustomCategory}
                        lang={lang}
                      />
                    </div>
                  </div>

                  {/* Account + Date row */}
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={row.account}
                      onChange={(e) =>
                        patchRow(row.key, (cur) => ({
                          ...cur,
                          account: e.target.value as CashAccountId,
                        }))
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
                      value={row.date}
                      onChange={(e) =>
                        patchRow(row.key, (cur) => ({
                          ...cur,
                          date: e.target.value,
                        }))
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
                disabled={saving || validRowCount === 0}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#E2136E] text-white text-xs font-bold disabled:opacity-50 active:scale-[0.98] transition-transform"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isEn ? 'Save all' : 'সব যোগ করুন'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
