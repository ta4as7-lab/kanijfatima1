import {
  BazarCatalogLevel3,
  BazarItemMeta,
  BazarListItem,
  BazarUnit,
  Language,
} from '../types';
import { parseBazarSmartInput, BazarSmartLine } from './bazarSmartParser';
import {
  buildQueryVariants,
  BUILTIN_L3,
  normalizeBazarSearchText,
  ResolvedBazarCatalog,
} from './bazarCatalog';
import { getGeminiKey } from './smartEntry';

export interface BazarSmartItem {
  raw?: string;
  name: string;
  nameText?: string;
  nameBn?: string;
  nameEn?: string;
  qty: number | null;
  unit: BazarUnit | null;
  price: number | null;
  shopName?: string | null;
  catalogId?: string;
  l1Id?: string;
  l2Id?: string;
  isNew?: boolean;
  isDuplicate?: boolean;
}

export interface SmartParseBazarOptions {
  catalog?: ResolvedBazarCatalog | BazarCatalogLevel3[];
  bazarItemMeta?: Record<string, BazarItemMeta>;
  activeList?: BazarListItem[];
}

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
  'service',
]);

function sanitizeErrorMessage(msg: string): string {
  return msg.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
}

function isBengali(s: string): boolean {
  return /[\u0980-\u09FF]/.test(s);
}

function normalizeText(s: string): string {
  return normalizeBazarSearchText(s || '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function extractShopFromSegment(raw: string): { cleaned: string; shopName: string | null } {
  let s = raw.trim();
  if (!s) return { cleaned: '', shopName: null };

  // English: "... from Karim" / "... from Karim Store" / "... at Swapno"
  const enMatch = s.match(/^(.*?)\s+(?:from|at)\s+(.+?)\s*$/i);
  if (enMatch && enMatch[1].trim() && enMatch[2].trim()) {
    const shop = enMatch[2].trim().replace(/[,.;:]+$/g, '').trim();
    if (shop && !/^\d+(\.\d+)?$/.test(shop)) {
      return { cleaned: enMatch[1].trim(), shopName: shop };
    }
  }

  // Bengali: "... করিম থেকে" / "... করিমের দোকান থেকে" / "... মিনা বাজার থেকে"
  const bnTail = s.match(/^(.*)\s+([^\n,;]+?)\s*(?:থেকে|হতে)\s*$/u);
  if (bnTail) {
    const tokens = s
      .replace(/\s*(?:থেকে|হতে)\s*$/u, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const UNIT_OR_PRICE = /^(?:কেজি|কি\.?জি|গ্রাম|লিটার|মিলি|পিস|হালি|ডজন|প্যাকেট|প্যাক|বান্ডিল|আঁটি|টাকা|৳|tk|taka|kg|g|gm|l|ltr|ml|pcs|pc|hali|dozen|packet|pack|bundle)$/i;
    const isBoundary = (tok: string) => /[\d০-৯]/.test(tok) || UNIT_OR_PRICE.test(tok);
    const SHOP_SUFFIX = /^(?:দোকান|স্টোর|বাজার|মার্ট|শপ|সেন্টার|ট্রেডার্স|ভান্ডার|বিতান|store|shop|bazar|mart|traders)$/i;

    if (tokens.length >= 2) {
      let shopStart = tokens.length - 1;
      // Walk backward up to 3 words while not hitting a number/unit token
      // (stop earlier unless it's a shop suffix or there are already remaining item tokens)
      if (SHOP_SUFFIX.test(tokens[shopStart]) && shopStart - 1 >= 1 && !isBoundary(tokens[shopStart - 1])) {
        shopStart -= 1;
      }
      // If previous token is non-boundary and we know there is a boundary token before it, include up to 2-word shop names
      const lastBoundaryIdx = (() => {
        for (let i = tokens.length - 1; i >= 0; i--) {
          if (isBoundary(tokens[i])) return i;
        }
        return -1;
      })();
      if (lastBoundaryIdx >= 0 && lastBoundaryIdx < tokens.length - 1) {
        shopStart = lastBoundaryIdx + 1;
      }
      if (shopStart >= 1) {
        const cleaned = tokens.slice(0, shopStart).join(' ').trim();
        const shop = tokens
          .slice(shopStart)
          .join(' ')
          .replace(/[,.;:]+$/g, '')
          .trim();
        if (cleaned && shop && !/^\d+(\.\d+)?$/.test(shop) && !/^[০-৯]+$/.test(shop)) {
          return { cleaned, shopName: shop };
        }
      }
    }
  }

  return { cleaned: s, shopName: null };
}

function splitSegmentsForShop(input: string): string[] {
  return input
    .split(/\n|;|\||(?<!\d),|,(?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function rankScore(query: string, entry: BazarCatalogLevel3): number {
  const q = normalizeText(query);
  if (!q) return 0;

  const queryVariants = new Set<string>([q]);
  for (const v of buildQueryVariants(q)) {
    const nv = normalizeText(v);
    if (nv) queryVariants.add(nv);
  }

  const candidates = [entry.nameBn, entry.nameEn, ...(entry.aliases || [])]
    .map((c) => normalizeText(c))
    .filter(Boolean);

  let score = 0;

  for (const qv of queryVariants) {
    const qWords = qv.split(' ').filter(Boolean);
    const qIsBn = isBengali(qv);

    for (const c of candidates) {
      const cWords = c.split(' ').filter(Boolean);
      const isWholeMatch = cWords.length === qWords.length;

      if (c === qv) {
        score = Math.max(score, 1);
      } else if (qWords.includes(c)) {
        score = Math.max(score, 0.85);
      } else if (c.length >= 3 && qv.includes(c)) {
        score = Math.max(score, 0.72);
      } else if (
        qWords.some(
          (w) =>
            w.length >= 3 &&
            !/^(?:item|items|other|others|bazar|market|fresh|pack|packet|bottle|box|pcs|piece|small|large|big|mini|new|regular)$/i.test(w) &&
            cWords.includes(w)
        )
      ) {
        // Exact word token inside a multi-word catalog name (e.g. "oil" -> "Soybean Oil")
        score = Math.max(score, isWholeMatch ? 0.82 : 0.72);
      } else if (c.length >= 4 && qWords.some((w) => w.length >= 4 && c.includes(w))) {
        score = Math.max(score, 0.55);
      }

      // Fuzzy matching for words of length >= 4: dist <= 1 (<= 2 when length >= 7)
      for (const w of qWords) {
        if (w.length < 4) continue;
        const maxDist = w.length >= 7 ? 2 : 1;
        for (const cw of cWords) {
          if (cw.length < 4) continue;
          if (isBengali(cw) !== qIsBn) continue;
          if (Math.abs(w.length - cw.length) > maxDist) continue;
          const dist = levenshtein(w, cw);
          if (dist > 0 && dist <= maxDist) {
            const baseScore = dist === 1 ? 0.75 : 0.72;
            score = Math.max(score, isWholeMatch ? baseScore + 0.03 : baseScore);
          }
        }
      }
    }
  }

  return score;
}

function getCatalogEntries(
  catalog?: ResolvedBazarCatalog | BazarCatalogLevel3[]
): BazarCatalogLevel3[] {
  if (!catalog) return BUILTIN_L3;
  return Array.isArray(catalog) ? catalog : catalog.l3;
}

function getFallbackGroup(
  catalog?: ResolvedBazarCatalog | BazarCatalogLevel3[]
): { l1Id: string; l2Id: string } {
  if (catalog && !Array.isArray(catalog)) {
    const othersL1 = catalog.l1.find((n) => n.id === 'others')?.id || catalog.l1[0]?.id || 'others';
    const othersL2 =
      catalog.l2.find((n) => n.l1Id === othersL1)?.id || 'other_general';
    return { l1Id: othersL1, l2Id: othersL2 };
  }
  return { l1Id: 'others', l2Id: 'other_general' };
}

function matchCatalogItem(
  typedName: string,
  catalogEntries: BazarCatalogLevel3[]
): BazarCatalogLevel3 | null {
  let best: { entry: BazarCatalogLevel3; score: number } | null = null;
  for (const entry of catalogEntries) {
    const score = rankScore(typedName, entry);
    if (score >= 0.7) {
      if (
        !best ||
        score > best.score ||
        (score === best.score && entry.nameEn.length < best.entry.nameEn.length)
      ) {
        best = { entry, score };
      }
    }
  }
  return best ? best.entry : null;
}

function isDuplicateInActiveList(
  item: { catalogId?: string; name: string; nameBn?: string; nameEn?: string },
  activeList: BazarListItem[] = []
): boolean {
  const unbought = activeList.filter((x) => !x.bought);
  if (!unbought.length) return false;
  if (item.catalogId && unbought.some((x) => x.catalogId === item.catalogId)) {
    return true;
  }
  const names = [item.name, item.nameBn, item.nameEn]
    .map((n) => normalizeText(n || ''))
    .filter(Boolean);
  if (!names.length) return false;
  return unbought.some((x) => {
    const xNames = [x.name, x.nameBn, x.nameEn]
      .map((n) => normalizeText(n || ''))
      .filter(Boolean);
    return xNames.some((xn) => names.includes(xn));
  });
}

function enrichSmartItem(
  base: BazarSmartItem,
  opts?: SmartParseBazarOptions
): BazarSmartItem {
  const entries = getCatalogEntries(opts?.catalog);
  const metaMap = opts?.bazarItemMeta || {};
  const activeList = opts?.activeList || [];
  const typedText = base.nameText || base.name || '';
  const matched = matchCatalogItem(typedText, entries);

  if (matched) {
    const meta = metaMap[matched.id];
    const qty = base.qty ?? meta?.lastQty ?? 1;
    const unit = base.unit ?? meta?.lastUnit ?? matched.defaultUnit;
    let price = base.price ?? null;
    if (price === null) {
      if (meta?.lastPrice && meta.lastPrice > 0) {
        price = Math.round(meta.lastPrice);
      } else if (meta?.lastPricePerUnit && meta.lastPricePerUnit > 0) {
        price = Math.round(meta.lastPricePerUnit * qty);
      }
    }
    const shopName = base.shopName?.trim() || meta?.lastShop || null;
    const displayName = isBengali(typedText) ? matched.nameBn : matched.nameEn;
    const enriched: BazarSmartItem = {
      ...base,
      name: displayName,
      nameText: displayName,
      nameBn: matched.nameBn,
      nameEn: matched.nameEn,
      qty,
      unit,
      price,
      shopName,
      catalogId: matched.id,
      l1Id: matched.l1Id,
      l2Id: matched.l2Id,
      isNew: false,
    };
    enriched.isDuplicate = isDuplicateInActiveList(enriched, activeList);
    return enriched;
  }

  const fallback = getFallbackGroup(opts?.catalog);
  const enriched: BazarSmartItem = {
    ...base,
    name: typedText,
    nameText: typedText,
    nameBn: typedText,
    nameEn: typedText,
    qty: base.qty ?? 1,
    unit: base.unit ?? 'pcs',
    price: base.price ?? null,
    shopName: base.shopName?.trim() || null,
    catalogId: undefined,
    l1Id: base.l1Id || fallback.l1Id,
    l2Id: base.l2Id || fallback.l2Id,
    isNew: true,
  };
  enriched.isDuplicate = isDuplicateInActiveList(enriched, activeList);
  return enriched;
}

export function toBazarPayload(
  item: BazarSmartItem,
  lang: Language
): Omit<BazarListItem, 'id' | 'order' | 'bought' | 'createdAt'> {
  const isEn = lang === 'en';
  const nameBn = (item.nameBn || item.name || item.nameText || '').trim();
  const nameEn = (item.nameEn || item.name || item.nameText || nameBn).trim();
  const name = isEn ? nameEn || nameBn : nameBn || nameEn;
  const qty =
    typeof item.qty === 'number' && Number.isFinite(item.qty) && item.qty > 0
      ? Math.round(item.qty * 1000) / 1000
      : 1;
  const unit: BazarUnit = item.unit || 'pcs';
  const price =
    typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0
      ? Math.round(item.price * 100) / 100
      : undefined;

  return {
    catalogId: item.catalogId,
    l1Id: item.l1Id || 'others',
    l2Id: item.l2Id || 'other_general',
    name,
    nameBn,
    nameEn,
    plannedQty: qty,
    unit,
    estimatedPrice: price,
    shopName: item.shopName?.trim() || undefined,
  };
}

export function parseBazarLocal(
  text: string,
  catalogOrOpts?: ResolvedBazarCatalog | BazarCatalogLevel3[] | SmartParseBazarOptions
): BazarSmartItem[] {
  const opts: SmartParseBazarOptions =
    catalogOrOpts &&
    !Array.isArray(catalogOrOpts) &&
    !('l1' in catalogOrOpts)
      ? catalogOrOpts
      : { catalog: catalogOrOpts as ResolvedBazarCatalog | BazarCatalogLevel3[] | undefined };

  const segments = splitSegmentsForShop(text);
  const items: BazarSmartItem[] = [];
  for (const seg of segments) {
    const { cleaned, shopName } = extractShopFromSegment(seg);
    const lines: BazarSmartLine[] = parseBazarSmartInput(cleaned || seg);
    for (const l of lines) {
      items.push(
        enrichSmartItem(
          {
            raw: l.raw,
            name: l.nameText,
            nameText: l.nameText,
            qty: l.qty,
            unit: l.unit,
            price: l.price,
            shopName,
          },
          opts
        )
      );
    }
  }
  return items;
}

const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-flash-latest',
] as const;

function buildDiagnosticError(
  url: string,
  status: number,
  contentType: string,
  rawBody: string,
  apiKey?: string
): string {
  let host = 'unknown';
  try {
    host = new URL(url, 'https://invalid.local').host;
  } catch {
    host = 'unknown';
  }
  const ct = (contentType || 'unknown').split(';')[0].trim() || 'unknown';
  let clean = sanitizeErrorMessage(String(rawBody || ''));
  if (apiKey) clean = clean.split(apiKey).join('[REDACTED]');
  const snippet = clean
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${host} · HTTP ${status} · ${ct} · ${snippet || 'empty'}`;
}

export async function parseBazarWithGemini(
  text: string
): Promise<BazarSmartItem[]> {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    throw new Error('generativelanguage.googleapis.com · HTTP 0 · local · No API key saved');
  }

  const prompt = [
    'Parse grocery/bazar shopping items from this input (English, Bengali, or Banglish) into JSON { "items": [...] }.',
    'Each item: { name (string), qty (number|null), unit ("g"|"kg"|"l"|"ml"|"pcs"|"hali"|"dozen"|"packet"|"bundle"|"service"|null), price (number|null), shopName (string|null) }.',
    'Rules:',
    '- note / name must be the item\'s CORRECTLY SPELLED name, fix typos and phonetic spellings (for example \'cofi\' -> \'Coffee\', \'ricsha\' -> \'Rickshaw\', \'peyaj\' -> \'Onion\' in English UI, \'কফি\' for Bengali). Keep the language the user typed in. Do not copy a misspelled word.',
    `Input: ${JSON.stringify(text)}`,
  ].join('\n');

  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
    },
  };

  let lastError = 'generativelanguage.googleapis.com · HTTP 0 · network · Network/timeout';

  for (let i = 0; i < GEMINI_MODELS.length; i++) {
    const model = GEMINI_MODELS[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
      } catch {
        lastError = buildDiagnosticError(url, 0, 'network', 'Network/timeout', apiKey);
        if (i < GEMINI_MODELS.length - 1) continue;
        throw new Error(lastError);
      }

      const contentType = res.headers.get('content-type') || '';

      if (!res.ok) {
        const rawErr = await res.text().catch(() => '');
        lastError = buildDiagnosticError(url, res.status, contentType, rawErr, apiKey);
        if (res.status === 400 || res.status === 403) {
          throw new Error(lastError);
        }
        if ([404, 429, 500, 503].includes(res.status) && i < GEMINI_MODELS.length - 1) {
          continue;
        }
        throw new Error(lastError);
      }

      if (!contentType.toLowerCase().includes('json')) {
        const rawText = await res.text().catch(() => '');
        throw new Error(buildDiagnosticError(url, res.status, contentType, rawText, apiKey));
      }

      const rawJson = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const aiText = rawJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = aiText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const data = (cleaned ? JSON.parse(cleaned) : {}) as {
        items?: Array<Record<string, unknown>>;
      };
      const rawItems = Array.isArray(data?.items) ? data.items : [];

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
        const shopName =
          typeof it.shopName === 'string' && it.shopName.trim() ? it.shopName.trim() : null;
        out.push({
          raw: name,
          name,
          nameText: name,
          qty,
          unit,
          price,
          shopName,
        });
      });
      return out;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}

export async function smartParseBazar(
  text: string,
  opts?: SmartParseBazarOptions
): Promise<{
  items: BazarSmartItem[];
  usedAi: boolean;
  aiError?: boolean;
  aiErrorMessage?: string;
}> {
  const local = parseBazarLocal(text, opts);
  try {
    const aiRaw = await parseBazarWithGemini(text);
    if (aiRaw.length) {
      const enriched = aiRaw.map((item, idx) => {
        const localShop = local[idx]?.shopName || null;
        return enrichSmartItem(
          { ...item, shopName: item.shopName || localShop },
          opts
        );
      });
      return { items: enriched, usedAi: true };
    }
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      items: local,
      usedAi: false,
      aiError: true,
      aiErrorMessage: sanitizeErrorMessage(rawMsg),
    };
  }
  return { items: local, usedAi: false };
}
