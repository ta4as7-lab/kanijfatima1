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

function short(s: string, n = 100): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, n);
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown
): Promise<{ status: number; json: any }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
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
  } catch {
    throw new Error('Network/timeout');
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
    const msg = json?.error?.message || json?.message || short(text, 80);
    throw Object.assign(new Error(`HTTP ${res.status}: ${short(String(msg), 90)}`), {
      status: res.status,
    });
  }
  if (json === null) {
    throw new Error(`Non-JSON response: ${short(text, 80)}`);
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
      if (!text) throw new Error('Empty response');
      return text;
    } catch (e) {
      lastErr = e as Error;
      const st = (e as { status?: number }).status;
      if (st === 400 || st === 401 || st === 403) break; // key problem: do not try other models
      if (lastErr.message === 'Network/timeout') break; // other models will not help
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
      if (!text) throw new Error('Empty response');
      return text;
    } catch (e) {
      lastErr = e as Error;
      const st = (e as { status?: number }).status;
      if (st === 400 || st === 401 || st === 403) break;
      if (lastErr.message === 'Network/timeout') break;
    }
  }
  throw lastErr;
}

/**
 * Calls every provider that has a saved key, one after another, until one works.
 * Returns the raw JSON text. Throws one short combined error when all fail.
 * The key is never included in any message.
 */
export async function callAiJson(
  prompt: string,
  schema: object
): Promise<{ text: string; provider: AiProvider }> {
  const order: AiProvider[] = [];
  if (getAiKey('gemini')) order.push('gemini');
  if (getAiKey('groq')) order.push('groq');
  if (!order.length) throw new Error('No AI key saved');
  const errors: string[] = [];
  for (const p of order) {
    try {
      const text =
        p === 'gemini'
          ? await callGemini(prompt, schema, getAiKey('gemini'))
          : await callGroq(prompt, schema, getAiKey('groq'));
      return { text: text.replace(/```json|```/g, '').trim(), provider: p };
    } catch (e) {
      errors.push(`${p}: ${(e as Error).message}`);
    }
  }
  throw new Error(errors.join(' | ').slice(0, 220));
}
