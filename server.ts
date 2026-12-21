/// <reference types="node" />
import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer, { type Browser } from 'puppeteer-core';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.join(__dirname, 'dist');

interface ServerPdfHelperModule {
  validateCompactReportPayload: (obj: unknown) => boolean;
  buildReportDocumentFromPayload: (payload: unknown) => {
    hasData: boolean;
    title: string;
    periodLabel: string;
    documentTitle: string;
    filenameBase: string;
    bodyHtml: string;
    lang: 'bn' | 'en';
  };
  buildStandaloneReportPdfHtml: (opts: {
    documentTitle: string;
    bodyHtml: string;
    lang: 'bn' | 'en';
    fontFaceCss: string;
  }) => string;
  sanitizePdfDownloadFilename: (filenameBase: string) => string;
}

let cachedHelperPromise: Promise<ServerPdfHelperModule> | null = null;
async function getPdfHelper(): Promise<ServerPdfHelperModule> {
  if (!cachedHelperPromise) {
    cachedHelperPromise = (async () => {
      const builtPath = path.join(DIST_DIR, 'server-pdf-helper.mjs');
      if (fs.existsSync(builtPath)) {
        return (await import(pathToFileURL(builtPath).href)) as ServerPdfHelperModule;
      }
      const tsPath = path.join(__dirname, 'src', 'utils', 'serverPdfHelper.ts');
      try {
        return (await import(pathToFileURL(tsPath).href)) as ServerPdfHelperModule;
      } catch {
        // Fallback: bundle on the fly if running under plain Node without dist/
        const esbuild = await import('esbuild');
        await esbuild.build({
          entryPoints: [tsPath],
          bundle: true,
          platform: 'node',
          format: 'esm',
          outfile: builtPath,
        });
        return (await import(pathToFileURL(builtPath).href)) as ServerPdfHelperModule;
      }
    })();
  }
  return cachedHelperPromise;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let cachedFontFaceCss: string | null = null;
function getEmbeddedNotoBengaliFontCss(): string {
  if (cachedFontFaceCss !== null) return cachedFontFaceCss;

  const rules: string[] = [];

  const regularTtfPaths = [
    path.join(__dirname, 'public', 'fonts', 'NotoSansBengali-Regular.ttf'),
    '/usr/share/fonts/truetype/noto/NotoSansBengali-Regular.ttf',
  ];
  const boldTtfPaths = [
    path.join(__dirname, 'public', 'fonts', 'NotoSansBengali-Bold.ttf'),
    '/usr/share/fonts/truetype/noto/NotoSansBengali-Bold.ttf',
  ];

  const loadFirstExisting = (candidates: string[]): Buffer | null => {
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        try {
          return fs.readFileSync(p);
        } catch {
          // continue
        }
      }
    }
    return null;
  };

  const regTtf = loadFirstExisting(regularTtfPaths);
  const boldTtf = loadFirstExisting(boldTtfPaths);

  if (regTtf) {
    const b64 = regTtf.toString('base64');
    rules.push(`@font-face {
  font-family: "Noto Sans Bengali";
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url("data:font/ttf;base64,${b64}") format("truetype");
}`);
    rules.push(`@font-face {
  font-family: "Noto Sans Bengali";
  font-style: normal;
  font-weight: 500;
  font-display: block;
  src: url("data:font/ttf;base64,${b64}") format("truetype");
}`);
  }

  if (boldTtf) {
    const b64 = boldTtf.toString('base64');
    rules.push(`@font-face {
  font-family: "Noto Sans Bengali";
  font-style: normal;
  font-weight: 600;
  font-display: block;
  src: url("data:font/ttf;base64,${b64}") format("truetype");
}`);
    rules.push(`@font-face {
  font-family: "Noto Sans Bengali";
  font-style: normal;
  font-weight: 700;
  font-display: block;
  src: url("data:font/ttf;base64,${b64}") format("truetype");
}`);
  }

  // Also append bundled local WOFF2 subsets from public/fonts if TTFs were unavailable
  if (!regTtf || !boldTtf) {
    const woff2Specs = [
      { file: 'noto-sans-bengali-bengali-400.woff2', weight: 400 },
      { file: 'noto-sans-bengali-latin-400.woff2', weight: 400 },
      { file: 'noto-sans-bengali-bengali-500.woff2', weight: 500 },
      { file: 'noto-sans-bengali-latin-500.woff2', weight: 500 },
      { file: 'noto-sans-bengali-bengali-600.woff2', weight: 600 },
      { file: 'noto-sans-bengali-latin-600.woff2', weight: 600 },
      { file: 'noto-sans-bengali-bengali-700.woff2', weight: 700 },
      { file: 'noto-sans-bengali-latin-700.woff2', weight: 700 },
    ];
    for (const spec of woff2Specs) {
      const p = path.join(__dirname, 'public', 'fonts', spec.file);
      if (fs.existsSync(p)) {
        try {
          const b64 = fs.readFileSync(p).toString('base64');
          rules.push(`@font-face {
  font-family: "Noto Sans Bengali";
  font-style: normal;
  font-weight: ${spec.weight};
  font-display: block;
  src: url("data:font/woff2;base64,${b64}") format("woff2");
}`);
        } catch {
          // ignore
        }
      }
    }
  }

  cachedFontFaceCss = rules.join('\n');
  return cachedFontFaceCss;
}

function findChromiumExecutablePath(): string | undefined {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_EXECUTABLE_PATH,
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter((v): v is string => Boolean(v));

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return p;
    }
  }

  // Scan /ms-playwright if symlink layout differs
  const msPlaywrightDir = '/ms-playwright';
  if (fs.existsSync(msPlaywrightDir)) {
    try {
      const entries = fs.readdirSync(msPlaywrightDir);
      for (const entry of entries) {
        const sub1 = path.join(msPlaywrightDir, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
        if (fs.existsSync(sub1)) return sub1;
        const sub2 = path.join(msPlaywrightDir, entry, 'chrome-linux', 'chrome');
        if (fs.existsSync(sub2)) return sub2;
      }
    } catch {
      // ignore
    }
  }

  return undefined;
}

let sharedBrowser: Browser | null = null;
let sharedBrowserLaunchPromise: Promise<Browser> | null = null;

async function getChromiumBrowser(): Promise<Browser> {
  if (sharedBrowser && sharedBrowser.connected) {
    return sharedBrowser;
  }
  if (!sharedBrowserLaunchPromise) {
    sharedBrowserLaunchPromise = (async () => {
      const executablePath = findChromiumExecutablePath();
      if (!executablePath) {
        throw new Error('Headless Chromium binary not found on server');
      }
      const browser = await puppeteer.launch({
        executablePath,
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--no-zygote',
          '--font-render-hinting=none',
        ],
      });
      browser.on('disconnected', () => {
        if (sharedBrowser === browser) {
          sharedBrowser = null;
        }
      });
      sharedBrowser = browser;
      return browser;
    })().finally(() => {
      sharedBrowserLaunchPromise = null;
    });
  }
  return sharedBrowserLaunchPromise;
}

// Simple concurrency queue (max 2 simultaneous PDF renders) to guard server memory
let activeRenders = 0;
const waitQueue: (() => void)[] = [];
async function acquirePdfSlot(): Promise<void> {
  if (activeRenders < 2) {
    activeRenders += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    waitQueue.push(resolve);
  });
  activeRenders += 1;
}
function releasePdfSlot(): void {
  activeRenders = Math.max(0, activeRenders - 1);
  const next = waitQueue.shift();
  if (next) next();
}

function isAllowedCorsOrigin(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin) return true;
  if (
    origin === 'https://localhost' ||
    origin === 'http://localhost' ||
    origin === 'capacitor://localhost' ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:')
  ) {
    return true;
  }
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      if (origin === new URL(appUrl).origin) return true;
    } catch {
      if (origin === appUrl.replace(/\/$/, '')) return true;
    }
  }
  if (hostHeader && (origin === `https://${hostHeader}` || origin === `http://${hostHeader}`)) {
    return true;
  }
  if (/^https:\/\/[a-z0-9-]+\.run\.app$/i.test(origin) || /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(origin)) {
    return true;
  }
  return false;
}

function applyApiCors(req: Request, res: Response): void {
  const origin = req.headers.origin;
  if (origin && isAllowedCorsOrigin(origin, req.headers.host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  }
}

async function startServer(): Promise<void> {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  app.use('/api', (req, res, next) => {
    applyApiCors(req, res);
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.options('/api/report-pdf', (req, res) => {
    applyApiCors(req, res);
    res.status(204).end();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, chromium: Boolean(findChromiumExecutablePath()), hasGemini: Boolean(process.env.GEMINI_API_KEY) });
  });

  const getStatusCode = (err: unknown): number | null => {
    if (!err || typeof err !== 'object') return null;
    const e = err as { status?: unknown; code?: unknown; message?: unknown };
    if (typeof e.status === 'number') return e.status;
    if (typeof e.code === 'number' && e.code >= 400 && e.code < 600) return e.code;
    if (typeof e.message === 'string') {
      const m = e.message.match(/\b(400|403|404|429|500|503)\b/);
      if (m) return Number(m[1]);
    }
    return null;
  };

  const sanitizeMsg = (msg: string): string =>
    msg.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]').slice(0, 200);

  const runGeminiItemsPrompt = async (
    prompt: string,
    schema: Record<string, unknown>,
    res: Response
  ): Promise<unknown[] | null> => {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server' });
      return null;
    }

    const ai = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const models = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;
    let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
    let lastErr: unknown = null;

    for (const model of models) {
      const useSchema = model === 'gemini-3.5-flash-lite';
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        const callPromise = ai.interactions.create({
          model,
          input: prompt,
          response_format: useSchema
            ? {
                type: 'text',
                mime_type: 'application/json',
                schema,
              }
            : {
                type: 'text',
                mime_type: 'application/json',
              },
          store: false,
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Network/timeout')), 20_000);
        });
        interaction = await Promise.race([callPromise, timeoutPromise]);
        break;
      } catch (err) {
        lastErr = err;
        const status = getStatusCode(err);
        if (status === 400 || status === 403) {
          res.status(status).json({
            error: sanitizeMsg(err instanceof Error ? err.message : 'Request rejected'),
          });
          return null;
        }
        // Retry next model only on 404, 429, 500, 503 or network/timeout errors
        if (status !== null && ![404, 429, 500, 503].includes(status)) {
          res.status(status).json({
            error: sanitizeMsg(err instanceof Error ? err.message : 'AI parsing failed'),
          });
          return null;
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    if (!interaction || !('output_text' in interaction)) {
      const status = getStatusCode(lastErr) ?? 503;
      const msg = lastErr instanceof Error ? lastErr.message : 'AI parsing failed';
      res.status(status).json({ error: sanitizeMsg(msg) });
      return null;
    }

    const raw = interaction.output_text?.trim() || '';
    const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
    let parsed: unknown = JSON.parse(cleaned);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    const items = (parsed as { items?: unknown })?.items;
    return Array.isArray(items) ? items : [];
  };

  app.options('/api/smart-add/parse', (req, res) => {
    applyApiCors(req, res);
    res.status(204).end();
  });

  app.post('/api/smart-add/parse', async (req, res) => {
    applyApiCors(req, res);

    try {
      const { text, parentList, subList, defaultAccount, todayIso } = req.body || {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text prompt is required' });
        return;
      }

      const effectiveToday =
        typeof todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)
          ? todayIso
          : new Date().toISOString().slice(0, 10);
      const effectiveAccount = ['bkash', 'bank', 'cash'].includes(defaultAccount)
        ? defaultAccount
        : 'cash';

      const prompt = `You parse personal expense sentences (Bengali, English or mixed) for a budgeting app in Bangladesh (currency Taka).
Today is ${effectiveToday}. Split the text into one item per expense.
For each item return: amount (number, Taka), parentId, subId, account (bkash|bank|cash), date (YYYY-MM-DD), note (short, in the user's language).
Rules:
- Answer with ONLY an existing parentId and subId from the lists below. Never invent new ids.
- Dairy (milk, curd, ghee, cheese), eggs, vegetables, fruits, fish, meat, rice, lentils, spices and other grocery items belong to Food › Groceries (parentId="food", subId="groceries"); ready-made meals belong to Food › General (parentId="food", subId="general").
- account defaults to ${effectiveAccount}. date defaults to today.
- Ignore text that is not an expense.
- note / name must be the item's CORRECTLY SPELLED name, fix typos and phonetic spellings (for example 'cofi' -> 'Coffee', 'ricsha' -> 'Rickshaw', 'peyaj' -> 'Onion' in English UI, 'কফি' for Bengali). Keep the language the user typed in. Do not copy a misspelled word.

PARENT CATEGORIES:
${Array.isArray(parentList) ? parentList.join('\n') : ''}

SUB-CATEGORIES (parentId/subId = English / Bengali):
${Array.isArray(subList) ? subList.join('\n') : ''}

TEXT:
${text}`;

      const items = await runGeminiItemsPrompt(
        prompt,
        {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  amount: { type: 'number' },
                  parentId: { type: 'string' },
                  subId: { type: 'string' },
                  newNameBn: { type: 'string' },
                  newNameEn: { type: 'string' },
                  emoji: { type: 'string' },
                  account: { type: 'string' },
                  date: { type: 'string' },
                  note: { type: 'string' },
                },
                required: ['amount', 'parentId'],
              },
            },
          },
          required: ['items'],
        },
        res
      );
      if (items === null) return;

      res.status(200).json({ items });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI parsing failed';
      console.error('[/api/smart-add/parse] error:', sanitizeMsg(msg));
      res.status(500).json({ error: sanitizeMsg(msg) });
    }
  });

  app.options('/api/bazar-smart-add/parse', (req, res) => {
    applyApiCors(req, res);
    res.status(204).end();
  });

  app.post('/api/bazar-smart-add/parse', async (req, res) => {
    applyApiCors(req, res);

    try {
      const { text } = req.body || {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text prompt is required' });
        return;
      }

      const prompt = `You parse grocery or bazar shopping list sentences (Bengali, English, or mixed) into items.
Text to parse:
${text}

For each grocery/bazar item, return:
- name: string (item name)
- qty: number or null (quantity)
- unit: string or null (one of: g, kg, l, ml, pcs, hali, dozen, packet, bundle)
- price: number or null (price in Taka)
- shopName: string or null (shop or seller name if mentioned, e.g. "from Karim" -> "Karim", "করিম থেকে" -> "করিম")

Rules:
- note / name must be the item's CORRECTLY SPELLED name, fix typos and phonetic spellings (for example 'cofi' -> 'Coffee', 'ricsha' -> 'Rickshaw', 'peyaj' -> 'Onion' in English UI, 'কফি' for Bengali). Keep the language the user typed in. Do not copy a misspelled word.

Return JSON with format:
{
  "items": [
    { "name": "...", "qty": 1, "unit": "kg", "price": 80, "shopName": null }
  ]
}`;

      const items = await runGeminiItemsPrompt(
        prompt,
        {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  qty: { type: 'number', nullable: true },
                  unit: { type: 'string', nullable: true },
                  price: { type: 'number', nullable: true },
                  shopName: { type: 'string', nullable: true },
                },
                required: ['name'],
              },
            },
          },
          required: ['items'],
        },
        res
      );
      if (items === null) return;

      res.status(200).json({ items });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI parsing failed';
      console.error('[/api/bazar-smart-add/parse] error:', sanitizeMsg(msg));
      res.status(500).json({ error: sanitizeMsg(msg) });
    }
  });

  const JSON_SCHEMA_TYPES = new Set([
    'object',
    'array',
    'string',
    'number',
    'integer',
    'boolean',
    'null',
  ]);

  const normalizeJsonSchema = (node: unknown): unknown => {
    if (Array.isArray(node)) {
      return node.map((item) => normalizeJsonSchema(item));
    }
    if (!node || typeof node !== 'object') {
      return node;
    }
    const src = node as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    const isNullable = src.nullable === true;

    for (const [k, v] of Object.entries(src)) {
      if (k === 'nullable') continue;
      if (k === 'type' && typeof v === 'string') {
        const lower = v.trim().toLowerCase();
        if (JSON_SCHEMA_TYPES.has(lower)) {
          out.type = isNullable && lower !== 'null' ? [lower, 'null'] : lower;
        }
        continue;
      }
      if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
        const props: Record<string, unknown> = {};
        for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
          props[pk] = normalizeJsonSchema(pv);
        }
        out.properties = props;
        continue;
      }
      if (k === 'items') {
        out.items = normalizeJsonSchema(v);
        continue;
      }
      if (k === 'anyOf' || k === 'oneOf' || k === 'allOf') {
        out[k] = Array.isArray(v) ? v.map((item) => normalizeJsonSchema(item)) : v;
        continue;
      }
      out[k] = v;
    }

    if (out.type === 'object' && out.properties && typeof out.properties === 'object') {
      if (Object.keys(out.properties as Record<string, unknown>).length === 0) {
        delete out.properties;
      }
    }
    return out;
  };

  const isAllowedGeminiModel = (name: string): boolean => {
    if (!/^[a-zA-Z0-9._-]{1,80}$/.test(name)) return false;
    if (/^gemini-(?:1\.5|2\.0)\b/i.test(name)) return false;
    if (/^gemini-pro\b/i.test(name)) return false;
    return true;
  };

  app.options('/api/ai/json', (req, res) => {
    applyApiCors(req, res);
    res.status(204).end();
  });

  app.post('/api/ai/json', async (req, res) => {
    applyApiCors(req, res);

    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server' });
      return;
    }

    const body = (req.body || {}) as {
      prompt?: unknown;
      schema?: unknown;
      model?: unknown;
      timeoutMs?: unknown;
      maxOutputTokens?: unknown;
    };
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required' });
      return;
    }
    if (prompt.length > 16_000) {
      res.status(400).json({ error: 'Prompt is too long' });
      return;
    }

    const requestTimeoutMs =
      typeof body.timeoutMs === 'number' && Number.isFinite(body.timeoutMs)
        ? Math.min(30_000, Math.max(5_000, Math.round(body.timeoutMs)))
        : 30_000;
    const requestMaxTokens =
      typeof body.maxOutputTokens === 'number' && Number.isFinite(body.maxOutputTokens)
        ? Math.min(1200, Math.max(128, Math.round(body.maxOutputTokens)))
        : 600;

    const requestedRaw =
      typeof body.model === 'string' ? body.model.trim().replace(/^models\//i, '') : '';
    const models: string[] = [];
    if (requestedRaw && isAllowedGeminiModel(requestedRaw)) {
      models.push(requestedRaw);
    }
    for (const fallback of ['gemini-3.5-flash-lite', 'gemini-helium']) {
      if (!models.includes(fallback)) models.push(fallback);
    }

    const normalizedSchema =
      body.schema && typeof body.schema === 'object' && !Array.isArray(body.schema)
        ? (normalizeJsonSchema(body.schema) as Record<string, unknown>)
        : null;
    const hasUsableSchema = Boolean(
      normalizedSchema &&
        typeof normalizedSchema.type === 'string' &&
        (normalizedSchema.type !== 'object' ||
          (normalizedSchema.properties &&
            typeof normalizedSchema.properties === 'object' &&
            Object.keys(normalizedSchema.properties as Record<string, unknown>).length > 0))
    );

    const ai = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const parseGeminiVersion = (id: string): [number, number] => {
      const m = /gemini-(\d+)(?:\.(\d+))?/i.exec(id);
      if (!m) return [0, 0];
      return [Number(m[1]) || 0, Number(m[2]) || 0];
    };

    const discoverLatestGeminiModelOnServer = async (
      excludeIds: Set<string>
    ): Promise<string | null> => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12_000);
      try {
        const listRes = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
          method: 'GET',
          headers: { 'x-goog-api-key': key },
          signal: ctrl.signal,
        });
        if (!listRes.ok) return null;
        const data = (await listRes.json()) as {
          models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
        };
        const usable = (Array.isArray(data?.models) ? data.models : [])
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
              !excludeIds.has(id) &&
              isAllowedGeminiModel(id) &&
              !/embedding|imagen|veo|tts|audio|live|aqa|robotics|computer-use|image-generation/i.test(id)
          );
        if (!usable.length) return null;
        const flashPool = usable.filter((id) => /flash/i.test(id));
        const pool = flashPool.length ? flashPool : usable;
        pool.sort((a, b) => {
          const [aMaj, aMin] = parseGeminiVersion(a);
          const [bMaj, bMin] = parseGeminiVersion(b);
          if (aMaj !== bMaj) return bMaj - aMaj;
          if (aMin !== bMin) return bMin - aMin;
          const aUnstable = /-(exp|preview)/i.test(a) ? 1 : 0;
          const bUnstable = /-(exp|preview)/i.test(b) ? 1 : 0;
          if (aUnstable !== bUnstable) return aUnstable - bUnstable;
          return a.length - b.length;
        });
        return pool[0] || null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    const startedAt = Date.now();
    let lastErr: unknown = null;
    const triedModels = new Set<string>();
    let discoveryAttempted = false;
    const queue = [...models];

    const invokeModel = async (
      model: string,
      useSchema: boolean,
      useGenerationConfig: boolean
    ): Promise<string> => {
      const responseFormat: {
        type: 'text';
        mime_type: string;
        schema?: Record<string, unknown>;
      } =
        useSchema && normalizedSchema
          ? { type: 'text', mime_type: 'application/json', schema: normalizedSchema }
          : { type: 'text', mime_type: 'application/json' };

      const wantsMinimalThinking = /^gemini-(?:3\.5-flash-lite|helium)\b/i.test(model);
      const params: Parameters<typeof ai.interactions.create>[0] = {
        model,
        input: prompt,
        response_format: responseFormat,
        store: false,
        ...(useGenerationConfig
          ? {
              generation_config: {
                max_output_tokens: requestMaxTokens,
                ...(wantsMinimalThinking ? { thinking_level: 'minimal' } : {}),
              },
            }
          : {}),
      };

      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        const callPromise = ai.interactions.create(params);
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Request timed out (${Math.round(requestTimeoutMs / 1000)}s)`)),
            requestTimeoutMs
          );
        });
        const interaction = await Promise.race([callPromise, timeoutPromise]);
        if (!interaction || !('output_text' in interaction)) {
          throw new Error(`Empty response from Gemini (${model})`);
        }
        const text = interaction.output_text?.trim() || '';
        if (!text) {
          throw new Error(`Empty response from Gemini (${model})`);
        }
        return text;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      const model = queue[qIdx];
      triedModels.add(model);
      const useSchema = hasUsableSchema && model !== 'gemini-helium';

      for (let attempt = 0; attempt <= 1; attempt++) {
        try {
          let text: string;
          try {
            text = await invokeModel(model, useSchema, true);
          } catch (innerErr) {
            const st = getStatusCode(innerErr);
            const msg = innerErr instanceof Error ? innerErr.message : '';
            const isKeyErr = /api[\s_-]?key|invalid[\s_-]?key|unauthorized/i.test(msg);
            if (st === 400 && !isKeyErr) {
              // Retry once without optional generation_config / schema fields
              text = await invokeModel(model, false, false);
            } else {
              throw innerErr;
            }
          }

          const autoSwitchedFrom =
            requestedRaw && requestedRaw !== model ? requestedRaw : undefined;

          res.status(200).json({
            text,
            provider: 'gemini',
            model,
            ...(autoSwitchedFrom ? { autoSwitchedFrom } : {}),
            elapsedMs: Date.now() - startedAt,
          });
          return;
        } catch (err) {
          lastErr = err;
          const status = getStatusCode(err);
          const msg = err instanceof Error ? err.message : '';
          const isTimeout = /timed out|timeout/i.test(msg);
          const isModelMissing =
            status === 404 || /no longer available|model not found/i.test(msg);
          const retryable = status === 429 || status === 500 || status === 503 || status === null || isTimeout;

          if (status === 400 || status === 401 || status === 403) {
            res.status(status).json({
              error: sanitizeMsg(msg || 'Request rejected'),
            });
            return;
          }
          if (isModelMissing) {
            // Immediately discover the newest available generateContent flash model on the server on 404
            if (!discoveryAttempted) {
              discoveryAttempted = true;
              const discovered = await discoverLatestGeminiModelOnServer(triedModels);
              if (discovered && !queue.includes(discovered)) {
                queue.splice(qIdx + 1, 0, discovered);
              }
            }
            break;
          }
          if (retryable && attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
            continue;
          }
          break;
        }
      }
    }

    const status = getStatusCode(lastErr) ?? 503;
    const msg = lastErr instanceof Error ? lastErr.message : 'AI request failed';
    console.error('[/api/ai/json] error:', sanitizeMsg(msg));
    res.status(status).json({ error: sanitizeMsg(msg) });
  });

  app.post('/api/report-pdf', async (req, res) => {
    applyApiCors(req, res);

    let slotAcquired = false;
    try {
      const helper = await getPdfHelper();
      const rawBody = req.body as Record<string, unknown> | undefined;
      const payload = rawBody && typeof rawBody === 'object' && 'payload' in rawBody ? rawBody.payload : rawBody;

      if (!helper.validateCompactReportPayload(payload)) {
        res.status(400).json({ error: 'Invalid report payload' });
        return;
      }

      const report = helper.buildReportDocumentFromPayload(payload);
      if (!report.hasData || !report.bodyHtml) {
        res.status(400).json({ error: 'No matching report data' });
        return;
      }

      const fontFaceCss = getEmbeddedNotoBengaliFontCss();
      const fullHtml = helper.buildStandaloneReportPdfHtml({
        documentTitle: report.documentTitle,
        bodyHtml: report.bodyHtml,
        lang: report.lang,
        fontFaceCss,
      });

      const downloadFilename = helper.sanitizePdfDownloadFilename(report.filenameBase);

      const footerText =
        report.lang === 'en'
          ? `<span>Amar Hisab &middot; ${escapeHtml(report.periodLabel)}</span><span>Page <span class="pageNumber"></span> / <span class="totalPages"></span></span>`
          : `<span>আমার হিসাব &middot; ${escapeHtml(report.periodLabel)}</span><span>পৃষ্ঠা <span class="pageNumber"></span> / <span class="totalPages"></span></span>`;

      const footerTemplate = `<div style="width:100%;font-family:'Noto Sans Bengali','Noto Sans',system-ui,sans-serif;font-size:9px;line-height:1.4;color:#475569;padding:0 12mm;display:flex;justify-content:space-between;align-items:center;box-sizing:border-box;">${footerText}</div>`;

      await acquirePdfSlot();
      slotAcquired = true;

      const browser = await getChromiumBrowser();
      const page = await browser.newPage();

      try {
        await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 });
        await page.setRequestInterception(true);
        page.on('request', (intercepted) => {
          const u = intercepted.url();
          if (u === 'about:blank' || u.startsWith('data:') || u.startsWith('blob:')) {
            void intercepted.continue();
          } else {
            void intercepted.abort();
          }
        });

        await page.setContent(fullHtml, {
          waitUntil: 'domcontentloaded',
          timeout: 20_000,
        });

        await page.evaluate(async () => {
          if ('fonts' in document) {
            await Promise.race([
              document.fonts.ready,
              new Promise((r) => setTimeout(r, 4000)),
            ]);
          }
          await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        });

        const pdfBytes = await page.pdf({
          format: 'A4',
          printBackground: true,
          preferCSSPageSize: true,
          margin: { top: '14mm', right: '12mm', bottom: '16mm', left: '12mm' },
          displayHeaderFooter: true,
          headerTemplate: '<div></div>',
          footerTemplate,
          timeout: 30_000,
        });

        const pdfBuffer = Buffer.from(pdfBytes);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
        res.setHeader('Content-Length', String(pdfBuffer.length));
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send(pdfBuffer);
      } finally {
        await page.close().catch(() => {
          // ignore
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF generation failed';
      console.error('[/api/report-pdf] error:', msg);
      if (!res.headersSent) {
        res.status(500).json({ error: 'PDF generation failed' });
      }
    } finally {
      if (slotAcquired) {
        releasePdfSlot();
      }
    }
  });

  const httpServer = http.createServer(app);

  const isDevMode =
    process.env.NODE_ENV === 'development' ||
    (!process.env.NODE_ENV && !fs.existsSync(path.join(DIST_DIR, 'index.html')));

  if (isDevMode) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        ...(disableHmr ? { hmr: false } : { hmr: { server: httpServer } }),
      } as any,
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR, { index: 'index.html' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (req.path.endsWith('/report.html') || req.path === '/report.html') {
        res.sendFile(path.join(DIST_DIR, 'report.html'));
        return;
      }
      if (req.path.endsWith('/report-pdf.html') || req.path === '/report-pdf.html') {
        res.sendFile(path.join(DIST_DIR, 'report-pdf.html'));
        return;
      }
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Hisab server listening on http://0.0.0.0:${PORT} (dev=${isDevMode})`);
  });
}

void startServer();
