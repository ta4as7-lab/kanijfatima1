import { deflateSync, inflateSync } from 'fflate';
import {
  AccountId,
  BazarUnit,
  CashAccountId,
  CashOrReserveAccountId,
  Language,
  ReserveAccountId,
} from '../types';

export interface CompactPartInfo {
  i: number; // 1-based part index
  n: number; // total parts
  label: string;
}

export interface CompactResolvedCategory {
  bn: string;
  en: string;
  color: string;
}

export interface CompactExpenseRow {
  d: string; // YYYY-MM-DD
  ts: number; // createdAt epoch ms
  c: string; // parent category id
  sc?: string; // sub-category id
  n?: string; // note (optional, never auto-filled with category)
  tagK?: 'store_credit' | 'loan_repaid' | 'debt' | 'loan';
  a: AccountId | ReserveAccountId;
  amt: number;
}

export interface CompactEstimatedItem {
  name: string;
  c: string;
  sc?: string;
  est: number;
  act?: number;
  done: boolean;
}

export interface CompactBazarActionLog {
  k: 'receive' | 'writeoff';
  d: string;
  ts: number;
  amt: number;
  acc?: CashOrReserveAccountId;
  n?: string;
}

export interface CompactBazarItem {
  name: string;
  var?: string;
  l1: string;
  qty: number;
  unit: BazarUnit;
  rate?: number;
  amt: number;
  shop?: string;
  n?: string;
}

export interface CompactBazarTrip {
  id: string;
  d: string;
  ts: number;
  src: 'home_budget' | 'own_money';
  fw?: string;
  acc?: CashOrReserveAccountId;
  b: number;
  tot: number;
  lRet?: number;
  lKept?: number;
  retAcc?: CashOrReserveAccountId;
  exAmt?: number;
  exAcc?: CashOrReserveAccountId;
  n?: string;
  debt?: {
    tot: number;
    rec: number;
    wo: number;
    rem: number;
    st: 'pending' | 'partial' | 'received' | 'written_off' | 'settled_mixed';
    acc?: CashOrReserveAccountId;
    res: CompactBazarActionLog[];
  };
  items: CompactBazarItem[];
}

export interface DailyReportPayload {
  v: 1;
  k: 'daily';
  l: Language;
  t: string;
  p: string;
  g: string; // today ISO YYYY-MM-DD
  c: boolean; // includeCharts
  n: boolean; // includeNotes
  cf: string; // categoryFilter
  mode: 'single' | 'range';
  from: string;
  to: string;
  part?: CompactPartInfo;
  cats: Record<string, CompactResolvedCategory>;
  subCats?: Record<string, CompactResolvedCategory>;
  rows: CompactExpenseRow[];
}

export interface MonthlyReportPayload {
  v: 1;
  k: 'monthly';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  cf: string;
  m: string; // YYYY-MM
  part?: CompactPartInfo;
  summary: {
    inc: number;
    exp: number;
    netChg: number;
    sav: number;
    noSpend: number;
    open?: number;
    close?: number;
    resOpen?: number;
    resClose?: number;
    discountsReceived?: number;
  };
  budget: {
    b: number;
    est: number;
    act: number;
    rem: number;
    over: number;
    aPct: number;
    ePct: number;
    allExp: boolean;
  };
  estItems: CompactEstimatedItem[];
  cats: Record<string, CompactResolvedCategory>;
  subCats?: Record<string, CompactResolvedCategory>;
  rows: CompactExpenseRow[];
}

// Kept purely for decoding any previously shared standalone bazar URL links
export interface BazarReportPayload {
  v: 1;
  k: 'bazar';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  cf: string;
  bMode: 'trip' | 'range' | 'month';
  from?: string;
  to?: string;
  m?: string;
  part?: CompactPartInfo;
  monthTotal: number;
  l1: Record<string, { bn: string; en: string }>;
  trips: CompactBazarTrip[];
}

export interface CompactEstimatedReportRow {
  name: string;
  c: string; // parent category id
  sc?: string; // sub-category id
  est: number;
  act?: number;
  done: boolean;
  d?: string; // paid date
  acc?: CashOrReserveAccountId; // paid account
  n?: string; // note
}

export interface EstimatedReportPayload {
  v: 1;
  k: 'estimated';
  l: Language;
  t: string;
  p: string; // period label (month name)
  g: string; // generated today ISO
  c: boolean; // include charts
  n: boolean; // include notes
  cf: string; // category filter
  status: 'all' | 'pending' | 'completed';
  m: string; // monthKey YYYY-MM
  budget: number;
  catBudgets?: Record<string, number>;
  summary?: {
    est: number;
    act: number;
    doneEst: number;
    pendingEst: number;
    done: number;
    total: number;
    isFuture?: boolean;
  };
  prevMonth?: {
    m?: string;
    est: number;
    act: number;
  };
  cats: Record<string, CompactResolvedCategory>;
  subCats?: Record<string, CompactResolvedCategory>;
  rows: CompactEstimatedReportRow[];
  part?: CompactPartInfo;
}

export interface CompactErrandLine {
  t: string;
  amt: number;
  c: string;
  d: string;
  pf: 'home_budget' | 'own_money';
  acc?: CashAccountId;
  n?: string;
}

export interface CompactFamilyErrand {
  id: string;
  t: string;
  c: string;
  d: string;
  fw?: string;
  st: 'active' | 'completed';
  b: number;
  hs: number;
  os: number;
  lRet?: number;
  lKept?: number;
  exOwn?: number;
  exAcc?: CashOrReserveAccountId;
  exRes?: 'receivable' | 'writeoff';
  debt?: {
    tot: number;
    rec: number;
    wo: number;
    rem: number;
    st: 'pending' | 'partial' | 'received' | 'written_off' | 'settled_mixed';
    acc?: CashOrReserveAccountId;
    res: CompactBazarActionLog[];
  };
  n?: string;
  lines: CompactErrandLine[];
}

export interface FamilyReportPayload {
  v: 1;
  k: 'family';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  cf: string;
  fMode: 'month' | 'range' | 'errand' | 'trip';
  fScope?: 'all' | 'bazar' | 'errands';
  from?: string;
  to?: string;
  m?: string;
  part?: CompactPartInfo;
  l1: Record<string, { bn: string; en: string }>;
  eCats: Record<string, { bn: string; en: string; color: string; emoji?: string }>;
  trips: CompactBazarTrip[];
  errands: CompactFamilyErrand[];
}

/* ============================================================================
   E–M NEW REPORT PAYLOAD TYPES
   ============================================================================ */

export interface CompactBalanceMovementRow {
  d: string;
  ts: number;
  dir: 'in' | 'out';
  acc: CashOrReserveAccountId;
  kind: 'income' | 'expense' | 'transfer' | 'debt' | 'loan' | 'savings';
  title: string;
  sub: string;
  amt: number;
  n?: string;
}

export interface BalanceReportPayload {
  v: 1;
  k: 'balance';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  mode: 'month' | 'range';
  m?: string;
  from: string;
  to: string;
  accFilter?: CashOrReserveAccountId | 'all';
  totals: {
    open: number;
    inc: number;
    exp: number;
    trNet: number;
    movNet: number;
    close: number;
    totalWithReserveOpen?: number;
    totalWithReserveClose?: number;
  };
  byAcc: Record<
    CashAccountId,
    { open: number; inc: number; exp: number; trNet: number; movNet: number; close: number }
  >;
  reserve?: {
    open: number;
    inc: number;
    exp: number;
    trNet: number;
    movNet: number;
    close: number;
  };
  dailySeries: { d: string; bal: number; inAmt: number; outAmt: number }[];
  moves: CompactBalanceMovementRow[];
  part?: CompactPartInfo;
}

export interface CompactDebtPersonTxRow {
  d: string;
  type: string;
  amt: number;
  disc?: number;
  dn?: string;
  acc: string;
  rem?: number;
  st?: string;
  n?: string;
}

export interface CompactDebtPersonSummary {
  id: string;
  name: string;
  store?: boolean;
  net: number; // + = receivable, - = payable
  days: number;
  txs: CompactDebtPersonTxRow[];
}

export interface CompactFamilyExtraDebtRow {
  d: string;
  party: string;
  kind: 'bazar' | 'errand';
  acc: CashOrReserveAccountId;
  tot: number;
  rec: number;
  wo: number;
  rem: number;
  st: 'pending' | 'partial' | 'received' | 'written_off' | 'settled_mixed';
  n?: string;
  res: CompactBazarActionLog[];
}

export interface DebtsReportPayload {
  v: 1;
  k: 'debts';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  mode: 'open' | 'range';
  from?: string;
  to?: string;
  pf?: string;
  summary: {
    receive: number;
    pay: number;
    net: number;
    activePeople: number;
    extraOpen: number;
    extraResolved: number;
    discountsReceived?: number;
  };
  people: CompactDebtPersonSummary[];
  extras: CompactFamilyExtraDebtRow[];
  part?: CompactPartInfo;
}

export interface CompactCreditRecordRow {
  id: string;
  d: string;
  due?: string;
  party: string;
  kind: 'store_credit' | 'person_loan';
  cat: string;
  amt: number;
  expAmt: number;
  cashAmt: number;
  paid: number;
  disc?: number;
  cancel?: number;
  rem: number;
  st: 'unpaid' | 'partial' | 'settled' | 'cancelled';
  acc?: CashOrReserveAccountId;
  n?: string;
  pays: { d: string; amt: number; disc?: number; acc: CashOrReserveAccountId }[];
}

export interface CompactDirectLoanRow {
  id: string;
  d: string;
  due?: string;
  lender: string;
  acc?: CashAccountId;
  amt: number;
  repaid: number;
  disc?: number;
  rem: number;
  st: 'open' | 'settled';
  n?: string;
  pays: { d: string; amt: number; disc?: number; dn?: string; acc: CashOrReserveAccountId; n?: string }[];
}

export interface LoansCreditReportPayload {
  v: 1;
  k: 'loans_credit';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  mode: 'all' | 'month' | 'range';
  m?: string;
  from?: string;
  to?: string;
  status: 'all' | 'unsettled' | 'settled';
  pf?: string;
  summary: {
    unsettled: number;
    settledInPeriod: number;
    totalBorrowed: number;
    expPortion: number;
    cashExtra: number;
    openCount: number;
    settledCount: number;
    totalDiscount?: number;
  };
  credits: CompactCreditRecordRow[];
  loans: CompactDirectLoanRow[];
  part?: CompactPartInfo;
}

export interface CompactUpcomingReportRow {
  kind: 'fixed' | 'est';
  m: string;
  name: string;
  cat: string;
  due?: string;
  d?: string;
  acc?: AccountId | ReserveAccountId;
  est: number;
  act?: number;
  done: boolean;
  rec?: boolean;
  n?: string;
}

export interface UpcomingReportPayload {
  v: 1;
  k: 'upcoming';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  m: string;
  uPart: 'both' | 'fixed' | 'estimated';
  status: 'all' | 'pending' | 'paid';
  summary: {
    fixedPending: number;
    fixedPaid: number;
    estPending: number;
    estPaid: number;
    comingLater: number;
    pendingCount: number;
    paidCount: number;
    laterCount: number;
  };
  pendingMonths: { m: string; total: number; items: CompactUpcomingReportRow[] }[];
  paidItems: CompactUpcomingReportRow[];
  comingLater: CompactUpcomingReportRow[];
  part?: CompactPartInfo;
}

export interface SavingsReportPayload {
  v: 1;
  k: 'savings';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  gf?: string;
  summary: {
    totalTarget: number;
    totalSaved: number;
    totalRemaining: number;
    pct: number;
    goalCount: number;
    completedCount: number;
    openingReserve?: number;
    reserveBalance?: number;
    unassignedReserve?: number;
    totalDeposited?: number;
    totalWithdrawn?: number;
    paidFromReserve?: number;
  };
  goals: {
    id: string;
    name: string;
    target: number;
    saved: number;
    rem: number;
    pct: number;
    targetDate?: string;
    moNeed?: number;
  }[];
  txs: {
    d: string;
    ts: number;
    goalName: string;
    type: 'deposit' | 'withdraw';
    amt: number;
    acc: CashAccountId;
    n?: string;
  }[];
  part?: CompactPartInfo;
}

export interface MonthEndReportPayload {
  v: 1;
  k: 'month_end';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  m: string;
  pm: string;
  locked?: boolean;
  summary: {
    inc: number;
    exp: number;
    savDep: number;
    savWit: number;
    netSav: number;
    netChg: number;
    prevExp: number;
    prevInc: number;
    expChgPct: number | null;
    open: number;
    close: number;
    resOpen?: number;
    resClose?: number;
    resNet?: number;
    totResOpen?: number;
    totResClose?: number;
    noSpend: number;
    tracked: number;
    highDay?: { d: string; amt: number };
    carriedDebt: number;
    totalDiscountsReceived: number;
  };
  byAcc: Record<
    CashAccountId,
    { open: number; inc: number; exp: number; trNet: number; movNet: number; close: number }
  >;
  reserve?: { open: number; inc: number; exp: number; trNet: number; movNet: number; close: number };
  topCats: {
    c: string;
    lbl: string;
    color: string;
    amt: number;
    pct: number;
    subs: { lbl: string; amt: number; pct: number }[];
  }[];
  cmp: {
    c: string;
    lbl: string;
    color: string;
    cur: number;
    prev: number;
    diff: number;
    pct: number | null;
  }[];
}

export interface CategoryReportPayload {
  v: 1;
  k: 'category';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  mode: 'month' | 'range';
  m?: string;
  from: string;
  to: string;
  catIds: string[];
  catLabels: string[];
  total: number;
  count: number;
  avg: number;
  subs: {
    key: string;
    lbl: string;
    pLbl: string;
    color: string;
    emoji?: string;
    amt: number;
    cnt: number;
    pct: number;
  }[];
  trend: { m: string; lbl: string; amt: number }[];
  cats: Record<string, CompactResolvedCategory>;
  subCats?: Record<string, CompactResolvedCategory>;
  rows: CompactExpenseRow[];
  part?: CompactPartInfo;
}

export interface AccountReportPayload {
  v: 1;
  k: 'account';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  acc: CashOrReserveAccountId;
  mode: 'month' | 'range';
  m?: string;
  from: string;
  to: string;
  open: number;
  close: number;
  totalIn: number;
  totalOut: number;
  txCount: number;
  rows: {
    d: string;
    ts: number;
    dir: 'in' | 'out';
    kind: string;
    title: string;
    sub: string;
    amt: number;
    bal: number;
  }[];
  part?: CompactPartInfo;
}

export interface RealCostReportPayload {
  v: 1;
  k: 'real_cost';
  l: Language;
  t: string;
  p: string;
  g: string;
  c: boolean;
  n: boolean;
  m: string;
  summary: {
    personalDaily: number;
    ownBazar: number;
    woBazar: number;
    ownErrand: number;
    woErrand: number;
    settledLoanExp: number;
    familyOwn: number;
    totalReal: number;
    homeBazar: number;
    homeErrand: number;
    homeTotal: number;
  };
  rows: {
    d: string;
    src: 'daily' | 'loan_settled' | 'bazar_own' | 'bazar_wo' | 'errand_own' | 'errand_wo';
    lbl: string;
    cat: string;
    acc: string;
    amt: number;
    n?: string;
  }[];
  excludedRows: {
    d: string;
    src: 'home_bazar' | 'home_errand';
    lbl: string;
    fw?: string;
    amt: number;
  }[];
  part?: CompactPartInfo;
}

export type CompactReportPayload =
  | DailyReportPayload
  | MonthlyReportPayload
  | BazarReportPayload
  | EstimatedReportPayload
  | FamilyReportPayload
  | BalanceReportPayload
  | DebtsReportPayload
  | LoansCreditReportPayload
  | UpcomingReportPayload
  | SavingsReportPayload
  | MonthEndReportPayload
  | CategoryReportPayload
  | AccountReportPayload
  | RealCostReportPayload;

function uint8ToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8(token: string): Uint8Array {
  const norm = token.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (norm.length % 4)) % 4;
  const padded = norm + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function streamTransform(
  input: Uint8Array,
  stream: CompressionStream | DecompressionStream
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  void writer.write(copy).then(() => writer.close());

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      totalLength += value.byteLength;
    }
  }
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function compressPayloadToBase64Url(
  payload: CompactReportPayload
): Promise<string> {
  const json = JSON.stringify(payload);
  const rawBytes = new TextEncoder().encode(json);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await streamTransform(
        rawBytes,
        new CompressionStream('deflate-raw')
      );
      return uint8ToBase64Url(compressed);
    } catch {
      // fall through to fflate raw deflate
    }
  }

  const compressed = deflateSync(rawBytes, { level: 9 });
  return uint8ToBase64Url(compressed);
}

export function isValidPayload(obj: unknown): obj is CompactReportPayload {
  if (!obj || typeof obj !== 'object') return false;
  const rec = obj as Record<string, unknown>;
  if (rec.v !== 1) return false;
  if (rec.l !== 'bn' && rec.l !== 'en') return false;
  if (typeof rec.t !== 'string' || typeof rec.p !== 'string' || typeof rec.g !== 'string') {
    return false;
  }

  if (rec.k === 'daily') {
    return Array.isArray(rec.rows) && rec.rows.length <= 20000 && typeof rec.cats === 'object' && rec.cats !== null;
  }
  if (rec.k === 'monthly') {
    return (
      Array.isArray(rec.rows) &&
      rec.rows.length <= 20000 &&
      typeof rec.m === 'string' &&
      typeof rec.summary === 'object' &&
      rec.summary !== null
    );
  }
  if (rec.k === 'bazar') {
    return Array.isArray(rec.trips) && rec.trips.length <= 5000 && typeof rec.l1 === 'object' && rec.l1 !== null;
  }
  if (rec.k === 'estimated') {
    return (
      Array.isArray(rec.rows) &&
      rec.rows.length <= 10000 &&
      typeof rec.m === 'string' &&
      typeof rec.cats === 'object' &&
      rec.cats !== null
    );
  }
  if (rec.k === 'family') {
    return (
      Array.isArray(rec.trips) &&
      rec.trips.length <= 5000 &&
      Array.isArray(rec.errands) &&
      rec.errands.length <= 5000 &&
      typeof rec.l1 === 'object' &&
      rec.l1 !== null &&
      typeof rec.eCats === 'object' &&
      rec.eCats !== null
    );
  }
  if (rec.k === 'balance') {
    return (
      typeof rec.totals === 'object' &&
      rec.totals !== null &&
      typeof rec.byAcc === 'object' &&
      rec.byAcc !== null &&
      Array.isArray(rec.dailySeries) &&
      Array.isArray(rec.moves) &&
      rec.moves.length <= 25000
    );
  }
  if (rec.k === 'debts') {
    return (
      typeof rec.summary === 'object' &&
      rec.summary !== null &&
      Array.isArray(rec.people) &&
      rec.people.length <= 5000 &&
      Array.isArray(rec.extras) &&
      rec.extras.length <= 5000
    );
  }
  if (rec.k === 'loans_credit') {
    return (
      typeof rec.summary === 'object' &&
      rec.summary !== null &&
      Array.isArray(rec.credits) &&
      rec.credits.length <= 10000 &&
      Array.isArray(rec.loans) &&
      rec.loans.length <= 5000
    );
  }
  if (rec.k === 'upcoming') {
    return (
      typeof rec.m === 'string' &&
      typeof rec.summary === 'object' &&
      rec.summary !== null &&
      Array.isArray(rec.pendingMonths) &&
      Array.isArray(rec.paidItems) &&
      Array.isArray(rec.comingLater)
    );
  }
  if (rec.k === 'savings') {
    return (
      typeof rec.summary === 'object' &&
      rec.summary !== null &&
      Array.isArray(rec.goals) &&
      Array.isArray(rec.txs) &&
      rec.txs.length <= 10000
    );
  }
  if (rec.k === 'month_end') {
    return (
      typeof rec.m === 'string' &&
      typeof rec.summary === 'object' &&
      rec.summary !== null &&
      typeof rec.byAcc === 'object' &&
      rec.byAcc !== null &&
      Array.isArray(rec.topCats) &&
      Array.isArray(rec.cmp)
    );
  }
  if (rec.k === 'category') {
    return (
      Array.isArray(rec.catIds) &&
      Array.isArray(rec.subs) &&
      Array.isArray(rec.trend) &&
      Array.isArray(rec.rows) &&
      rec.rows.length <= 20000 &&
      typeof rec.cats === 'object' &&
      rec.cats !== null
    );
  }
  if (rec.k === 'account') {
    return (
      (rec.acc === 'bkash' || rec.acc === 'bank' || rec.acc === 'cash' || rec.acc === 'reserve') &&
      Array.isArray(rec.rows) &&
      rec.rows.length <= 25000
    );
  }
  if (rec.k === 'real_cost') {
    return (
      typeof rec.m === 'string' &&
      typeof rec.summary === 'object' &&
      rec.summary !== null &&
      Array.isArray(rec.rows) &&
      Array.isArray(rec.excludedRows)
    );
  }
  return false;
}

export async function decompressBase64UrlToPayload(
  token?: string | null
): Promise<CompactReportPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const clean = token.trim();
  if (!clean) return null;

  let compressedBytes: Uint8Array;
  try {
    compressedBytes = base64UrlToUint8(clean);
  } catch {
    return null;
  }

  let rawBytes: Uint8Array | null = null;

  if (typeof DecompressionStream !== 'undefined') {
    try {
      rawBytes = await streamTransform(
        compressedBytes,
        new DecompressionStream('deflate-raw')
      );
    } catch {
      rawBytes = null;
    }
  }

  if (!rawBytes) {
    try {
      rawBytes = inflateSync(compressedBytes);
    } catch {
      rawBytes = null;
    }
  }

  if (!rawBytes) return null;

  try {
    const json = new TextDecoder().decode(rawBytes);
    const parsed: unknown = JSON.parse(json);
    return isValidPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function extractHashDataToken(hash: string): string | null {
  if (!hash) return null;
  const stripped = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!stripped) return null;

  const parts = stripped.split('&');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === 'd' && val) {
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}
