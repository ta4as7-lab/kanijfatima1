import React, { useRef, useState } from 'react';
import { Loader2, Plus, Send, Sparkles, Trash2, X } from 'lucide-react';
import { BazarUnit, Language } from '../types';
import { BAZAR_UNITS, getBazarUnitLabel } from '../utils/bazarCatalog';
import { getLastAiModel, hasAnyAiKey } from '../utils/aiClient';
import {
  BazarSmartItem,
  parseBazarLocal,
  smartParseBazar,
} from '../utils/bazarSmartAdd';

export interface BazarSmartAddBarProps {
  lang: Language;
  onAddItems?: (items: BazarSmartItem[]) => void;
  onAddRows?: (rows: BazarSmartItem[]) => void;
  onNotify?: (msg: string) => void;
}

export const BazarSmartAddBar: React.FC<BazarSmartAddBarProps> = ({
  lang,
  onAddItems,
  onAddRows,
  onNotify,
}) => {
  const isEn = lang === 'en';
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<BazarSmartItem[] | null>(null);
  const [usedAi, setUsedAi] = useState(false);
  const [usedModel, setUsedModel] = useState('');
  const [aiError, setAiError] = useState(false);
  const [aiErrorMessage, setAiErrorMessage] = useState('');
  const [aiMissingKey, setAiMissingKey] = useState(false);
  const [aiImproving, setAiImproving] = useState(false);
  const parseSeqRef = useRef(0);
  const editedIndicesRef = useRef<Set<number>>(new Set());
  const removedIndicesRef = useRef<Set<number>>(new Set());

  const handleParse = async () => {
    const t = text.trim();
    if (!t) return;
    const seq = ++parseSeqRef.current;
    editedIndicesRef.current = new Set();
    removedIndicesRef.current = new Set();
    setAiError(false);
    setAiErrorMessage('');
    setAiMissingKey(false);
    setUsedAi(false);
    setUsedModel('');

    const local = parseBazarLocal(t);
    const shouldRunAi = hasAnyAiKey();

    if (local.length > 0) {
      setItems(local);
      setLoading(false);
    } else if (!shouldRunAi) {
      setLoading(false);
      setAiImproving(false);
      setAiMissingKey(true);
      onNotify?.(
        isEn
          ? 'No items found. Example: alu 2 kg, dim 1 dozen'
          : 'কোনো আইটেম পাওয়া যায়নি। উদাহরণ: আলু ২ কেজি, ডিম ১ ডজন'
      );
      return;
    } else {
      setLoading(true);
    }

    if (!shouldRunAi) {
      setAiImproving(false);
      setAiMissingKey(true);
      return;
    }

    setAiImproving(true);
    try {
      const res = await smartParseBazar(t);
      if (seq !== parseSeqRef.current) return;
      if (res.usedAi && res.items.length > 0) {
        let updatedAny = false;
        setItems((prev) => {
          if (!prev || prev.length === 0) {
            updatedAny = true;
            return res.items;
          }
          const next = [...prev];
          for (let i = 0; i < res.items.length; i++) {
            if (removedIndicesRef.current.has(i) || editedIndicesRef.current.has(i)) continue;
            if (i < local.length && i < next.length) {
              next[i] = res.items[i];
              updatedAny = true;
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
        const msg = res.aiErrorMessage || '';
        if (
          /VITE_API_BASE|Server returned HTML|Server endpoint not configured|Server route not available|Server endpoint not reachable|No AI key/i.test(
            msg
          )
        ) {
          setAiMissingKey(true);
        } else {
          setAiError(true);
          setAiErrorMessage(msg);
        }
      } else if (!local.length) {
        onNotify?.(
          isEn
            ? 'No items found. Example: alu 2 kg, dim 1 dozen'
            : 'কোনো আইটেম পাওয়া যায়নি। উদাহরণ: আলু ২ কেজি, ডিম ১ ডজন'
        );
      }
    } finally {
      if (seq === parseSeqRef.current) {
        setLoading(false);
        setAiImproving(false);
      }
    }
  };

  const patchItem = (index: number, patch: Partial<BazarSmartItem>) => {
    editedIndicesRef.current.add(index);
    setItems((prev) => (prev ? prev.map((it, i) => (i === index ? { ...it, ...patch } : it)) : prev));
  };

  const removeItem = (index: number) => {
    removedIndicesRef.current.add(index);
    setItems((prev) => (prev ? prev.filter((_, i) => i !== index) : prev));
  };

  const handleAddAll = () => {
    if (!items || !items.length) return;
    parseSeqRef.current += 1;
    setAiImproving(false);
    if (onAddItems) {
      onAddItems(items);
    } else if (onAddRows) {
      onAddRows(items);
    }
    onNotify?.(
      isEn
        ? `${items.length} item(s) added`
        : `${items.length}টি আইটেম যোগ হয়েছে`
    );
    setItems(null);
    setText('');
  };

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
          placeholder={isEn ? 'alu 2 kg, dim 1 dozen 150 tk…' : 'আলু ২ কেজি, ডিম ১ ডজন ১৫০ টাকা…'}
          className="flex-1 min-w-0 bg-transparent outline-none text-sm py-2 text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
          enterKeyHint="send"
        />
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

      {items && (
        <div className="mt-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center flex-wrap gap-x-2 gap-y-0.5">
              <span>{isEn ? 'Check & add to list' : 'দেখে নিয়ে লিস্টে যোগ করুন'}</span>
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
              className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400"
            >
              <X size={16} />
            </button>
          </div>

          {aiMissingKey && (
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {isEn
                ? 'AI server is unavailable right now — using offline detection'
                : 'AI সার্ভার এখন পাওয়া যাচ্ছে না — অফলাইন শনাক্তকরণ চলছে'}
            </p>
          )}
          {!aiMissingKey && aiError && (
            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 break-words">
              {aiErrorMessage
                ? isEn
                  ? `AI check failed: ${aiErrorMessage}`
                  : `AI যাচাই ব্যর্থ: ${aiErrorMessage}`
                : isEn
                  ? 'AI check failed'
                  : 'AI যাচাই ব্যর্থ'}
            </p>
          )}

          {items.map((it, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="text-base shrink-0">🛒</span>
                <input
                  value={it.name}
                  onChange={(e) => patchItem(idx, { name: e.target.value, nameText: e.target.value })}
                  className="flex-1 min-w-0 bg-transparent outline-none text-sm font-semibold"
                  placeholder={isEn ? 'Item name' : 'আইটেমের নাম'}
                />
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  aria-label="Remove"
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-red-500"
                >
                  <Trash2 size={15} />
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <input
                  type="number"
                  inputMode="decimal"
                  value={it.qty ?? ''}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    patchItem(idx, { qty: Number.isFinite(n) && n > 0 ? n : null });
                  }}
                  placeholder={isEn ? 'Qty' : 'পরিমাণ'}
                  className="w-16 rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-1.5 text-center min-h-[34px]"
                />
                <select
                  value={it.unit ?? 'pcs'}
                  onChange={(e) => patchItem(idx, { unit: e.target.value as BazarUnit })}
                  className="rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-1.5 min-h-[34px]"
                >
                  {BAZAR_UNITS.map((u) => (
                    <option key={u.id} value={u.id}>
                      {getBazarUnitLabel(u.id, lang)}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1 flex-1 min-w-0">
                  <span className="text-[#E2136E] font-bold">৳</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={it.price ?? ''}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      patchItem(idx, { price: Number.isFinite(n) && n > 0 ? n : null });
                    }}
                    placeholder={isEn ? 'Price' : 'দাম'}
                    className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-600 bg-transparent px-2 py-1.5 min-h-[34px]"
                  />
                </div>
              </div>
            </div>
          ))}

          {items.length > 0 && (
            <button
              type="button"
              onClick={handleAddAll}
              className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl bg-[#E2136E] text-white text-sm font-bold"
            >
              <Plus size={16} />
              {isEn ? `Add ${items.length} item(s)` : `${items.length}টি যোগ করুন`}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
