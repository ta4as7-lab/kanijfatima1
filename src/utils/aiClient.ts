export type AiProvider = 'gemini' | 'groq';

// Client-side API keys are no longer stored or used; Gemini runs on the server via /api/ai/json.
export function getAiKey(_provider: AiProvider): string {
  return '';
}

export function setAiKey(_provider: AiProvider, _key: string): void {
  /* no-op: Gemini API key is configured server-side via process.env.GEMINI_API_KEY */
}

export function hasAnyAiKey(): boolean {
  return true;
}

const MODEL_STORAGE = 'hisab_smart_add_gemini_model';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5';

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
const TIMEOUT_MS = 30000;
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
  return String(msg || '')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/gsk_[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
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
    if (/model|no longer available|not found.*models\//i.test(detail)) {
      return `Model not found (404) · ${host} · ${took} · HTTP ${status}${suffix}`;
    }
    return `Server endpoint not reachable · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status === 400 && /api[\s_-]?key|invalid[\s_-]?key|unauthorized/i.test(detail)) {
    return `API key rejected (401/403) · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status === 503 && /not configured/i.test(detail)) {
    return `Server AI key not configured · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status >= 500) {
    return `Server endpoint not reachable · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  return `${host} · ${took} · HTTP ${status}${suffix}`;
}

export function classifyAiError(err: unknown): string {
  const msg = short(redactKeys(err instanceof Error ? err.message : String(err || '')), 420);
  if (!msg) return 'Server endpoint not reachable';
  return msg;
}

async function postJsonOnce(
  url: string,
  body: unknown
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
      headers: { 'Content-Type': 'application/json' },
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
    throw Object.assign(
      new Error(`Server endpoint not reachable · ${host} · ${took}${rawDetail ? `: ${rawDetail}` : ''}`),
      { kind: 'network', retryable: true }
    );
  } finally {
    clearTimeout(timer);
  }

  const elapsedMs = Date.now() - startedAt;
  const took = formatDuration(elapsedMs);
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const looksLikeHtml = contentType.includes('text/html') || /^\s*<!doctype|^\s*<html/i.test(text);
  if (!res.ok) {
    const msg = looksLikeHtml
      ? 'Server returned HTML, check VITE_API_BASE'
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
  if (json === null || typeof json?.text !== 'string') {
    if (json === null || looksLikeHtml) {
      throw new Error(
        `Server returned HTML, check VITE_API_BASE · ${host} · ${took} · HTTP ${res.status}`
      );
    }
    throw new Error(
      `Server endpoint not reachable · ${host} · ${took} · HTTP ${res.status}`
    );
  }
  return { status: res.status, json, elapsedMs };
}

async function postJson(
  url: string,
  body: unknown
): Promise<{ status: number; json: any; elapsedMs: number }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await postJsonOnce(url, body);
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

let lastUsedAiModel = '';

export function getLastAiModel(): string {
  return lastUsedAiModel;
}

/**
 * Calls the server-side Gemini endpoint (/api/ai/json) and returns the raw JSON text
 * and model that responded. Errors are sanitized and never include credentials.
 */
export async function callAiJson(
  prompt: string,
  schema: object
): Promise<{
  text: string;
  provider: AiProvider;
  model: string;
  autoSwitchedFrom?: string;
  elapsedMs: number;
}> {
  const startedAt = Date.now();
  const configuredModel = getGeminiModel();
  try {
    const { json, elapsedMs } = await postJson(SERVER_AI_URL, {
      prompt,
      schema,
      model: configuredModel,
    });
    const usedModel = typeof json.model === 'string' && json.model ? json.model : configuredModel;
    lastUsedAiModel = usedModel;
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
      text: String(json.text).replace(/```json|```/g, '').trim(),
      provider: 'gemini',
      model: usedModel,
      autoSwitchedFrom,
      elapsedMs: typeof json.elapsedMs === 'number' ? json.elapsedMs : elapsedMs,
    };
  } catch (e) {
    throw new Error(`gemini: ${redactKeys((e as Error).message)}`.slice(0, 420));
  } finally {
    void startedAt;
  }
}

export async function testAiConnection(): Promise<{
  ok: boolean;
  provider?: AiProvider;
  model?: string;
  autoSwitchedFrom?: string;
  elapsedMs?: number;
  message: string;
}> {
  const startedAt = Date.now();
  try {
    const { provider, model, autoSwitchedFrom, elapsedMs } = await callAiJson(
      'Return {"ok":true}',
      {
        type: 'OBJECT',
        properties: { ok: { type: 'BOOLEAN' } },
        required: ['ok'],
      }
    );
    const switchNote = autoSwitchedFrom ? ` (fallback from ${autoSwitchedFrom})` : '';
    return {
      ok: true,
      provider,
      model,
      autoSwitchedFrom,
      elapsedMs,
      message: `Gemini (${model}) connected in ${Math.round(elapsedMs)}ms${switchNote}`,
    };
  } catch (err: unknown) {
    const elapsedMs = Date.now() - startedAt;
    return {
      ok: false,
      elapsedMs,
      message: classifyAiError(err),
    };
  }
}
