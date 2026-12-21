import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Trash2, X } from 'lucide-react';
import { setAiKey } from '../utils/aiClient';
import { useAiKeyStatus } from '../hooks/useAiKey';
import { useDialogBackAndCooldown } from '../utils/dialogBackStack';

interface AiKeySheetProps {
  open: boolean;
  isEn: boolean;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

const MIN_KEY_LENGTH = 20;

/**
 * Small bottom sheet to paste, replace, show/hide (while typing) and remove the user's own
 * Gemini API key. The saved key is only ever shown as its last 4 characters.
 */
export const AiKeySheet: React.FC<AiKeySheetProps> = ({ open, isEn, onClose, onNotify }) => {
  const { hasKey, masked } = useAiKeyStatus();
  const [draft, setDraft] = useState('');
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  useDialogBackAndCooldown(open, onClose);

  useEffect(() => {
    if (!open) {
      setDraft('');
      setReveal(false);
      setError('');
      setConfirmRemove(false);
    }
  }, [open]);

  if (!open) return null;

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setDraft(text.trim());
        setError('');
      }
    } catch {
      /* clipboard blocked — the user can paste into the field directly */
    }
  };

  const handleSave = () => {
    const clean = draft.replace(/\s+/g, '').replace(/^["']|["']$/g, '');
    if (clean.length < MIN_KEY_LENGTH) {
      setError(
        isEn
          ? 'That does not look like a full API key. Paste the whole key.'
          : 'এটি সম্পূর্ণ API কী মনে হচ্ছে না। পুরো কী পেস্ট করুন।'
      );
      return;
    }
    const replaced = hasKey;
    setAiKey('gemini', clean);
    setDraft('');
    setReveal(false);
    onNotify?.(
      isEn
        ? replaced
          ? 'AI key replaced on this phone'
          : 'AI key saved on this phone'
        : replaced
          ? 'AI কী বদলানো হয়েছে'
          : 'AI কী এই ফোনে সেভ হয়েছে'
    );
    onClose();
  };

  const handleRemove = () => {
    setAiKey('gemini', '');
    setConfirmRemove(false);
    onNotify?.(isEn ? 'AI key removed' : 'AI কী মুছে ফেলা হয়েছে');
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'AI key' : 'AI কী'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[20px] bg-white dark:bg-[#1C1923] border-t sm:border border-[#ECECF1] dark:border-[#2A2536] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-3.5 animate-wallet-in"
      >
        <div className="w-10 h-1.5 bg-[#ECECF1] dark:bg-[#2A2536] rounded-full mx-auto sm:hidden" />

        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              hasKey
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'bg-[#E2136E]/10 text-[#E2136E] dark:text-[#FF4D94]'
            }`}
          >
            <KeyRound className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-[#1F2430] dark:text-[#F5EFF4]">
              {isEn ? 'AI key' : 'AI কী'}
            </h3>
            <p className="text-xs text-[#7A8190] dark:text-slate-400 mt-0.5">
              {hasKey
                ? isEn
                  ? `Saved key: ${masked}`
                  : `সেভ করা কী: ${masked}`
                : isEn
                  ? 'No key saved yet'
                  : 'এখনো কোনো কী সেভ করা নেই'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'বন্ধ করুন'}
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center text-slate-400"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
            {hasKey
              ? isEn
                ? 'Paste a new Gemini API key to replace it'
                : 'বদলাতে নতুন Gemini API কী পেস্ট করুন'
              : isEn
                ? 'Paste your Gemini API key'
                : 'আপনার Gemini API কী পেস্ট করুন'}
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type={reveal ? 'text' : 'password'}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError('');
              }}
              placeholder="AIza…"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-mono text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            />
            <button
              type="button"
              onClick={() => setReveal((v) => !v)}
              aria-label={
                reveal ? (isEn ? 'Hide key' : 'কী লুকান') : isEn ? 'Show key' : 'কী দেখান'
              }
              className="min-h-[44px] min-w-[44px] rounded-xl border border-[#ECECF1] dark:border-[#2A2536] flex items-center justify-center text-slate-500 dark:text-slate-300"
            >
              {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {error && <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p>}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handlePaste()}
            className="min-h-[44px] px-4 rounded-[14px] wallet-btn-secondary text-xs font-semibold"
          >
            {isEn ? 'Paste' : 'পেস্ট'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!draft.trim()}
            className="flex-1 min-h-[44px] wallet-btn-primary text-sm font-bold disabled:opacity-40"
          >
            {hasKey ? (isEn ? 'Replace key' : 'কী বদলান') : isEn ? 'Save key' : 'কী সেভ করুন'}
          </button>
        </div>

        {hasKey &&
          (confirmRemove ? (
            <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 px-3 py-2">
              <p className="flex-1 text-xs text-red-700 dark:text-red-300">
                {isEn ? 'Remove the saved key?' : 'সেভ করা কী মুছবেন?'}
              </p>
              <button
                type="button"
                onClick={() => setConfirmRemove(false)}
                className="min-h-[36px] px-3 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                {isEn ? 'Cancel' : 'বাতিল'}
              </button>
              <button
                type="button"
                onClick={handleRemove}
                className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white text-xs font-bold"
              >
                {isEn ? 'Remove' : 'মুছুন'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              className="w-full min-h-[40px] flex items-center justify-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400"
            >
              <Trash2 size={14} />
              {isEn ? 'Remove key' : 'কী মুছে ফেলুন'}
            </button>
          ))}

        <p className="text-[11px] leading-snug text-[#7A8190] dark:text-slate-400">
          {isEn
            ? 'Get a free key at aistudio.google.com/app/apikey. The key stays on this phone.'
            : 'aistudio.google.com/app/apikey থেকে বিনামূল্যে কী নিন। কী শুধু এই ফোনে থাকে।'}
        </p>
      </div>
    </div>
  );
};
