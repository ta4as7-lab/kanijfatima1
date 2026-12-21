# AI Studio-তে পেস্ট করার প্রম্পট

(নিচের "PROMPT" অংশ থেকে শেষ পর্যন্ত পুরোটা কপি করে AI Studio-র চ্যাটে দিন।)

---

## PROMPT

You are updating my existing Capacitor + React + Vite app ("Amar Hisab"). Apply EXACTLY the changes below, nothing else. Do not refactor, rename, or touch unrelated files. After applying, make sure `npm run lint` (tsc --noEmit) passes and list the files you changed.

### Goal
The Smart entry lost its "AI key" option after the "Update app" migration, and the app calls a server route (`/api/ai/json`) that does not exist in the installed Android app. Restore a user-provided Gemini key and call Gemini directly.

### Required behaviour (must be preserved)
1. A key icon button inside the Smart entry bar (`SmartAddBar`) and an "AI key / AI কী" section in Settings. Both open the same small sheet (`AiKeySheet`) where the user can paste, replace, show/hide (while typing) and remove their own Gemini API key. Note text: "Get a free key at aistudio.google.com/app/apikey. The key stays on this phone."
2. The key is stored only on the device (Capacitor Preferences if available, otherwise localStorage). It must NOT be in backup/export files, reports or logs, and is never displayed in full (only the last 4 characters).
3. When a key is set, requests go directly from the app to `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with header `x-goog-api-key`, using the AI model setting (default `gemini-3.5-flash`). The installed app must NEVER call any `/api` route. The server route is allowed only on the dev server (`import.meta.env.DEV`) or when `VITE_API_BASE` is set.
4. If there is no key (or the request fails), show the offline detection result as before, with a short non-error hint: "Add an AI key in Settings to improve detection".
5. "Test AI connection" in Settings shows Path, Model, Time (ms) and Reason.

### How to apply
- NEW files: create them with the full content given in sections A and B.
- `src/utils/aiClient.ts`: REPLACE the whole file with section C.
- Other files: apply the unified diffs in sections D–H (lines starting with `-` are removed, `+` are added). If a diff does not apply cleanly, apply the same intent by hand.

---

## A. NEW file: src/hooks/useAiKey.ts

````ts
import { useSyncExternalStore } from 'react';
import { getAiKeyVersion, getMaskedAiKey, hasSavedAiKey, subscribeAiKey } from '../utils/aiClient';

/**
 * Live status of the user's own Gemini key. Exposes only whether a key exists and its
 * masked form (last 4 characters) — the full key never reaches the UI.
 */
export function useAiKeyStatus(): { hasKey: boolean; masked: string } {
  useSyncExternalStore(subscribeAiKey, getAiKeyVersion, getAiKeyVersion);
  return { hasKey: hasSavedAiKey(), masked: getMaskedAiKey('gemini') };
}
````

## B. NEW file: src/components/AiKeySheet.tsx

````tsx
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
````

## C. REPLACE whole file: src/utils/aiClient.ts

````ts
export type AiProvider = 'gemini' | 'groq';
export type AiConnectionPath = 'direct' | 'server';

const KEY_STORAGE: Record<AiProvider, string> = {
  gemini: 'hisab_smart_add_gemini_key',
  groq: 'hisab_smart_add_groq_key',
};

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

/* ------------------------------------------------------------------ */
/* Device-only key storage                                             */
/* Keys live ONLY on this device: Capacitor Preferences when the       */
/* plugin exists in the installed app, otherwise localStorage. They    */
/* are never part of HisabData, so backups/exports/reports never       */
/* contain them. Reads are synchronous from an in-memory cache that is */
/* filled once at startup (see hydrateAiKeys).                         */
/* ------------------------------------------------------------------ */

interface PreferencesPlugin {
  get: (o: { key: string }) => Promise<{ value: string | null }>;
  set: (o: { key: string; value: string }) => Promise<void>;
  remove: (o: { key: string }) => Promise<void>;
}

function getPreferencesPlugin(): PreferencesPlugin | undefined {
  if (!isCapacitorNative()) return undefined;
  try {
    const cap = (window as unknown as {
      Capacitor?: {
        Plugins?: Record<string, unknown>;
        isPluginAvailable?: (name: string) => boolean;
        registerPlugin?: (name: string) => unknown;
      };
    }).Capacitor;
    const direct = cap?.Plugins?.Preferences as PreferencesPlugin | undefined;
    if (direct && typeof direct.get === 'function') return direct;
    if (cap?.isPluginAvailable?.('Preferences') && cap.registerPlugin) {
      const reg = cap.registerPlugin('Preferences') as PreferencesPlugin | undefined;
      if (reg && typeof reg.get === 'function') return reg;
    }
  } catch {
    /* plugin not available */
  }
  return undefined;
}

const keyCache: Partial<Record<AiProvider, string>> = {};
const keyListeners = new Set<() => void>();
let keyVersion = 0;

function notifyKeyChange(): void {
  keyVersion += 1;
  keyListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* ignore listener errors */
    }
  });
}

/** For useSyncExternalStore: re-render when a key is saved or removed. */
export function subscribeAiKey(listener: () => void): () => void {
  keyListeners.add(listener);
  return () => {
    keyListeners.delete(listener);
  };
}

export function getAiKeyVersion(): number {
  return keyVersion;
}

function readLocalKey(provider: AiProvider): string {
  try {
    return (localStorage.getItem(KEY_STORAGE[provider]) || '').trim();
  } catch {
    return '';
  }
}

function writeLocalKey(provider: AiProvider, key: string): void {
  try {
    if (key) localStorage.setItem(KEY_STORAGE[provider], key);
    else localStorage.removeItem(KEY_STORAGE[provider]);
  } catch {
    /* ignore */
  }
}

let keysReady: Promise<void> | null = null;

/**
 * Loads saved keys into memory once. On the installed app this reads Capacitor
 * Preferences (and moves any older localStorage key into it); on web it reads localStorage.
 */
export function hydrateAiKeys(): Promise<void> {
  if (keysReady) return keysReady;
  keysReady = (async () => {
    const prefs = getPreferencesPlugin();
    for (const provider of Object.keys(KEY_STORAGE) as AiProvider[]) {
      if (keyCache[provider] !== undefined) continue; // user already changed it this session
      let value = '';
      if (prefs) {
        try {
          const res = await prefs.get({ key: KEY_STORAGE[provider] });
          value = (res?.value || '').trim();
          if (!value) {
            const legacy = readLocalKey(provider);
            if (legacy) {
              await prefs.set({ key: KEY_STORAGE[provider], value: legacy });
              writeLocalKey(provider, '');
              value = legacy;
            }
          } else if (readLocalKey(provider)) {
            writeLocalKey(provider, '');
          }
        } catch {
          value = readLocalKey(provider);
        }
      } else {
        value = readLocalKey(provider);
      }
      if (keyCache[provider] === undefined) keyCache[provider] = value;
    }
    notifyKeyChange();
  })();
  return keysReady;
}

export function getAiKey(provider: AiProvider): string {
  const cached = keyCache[provider];
  if (cached !== undefined) return cached;
  // Before hydration finishes on web, localStorage is a safe synchronous read.
  return getPreferencesPlugin() ? '' : readLocalKey(provider);
}

export function setAiKey(provider: AiProvider, key: string): void {
  const clean = key.replace(/\s+/g, '').replace(/^["']|["']$/g, '');
  keyCache[provider] = clean;
  notifyKeyChange();
  const prefs = getPreferencesPlugin();
  const persistLocal = () => writeLocalKey(provider, clean);
  if (!prefs) {
    persistLocal();
    return;
  }
  const op = clean
    ? prefs.set({ key: KEY_STORAGE[provider], value: clean })
    : prefs.remove({ key: KEY_STORAGE[provider] });
  void Promise.resolve(op)
    .then(() => writeLocalKey(provider, '')) // never keep a second copy
    .catch(persistLocal);
}

/** Masked form for display: only the last 4 characters are ever shown. */
export function maskAiKey(key: string): string {
  const k = key.trim();
  if (!k) return '';
  return k.length >= 8 ? `•••• ${k.slice(-4)}` : '••••';
}

export function getMaskedAiKey(provider: AiProvider = 'gemini'): string {
  return maskAiKey(getAiKey(provider));
}

/** True when the user has saved their own Gemini key on this device. */
export function hasSavedAiKey(): boolean {
  return Boolean(getAiKey('gemini').trim());
}

/**
 * The /api/ai/json server route only exists on the dev server or on an explicitly
 * configured backend (VITE_API_BASE). The installed Android app and the static web
 * build never use it.
 */
export function isServerAiRouteAllowed(): boolean {
  if (isCapacitorNative()) return false;
  return Boolean(API_BASE) || Boolean(import.meta.env.DEV);
}

/** True when an AI request can be attempted: a saved user key, or an allowed server route. */
export function hasAnyAiKey(): boolean {
  return hasSavedAiKey() || isServerAiRouteAllowed();
}

const MODEL_STORAGE = 'hisab_smart_add_gemini_model';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';

export function getGeminiModel(): string {
  try {
    const saved = (localStorage.getItem(MODEL_STORAGE) || '').trim();
    const clean = saved.replace(/^models\//i, '');
    if (
      !clean ||
      /^gemini-(?:1\.5|2\.0|2\.5-flash)\b/i.test(clean) ||
      /^gemini-pro\b/i.test(clean)
    ) {
      return DEFAULT_GEMINI_MODEL;
    }
    return clean;
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
}

export function setGeminiModel(model: string): void {
  try {
    const clean = model.trim().replace(/^models\//i, '');
    if (clean) localStorage.setItem(MODEL_STORAGE, clean);
    else localStorage.removeItem(MODEL_STORAGE);
  } catch {
    /* ignore */
  }
}

export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const SERVER_AI_URL = `${API_BASE}/api/ai/json`;
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 30000;
const MAX_OUTPUT_TOKENS = 400;
const MAX_RETRIES = 1;

function short(s: string, n = 120): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, n);
}

function getHost(url: string): string {
  try {
    return new URL(url, typeof window !== 'undefined' ? window.location.origin : 'https://invalid.local').host;
  } catch {
    return 'unknown-host';
  }
}

function formatDuration(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
}

function redactKeys(msg: string): string {
  let out = String(msg || '')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/gsk_[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
  const geminiKey = getAiKey('gemini').trim();
  const groqKey = getAiKey('groq').trim();
  if (geminiKey) out = out.split(geminiKey).join('[REDACTED]');
  if (groqKey) out = out.split(groqKey).join('[REDACTED]');
  return out;
}

function isOwnApiRoute(url: string): boolean {
  const u = url.trim();
  if (u.startsWith('/api/') || u === '/api') return true;
  try {
    const parsed = new URL(u, typeof window !== 'undefined' ? window.location.origin : 'https://invalid.local');
    return parsed.pathname.startsWith('/api/');
  } catch {
    return false;
  }
}

function formatHttpError(url: string, status: number, rawMessage: string, elapsedMs: number): string {
  const host = getHost(url);
  const took = formatDuration(elapsedMs);
  const detail = short(redactKeys(rawMessage), 120);
  const suffix = detail ? `: ${detail}` : '';
  if (status === 401 || status === 403) {
    return `API key rejected (401/403) · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status === 429) {
    return `Quota or rate limit (429) · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status === 404) {
    if (isOwnApiRoute(url) && !/model|no longer available|not found.*models\//i.test(detail)) {
      return `Server route not available in this app · ${host} · ${took} · HTTP ${status}${suffix}`;
    }
    return `Model not found (404) · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status === 400 && /api[\s_-]?key|invalid[\s_-]?key|unauthorized/i.test(detail)) {
    return `API key rejected (401/403) · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status === 503 && /not configured/i.test(detail)) {
    return `Server AI key not configured · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (isOwnApiRoute(url) && status >= 500) {
    return `Server route not available in this app · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  return `${host} · ${took} · HTTP ${status}${suffix}`;
}

export function classifyAiError(err: unknown): string {
  const msg = short(redactKeys(err instanceof Error ? err.message : String(err || '')), 420);
  if (!msg) return 'No internet / request blocked';
  if (/no (?:ai|api|gemini) key/i.test(msg)) return 'No API key set';
  return msg;
}

function attachAiMeta(err: unknown, path: AiConnectionPath, model: string): Error {
  const base = err instanceof Error ? err : new Error(String(err || 'AI request failed'));
  return Object.assign(base, { aiPath: path, aiModel: model });
}

async function postJsonOnce(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  expectServerPayload: boolean
): Promise<{ status: number; json: any; elapsedMs: number }> {
  const startedAt = Date.now();
  const host = getHost(url);
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, TIMEOUT_MS);
  let res: Response;
  let text: string;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    text = await res.text();
  } catch (err: unknown) {
    const elapsedMs = Date.now() - startedAt;
    const took = formatDuration(elapsedMs);
    const rawDetail = short(redactKeys(err instanceof Error ? err.message : String(err || '')), 120);
    if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
      throw Object.assign(
        new Error(`Request timed out (${TIMEOUT_MS / 1000}s) · ${host} · ${took}${rawDetail ? `: ${rawDetail}` : ''}`),
        { kind: 'timeout', retryable: true }
      );
    }
    if (isOwnApiRoute(url)) {
      throw Object.assign(
        new Error(`Server route not available in this app · ${host} · ${took}${rawDetail ? `: ${rawDetail}` : ''}`),
        { kind: 'server_unavailable', retryable: false }
      );
    }
    throw Object.assign(
      new Error(`No internet / request blocked · ${host} · ${took}${rawDetail ? `: ${rawDetail}` : ''}`),
      { kind: 'network', retryable: true }
    );
  } finally {
    clearTimeout(timer);
  }

  const elapsedMs = Date.now() - startedAt;
  const took = formatDuration(elapsedMs);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const looksLikeHtml = contentType.includes('text/html') || /^\s*<!doctype|^\s*<html/i.test(text);

  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }

  if (expectServerPayload && (json === null || looksLikeHtml)) {
    throw Object.assign(
      new Error(`Server route not available in this app · ${host} · ${took} · HTTP ${res.status}`),
      { status: res.status, kind: 'server_unavailable', retryable: false }
    );
  }

  if (!res.ok) {
    const msg = looksLikeHtml
      ? isOwnApiRoute(url)
        ? 'Server route not available in this app'
        : `HTTP ${res.status}`
      : (typeof json?.error === 'string' ? json.error : json?.error?.message) ||
        json?.message ||
        text ||
        res.statusText ||
        '';
    const retryable = !looksLikeHtml && (res.status === 429 || res.status === 500 || res.status === 503);
    throw Object.assign(new Error(formatHttpError(url, res.status, String(msg), elapsedMs)), {
      status: res.status,
      retryable,
    });
  }

  if (json === null) {
    throw new Error(`Unexpected non-JSON response · ${host} · ${took} · HTTP ${res.status}`);
  }
  if (expectServerPayload && typeof json?.text !== 'string') {
    throw Object.assign(
      new Error(`Server route not available in this app · ${host} · ${took} · HTTP ${res.status}`),
      { status: res.status, kind: 'server_unavailable', retryable: false }
    );
  }
  return { status: res.status, json, elapsedMs };
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  expectServerPayload: boolean
): Promise<{ status: number; json: any; elapsedMs: number }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await postJsonOnce(url, headers, body, expectServerPayload);
    } catch (err: unknown) {
      lastErr = err;
      const retryable = Boolean((err as { retryable?: boolean })?.retryable);
      if (!retryable || attempt >= MAX_RETRIES) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw lastErr;
}

function hasUsableSchema(schema: object | undefined): boolean {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return false;
  const s = schema as Record<string, unknown>;
  const t = typeof s.type === 'string' ? s.type.toUpperCase() : '';
  if (!t) return false;
  if (t === 'OBJECT') {
    return Boolean(
      s.properties &&
        typeof s.properties === 'object' &&
        Object.keys(s.properties as Record<string, unknown>).length > 0
    );
  }
  return true;
}

function parseGeminiVersion(id: string): [number, number] {
  const m = /gemini-(\d+)(?:\.(\d+))?/i.exec(id);
  if (!m) return [0, 0];
  return [Number(m[1]) || 0, Number(m[2]) || 0];
}

function pickNewestGeminiModel(
  models: Array<{ name?: string; supportedGenerationMethods?: string[] }>
): string | null {
  const usable = models
    .filter(
      (m) =>
        typeof m?.name === 'string' &&
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent')
    )
    .map((m) => String(m.name).replace(/^models\//i, '').trim())
    .filter(
      (id) =>
        Boolean(id) &&
        !/embedding|imagen|veo|tts|audio|live|aqa|robotics|computer-use|image-generation/i.test(id)
    );

  if (!usable.length) return null;
  const flashPool = usable.filter((id) => /flash/i.test(id));
  const pool = flashPool.length ? flashPool : usable;

  const sorted = [...pool].sort((a, b) => {
    const [aMaj, aMin] = parseGeminiVersion(a);
    const [bMaj, bMin] = parseGeminiVersion(b);
    if (aMaj !== bMaj) return bMaj - aMaj;
    if (aMin !== bMin) return bMin - aMin;
    const aUnstable = /-(exp|preview)/i.test(a) ? 1 : 0;
    const bUnstable = /-(exp|preview)/i.test(b) ? 1 : 0;
    if (aUnstable !== bUnstable) return aUnstable - bUnstable;
    return a.length - b.length;
  });

  return sorted[0] || null;
}

async function discoverLatestGeminiModel(key: string, excludeId?: string): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(`${GEMINI_API_BASE}`, {
      method: 'GET',
      headers: { 'x-goog-api-key': key },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const all = Array.isArray(data?.models) ? data.models : [];
    const filtered = excludeId
      ? all.filter((m) => String(m?.name || '').replace(/^models\//i, '').trim() !== excludeId)
      : all;
    return pickNewestGeminiModel(filtered);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiDirectOnce(
  model: string,
  prompt: string,
  schema: object,
  key: string,
  includeThinking: boolean,
  includeSchema: boolean
): Promise<string> {
  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    maxOutputTokens: MAX_OUTPUT_TOKENS,
  };
  if (includeSchema && hasUsableSchema(schema)) {
    generationConfig.responseSchema = schema;
  }
  if (includeThinking) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const { json } = await postJson(
    `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`,
    { 'x-goog-api-key': key },
    {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig,
    },
    false
  );

  const text: string =
    json?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p?.text || '')
      .join('') || '';
  if (!text) {
    throw new Error(`Empty response from Gemini (${model})`);
  }
  return text;
}

async function callGeminiDirectWithOptionalFields(
  model: string,
  prompt: string,
  schema: object,
  key: string
): Promise<string> {
  try {
    return await callGeminiDirectOnce(model, prompt, schema, key, true, true);
  } catch (err: unknown) {
    const st = (err as { status?: number })?.status;
    const msg = err instanceof Error ? err.message : '';
    const isKeyErr = /api[\s_-]?key|invalid[\s_-]?key|unauthorized/i.test(msg);
    if (st === 400 && !isKeyErr) {
      // Retry once without optional thinkingConfig field
      try {
        return await callGeminiDirectOnce(model, prompt, schema, key, false, true);
      } catch (err2: unknown) {
        const st2 = (err2 as { status?: number })?.status;
        if (st2 === 400 && hasUsableSchema(schema)) {
          return await callGeminiDirectOnce(model, prompt, schema, key, false, false);
        }
        throw err2;
      }
    }
    throw err;
  }
}

async function callGeminiDirect(
  configuredModel: string,
  prompt: string,
  schema: object,
  key: string
): Promise<{ text: string; model: string; autoSwitchedFrom?: string }> {
  try {
    const text = await callGeminiDirectWithOptionalFields(configuredModel, prompt, schema, key);
    return { text, model: configuredModel };
  } catch (err: unknown) {
    const st = (err as { status?: number })?.status;
    const msg = err instanceof Error ? err.message : '';
    const isModelMissing = st === 404 || /no longer available|model not found/i.test(msg);
    if (!isModelMissing) {
      throw attachAiMeta(err, 'direct', configuredModel);
    }
    const discovered = await discoverLatestGeminiModel(key, configuredModel);
    if (!discovered) {
      throw attachAiMeta(err, 'direct', configuredModel);
    }
    try {
      const text = await callGeminiDirectWithOptionalFields(discovered, prompt, schema, key);
      setGeminiModel(discovered);
      return { text, model: discovered, autoSwitchedFrom: configuredModel };
    } catch (retryErr: unknown) {
      throw attachAiMeta(retryErr, 'direct', discovered);
    }
  }
}

async function callGeminiServer(
  configuredModel: string,
  prompt: string,
  schema: object
): Promise<{ text: string; model: string; autoSwitchedFrom?: string; elapsedMs: number }> {
  const { json, elapsedMs } = await postJson(
    SERVER_AI_URL,
    {},
    {
      prompt,
      schema,
      model: configuredModel,
    },
    true
  );
  const usedModel = typeof json.model === 'string' && json.model ? json.model : configuredModel;
  const autoSwitchedFrom =
    typeof json.autoSwitchedFrom === 'string' && json.autoSwitchedFrom
      ? json.autoSwitchedFrom
      : configuredModel && usedModel && configuredModel !== usedModel
        ? configuredModel
        : undefined;
  if (autoSwitchedFrom && usedModel) {
    setGeminiModel(usedModel);
  }
  return {
    text: String(json.text),
    model: usedModel,
    autoSwitchedFrom,
    elapsedMs: typeof json.elapsedMs === 'number' ? json.elapsedMs : elapsedMs,
  };
}

let lastUsedAiModel = '';

export function getLastAiModel(): string {
  return lastUsedAiModel;
}

function cleanJsonText(raw: string): string {
  return raw.replace(/```json|```/g, '').trim();
}

/**
 * Runs Smart Add AI:
 * - Inside Capacitor or when the user set their own key in Settings: calls Gemini REST directly (no /api call).
 * - Otherwise (web/dev preview without a user key): calls the server route /api/ai/json, falling back to direct if a user key exists.
 */
export async function callAiJson(
  prompt: string,
  schema: object
): Promise<{
  text: string;
  provider: AiProvider;
  path: AiConnectionPath;
  model: string;
  autoSwitchedFrom?: string;
  elapsedMs: number;
}> {
  const startedAt = Date.now();
  await hydrateAiKeys();
  const isNative = isCapacitorNative();
  const userKey = getAiKey('gemini').trim();
  const configuredModel = getGeminiModel();

  if (isNative || userKey || !isServerAiRouteAllowed()) {
    if (!userKey) {
      throw attachAiMeta(
        new Error('No API key set — add your Gemini API key in Settings'),
        'direct',
        configuredModel
      );
    }
    try {
      const res = await callGeminiDirect(configuredModel, prompt, schema, userKey);
      lastUsedAiModel = res.model;
      return {
        text: cleanJsonText(res.text),
        provider: 'gemini',
        path: 'direct',
        model: res.model,
        autoSwitchedFrom: res.autoSwitchedFrom,
        elapsedMs: Date.now() - startedAt,
      };
    } catch (e) {
      const wrapped = new Error(`gemini: ${redactKeys((e as Error).message)}`.slice(0, 420));
      const metaModel = (e as { aiModel?: string })?.aiModel || configuredModel;
      throw attachAiMeta(wrapped, 'direct', metaModel);
    }
  }

  try {
    const res = await callGeminiServer(configuredModel, prompt, schema);
    lastUsedAiModel = res.model;
    return {
      text: cleanJsonText(res.text),
      provider: 'gemini',
      path: 'server',
      model: res.model,
      autoSwitchedFrom: res.autoSwitchedFrom,
      elapsedMs: res.elapsedMs,
    };
  } catch (serverErr) {
    const retryKey = getAiKey('gemini').trim();
    if (retryKey) {
      try {
        const res = await callGeminiDirect(configuredModel, prompt, schema, retryKey);
        lastUsedAiModel = res.model;
        return {
          text: cleanJsonText(res.text),
          provider: 'gemini',
          path: 'direct',
          model: res.model,
          autoSwitchedFrom: res.autoSwitchedFrom,
          elapsedMs: Date.now() - startedAt,
        };
      } catch (directErr) {
        const wrapped = new Error(
          `gemini: ${redactKeys((directErr as Error).message)}`.slice(0, 420)
        );
        const metaModel = (directErr as { aiModel?: string })?.aiModel || configuredModel;
        throw attachAiMeta(wrapped, 'direct', metaModel);
      }
    }
    const wrapped = new Error(`gemini: ${redactKeys((serverErr as Error).message)}`.slice(0, 420));
    throw attachAiMeta(wrapped, 'server', configuredModel);
  }
}

export async function testAiConnection(): Promise<{
  ok: boolean;
  path: AiConnectionPath;
  provider?: AiProvider;
  model: string;
  autoSwitchedFrom?: string;
  elapsedMs: number;
  message: string;
  reason: string;
}> {
  const startedAt = Date.now();
  await hydrateAiKeys();
  const initialModel = getGeminiModel();
  const initialPath: AiConnectionPath =
    isCapacitorNative() || hasSavedAiKey() || !isServerAiRouteAllowed() ? 'direct' : 'server';

  try {
    const { provider, path, model, autoSwitchedFrom, elapsedMs } = await callAiJson(
      'Return {"ok":true}',
      {
        type: 'OBJECT',
        properties: { ok: { type: 'BOOLEAN' } },
        required: ['ok'],
      }
    );
    const switchNote = autoSwitchedFrom ? ` (switched from ${autoSwitchedFrom})` : '';
    return {
      ok: true,
      path,
      provider,
      model,
      autoSwitchedFrom,
      elapsedMs,
      message: `Gemini · ${path} · ${model} · ${Math.round(elapsedMs)}ms${switchNote}`,
      reason: `OK${switchNote}`,
    };
  } catch (err: unknown) {
    const elapsedMs = Date.now() - startedAt;
    const usedPath = (err as { aiPath?: AiConnectionPath })?.aiPath || initialPath;
    const usedModel = (err as { aiModel?: string })?.aiModel || initialModel;
    const reason = classifyAiError(err);
    return {
      ok: false,
      path: usedPath,
      model: usedModel,
      elapsedMs,
      message: `${reason} · path: ${usedPath} · model: ${usedModel} · ${Math.round(elapsedMs)}ms`,
      reason,
    };
  }
}

// Load saved keys (Preferences on the installed app, localStorage on web) as early as possible.
void hydrateAiKeys();
````

## D. DIFF: src/components/SmartAddBar.tsx

````diff
@@ -1,5 +1,5 @@
 import React, { useMemo, useRef, useState } from 'react';
-import { Check, Loader2, Send, Sparkles, X } from 'lucide-react';
+import { Check, KeyRound, Loader2, Send, Sparkles, X } from 'lucide-react';
 import {
   BazarItemMeta,
   BazarListItem,
@@ -27,6 +27,8 @@
 import { toBazarPayload } from '../utils/bazarSmartAdd';
 import { learnMapping } from '../utils/smartAdd';
 import { getLastAiModel, hasAnyAiKey } from '../utils/aiClient';
+import { useAiKeyStatus } from '../hooks/useAiKey';
+import { AiKeySheet } from './AiKeySheet';
 import { normalizeSmartText } from '../utils/smartEntry';
 import {
   UniversalIntent,
@@ -178,8 +180,11 @@
   const [items, setItems] = useState<UniversalSmartItem[] | null>(null);
   const [usedAi, setUsedAi] = useState(false);
   const [usedModel, setUsedModel] = useState('');
-  const [aiError, setAiError] = useState(false);
-  const [aiErrorMessage, setAiErrorMessage] = useState('');
+  // Short, non-error hint shown with the offline result when AI could not run (no key / request failed)
+  const [aiHint, setAiHint] = useState(false);
+  const [aiFailReason, setAiFailReason] = useState('');
+  const [showKeySheet, setShowKeySheet] = useState(false);
+  const { hasKey: hasAiKey } = useAiKeyStatus();
   const [aiImproving, setAiImproving] = useState(false);
   const parseSeqRef = useRef(0);
   const editedIndicesRef = useRef<Set<number>>(new Set());
@@ -221,8 +226,8 @@
     const seq = ++parseSeqRef.current;
     editedIndicesRef.current = new Set();
     removedIndicesRef.current = new Set();
-    setAiError(false);
-    setAiErrorMessage('');
+    setAiHint(false);
+    setAiFailReason('');
     setUsedAi(false);
     setUsedModel('');
 
@@ -240,18 +245,29 @@
     // 1) Show offline detection immediately so the user never waits
     const local = parseUniversalLocal(t, ctx);
     initialKeysRef.current = local.map((it) => it.key);
-    const shouldRunAi = hasAnyAiKey() && needsUniversalAi(local);
+    const aiAvailable = hasAnyAiKey();
+    const shouldRunAi = aiAvailable && needsUniversalAi(local);
+    // No key (and no allowed server route): keep the offline result and just suggest adding a key
+    const missingKeyHint = !aiAvailable && needsUniversalAi(local);
 
     if (local.length > 0) {
       setItems(local);
       setLoading(false);
+      if (missingKeyHint) setAiHint(true);
     } else if (!shouldRunAi) {
       setLoading(false);
       setAiImproving(false);
       onNotify(
-        isEn
+        (isEn
           ? 'Nothing detected. Example: coffee 10, tomato 2 kg 120'
-          : 'কিছু শনাক্ত হয়নি। উদাহরণ: চা ১০, টমেটো ২ কেজি ১২০'
+          : 'কিছু শনাক্ত হয়নি। উদাহরণ: চা ১০, টমেটো ২ কেজি ১২০') +
+          (missingKeyHint
+            ? ` — ${
+                isEn
+                  ? 'Add an AI key in Settings to improve detection'
+                  : 'সেটিংসে AI কী যোগ করলে শনাক্তকরণ আরও ভালো হবে'
+              }`
+            : '')
       );
       return;
     } else {
@@ -316,8 +332,9 @@
           setUsedModel(getLastAiModel());
         }
       } else if (res.aiError) {
-        setAiError(true);
-        setAiErrorMessage(res.aiErrorMessage || '');
+        // Request failed: keep the offline result and show the gentle hint (details: Settings → Test AI connection)
+        setAiHint(true);
+        setAiFailReason(res.aiErrorMessage || '');
         if (!local.length) {
           onNotify(
             isEn
@@ -613,6 +630,19 @@
         />
         <button
           type="button"
+          onClick={() => setShowKeySheet(true)}
+          aria-label={isEn ? 'AI key' : 'AI কী'}
+          title={isEn ? 'AI key' : 'AI কী'}
+          className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl shrink-0 ${
+            hasAiKey
+              ? 'text-emerald-600 dark:text-emerald-400'
+              : 'text-slate-400 dark:text-slate-500'
+          }`}
+        >
+          <KeyRound size={17} />
+        </button>
+        <button
+          type="button"
           onClick={() => void handleParse()}
           disabled={!text.trim() || loading}
           aria-label="Send"
@@ -655,25 +685,30 @@
             </button>
           </div>
 
-          {aiError && (
-            <div className="space-y-0.5">
-              <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
-                {isEn
-                  ? 'AI unavailable, used offline detection.'
-                  : 'AI পাওয়া যায়নি, অফলাইন ডিটেকশন ব্যবহার হয়েছে।'}
-              </p>
-              {(aiErrorMessage || 'Server route not available in this app')
-                .split(' | ')
-                .slice(0, 3)
-                .map((line, i) => (
-                  <p
-                    key={i}
-                    className="text-[10px] text-slate-500 dark:text-slate-400 break-words font-mono leading-snug"
-                  >
-                    {line.slice(0, 220)}
-                  </p>
-                ))}
-            </div>
+          {aiHint && (
+            <button
+              type="button"
+              onClick={() => setShowKeySheet(true)}
+              className="w-full flex items-start gap-1.5 text-left text-[11px] font-medium text-slate-500 dark:text-slate-400"
+            >
+              <KeyRound size={12} className="shrink-0 mt-0.5 text-[#E2136E] dark:text-[#FF4D94]" />
+              <span className="min-w-0">
+                {hasAiKey && aiFailReason ? (
+                  <>
+                    {isEn
+                      ? 'AI could not run, offline result shown. Check Settings → Test AI connection.'
+                      : 'AI চালানো যায়নি, অফলাইন ফলাফল দেখানো হচ্ছে। সেটিংসে "AI সংযোগ পরীক্ষা" দেখুন।'}
+                    <span className="block mt-0.5 text-[10px] font-normal font-mono break-words leading-snug opacity-80">
+                      {aiFailReason.slice(0, 160)}
+                    </span>
+                  </>
+                ) : isEn ? (
+                  'Add an AI key in Settings to improve detection'
+                ) : (
+                  'সেটিংসে AI কী যোগ করলে শনাক্তকরণ আরও ভালো হবে'
+                )}
+              </span>
+            </button>
           )}
 
           {items.map((it) => {
@@ -1242,6 +1277,13 @@
           </div>
         </div>
       )}
+
+      <AiKeySheet
+        open={showKeySheet}
+        isEn={isEn}
+        onClose={() => setShowKeySheet(false)}
+        onNotify={onNotify}
+      />
     </div>
   );
 };
````

## E. DIFF: src/components/SettingsModal.tsx

````diff
@@ -48,13 +48,13 @@
 import {
   AiConnectionPath,
   DEFAULT_GEMINI_MODEL,
-  getAiKey,
   getGeminiModel,
-  hasSavedAiKey,
-  setAiKey,
+  isServerAiRouteAllowed,
   setGeminiModel,
   testAiConnection,
 } from '../utils/aiClient';
+import { useAiKeyStatus } from '../hooks/useAiKey';
+import { AiKeySheet } from './AiKeySheet';
 import {
   CashAccountId,
   CategoryGroupId,
@@ -321,8 +321,9 @@
   const [showCopyBackupFallback, setShowCopyBackupFallback] = useState(false);
 
   // Smart Add AI settings & connection test state (key stored only on device, excluded from backups)
-  const [aiKeyDraft, setAiKeyDraft] = useState<string>(() => getAiKey('gemini'));
-  const [aiHasUserKey, setAiHasUserKey] = useState<boolean>(() => hasSavedAiKey());
+  // The full key is never held in this component: only its masked form (last 4 characters).
+  const { hasKey: aiHasUserKey, masked: aiKeyMasked } = useAiKeyStatus();
+  const [showAiKeySheet, setShowAiKeySheet] = useState(false);
   const [aiModelDraft, setAiModelDraft] = useState<string>(() => getGeminiModel());
   const [aiTesting, setAiTesting] = useState(false);
   const [aiTestResult, setAiTestResult] = useState<{
@@ -331,27 +332,22 @@
     model: string;
     elapsedMs: number;
     message: string;
+    reason: string;
   } | null>(null);
 
   const handleSaveAiSettings = () => {
-    setAiKey('gemini', aiKeyDraft);
     setGeminiModel(aiModelDraft);
-    setAiHasUserKey(hasSavedAiKey());
     setAiModelDraft(getGeminiModel());
     setAiTestResult(null);
     onNotify?.(
       isEn
-        ? 'AI settings saved on this device'
-        : 'AI সেটিংস এই ডিভাইসে সেভ হয়েছে'
+        ? 'AI model saved on this device'
+        : 'AI মডেল এই ডিভাইসে সেভ হয়েছে'
     );
   };
 
   const handleTestAiConnection = async () => {
     if (aiTesting) return;
-    if (aiKeyDraft.trim() !== getAiKey('gemini')) {
-      setAiKey('gemini', aiKeyDraft);
-      setAiHasUserKey(hasSavedAiKey());
-    }
     const cleanModel = aiModelDraft.trim().replace(/^models\//i, '') || DEFAULT_GEMINI_MODEL;
     if (cleanModel !== getGeminiModel()) {
       setGeminiModel(cleanModel);
@@ -367,6 +363,7 @@
         model: res.model,
         elapsedMs: res.elapsedMs,
         message: res.message,
+        reason: res.reason,
       });
     } finally {
       setAiTesting(false);
@@ -2576,7 +2573,7 @@
             )}
           </div>
 
-          {/* Smart Add AI Settings & Connection Test */}
+          {/* AI key / AI কী — Smart Add AI settings & connection test */}
           <div className="p-3.5 rounded-[18px] bg-[#F6F6F8] dark:bg-[#121018] border border-[#ECECF1] dark:border-[#2A2536] space-y-3">
             <div className="flex items-center justify-between gap-2">
               <div className="flex items-center gap-2 min-w-0">
@@ -2589,76 +2586,74 @@
                 />
                 <div className="min-w-0">
                   <p className="text-sm font-semibold text-[#1F2430] dark:text-[#F1EEF5]">
-                    {isEn ? 'Smart Add AI' : 'স্মার্ট অ্যাড AI'}
+                    {isEn ? 'AI key' : 'AI কী'}
                   </p>
                   <p className="text-xs text-[#7A8190] dark:text-slate-400">
                     {isEn
-                      ? 'Android / custom key connects directly to Google Gemini. Stored only on this device, excluded from backups.'
-                      : 'অ্যান্ড্রয়েড অ্যাপে বা নিজস্ব কী দিলে সরাসরি Google Gemini-তে সংযোগ হয়। শুধু এই ডিভাইসে থাকে, ব্যাকআপে যায় না।'}
+                      ? 'Your own Gemini key connects this phone directly to Google Gemini. Stored only on this device, excluded from backups.'
+                      : 'আপনার নিজের Gemini কী দিলে এই ফোন সরাসরি Google Gemini-তে সংযোগ করে। শুধু এই ডিভাইসে থাকে, ব্যাকআপে যায় না।'}
                   </p>
                 </div>
               </div>
-              <span
-                className={`text-[11px] font-bold shrink-0 ${
-                  aiHasUserKey
-                    ? 'text-emerald-600 dark:text-emerald-400'
-                    : isNativeCapacitor()
-                      ? 'text-amber-600 dark:text-amber-400'
-                      : 'text-slate-500 dark:text-slate-400'
-                }`}
+            </div>
+
+            <div className="flex items-center gap-2">
+              <div className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] flex items-center">
+                <span
+                  className={`text-xs font-mono truncate ${
+                    aiHasUserKey
+                      ? 'text-[#1F2430] dark:text-[#F1EEF5]'
+                      : 'text-slate-400 dark:text-slate-500'
+                  }`}
+                >
+                  {aiHasUserKey
+                    ? aiKeyMasked
+                    : isEn
+                      ? isServerAiRouteAllowed()
+                        ? 'No key (using dev server)'
+                        : 'No key saved'
+                      : isServerAiRouteAllowed()
+                        ? 'কী নেই (ডেভ সার্ভার)'
+                        : 'কোনো কী সেভ নেই'}
+                </span>
+              </div>
+              <button
+                type="button"
+                onClick={() => setShowAiKeySheet(true)}
+                className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white whitespace-nowrap"
               >
                 {aiHasUserKey
                   ? isEn
-                    ? 'Direct key'
-                    : 'নিজস্ব কী'
-                  : isNativeCapacitor()
-                    ? isEn
-                      ? 'Key needed'
-                      : 'কী দিন'
-                    : isEn
-                      ? 'Server'
-                      : 'সার্ভার'}
-              </span>
+                    ? 'Change'
+                    : 'বদলান'
+                  : isEn
+                    ? 'Add key'
+                    : 'কী দিন'}
+              </button>
             </div>
 
-            <div className="space-y-2">
-              <div className="space-y-1">
-                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
-                  {isEn ? 'Gemini API key (device only)' : 'Gemini API কী (শুধু এই ডিভাইসে)'}
-                </label>
-                <input
-                  type="password"
-                  value={aiKeyDraft}
-                  onChange={(e) => setAiKeyDraft(e.target.value)}
-                  placeholder={isEn ? 'Paste Gemini API key…' : 'Gemini API কী লিখুন…'}
-                  autoComplete="off"
-                  spellCheck={false}
-                  className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-mono text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
-                />
-              </div>
-              <div className="space-y-1">
-                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
-                  {isEn ? 'AI model' : 'AI মডেল'}
-                </label>
-                <input
-                  type="text"
-                  value={aiModelDraft}
-                  onChange={(e) => setAiModelDraft(e.target.value)}
-                  placeholder={DEFAULT_GEMINI_MODEL}
-                  autoComplete="off"
-                  spellCheck={false}
-                  className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-mono text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
-                />
-              </div>
+            <div className="space-y-1">
+              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
+                {isEn ? 'AI model' : 'AI মডেল'}
+              </label>
+              <input
+                type="text"
+                value={aiModelDraft}
+                onChange={(e) => setAiModelDraft(e.target.value)}
+                placeholder={DEFAULT_GEMINI_MODEL}
+                autoComplete="off"
+                spellCheck={false}
+                className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1C1923] border border-[#ECECF1] dark:border-[#2A2536] text-xs font-mono text-[#1F2430] dark:text-[#F1EEF5] focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
+              />
             </div>
 
             <div className="flex flex-wrap gap-2 pt-0.5">
               <button
                 type="button"
                 onClick={handleSaveAiSettings}
-                className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#FF4D94] text-xs font-bold text-white whitespace-nowrap"
+                className="min-h-[40px] px-4 rounded-xl border border-[#ECECF1] dark:border-[#2A2536] bg-white dark:bg-[#1C1923] text-xs font-bold text-[#1F2430] dark:text-slate-200 whitespace-nowrap"
               >
-                {isEn ? 'Save' : 'সংরক্ষণ'}
+                {isEn ? 'Save model' : 'মডেল সেভ'}
               </button>
               <button
                 type="button"
@@ -2694,25 +2689,35 @@
                 <p className="font-semibold">
                   {aiTestResult.ok
                     ? isEn
-                      ? `Success: ${aiTestResult.message}`
-                      : `সফল: ${aiTestResult.message}`
+                      ? 'Success'
+                      : 'সফল'
                     : isEn
-                      ? `Connection failed (${aiTestResult.path} · ${aiTestResult.model} · ${Math.round(aiTestResult.elapsedMs)}ms)`
-                      : `সংযোগ ব্যর্থ (${aiTestResult.path} · ${aiTestResult.model} · ${Math.round(aiTestResult.elapsedMs)}ms)`}
+                      ? 'Connection failed'
+                      : 'সংযোগ ব্যর্থ'}
+                </p>
+                <p className="text-[11px] font-mono break-words leading-snug">
+                  {isEn ? 'Path' : 'পথ'}: {aiTestResult.path}
+                </p>
+                <p className="text-[11px] font-mono break-words leading-snug">
+                  {isEn ? 'Model' : 'মডেল'}: {aiTestResult.model}
+                </p>
+                <p className="text-[11px] font-mono break-words leading-snug">
+                  {isEn ? 'Time' : 'সময়'}: {Math.round(aiTestResult.elapsedMs)}ms
+                </p>
+                <p className="text-[11px] font-mono break-words leading-snug">
+                  {isEn ? 'Reason' : 'কারণ'}: {aiTestResult.reason.slice(0, 220)}
                 </p>
-                {!aiTestResult.ok &&
-                  aiTestResult.message
-                    .split(' | ')
-                    .slice(0, 3)
-                    .map((line, i) => (
-                      <p key={i} className="text-[10px] font-mono break-words leading-snug opacity-90">
-                        {line.slice(0, 220)}
-                      </p>
-                    ))}
               </div>
             )}
           </div>
 
+          <AiKeySheet
+            open={showAiKeySheet}
+            isEn={isEn}
+            onClose={() => setShowAiKeySheet(false)}
+            onNotify={onNotify}
+          />
+
           {/* Report Link Configuration (রিপোর্ট লিংক) */}
           <form
             onSubmit={handleSaveReportUrl}
````

## F. DIFF: src/components/BazarSmartAddBar.tsx

````diff
@@ -199,22 +199,11 @@
           </div>
 
           {aiError && (
-            <div className="space-y-0.5">
-              <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
-                {isEn ? 'AI unavailable, used offline detection.' : 'AI পাওয়া যায়নি, অফলাইন ডিটেকশন ব্যবহার হয়েছে।'}
-              </p>
-              {(aiErrorMessage || 'No internet / request blocked')
-                .split(' | ')
-                .slice(0, 3)
-                .map((line, i) => (
-                  <p
-                    key={i}
-                    className="text-[10px] text-slate-500 dark:text-slate-400 break-words font-mono leading-snug"
-                  >
-                    {line.slice(0, 220)}
-                  </p>
-                ))}
-            </div>
+            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
+              {isEn
+                ? 'Add an AI key in Settings to improve detection'
+                : 'সেটিংসে AI কী যোগ করলে শনাক্তকরণ আরও ভালো হবে'}
+            </p>
           )}
 
           {items.map((it, idx) => (
````

## G. DIFF: capacitor.config.json

````diff
@@ -12,6 +12,7 @@
     "@capacitor/clipboard",
     "@capacitor/filesystem",
     "@capacitor/local-notifications",
+    "@capacitor/preferences",
     "@capacitor/share"
   ]
 }
````

## H. DIFF: .github/workflows/build-apk.yml

````diff
@@ -37,7 +37,7 @@
 
       - name: Generate Capacitor Android project and sync assets
         run: |
-          npm install --legacy-peer-deps --no-save --no-audit --no-fund @capacitor/core@7 @capacitor/cli@7 @capacitor/android@7 @capacitor/local-notifications@7 @capacitor/filesystem@7 @capacitor/share@7 @capacitor/app@7 @capacitor/app-launcher@7 @capacitor/browser@7 @capacitor/clipboard@7
+          npm install --legacy-peer-deps --no-save --no-audit --no-fund @capacitor/core@7 @capacitor/cli@7 @capacitor/android@7 @capacitor/local-notifications@7 @capacitor/filesystem@7 @capacitor/share@7 @capacitor/app@7 @capacitor/app-launcher@7 @capacitor/browser@7 @capacitor/clipboard@7 @capacitor/preferences@7
           if [ ! -d "android" ]; then
             npx cap add android
           fi
````

## Final step
Run `npm run lint`. Tell me every file you changed. Do not add any `/api` call in the Android app.
