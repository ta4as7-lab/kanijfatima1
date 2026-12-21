export type AiProvider = 'gemini' | 'groq';
export type AiConnectionPath = 'server';

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const SERVER_AI_URL = `${API_BASE}/api/ai/json`;
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_TOTAL_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_RETRIES = 1;
const RETRY_DELAY_MS = 400;
const PROXY_DISABLED_MESSAGE =
  'AI is blocked in this preview (AI Studio proxy). It works in the installed app / deployed site.';

function isProxyGenerationDisabled(raw: unknown): boolean {
  return String(raw || '').includes('PROXY_GENERATION_DISABLED');
}

/**
 * All Gemini requests run through the app server (/api/ai/json).
 * On web builds this uses the same-origin Express server; in native wrappers it requires VITE_API_BASE.
 */
export function isServerAiRouteAllowed(): boolean {
  if (isCapacitorNative()) {
    return Boolean(API_BASE);
  }
  return true;
}

/** True when the server-side AI endpoint can be called. */
export function hasAnyAiKey(): boolean {
  return isServerAiRouteAllowed();
}

const MODEL_STORAGE = 'hisab_smart_add_gemini_model';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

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

function short(s: string, n = 120): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, n);
}

function getHost(url: string): string {
  try {
    return new URL(
      url,
      typeof window !== 'undefined' ? window.location.origin : 'https://invalid.local'
    ).host;
  } catch {
    return 'unknown-host';
  }
}

function formatDuration(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
}

function redactPatterns(msg: string): string {
  return String(msg || '')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/gsk_[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
}

function formatHttpError(
  url: string,
  status: number,
  rawMessage: string,
  elapsedMs: number
): string {
  const host = getHost(url);
  const took = formatDuration(elapsedMs);
  const detail = short(redactPatterns(rawMessage), 120);
  const suffix = detail ? `: ${detail}` : '';
  if (status === 401 || status === 403) {
    return `API key rejected (401/403) · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status === 429) {
    return `Quota or rate limit (429) · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status === 404) {
    if (!/model|no longer available|not found.*models\//i.test(detail)) {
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
  if (status >= 500) {
    return `Server error · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  return `${host} · ${took} · HTTP ${status}${suffix}`;
}

export function classifyAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (isProxyGenerationDisabled(raw) || raw.includes(PROXY_DISABLED_MESSAGE)) {
    return PROXY_DISABLED_MESSAGE;
  }
  const msg = short(redactPatterns(raw), 420);
  if (!msg) return 'No internet / request blocked';
  return msg;
}

function attachAiMeta(err: unknown, path: AiConnectionPath, model: string): Error {
  const base = err instanceof Error ? err : new Error(String(err || 'AI request failed'));
  return Object.assign(base, { aiPath: path, aiModel: model });
}

interface CallAiOptions {
  timeoutMs?: number;
  maxRetries?: number;
  maxOutputTokens?: number;
}

async function postServerOnce(
  body: unknown,
  timeoutMs: number
): Promise<{ status: number; json: any; elapsedMs: number }> {
  const startedAt = Date.now();
  const host = getHost(SERVER_AI_URL);
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);

  let res: Response;
  let text: string;
  try {
    res = await fetch(SERVER_AI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    text = await res.text();
  } catch (err: unknown) {
    const elapsedMs = Date.now() - startedAt;
    const took = formatDuration(elapsedMs);
    const rawMsg = err instanceof Error ? err.message : String(err || '');
    if (isProxyGenerationDisabled(rawMsg)) {
      throw Object.assign(new Error(PROXY_DISABLED_MESSAGE), {
        kind: 'proxy_disabled',
        retryable: false,
      });
    }
    const rawDetail = short(redactPatterns(rawMsg), 120);
    if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
      throw Object.assign(
        new Error(
          `Request timed out (${Math.max(1, Math.round(timeoutMs / 1000))}s) · ${host} · ${took}${rawDetail ? `: ${rawDetail}` : ''}`
        ),
        { kind: 'timeout', retryable: false }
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

  if (isProxyGenerationDisabled(text)) {
    throw Object.assign(new Error(PROXY_DISABLED_MESSAGE), {
      status: res.status,
      kind: 'proxy_disabled',
      retryable: false,
    });
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const looksLikeHtml = contentType.includes('text/html') || /^\s*<!doctype|^\s*<html/i.test(text);

  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }

  if (json === null || looksLikeHtml) {
    throw Object.assign(
      new Error(`Server returned HTML, check VITE_API_BASE · ${host} · ${took} · HTTP ${res.status}`),
      { status: res.status, kind: 'server_unavailable', retryable: false }
    );
  }

  if (!res.ok) {
    const msg =
      (typeof json?.error === 'string' ? json.error : json?.error?.message) ||
      json?.message ||
      text ||
      res.statusText ||
      '';
    if (isProxyGenerationDisabled(msg)) {
      throw Object.assign(new Error(PROXY_DISABLED_MESSAGE), {
        status: res.status,
        kind: 'proxy_disabled',
        retryable: false,
      });
    }
    const neverRetry =
      res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404;
    const retryable = !neverRetry && (res.status === 429 || res.status >= 500);
    throw Object.assign(new Error(formatHttpError(SERVER_AI_URL, res.status, String(msg), elapsedMs)), {
      status: res.status,
      retryable,
    });
  }

  if (typeof json?.text !== 'string') {
    throw Object.assign(
      new Error(`Server route not available in this app · ${host} · ${took} · HTTP ${res.status}`),
      { status: res.status, kind: 'server_unavailable', retryable: false }
    );
  }

  if (isProxyGenerationDisabled(json.text)) {
    throw Object.assign(new Error(PROXY_DISABLED_MESSAGE), {
      status: res.status,
      kind: 'proxy_disabled',
      retryable: false,
    });
  }

  return { status: res.status, json, elapsedMs };
}

let lastUsedAiModel = '';

export function getLastAiModel(): string {
  return lastUsedAiModel;
}

function cleanJsonText(raw: string): string {
  return raw.replace(/```json|```/g, '').trim();
}

/**
 * Sends a structured JSON AI prompt exclusively to the server route (/api/ai/json).
 */
export async function callAiJson(
  prompt: string,
  schema: object,
  options?: CallAiOptions
): Promise<{
  text: string;
  provider: AiProvider;
  path: AiConnectionPath;
  model: string;
  autoSwitchedFrom?: string;
  elapsedMs: number;
}> {
  const configuredModel = getGeminiModel();
  if (!isServerAiRouteAllowed()) {
    throw attachAiMeta(
      new Error('Server endpoint not configured (VITE_API_BASE is empty)'),
      'server',
      configuredModel
    );
  }

  const requestedTimeoutMs =
    typeof options?.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  const totalBudgetMs = Math.min(requestedTimeoutMs, MAX_TOTAL_TIMEOUT_MS);
  const deadline = Date.now() + totalBudgetMs;
  const maxRetries =
    typeof options?.maxRetries === 'number' && options.maxRetries >= 0
      ? options.maxRetries
      : DEFAULT_MAX_RETRIES;

  const payload: Record<string, unknown> = {
    prompt,
    schema,
    model: configuredModel,
    timeoutMs: totalBudgetMs,
  };
  if (typeof options?.maxOutputTokens === 'number' && options.maxOutputTokens > 0) {
    payload.maxOutputTokens = options.maxOutputTokens;
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      lastErr = new Error(`Request timed out (${Math.max(1, Math.round(totalBudgetMs / 1000))}s)`);
      break;
    }

    try {
      const { json, elapsedMs } = await postServerOnce(payload, remainingMs);
      const usedModel =
        typeof json.model === 'string' && json.model ? json.model : configuredModel;
      const autoSwitchedFrom =
        typeof json.autoSwitchedFrom === 'string' && json.autoSwitchedFrom
          ? json.autoSwitchedFrom
          : configuredModel && usedModel && configuredModel !== usedModel
            ? configuredModel
            : undefined;
      if (autoSwitchedFrom && usedModel) {
        setGeminiModel(usedModel);
      }
      lastUsedAiModel = usedModel;
      return {
        text: cleanJsonText(String(json.text)),
        provider: 'gemini',
        path: 'server',
        model: usedModel,
        autoSwitchedFrom,
        elapsedMs: typeof json.elapsedMs === 'number' ? json.elapsedMs : elapsedMs,
      };
    } catch (err: unknown) {
      const kind = (err as { kind?: string })?.kind;
      const errMsg = err instanceof Error ? err.message : String(err || '');
      if (kind === 'proxy_disabled' || isProxyGenerationDisabled(errMsg)) {
        throw attachAiMeta(new Error(PROXY_DISABLED_MESSAGE), 'server', configuredModel);
      }

      lastErr = err;
      const status = (err as { status?: number })?.status;
      const neverRetry = status === 400 || status === 401 || status === 403 || status === 404;
      const retryable = !neverRetry && Boolean((err as { retryable?: boolean })?.retryable);
      const timeLeftForRetry = deadline - Date.now();

      if (!retryable || attempt >= maxRetries || timeLeftForRetry <= RETRY_DELAY_MS + 100) {
        const wrapped = new Error(`gemini: ${redactPatterns(errMsg)}`.slice(0, 420));
        throw attachAiMeta(wrapped, 'server', configuredModel);
      }
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }

  const finalMsg =
    lastErr instanceof Error ? lastErr.message : String(lastErr || 'AI request failed');
  if (isProxyGenerationDisabled(finalMsg)) {
    throw attachAiMeta(new Error(PROXY_DISABLED_MESSAGE), 'server', configuredModel);
  }
  const wrapped = new Error(`gemini: ${redactPatterns(finalMsg)}`.slice(0, 420));
  throw attachAiMeta(wrapped, 'server', configuredModel);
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
  const initialModel = getGeminiModel();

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
    const usedModel = (err as { aiModel?: string })?.aiModel || initialModel;
    const reason = classifyAiError(err);
    return {
      ok: false,
      path: 'server',
      model: usedModel,
      elapsedMs,
      message: `${reason} · path: server · model: ${usedModel} · ${Math.round(elapsedMs)}ms`,
      reason,
    };
  }
}
