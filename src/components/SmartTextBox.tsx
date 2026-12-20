import React, { useState } from 'react';
import { KeyRound, Loader2, Send, Sparkles, Undo2 } from 'lucide-react';
import { Language } from '../types';
import { getAiKey, hasAnyAiKey, setAiKey } from '../utils/aiClient';

export interface SmartTextParseResponse<T> {
  values: T;
  usedAi: boolean;
  aiError?: string;
}

interface SmartTextBoxProps<T> {
  lang?: Language;
  placeholder: string;
  onParse: (text: string) => Promise<SmartTextParseResponse<T>>;
  onResult: (values: T) => void;
  onUndo?: () => void;
  canUndo?: boolean;
  statusLabel?: string;
  showKeyButton?: boolean;
  className?: string;
}

export function SmartTextBox<T>({
  lang = 'bn',
  placeholder,
  onParse,
  onResult,
  onUndo,
  canUndo = false,
  statusLabel,
  showKeyButton = true,
  className = '',
}: SmartTextBoxProps<T>) {
  const isEn = lang === 'en';
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<{
    usedAi: boolean;
    aiError?: string;
  } | null>(null);
  const [showKeyPanel, setShowKeyPanel] = useState(false);
  const [hasKey, setHasKey] = useState<boolean>(() => hasAnyAiKey());
  const [geminiDraft, setGeminiDraft] = useState<string>(() => getAiKey('gemini'));
  const [groqDraft, setGroqDraft] = useState<string>(() => getAiKey('groq'));

  const handleRun = async () => {
    const q = text.trim();
    if (!q || loading) return;
    setLoading(true);
    try {
      const res = await onParse(q);
      setMeta({ usedAi: res.usedAi, aiError: res.aiError });
      onResult(res.values);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setMeta({ usedAi: false, aiError: msg.slice(0, 420) });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveKey = () => {
    setAiKey('gemini', geminiDraft);
    setAiKey('groq', groqDraft);
    setHasKey(hasAnyAiKey());
    setShowKeyPanel(false);
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center gap-1.5 rounded-2xl border border-[#E2136E]/25 bg-white dark:bg-[#121018] px-2.5 py-1 shadow-xs min-w-0">
        <Sparkles size={16} className="text-[#E2136E] dark:text-[#FF4D94] shrink-0" />
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleRun();
            }
          }}
          placeholder={placeholder}
          enterKeyHint="send"
          className="flex-1 min-w-0 bg-transparent outline-none text-xs sm:text-sm min-h-[40px] py-1 text-[#1F2430] dark:text-[#F1EEF5] placeholder:text-slate-400"
        />
        {showKeyButton && (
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
        )}
        <button
          type="button"
          onClick={() => void handleRun()}
          disabled={!text.trim() || loading}
          aria-label={isEn ? 'Detect' : 'শনাক্ত'}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#E2136E] text-white disabled:opacity-40 shrink-0 hover:bg-[#C61060] transition-colors"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
        </button>
      </div>

      {showKeyPanel && (
        <div className="rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-[#F6F6F8] dark:bg-[#121018] p-2.5 space-y-2">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {isEn ? 'Gemini key (AIza…)' : 'Gemini কী (AIza…)'}
            </label>
            <input
              type="password"
              value={geminiDraft}
              onChange={(e) => setGeminiDraft(e.target.value)}
              placeholder={isEn ? 'Gemini key (AIza…)' : 'Gemini কী (AIza…)'}
              autoComplete="off"
              className="w-full min-w-0 min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5] outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {isEn ? 'Groq key (gsk_…) — backup' : 'Groq কী (gsk_…) — ব্যাকআপ'}
            </label>
            <input
              type="password"
              value={groqDraft}
              onChange={(e) => setGroqDraft(e.target.value)}
              placeholder={isEn ? 'Groq key (gsk_…) — backup' : 'Groq কী (gsk_…) — ব্যাকআপ'}
              autoComplete="off"
              className="w-full min-w-0 min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs text-[#1F2430] dark:text-[#F1EEF5] outline-none focus:ring-2 focus:ring-[#E2136E]"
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

      {(meta || statusLabel || canUndo) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px]">
          {meta && (
            <span
              className={`font-bold ${
                meta.usedAi
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {meta.usedAi ? 'AI' : isEn ? 'Offline' : 'অফলাইন'}
            </span>
          )}
          {statusLabel && (
            <span className="font-medium text-[#1F2430] dark:text-[#F1EEF5] break-words">
              {statusLabel}
            </span>
          )}
          {canUndo && onUndo && (
            <button
              type="button"
              onClick={() => {
                onUndo();
                setMeta(null);
              }}
              className="min-h-[44px] inline-flex items-center gap-1 px-2 text-[#E2136E] dark:text-[#FF4D94] font-bold underline underline-offset-2"
            >
              <Undo2 className="w-3 h-3" />
              <span>{isEn ? 'Undo' : 'আগের অবস্থায়'}</span>
            </button>
          )}
        </div>
      )}

      {meta?.aiError && (
        <div className="px-1 space-y-0.5">
          <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
            {isEn
              ? 'AI unavailable, used offline detection.'
              : 'AI পাওয়া যায়নি, অফলাইন ডিটেকশন ব্যবহার হয়েছে।'}
          </p>
          {meta.aiError
            .split(' | ')
            .slice(0, 3)
            .map((line, i) => (
              <p
                key={i}
                className="text-[10px] text-slate-500 dark:text-slate-400 font-mono break-words leading-snug"
              >
                {line.slice(0, 220)}
              </p>
            ))}
        </div>
      )}
    </div>
  );
}
