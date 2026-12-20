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

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];
const GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
const TIMEOUT_MS = 20000;

function short(s: string, n = 120): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, n);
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

function formatHttpError(url: string, status: number, rawMessage: string): string {
  const detail = short(redactKeys(rawMessage), 120);
  const suffix = detail ? `: ${detail}` : '';
  if (status === 401 || status === 403) {
    return `API key rejected (401/403) · HTTP ${status}${suffix}`;
  }
  if (status === 429) {
    return `Quota or rate limit (429) · HTTP ${status}${suffix}`;
  }
  if (status === 404) {
    if (isOwnApiRoute(url)) {
      return `Server endpoint not reachable · HTTP ${status}${suffix}`;
    }
    return `Model not found (404) · HTTP ${status}${suffix}`;
  }
  if (status === 400 && /api[\s_-]?key|invalid[\s_-]?key|unauthorized/i.test(detail)) {
    return `API key rejected (401/403) · HTTP ${status}${suffix}`;
  }
  if (isOwnApiRoute(url) && status >= 500) {
    return `Server endpoint not reachable · HTTP ${status}${suffix}`;
  }
  return `HTTP ${status}${suffix}`;
}

export function classifyAiError(err: unknown): string {
  const msg = short(redactKeys(err instanceof Error ? err.message : String(err || '')), 420);
  if (!msg) return 'No internet / request blocked';
  if (/no (?:ai|api|gemini) key/i.test(msg)) return 'No API key set';
  return msg;
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown
): Promise<{ status: number; json: any }> {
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
    const rawDetail = short(redactKeys(err instanceof Error ? err.message : String(err || '')), 120);
    if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
      throw Object.assign(
        new Error(`Request timed out (${TIMEOUT_MS / 1000}s)${rawDetail ? `: ${rawDetail}` : ''}`),
        { kind: 'timeout' }
      );
    }
    if (isOwnApiRoute(url)) {
      throw Object.assign(
        new Error(`Server endpoint not reachable${rawDetail ? `: ${rawDetail}` : ''}`),
        { kind: 'network' }
      );
    }
    throw Object.assign(
      new Error(`No internet / request blocked${rawDetail ? `: ${rawDetail}` : ''}`),
      { kind: 'network' }
    );
  } finally {
    clearTimeout(timer);
  }
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }
  if (!res.ok) {
    const msg = json?.error?.message || json?.message || text || res.statusText || '';
    throw Object.assign(new Error(formatHttpError(url, res.status, String(msg))), {
      status: res.status,
    });
  }
  if (json === null) {
    const detail = short(redactKeys(text), 120);
    if (isOwnApiRoute(url) || /^\s*<!doctype|^\s*<html/i.test(text)) {
      throw new Error(`Server endpoint not reachable · HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
    }
    throw new Error(`Unexpected response · HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return { status: res.status, json };
}

async function callGemini(prompt: string, schema: object, key: string): Promise<string> {
  let lastErr: Error = new Error('Gemini failed');
  for (const model of GEMINI_MODELS) {
    try {
      const { json } = await postJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        { 'x-goog-api-key': key },
        {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: schema,
          },
        }
      );
      const text: string =
        json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
      if (!text) throw new Error('Empty response from Gemini');
      return text;
    } catch (e) {
      lastErr = e as Error;
      const st = (e as { status?: number }).status;
      const kind = (e as { kind?: string }).kind;
      if (st === 400 || st === 401 || st === 403) break; // key problem: do not try other models
      if (kind === 'timeout' || kind === 'network') break; // other models will not help
    }
  }
  throw lastErr;
}

async function callGroq(prompt: string, schema: object, key: string): Promise<string> {
  let lastErr: Error = new Error('Groq failed');
  const content = `${prompt}

Return ONLY one valid JSON object (no markdown, no explanation) that follows this JSON schema (types are written in uppercase):
${JSON.stringify(schema)}`;
  for (const model of GROQ_MODELS) {
    try {
      const { json } = await postJson(
        'https://api.groq.com/openai/v1/chat/completions',
        { Authorization: `Bearer ${key}` },
        {
          model,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content }],
        }
      );
      const text: string = json?.choices?.[0]?.message?.content || '';
      if (!text) throw new Error('Empty response from Groq');
      return text;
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

/**
 * Calls every provider that has a saved key, one after another, until one works.
 * Returns the raw JSON text. Throws one clear combined error when all fail.
 * The key is never included in any message.
 */
export async function callAiJson(
  prompt: string,
  schema: object
): Promise<{ text: string; provider: AiProvider }> {
  const order: AiProvider[] = [];
  if (getAiKey('gemini')) order.push('gemini');
  if (getAiKey('groq')) order.push('groq');
  if (!order.length) throw new Error('No API key set');
  const errors: string[] = [];
  for (const p of order) {
    try {
      const text =
        p === 'gemini'
          ? await callGemini(prompt, schema, getAiKey('gemini'))
          : await callGroq(prompt, schema, getAiKey('groq'));
      return { text: text.replace(/```json|```/g, '').trim(), provider: p };
    } catch (e) {
      errors.push(`${p}: ${redactKeys((e as Error).message)}`);
    }
  }
  throw new Error(errors.join(' | ').slice(0, 420));
}

export async function testAiConnection(): Promise<{
  ok: boolean;
  provider?: AiProvider;
  message: string;
}> {
  if (!hasAnyAiKey()) {
    return { ok: false, message: 'No API key set' };
  }
  try {
    const { provider } = await callAiJson('Return JSON {"ok":true}.', {
      type: 'OBJECT',
      properties: { ok: { type: 'BOOLEAN' } },
      required: ['ok'],
    });
    const label = provider === 'gemini' ? 'Gemini' : 'Groq';
    return { ok: true, provider, message: `${label} connected` };
  } catch (err: unknown) {
    return { ok: false, message: classifyAiError(err) };
  }
}
