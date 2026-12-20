import { BazarUnit } from '../types';
import { getGeminiKey, setGeminiKey } from './smartAdd';
import { parseBazarSmartInput, BazarSmartLine } from './bazarSmartParser';

export { getGeminiKey, setGeminiKey };

export interface BazarSmartItem {
  raw?: string;
  name: string;
  nameText?: string;
  qty: number | null;
  unit: BazarUnit | null;
  price: number | null;
}

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];

const VALID_UNITS = new Set<BazarUnit>([
  'g',
  'kg',
  'l',
  'ml',
  'pcs',
  'hali',
  'dozen',
  'packet',
  'bundle',
]);

function sanitizeErrorMessage(msg: string, apiKey: string): string {
  let out = msg;
  if (apiKey) out = out.split(apiKey).join('[REDACTED]');
  out = out.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
  return out;
}

export function parseBazarLocal(text: string): BazarSmartItem[] {
  const lines: BazarSmartLine[] = parseBazarSmartInput(text);
  return lines.map((l) => ({
    raw: l.raw,
    name: l.nameText,
    nameText: l.nameText,
    qty: l.qty,
    unit: l.unit,
    price: l.price,
  }));
}

export async function parseBazarWithGemini(
  text: string,
  apiKey?: string
): Promise<BazarSmartItem[]> {
  const key = (apiKey ?? getGeminiKey()).trim();
  if (!key) {
    throw new Error('HTTP 400: API key is required');
  }

  const prompt = `You parse grocery or bazar shopping list sentences (Bengali, English, or mixed) into items.
Text to parse:
${text}

For each grocery/bazar item, return:
- name: string (item name)
- qty: number or null (quantity)
- unit: string or null (one of: g, kg, l, ml, pcs, hali, dozen, packet, bundle)
- price: number or null (price in Taka)

Return JSON with format:
{
  "items": [
    { "name": "...", "qty": 1, "unit": "kg", "price": 80 }
  ]
}`;

  const body = {
    contents: [
      {
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
    },
  };

  let lastError: Error = new Error('Network/timeout');

  for (const model of GEMINI_MODELS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      let res: Response;
      try {
        res = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key,
            },
            body: JSON.stringify(body),
            signal: ctrl.signal,
          }
        );
      } catch {
        lastError = new Error('Network/timeout');
        continue;
      }

      if (!res.ok) {
        const ct = res.headers.get('content-type') || '';
        const errJson = ct.toLowerCase().includes('json')
          ? await res.json().catch(() => null)
          : null;
        const msg = sanitizeErrorMessage(String(errJson?.error?.message || ''), key);
        const err = new Error(`HTTP ${res.status}: ${msg}`);
        if (res.status === 400 || res.status === 403) {
          throw err;
        }
        if ([404, 429, 500, 503].includes(res.status)) {
          lastError = err;
          continue;
        }
        throw err;
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('json')) {
        throw new Error('Unexpected non-JSON response');
      }

      const data = await res.json();
      const rawText = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      const cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        parsed = { items: [] };
      }
      const rawItems: Array<Record<string, unknown>> = Array.isArray(parsed)
        ? (parsed as Array<Record<string, unknown>>)
        : Array.isArray((parsed as { items?: unknown })?.items)
          ? ((parsed as { items: Array<Record<string, unknown>> }).items)
          : [];

      const out: BazarSmartItem[] = [];
      rawItems.forEach((it) => {
        const name = String(it.name || '').trim();
        if (!name) return;
        const qtyNum = it.qty !== null && it.qty !== undefined ? Number(it.qty) : null;
        const qty = Number.isFinite(qtyNum) && (qtyNum as number) > 0 ? (qtyNum as number) : null;
        const rawUnit = String(it.unit || '').toLowerCase().trim();
        const unit = VALID_UNITS.has(rawUnit as BazarUnit) ? (rawUnit as BazarUnit) : null;
        const priceNum = it.price !== null && it.price !== undefined ? Number(it.price) : null;
        const price = Number.isFinite(priceNum) && (priceNum as number) > 0 ? (priceNum as number) : null;
        out.push({
          raw: name,
          name,
          nameText: name,
          qty,
          unit,
          price,
        });
      });
      return out;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

export async function smartParseBazar(
  text: string,
  apiKey?: string
): Promise<{
  items: BazarSmartItem[];
  usedAi: boolean;
  aiError?: boolean;
  aiErrorMessage?: string;
}> {
  const local = parseBazarLocal(text);
  const key = (apiKey ?? getGeminiKey()).trim();
  if (!key) {
    return { items: local, usedAi: false };
  }
  try {
    const ai = await parseBazarWithGemini(text, key);
    if (ai.length) return { items: ai, usedAi: true };
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      items: local,
      usedAi: false,
      aiError: true,
      aiErrorMessage: sanitizeErrorMessage(rawMsg, key),
    };
  }
  return { items: local, usedAi: false };
}
