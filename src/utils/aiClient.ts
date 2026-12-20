export type AiProvider = 'gemini' | 'groq';

const KEY_STORAGE: Record<AiProvider, string> = {
  gemini: 'hisab_smart_add_gemini_key',
  groq: 'hisab_smart_add_groq_key',
};

export function getAiKey(provider: AiProvider): string {
  try {
    return localStorage.getItem(KEY_STORAGE[provider]) || '';
  } catch {
    return '';
  }
}

export function setAiKey(provider: AiProvider, key: string): void {
  try {
    if (key.trim()) localStorage.setItem(KEY_STORAGE[provider], key.trim());
    else localStorage.removeItem(KEY_STORAGE[provider]);
  } catch {
    /* ignore */
  }
}

export function hasAnyAiKey(): boolean {
  return Boolean(getAiKey('gemini') || getAiKey('groq'));
}

const MODEL_STORAGE = 'hisab_smart_add_gemini_model';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5';

export function getGeminiModel(): string {
  try {
    const saved = (localStorage.getItem(MODEL_STORAGE) || '').trim();
    return saved.replace(/^models\//i, '') || DEFAULT_GEMINI_MODEL;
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

const GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
const TIMEOUT_MS = 30000;
const MAX_OUTPUT_TOKENS = 400;
const MAX_RETRIES = 1; // 1 automatic retry (2 total attempts)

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
  const geminiKey = getAiKey('gemini');
  const groqKey = getAiKey('groq');
  if (geminiKey) out = out.split(geminiKey).join('[REDACTED]');
  if (groqKey) out = out.split(groqKey).join('[REDACTED]');
  return out;
}

function isOwnApiRoute(url: string): boolean {
  const u = url.trim();
  if (u.startsWith('/api/') || u === '/api') return true;
  try {
    const parsed = new URL(u);
    return (
      typeof window !== 'undefined' &&
      parsed.host === window.location.host &&
      parsed.pathname.startsWith('/api')
    );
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
    if (isOwnApiRoute(url)) {
      return `Server endpoint not reachable · ${host} · ${took} · HTTP ${status}${suffix}`;
    }
    return `Model not found (404) · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (status === 400 && /api[\s_-]?key|invalid[\s_-]?key|unauthorized/i.test(detail)) {
    return `API key rejected (401/403) · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  if (isOwnApiRoute(url) && status >= 500) {
    return `Server endpoint not reachable · ${host} · ${took} · HTTP ${status}${suffix}`;
  }
  return `${host} · ${took} · HTTP ${status}${suffix}`;
}

export function classifyAiError(err: unknown): string {
  const msg = short(redactKeys(err instanceof Error ? err.message : String(err || '')), 420);
  if (!msg) return 'No internet / request blocked';
  if (/no (?:ai|api|gemini) key/i.test(msg)) return 'No API key set';
  return msg;
}

async function postJsonOnce(
  url: string,
  headers: Record<string, string>,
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
        new Error(`Server endpoint not reachable · ${host} · ${took}${rawDetail ? `: ${rawDetail}` : ''}`),
        { kind: 'network', retryable: false }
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
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }
  if (!res.ok) {
    const msg = json?.error?.message || json?.message || text || res.statusText || '';
    const retryable = res.status === 429 || res.status === 500 || res.status === 503;
    throw Object.assign(new Error(formatHttpError(url, res.status, String(msg), elapsedMs)), {
      status: res.status,
      retryable,
    });
  }
  if (json === null) {
    const detail = short(redactKeys(text), 120);
    if (isOwnApiRoute(url) || /^\s*<!doctype|^\s*<html/i.test(text)) {
      throw new Error(`Server endpoint not reachable · ${host} · ${took} · HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
    }
    throw new Error(`Unexpected response · ${host} · ${took} · HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return { status: res.status, json, elapsedMs };
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown
): Promise<{ status: number; json: any; elapsedMs: number }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await postJsonOnce(url, headers, body);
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

function parseGeminiVersion(id: string): [number, number] {
  const m = /gemini-(\d+)(?:\.(\d+))?/i.exec(id);
  if (!m) return [0, 0];
  return [Number(m[1]) || 0, Number(m[2]) || 0];
}

function pickNewestGeminiModel(models: Array<{ name?: string; supportedGenerationMethods?: string[] }>): string | null {
  const usable = models
    .filter(
      (m) =>
        typeof m?.name === 'string' &&
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent')
    )
    .map((m) => String(m.name).replace(/^models\//i, '').trim())
    .filter((id) => Boolean(id) && !/embedding|imagen|veo|tts|audio|live|aqa|robotics|computer-use|image-generation/i.test(id));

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
    const aExact = /-\d{3}$/.test(a) ? 1 : 0;
    const bExact = /-\d{3}$/.test(b) ? 1 : 0;
    if (aExact !== bExact) return aExact - bExact;
    return a.length - b.length;
  });

  return sorted[0] || null;
}

async function discoverLatestGeminiModel(key: string, excludeId?: string): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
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

async function callGeminiModelOnce(
  model: string,
  prompt: string,
  schema: object,
  key: string,
  includeThinking: boolean
): Promise<string> {
  const generationConfig: Record<string, unknown> = {
    temperature: 0.1,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    responseMimeType: 'application/json',
    responseSchema: schema,
  };
  if (includeThinking && /^gemini-(?:2\.5|3)/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }
  const { json } = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { 'x-goog-api-key': key },
    {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig,
    }
  );
  const text: string =
    json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
  if (!text) throw new Error(`Empty response from Gemini (${model})`);
  return text;
}

async function callGeminiWithOptionalThinking(
  model: string,
  prompt: string,
  schema: object,
  key: string
): Promise<string> {
  const wantsThinkingOff = /^gemini-(?:2\.5|3)/i.test(model);
  try {
    return await callGeminiModelOnce(model, prompt, schema, key, wantsThinkingOff);
  } catch (err: unknown) {
    const st = (err as { status?: number })?.status;
    const msg = err instanceof Error ? err.message : '';
    const isKeyErr = /api[\s_-]?key|invalid[\s_-]?key|unauthorized/i.test(msg);
    if (wantsThinkingOff && st === 400 && !isKeyErr) {
      // Retry once without optional thinkingConfig field
      return await callGeminiModelOnce(model, prompt, schema, key, false);
    }
    throw err;
  }
}

async function callGemini(
  prompt: string,
  schema: object,
  key: string
): Promise<{ text: string; model: string; autoSwitchedFrom?: string }> {
  const configuredModel = getGeminiModel();
  try {
    const text = await callGeminiWithOptionalThinking(configuredModel, prompt, schema, key);
    return { text, model: configuredModel };
  } catch (e) {
    const st = (e as { status?: number }).status;
    const msg = e instanceof Error ? e.message : '';
    const isModelMissing =
      st === 404 || /no longer available|model not found/i.test(msg);
    if (!isModelMissing) {
      throw e;
    }
    // Automatic recovery: list available models, save newest flash/generateContent model, retry once
    const discovered = await discoverLatestGeminiModel(key, configuredModel);
    if (!discovered) {
      throw e;
    }
    setGeminiModel(discovered);
    const text = await callGeminiWithOptionalThinking(discovered, prompt, schema, key);
    return { text, model: discovered, autoSwitchedFrom: configuredModel };
  }
}

async function callGroq(
  prompt: string,
  schema: object,
  key: string
): Promise<{ text: string; model: string }> {
  let lastErr: Error = new Error('Groq failed');
  const content = `${prompt}
Return ONLY valid JSON matching schema (uppercase types): ${JSON.stringify(schema)}`;
  for (const model of GROQ_MODELS) {
    try {
      const { json } = await postJson(
        'https://api.groq.com/openai/v1/chat/completions',
        { Authorization: `Bearer ${key}` },
        {
          model,
          temperature: 0.1,
          max_tokens: MAX_OUTPUT_TOKENS,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content }],
        }
      );
      const text: string = json?.choices?.[0]?.message?.content || '';
      if (!text) throw new Error('Empty response from Groq');
      return { text, model };
    } catch (e) {
      lastErr = e as Error;
      const st = (e as { status?: number }).status;
      const kind = (e as { kind?: string }).kind;
      if (st === 400 || st === 401 || st === 403) break;
      if (kind === 'timeout' || kind === 'network') break;
    }
  }
  throw lastErr;
}

let lastUsedAiModel = '';

export function getLastAiModel(): string {
  return lastUsedAiModel;
}

/**
 * Calls every provider that has a saved key, one after another, until one works.
 * Returns the raw JSON text and the model that responded.
 * The key is never included in any message.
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
  const order: AiProvider[] = [];
  if (getAiKey('gemini')) order.push('gemini');
  if (getAiKey('groq')) order.push('groq');
  if (!order.length) throw new Error('No API key set');
  const errors: string[] = [];
  for (const p of order) {
    const startedAt = Date.now();
    try {
      if (p === 'gemini') {
        const res = await callGemini(prompt, schema, getAiKey('gemini'));
        lastUsedAiModel = res.model;
        return {
          text: res.text.replace(/```json|```/g, '').trim(),
          provider: p,
          model: res.model,
          autoSwitchedFrom: res.autoSwitchedFrom,
          elapsedMs: Date.now() - startedAt,
        };
      }
      const res = await callGroq(prompt, schema, getAiKey('groq'));
      lastUsedAiModel = res.model;
      return {
        text: res.text.replace(/```json|```/g, '').trim(),
        provider: p,
        model: res.model,
        elapsedMs: Date.now() - startedAt,
      };
    } catch (e) {
      errors.push(`${p}: ${redactKeys((e as Error).message)}`);
    }
  }
  throw new Error(errors.join(' | ').slice(0, 420));
}

export async function testAiConnection(): Promise<{
  ok: boolean;
  provider?: AiProvider;
  model?: string;
  autoSwitchedFrom?: string;
  elapsedMs?: number;
  message: string;
}> {
  if (!hasAnyAiKey()) {
    return { ok: false, message: 'No API key set' };
  }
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
    const label = provider === 'gemini' ? 'Gemini' : 'Groq';
    const switchNote = autoSwitchedFrom
      ? ` (switched from ${autoSwitchedFrom})`
      : '';
    return {
      ok: true,
      provider,
      model,
      autoSwitchedFrom,
      elapsedMs,
      message: `${label} (${model}) connected in ${Math.round(elapsedMs)}ms${switchNote}`,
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
