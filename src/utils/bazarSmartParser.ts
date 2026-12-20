import { BazarUnit } from '../types';

/**
 * Parses free text for the Bazar list, e.g. "kacha morich 250 gm", "আলু ২ কেজি ৮০ টাকা",
 * "dim 1 dozen, piyaj 2 kg". It only splits the text into a name, a quantity, a unit and an
 * optional price; matching the name to the catalog is done by the caller.
 */

export interface BazarSmartLine {
  raw: string;
  nameText: string;
  qty: number | null;
  unit: BazarUnit | null;
  price: number | null;
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

const UNIT_WORDS: Record<string, BazarUnit> = {
  g: 'g', gm: 'g', gms: 'g', gram: 'g', grams: 'g', 'গ্রাম': 'g', 'গ্রা': 'g', 'গ্রাঃ': 'g',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilogram: 'kg', 'কেজি': 'kg', 'কিলো': 'kg', 'কিলোগ্রাম': 'kg',
  l: 'l', ltr: 'l', liter: 'l', litre: 'l', liters: 'l', litres: 'l', 'লিটার': 'l', 'লি': 'l',
  ml: 'ml', 'মিলি': 'ml', 'মিলিলিটার': 'ml',
  pcs: 'pcs', pc: 'pcs', piece: 'pcs', pieces: 'pcs', 'পিস': 'pcs', 'টি': 'pcs', 'টা': 'pcs',
  hali: 'hali', 'হালি': 'hali',
  dozen: 'dozen', doz: 'dozen', 'ডজন': 'dozen',
  packet: 'packet', pkt: 'packet', packets: 'packet', 'প্যাকেট': 'packet', 'পাকেট': 'packet',
  bundle: 'bundle', bdl: 'bundle', 'আঁটি': 'bundle', 'আটি': 'bundle', 'বান্ডিল': 'bundle',
};

const CURRENCY_WORDS = new Set(['tk', 'taka', 'bdt', 'টাকা', '৳', '/-']);

// Bengali number words and fractions that are commonly spoken: "আধা কেজি", "দেড় কেজি", "এক কেজি".
const WORD_NUMBERS: Record<string, number> = {
  'আধা': 0.5, 'আধ': 0.5, 'অর্ধ': 0.5, 'দেড়': 1.5, 'দেড': 1.5, 'আড়াই': 2.5, 'সোয়া': 1.25,
  'এক': 1, 'দুই': 2, 'দু': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5, 'ছয়': 6, 'সাত': 7, 'আট': 8, 'নয়': 9, 'দশ': 10,
  half: 0.5, one: 1, two: 2, three: 3, four: 4, five: 5,
};

const NUMBER_RE = /^(\d+(?:\.\d+)?)$/;

function unitOf(word: string | undefined): BazarUnit | null {
  if (!word) return null;
  const w = word.toLowerCase().replace(/[.,]+$/g, '');
  return UNIT_WORDS[w] ?? null;
}

function splitLines(input: string): string[] {
  const normalized = toAsciiDigits(input).replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1');
  return normalized
    .split(/\n|;|\||(?<!\d),|,(?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseLine(line: string): BazarSmartLine {
  // "250gm" -> "250 gm", "৳30" -> "৳ 30", "30tk" -> "30 tk"
  const spaced = line
    .replace(/৳/g, ' ৳ ')
    .replace(/(\d)(?=[A-Za-z\u0980-\u09FF])/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = spaced.split(' ').filter(Boolean);

  let qty: number | null = null;
  let unit: BazarUnit | null = null;
  let price: number | null = null;
  const used = new Set<number>();

  // 1) Price: a number with a currency word after it, or after a ৳ sign.
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!NUMBER_RE.test(t)) continue;
    const next = (tokens[i + 1] || '').toLowerCase();
    const prev = tokens[i - 1] || '';
    if (CURRENCY_WORDS.has(next)) {
      price = Number(t);
      used.add(i);
      used.add(i + 1);
    } else if (prev === '৳') {
      price = Number(t);
      used.add(i);
      used.add(i - 1);
    }
  }
  tokens.forEach((t, i) => {
    if (CURRENCY_WORDS.has(t.toLowerCase())) used.add(i);
  });

  // 2) Quantity with a unit: "250 gm", "আধা কেজি", "এক পোয়া".
  for (let i = 0; i < tokens.length && qty === null; i++) {
    if (used.has(i)) continue;
    const t = tokens[i];
    const num = NUMBER_RE.test(t) ? Number(t) : WORD_NUMBERS[t.toLowerCase()];
    if (num === undefined) continue;
    const next = tokens[i + 1];
    if (next === 'পোয়া') {
      qty = num * 250;
      unit = 'g';
      used.add(i);
      used.add(i + 1);
      break;
    }
    const u = unitOf(next);
    if (u && !used.has(i + 1)) {
      qty = num;
      unit = u;
      used.add(i);
      used.add(i + 1);
    }
  }

  // 3) A lone number: the quantity if none yet, otherwise the price ("kacha morich 250 gm 30").
  for (let i = 0; i < tokens.length; i++) {
    if (used.has(i) || !NUMBER_RE.test(tokens[i])) continue;
    if (qty === null) {
      qty = Number(tokens[i]);
      used.add(i);
    } else if (price === null) {
      price = Number(tokens[i]);
      used.add(i);
    }
  }

  const nameText = tokens
    .filter((_, i) => !used.has(i))
    .join(' ')
    .replace(/^[\s,.\-:]+|[\s,.\-:]+$/g, '')
    .trim();

  return {
    raw: line,
    nameText,
    qty: qty !== null ? Math.round(qty * 1000) / 1000 : null,
    unit,
    price,
  };
}

export function parseBazarSmartInput(input: string): BazarSmartLine[] {
  if (!input || !input.trim()) return [];
  return splitLines(input)
    .map(parseLine)
    .filter((l) => l.nameText.length > 0);
}

/** True when the text carries a quantity, unit or price, or lists several items. */
export function hasSmartIntent(lines: BazarSmartLine[]): boolean {
  return lines.length > 1 || lines.some((l) => l.qty !== null || l.unit !== null || l.price !== null);
}
