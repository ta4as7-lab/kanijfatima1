import { REPORT_MAX_URL_LENGTH } from '../config/reportViewer';
import { CashAccountId, Language } from '../types';
import {
  formatDigits,
  formatPercent,
  formatShortBengaliDate,
  formatTaka,
  getCategoryColor,
} from './bengali';
import { getParentCategoryLabel, getSubCategoryLabel } from './categories';
import { BRAND_LOGO_DATA_URI } from './brandLogo';
import {
  CompactExpenseRow,
  CompactReportPayload,
  CompactResolvedCategory,
  compressPayloadToBase64Url,
} from './reportPayload';

export const CHART_PALETTE = [
  '#0F766E',
  '#0284C7',
  '#D97706',
  '#E11D48',
  '#7C3AED',
  '#059669',
  '#EA580C',
  '#2563EB',
  '#DB2777',
  '#475569',
];

export const SAFE_URL_LIMIT = Math.min(REPORT_MAX_URL_LENGTH, 195_000);

export function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeFileSlug(raw: string): string {
  return raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function formatCountUnit(
  count: number,
  singularEn: string,
  pluralEn: string,
  unitBn: string,
  lang: Language,
  bnCounterSuffix = 'টি'
): string {
  const numStr = formatDigits(count, lang);
  if (lang === 'en') {
    return `${numStr} ${count === 1 ? singularEn : pluralEn}`;
  }
  return bnCounterSuffix ? `${numStr}${bnCounterSuffix} ${unitBn}` : `${numStr} ${unitBn}`;
}

export function roundPercentsLargestRemainder(values: number[]): number[] {
  if (values.length === 0) return [];
  const clean = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = clean.reduce((s, v) => s + v, 0);
  if (total <= 0) return values.map(() => 0);

  const exact = clean.map((v) => (v / total) * 100);
  const floors = exact.map((p) => Math.floor(p));
  let remainderToAssign = 100 - floors.reduce((s, f) => s + f, 0);

  const order = clean
    .map((v, i) => ({ i, v, rem: exact[i] - floors[i] }))
    .filter((item) => item.v > 0)
    .sort((a, b) =>
      b.rem !== a.rem ? b.rem - a.rem : b.v !== a.v ? b.v - a.v : a.i - b.i
    );

  for (let k = 0; k < order.length && remainderToAssign > 0; k++) {
    floors[order[k].i] += 1;
    remainderToAssign -= 1;
  }

  return floors;
}


export function resolveCatMapLabel(
  cid: string,
  lang: Language,
  cats: Record<string, CompactResolvedCategory>
): string {
  const entry = cats[cid];
  if (entry) return lang === 'en' ? entry.en : entry.bn;
  return getParentCategoryLabel(cid, lang);
}

export function resolveCatMapColor(
  cid: string,
  cats: Record<string, CompactResolvedCategory>
): string {
  return cats[cid]?.color || getCategoryColor(cid, []);
}

export function resolveSubCatMapLabel(
  cid: string,
  scId: string | undefined,
  lang: Language,
  subCats?: Record<string, CompactResolvedCategory>
): string {
  const subKey = `${cid}::${scId || 'general'}`;
  const entry = subCats?.[subKey];
  if (entry) return lang === 'en' ? entry.en : entry.bn;
  return getSubCategoryLabel(cid, scId || 'general', lang);
}

export function resolveReportTagBadgeHtml(
  tagK: CompactExpenseRow['tagK'],
  lang: Language
): string {
  if (!tagK) return '';
  const isEn = lang === 'en';
  const label =
    tagK === 'store_credit'
      ? isEn
        ? 'Buy on Credit'
        : 'বাকিতে ক্রয়'
      : tagK === 'loan_repaid'
        ? isEn
          ? 'Loan Repaid'
          : 'ঋণ পরিশোধ'
        : tagK === 'debt'
          ? isEn
            ? 'Debt'
            : 'দেনা'
          : isEn
            ? 'Loan'
            : 'ঋণ';
  const bg = tagK === 'debt' ? '#F1F5F9' : '#FFEDD5';
  const fg = tagK === 'debt' ? '#334155' : '#C2410C';
  return `<span style="display:inline-block;padding:1px 6px;border-radius:999px;background:${bg};color:${fg};font-weight:700;font-size:10px;line-height:1.4;vertical-align:middle;margin-right:4px;">${escapeHtml(label)}</span>`;
}

export function renderPieChartSvg(
  slices: { label: string; amount: number; color: string }[]
): string {
  const positive = slices.filter((s) => s.amount > 0);
  const total = positive.reduce((s, item) => s + item.amount, 0);
  if (total <= 0) return '';

  const cx = 90;
  const cy = 90;
  const r = 74;
  const innerR = 40;
  let paths = '';

  if (positive.length === 1) {
    paths = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${escapeHtml(positive[0].color)}" />`;
  } else {
    let angle = -Math.PI / 2;
    for (const s of positive) {
      const frac = s.amount / total;
      const sweep = frac * Math.PI * 2;
      if (frac >= 0.999) {
        paths += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${escapeHtml(s.color)}" />`;
        break;
      }
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      const x2 = cx + r * Math.cos(angle + sweep);
      const y2 = cy + r * Math.sin(angle + sweep);
      const largeArc = sweep > Math.PI ? 1 : 0;
      paths += `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${escapeHtml(s.color)}" stroke="#FFFFFF" stroke-width="1.5" />`;
      angle += sweep;
    }
  }

  return `<svg width="84" height="84" viewBox="0 0 180 180" xmlns="http://www.w3.org/2000/svg" role="img" style="display:block;flex-shrink:0;max-width:100%;">
    ${paths}
    <circle cx="${cx}" cy="${cy}" r="${innerR}" fill="#FFFFFF" />
  </svg>`;
}

export function renderDailyBarChartSvg(
  dailyTotals: { day: number; amount: number }[],
  lang: Language
): string {
  const svgW = 680;
  const svgH = 172;
  const padL = 8;
  const padR = 8;
  const chartTop = 22;
  const chartBottom = 144;
  const chartH = chartBottom - chartTop;
  const innerW = svgW - padL - padR;
  const n = Math.max(1, dailyTotals.length);
  const slotW = innerW / n;
  const barW = Math.max(6, Math.min(17, slotW * 0.68));
  const maxAmt = Math.max(1, ...dailyTotals.map((d) => d.amount));

  let peakDay = 0;
  let peakAmt = 0;
  for (const d of dailyTotals) {
    if (d.amount > peakAmt) {
      peakAmt = d.amount;
      peakDay = d.day;
    }
  }

  let nodes = `<line x1="${padL}" y1="${chartBottom}" x2="${svgW - padR}" y2="${chartBottom}" stroke="#CBD5E1" stroke-width="1" />`;

  dailyTotals.forEach((d, idx) => {
    const x = padL + idx * slotW + (slotW - barW) / 2;
    const h = d.amount > 0 ? Math.max(4, (d.amount / maxAmt) * chartH) : 2;
    const y = chartBottom - h;
    const isPeak = d.day === peakDay && d.amount > 0;
    const fill = d.amount > 0 ? (isPeak ? '#0F766E' : '#14B8A6') : '#E2E8F0';
    nodes += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${fill}" />`;
    if (isPeak) {
      const lx = Math.min(svgW - 42, Math.max(42, x + barW / 2));
      nodes += `<text x="${lx.toFixed(1)}" y="${Math.max(12, y - 5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#0F766E" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(formatTaka(d.amount, { lang }))}</text>`;
    }
    if (d.day === 1 || d.day % 5 === 0 || d.day === dailyTotals.length) {
      const cx = x + barW / 2;
      nodes += `<text x="${cx.toFixed(1)}" y="${svgH - 8}" text-anchor="middle" font-size="10" font-weight="600" fill="#475569" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(formatDigits(d.day, lang))}</text>`;
    }
  });

  return `<svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg" role="img" style="display:block;width:100%;max-width:100%;height:auto;">
    ${nodes}
  </svg>`;
}

export function renderEstimatedVsActualBarChartSvg(
  rows: { label: string; est: number; act: number; color: string }[],
  lang: Language
): string {
  if (rows.length === 0) return '';
  const visible = rows.slice(0, 10);
  const svgW = 680;
  const labelW = 152;
  const valW = 110;
  const barAreaW = svgW - labelW - valW - 12;
  const rowH = 34;
  const topPad = 24;
  const svgH = topPad + visible.length * rowH + 8;
  const maxVal = Math.max(1, ...visible.flatMap((r) => [r.est, r.act]));
  const isEn = lang === 'en';

  let nodes = `
    <rect x="${labelW}" y="4" width="10" height="10" rx="2" fill="#94A3B8" />
    <text x="${labelW + 14}" y="13" font-size="10.5" font-weight="600" fill="#334155" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(isEn ? 'Estimated' : 'সম্ভাব্য')}</text>
    <rect x="${labelW + 84}" y="4" width="10" height="10" rx="2" fill="#0F766E" />
    <text x="${labelW + 98}" y="13" font-size="10.5" font-weight="600" fill="#0F766E" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(isEn ? 'Actual' : 'আসল')}</text>
    <rect x="${labelW + 150}" y="4" width="10" height="10" rx="2" fill="#DC2626" />
    <text x="${labelW + 164}" y="13" font-size="10.5" font-weight="600" fill="#DC2626" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(isEn ? 'Over Est.' : 'বেশি খরচ')}</text>
  `;

  visible.forEach((r, idx) => {
    const y0 = topPad + idx * rowH;
    const estW = r.est > 0 ? Math.max(3, (r.est / maxVal) * barAreaW) : 2;
    const actW = r.act > 0 ? Math.max(3, (r.act / maxVal) * barAreaW) : 0;
    const actColor = r.act > r.est && r.est > 0 ? '#DC2626' : '#0F766E';
    const shortLabel = r.label.length > 20 ? `${r.label.slice(0, 18)}…` : r.label;
    nodes += `
      <line x1="0" y1="${y0 + rowH - 2}" x2="${svgW}" y2="${y0 + rowH - 2}" stroke="#F1F5F9" stroke-width="1" />
      <circle cx="6" cy="${y0 + 14}" r="4" fill="${escapeHtml(r.color)}" />
      <text x="15" y="${y0 + 18}" font-size="11" font-weight="600" fill="#0F172A" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(shortLabel)}</text>
      <rect x="${labelW}" y="${y0 + 4}" width="${estW.toFixed(1)}" height="9" rx="2" fill="#94A3B8" />
      ${actW > 0 ? `<rect x="${labelW}" y="${y0 + 16}" width="${actW.toFixed(1)}" height="9" rx="2" fill="${actColor}" />` : ''}
      <text x="${svgW - 2}" y="${y0 + 12}" text-anchor="end" font-size="10" font-weight="600" fill="#475569" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(formatTaka(r.est, { lang }))}</text>
      <text x="${svgW - 2}" y="${y0 + 24}" text-anchor="end" font-size="10" font-weight="700" fill="${actColor}" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(formatTaka(r.act, { lang }))}</text>
    `;
  });

  return `<svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg" role="img" style="display:block;width:100%;max-width:100%;height:auto;">
    ${nodes}
  </svg>`;
}

export function renderLineTrendSvg(
  points: { label: string; value: number }[],
  lang: Language,
  opts?: { strokeColor?: string; fillColor?: string }
): string {
  if (points.length === 0) return '';
  const stroke = opts?.strokeColor || '#0F766E';
  const fill = opts?.fillColor || 'rgba(15, 118, 110, 0.10)';
  const svgW = 680;
  const svgH = 180;
  const padL = 16;
  const padR = 16;
  const chartTop = 26;
  const chartBottom = 148;
  const chartH = chartBottom - chartTop;
  const innerW = svgW - padL - padR;

  const vals = points.map((p) => p.value);
  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(1, ...vals);
  const span = Math.max(1, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? padL + innerW / 2 : padL + (idx / (points.length - 1)) * innerW;
    const y = chartBottom - ((p.value - minVal) / span) * chartH;
    return { x, y, ...p };
  });

  let nodes = '';
  // Zero baseline if negative values exist
  if (minVal < 0 && maxVal > 0) {
    const zeroY = chartBottom - ((0 - minVal) / span) * chartH;
    nodes += `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${svgW - padR}" y2="${zeroY.toFixed(1)}" stroke="#94A3B8" stroke-dasharray="4 3" stroke-width="1" />`;
  }
  nodes += `<line x1="${padL}" y1="${chartBottom}" x2="${svgW - padR}" y2="${chartBottom}" stroke="#CBD5E1" stroke-width="1" />`;

  if (coords.length >= 2) {
    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${chartBottom} L ${coords[0].x.toFixed(1)} ${chartBottom} Z`;
    nodes += `<path d="${areaPath}" fill="${fill}" />`;
    nodes += `<path d="${linePath}" fill="none" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />`;
  }

  const labelStep = Math.max(1, Math.ceil(coords.length / 7));
  coords.forEach((c, idx) => {
    const showDot = coords.length <= 16 || idx === 0 || idx === coords.length - 1 || idx % labelStep === 0;
    if (showDot) {
      nodes += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5" fill="#FFFFFF" stroke="${stroke}" stroke-width="2" />`;
    }
    if (coords.length <= 8 || idx === 0 || idx === coords.length - 1 || idx % labelStep === 0) {
      const tx = Math.min(svgW - 36, Math.max(36, c.x));
      nodes += `<text x="${tx.toFixed(1)}" y="${svgH - 10}" text-anchor="middle" font-size="10" font-weight="600" fill="#475569" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(c.label)}</text>`;
    }
    if (coords.length <= 8 || idx === 0 || idx === coords.length - 1) {
      const tx = Math.min(svgW - 44, Math.max(44, c.x));
      nodes += `<text x="${tx.toFixed(1)}" y="${Math.max(14, c.y - 8).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="${stroke}" font-family="Noto Sans Bengali, system-ui, sans-serif" letter-spacing="0">${escapeHtml(formatTaka(c.value, { lang }))}</text>`;
    }
  });

  return `<svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg" role="img" style="display:block;width:100%;max-width:100%;height:auto;">
    ${nodes}
  </svg>`;
}

export function renderHeaderHtml(
  title: string,
  periodLabel: string,
  generatedLabel: string
): string {
  return `
    <header class="report-doc-header">
      <div style="min-width:0;flex:1;">
        <div class="report-brand-row">
          <div class="hisab-logo-badge"><img class="hisab-logo-icon" src="${BRAND_LOGO_DATA_URI}" alt="" /><span class="hisab-logo-text">আমার হিসাব</span></div>
          <h1 class="report-main-title">${escapeHtml(title)}</h1>
        </div>
        <div class="report-period-label">${escapeHtml(periodLabel)}</div>
      </div>
      <div class="report-generated-meta">${escapeHtml(generatedLabel)}</div>
    </header>
  `;
}

export function renderFooterHtml(generatedLabel: string, lang: Language): string {
  const appLine =
    lang === 'en'
      ? 'Amar Hisab — Personal Budget & Expense Tracker'
      : 'আমার হিসাব — ব্যক্তিগত বাজেট ও খরচ';
  return `
    <footer class="report-doc-footer">
      <span>${escapeHtml(appLine)}</span>
      <span>${escapeHtml(generatedLabel)}</span>
    </footer>
  `;
}

export function renderSummaryCardsHtml(
  cards: { label: string; value: string; color?: string; highlight?: boolean; sub?: string }[]
): string {
  const cls =
    cards.length === 2
      ? 'report-summary-grid cols-2'
      : cards.length === 3
        ? 'report-summary-grid cols-3'
        : 'report-summary-grid';
  return `<div class="${cls}">
    ${cards
      .map(
        (c) => `
      <div class="card ${c.highlight ? 'highlight' : ''}">
        <div class="report-card-label">${escapeHtml(c.label)}</div>
        <div class="report-card-value-row">
          <span class="report-card-value" style="color:${c.color || '#0F172A'};">${escapeHtml(c.value)}</span>
          ${c.sub ? `<span class="report-card-sub">${escapeHtml(c.sub)}</span>` : ''}
        </div>
      </div>
    `
      )
      .join('')}
  </div>`;
}

export interface KpiStripCell {
  label: string;
  value: string;
  sub?: string;
  color?: string;
  highlight?: boolean;
  isText?: boolean;
}

export function renderKpiStripHtml(cells: KpiStripCell[]): string {
  if (cells.length === 0) return '';
  return `<div class="report-kpi-strip">
    ${cells
      .map(
        (c) => `
      <div class="report-kpi-cell${c.highlight ? ' highlight' : ''}${c.isText ? ' is-text' : ''}">
        <div class="report-kpi-label">${escapeHtml(c.label)}</div>
        <div class="report-kpi-value"${c.color ? ` style="color:${escapeHtml(c.color)};"` : ''}>${escapeHtml(c.value)}</div>
        ${c.sub ? `<div class="report-kpi-sub">${escapeHtml(c.sub)}</div>` : ''}
      </div>`
      )
      .join('')}
  </div>`;
}

export function renderCategoryBreakdownHtml(
  heading: string,
  items: {
    label: string;
    amount: number;
    percent: number;
    color: string;
    subLines?: { label: string; amount: number; percent: number }[];
  }[],
  includeCharts: boolean,
  lang: Language
): string {
  if (items.length === 0) return '';
  if (items.length === 1) {
    const only = items[0];
    const singlePrefix = lang === 'en' ? 'Category' : 'ক্যাটাগরি';
    const subLinesHtml =
      only.subLines && only.subLines.length > 0
        ? `<div style="margin-top:4px;">
            ${only.subLines
              .map(
                (sl) => `
                <div class="report-legend-sub">
                  <span>↳ ${escapeHtml(sl.label)}</span>
                  <span class="num">${escapeHtml(formatTaka(sl.amount, { lang }))} (${escapeHtml(
                    formatPercent(sl.percent, lang)
                  )})</span>
                </div>`
              )
              .join('')}
          </div>`
        : '';
    return `
      <div class="report-inline-summary-line">
        <div class="report-legend-row" style="border-bottom:none;padding-bottom:0;">
          <div class="report-legend-left">
            <span class="report-legend-dot" style="background:${escapeHtml(only.color)};"></span>
            <span style="font-weight:700;color:#0F172A;">${escapeHtml(singlePrefix)}: ${escapeHtml(only.label)}</span>
          </div>
          <span class="num" style="font-weight:700;color:#0F172A;">${escapeHtml(
            formatTaka(only.amount, { lang })
          )} (${escapeHtml(formatPercent(only.percent, lang))})</span>
        </div>
        ${subLinesHtml}
      </div>
    `;
  }
  const svgHtml = includeCharts ? renderPieChartSvg(items.slice(0, 9)) : '';
  return `
    <div class="chart">
      <div class="report-chart-title">${escapeHtml(heading)}</div>
      <div class="report-pie-wrap">
        ${svgHtml}
        <div class="report-legend-grid">
          ${items
            .map((item) => {
              const subs = item.subLines || [];
              const showSubs =
                subs.length > 0 &&
                (subs.length > 1 || subs[0].label !== (lang === 'en' ? 'General' : 'সাধারণ'));
              return `
            <div class="report-legend-group">
              <div class="report-legend-row">
                <div class="report-legend-left">
                  <span class="report-legend-dot" style="background:${escapeHtml(item.color)}"></span>
                  <span style="font-weight:700;color:#0F172A;">${escapeHtml(item.label)}</span>
                </div>
                <span class="num" style="font-weight:700;color:#0F172A;">${escapeHtml(
                  formatTaka(item.amount, { lang })
                )} (${escapeHtml(formatPercent(item.percent, lang))})</span>
              </div>
              ${
                showSubs
                  ? subs
                      .map(
                        (sl) => `
                <div class="report-legend-sub">
                  <span>↳ ${escapeHtml(sl.label)}</span>
                  <span class="num">${escapeHtml(formatTaka(sl.amount, { lang }))} (${escapeHtml(
                    formatPercent(sl.percent, lang)
                  )})</span>
                </div>`
                      )
                      .join('')
                  : ''
              }
            </div>
          `;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}

export function getBazarDebtStatusMeta(
  status: 'pending' | 'partial' | 'received' | 'written_off' | 'settled_mixed',
  lang: Language
): { text: string; color: string } {
  const isEn = lang === 'en';
  if (status === 'received')
    return { text: isEn ? 'Received Back' : 'আদায় হয়েছে', color: '#059669' };
  if (status === 'written_off')
    return { text: isEn ? 'Written Off (My Cost)' : 'ছেড়ে দিয়েছি (আমার খরচ)', color: '#B45309' };
  if (status === 'settled_mixed')
    return {
      text: isEn ? 'Settled (Received & Written Off)' : 'আদায় ও ছেড়ে দেওয়া সমন্বিত',
      color: '#0F766E',
    };
  if (status === 'partial')
    return { text: isEn ? 'Partially Resolved' : 'আংশিক আদায়', color: '#0284C7' };
  return { text: isEn ? 'Pending Receivable' : 'পাওনা বাকি', color: '#DC2626' };
}

export async function encodePayloadUrl(
  baseUrl: string,
  payload: CompactReportPayload
): Promise<string> {
  const token = await compressPayloadToBase64Url(payload);
  return `${baseUrl}#d=${token}`;
}

export function getIsoWeekKey(dateIso: string): string {
  const day = Number(dateIso.slice(8, 10)) || 1;
  const weekIdx = Math.ceil(day / 7);
  return `${dateIso.slice(0, 7)}-w${weekIdx}`;
}

export function formatDateSpanLabel(dates: string[], lang: Language): string {
  if (dates.length === 0) return '';
  const first = dates[0];
  const last = dates[dates.length - 1];
  return first === last
    ? formatShortBengaliDate(first, lang)
    : `${formatShortBengaliDate(first, lang)} – ${formatShortBengaliDate(last, lang)}`;
}

export async function packBucketsWithBisect<T>(
  initialBuckets: { label: string; items: T[] }[],
  buildPayload: (items: T[], idx: number, total: number, label: string) => CompactReportPayload,
  makeLabel: (items: T[]) => string,
  baseUrl: string
): Promise<{ payload: CompactReportPayload; url: string; label: string }[]> {
  const fittedBuckets: { label: string; items: T[] }[] = [];

  async function ensureBucketFits(items: T[], label: string): Promise<void> {
    if (items.length === 0) return;
    const probeUrl = await encodePayloadUrl(baseUrl, buildPayload(items, 1, 1, label));
    if (probeUrl.length <= SAFE_URL_LIMIT || items.length === 1) {
      fittedBuckets.push({ label, items });
      return;
    }
    const mid = Math.ceil(items.length / 2);
    const left = items.slice(0, mid);
    const right = items.slice(mid);
    await ensureBucketFits(left, makeLabel(left));
    await ensureBucketFits(right, makeLabel(right));
  }

  for (const b of initialBuckets) {
    await ensureBucketFits(b.items, b.label);
  }

  const merged: { label: string; items: T[] }[] = [];
  for (const bucket of fittedBuckets) {
    if (merged.length === 0) {
      merged.push({ ...bucket, items: [...bucket.items] });
      continue;
    }
    const last = merged[merged.length - 1];
    const combinedItems = [...last.items, ...bucket.items];
    const combinedLabel = makeLabel(combinedItems);
    const testUrl = await encodePayloadUrl(
      baseUrl,
      buildPayload(combinedItems, 1, 1, combinedLabel)
    );
    if (testUrl.length <= SAFE_URL_LIMIT) {
      last.items = combinedItems;
      last.label = combinedLabel;
    } else {
      merged.push({ ...bucket, items: [...bucket.items] });
    }
  }

  const total = merged.length;
  const results: { payload: CompactReportPayload; url: string; label: string }[] = [];
  for (let i = 0; i < total; i++) {
    const partPayload = buildPayload(merged[i].items, i + 1, total, merged[i].label);
    const url = await encodePayloadUrl(baseUrl, partPayload);
    results.push({ payload: partPayload, url, label: merged[i].label });
  }
  return results;
}

export function addDaysISO(dateISO: string, delta: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export const ALL_CASH_ACCOUNTS: CashAccountId[] = ['bkash', 'bank', 'cash'];
