import React, { useState } from 'react';
import { KeyRound, Loader2, Plus, Send, Sparkles, Trash2, X } from 'lucide-react';
import { BazarUnit, Language } from '../types';
import { BAZAR_UNITS, getBazarUnitLabel } from '../utils/bazarCatalog';
import {
  BazarSmartItem,
  getGeminiKey,
  setGeminiKey,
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
  const [aiError, setAiError] = useState(false);
  const [aiErrorMessage, setAiErrorMessage] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [keyInput, setKeyInput] = useState(getGeminiKey());
  const [hasKey, setHasKey] = useState(Boolean(getGeminiKey().trim()));

  const handleParse = async () => {
    const t = text.trim();
    if (!t || loading) return;
    setLoading(true);
    setAiError(false);
    setAiErrorMessage('');
    try {
      const res = await smartParseBazar(t);
      if (!res.items.length) {
        onNotify?.(
          isEn
            ? 'No items found. Example: alu 2 kg, dim 1 dozen'
            : 'কোনো আইটেম পাওয়া যায়নি। উদাহরণ: আলু ২ কেজি, ডিম ১ ডজন'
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

  const patchItem = (index: number, patch: Partial<BazarSmartItem>) => {
    setItems((prev) => (prev ? prev.map((it, i) => (i === index ? { ...it, ...patch } : it)) : prev));
  };

  const removeItem = (index: number) => {
    setItems((prev) => (prev ? prev.filter((_, i) => i !== index) : prev));
  };

  const handleAddAll = () => {
    if (!items || !items.length) return;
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
              ? 'Optional: paste your free Gemini API key from aistudio.google.com. Saved only on this device (shared with Smart Add).'
              : 'ঐচ্ছিক: aistudio.google.com থেকে আপনার ফ্রি Gemini API key পেস্ট করুন। এটি শুধু এই ডিভাইসে সেভ থাকবে (Smart Add-এর সাথে শেয়ার্ড)।'}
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
                onNotify?.(isEn ? 'Saved' : 'সেভ হয়েছে');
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
              {isEn ? 'Check & add to list' : 'দেখে নিয়ে লিস্টে যোগ করুন'}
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
