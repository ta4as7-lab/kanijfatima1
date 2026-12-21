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
