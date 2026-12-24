import { Language } from '../types';

export function sanitizePdfDownloadFilename(filenameBase: string): string {
  const cleaned = String(filenameBase || 'Amar-Hisab-report')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  let base = cleaned || 'Amar-Hisab-report';
  if (base.toLowerCase().startsWith('amar-hisab-')) {
    base = `Amar-Hisab-${base.slice(11)}`;
  } else if (base.toLowerCase().startsWith('hisab-')) {
    base = `Amar-Hisab-${base.slice(6)}`;
  } else if (base.toLowerCase() === 'hisab' || base.toLowerCase() === 'amar-hisab') {
    base = 'Amar-Hisab-report';
  } else {
    base = `Amar-Hisab-${base}`;
  }
  base = base.replace(/\.pdf$/i, '');
  return `${base}.pdf`;
}

export const REPORT_PDF_STYLES = `
@page {
  size: A4;
  margin: 12mm 11mm 14mm 11mm;
}

*,
*::before,
*::after {
  box-sizing: border-box;
  letter-spacing: 0;
}

html,
body {
  margin: 0;
  padding: 0;
  width: 100%;
  background: #ffffff;
  color: #0f172a;
  font-family: "Noto Sans Bengali", "Noto Sans", system-ui, -apple-system, sans-serif;
  font-size: 11px;
  line-height: 1.38;
  letter-spacing: 0;
  text-rendering: optimizeLegibility;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.report-document {
  width: 100%;
  max-width: 100%;
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #0f172a;
  font-family: "Noto Sans Bengali", "Noto Sans", system-ui, -apple-system, sans-serif;
  font-size: 11px;
  line-height: 1.38;
  letter-spacing: 0;
  text-rendering: optimizeLegibility;
}

.report-document *,
.report-document *::before,
.report-document *::after {
  box-sizing: border-box;
  max-width: 100%;
  letter-spacing: 0;
  text-rendering: optimizeLegibility;
  overflow-wrap: anywhere;
  word-break: break-word;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.report-doc-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 12px;
  padding-bottom: 7px;
  margin-bottom: 8px;
  border-bottom: 2.5px solid #0f766e;
  break-inside: avoid;
  page-break-inside: avoid;
  break-after: avoid;
  page-break-after: avoid;
}

.report-brand-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 2px;
}

.hisab-logo-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #eef7ff;
  color: #0f172a;
  border: 1.5px solid #4aa8e8;
  border-radius: 7px;
  padding: 4px 10px 3px 8px;
  font-family: "Noto Sans Bengali", "Noto Sans", system-ui, sans-serif;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0;
  white-space: nowrap !important;
  word-break: keep-all !important;
  overflow-wrap: normal !important;
  flex-shrink: 0;
}

.hisab-logo-icon {
  width: 18px;
  height: 18px;
  display: block;
  object-fit: contain;
  flex-shrink: 0;
}

.hisab-logo-text {
  display: inline-block;
  white-space: nowrap !important;
  word-break: keep-all !important;
  overflow-wrap: normal !important;
  line-height: 1.4;
  letter-spacing: 0;
}

.report-main-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0;
  color: #0f172a;
}

.report-period-label {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.3;
  color: #0f766e;
}

.report-generated-meta {
  text-align: right;
  font-size: 10.5px;
  line-height: 1.35;
  color: #64748b;
  flex-shrink: 0;
  white-space: nowrap;
  overflow-wrap: normal;
  word-break: normal;
}

h1,
h2,
h3,
.report-section-heading,
.report-trip-meta {
  break-after: avoid;
  page-break-after: avoid;
}

.report-kpi-strip {
  display: flex;
  flex-wrap: nowrap;
  align-items: stretch;
  width: 100%;
  margin-bottom: 8px;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  overflow: hidden;
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-kpi-cell {
  flex: 1 1 0;
  min-width: 0;
  padding: 6px 9px;
  background: #f8fafc;
  border-left: 1px solid #cbd5e1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.report-kpi-cell:first-child {
  border-left: none;
}

.report-kpi-cell.highlight {
  background: #ecfdf5;
  border-left: 3px solid #0f766e;
  border-right: 1px solid #6ee7b7;
  box-shadow: inset 0 1px 0 #6ee7b7, inset 0 -1px 0 #6ee7b7;
}

.report-kpi-cell.highlight + .report-kpi-cell {
  border-left: none;
}

.report-kpi-label {
  font-size: 8.5px;
  font-weight: 700;
  text-transform: uppercase;
  color: #64748b;
  line-height: 1.25;
  margin-bottom: 2px;
}

.report-kpi-value {
  font-size: 14.5px;
  font-weight: 700;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
}

.report-kpi-cell.highlight .report-kpi-value {
  font-size: 15px;
  color: #0f766e;
}

.report-kpi-cell.is-text .report-kpi-value {
  font-size: 12.5px;
}

.report-kpi-sub {
  font-size: 9.5px;
  font-weight: 500;
  color: #64748b;
  margin-top: 1px;
  line-height: 1.25;
}

.report-summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
  margin-bottom: 8px;
}

.report-summary-grid.cols-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.report-summary-grid.cols-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.report-document .card {
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 6px 9px;
  width: 100%;
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-document .card.highlight {
  background: #ecfdf5;
  border-color: #6ee7b7;
  border-left: 3px solid #0f766e;
}

.report-my-cost-banner {
  width: 100%;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-left: 3px solid #0f766e;
  border-radius: 8px;
  padding: 7px 10px;
  margin-bottom: 8px;
  font-size: 11px;
  line-height: 1.45;
  color: #0f172a;
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-written-off-chip {
  display: inline-block;
  background: #fef3c7;
  color: #92400e;
  border: 1px solid #f59e0b;
  border-radius: 4px;
  padding: 1px 6px;
  font-weight: 700;
}

.report-inline-summary-line {
  width: 100%;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 7px 10px;
  margin-bottom: 8px;
  font-size: 11px;
  font-weight: 600;
  color: #0f172a;
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-card-label {
  font-size: 8.5px;
  font-weight: 700;
  text-transform: uppercase;
  color: #64748b;
  margin-bottom: 2px;
  line-height: 1.25;
}

.report-card-value {
  font-size: 14.5px;
  font-weight: 700;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
}

.report-document .card.highlight .report-card-value {
  font-size: 15px;
  color: #0f766e;
}

.report-card-sub {
  font-size: 9.5px;
  font-weight: 500;
  color: #64748b;
  margin-top: 1px;
  line-height: 1.25;
}

.report-card-value-row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  column-gap: 6px;
}

.report-card-value-row .report-card-sub {
  margin-top: 0;
}

.report-section-heading {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin: 8px 0 4px 0;
  padding-bottom: 3px;
  border-bottom: 1.5px solid #cbd5e1;
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.35;
  color: #0f766e;
  break-after: avoid;
  page-break-after: avoid;
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-section-sub {
  font-size: 11px;
  font-weight: 700;
  color: #0f766e;
  flex-shrink: 0;
}

.report-document .chart {
  width: 100%;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-chart-title {
  font-size: 11.5px;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 6px;
  line-height: 1.3;
}

.report-pie-wrap {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  width: 100%;
}

.report-legend-grid {
  flex: 1;
  min-width: 0;
  display: block;
  column-count: 2;
  column-gap: 16px;
}

.report-legend-group {
  break-inside: avoid;
  page-break-inside: avoid;
  margin-bottom: 4px;
}

.report-legend-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  padding-bottom: 2px;
  border-bottom: 1px dashed #e2e8f0;
  line-height: 1.3;
}

.report-legend-sub {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 6px;
  padding: 1px 0 1px 14px;
  font-size: 9.5px;
  font-weight: 500;
  color: #64748b;
  line-height: 1.3;
}

.report-legend-left {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.report-legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  display: inline-block;
}

.report-document table {
  width: 100%;
  max-width: 100%;
  border-collapse: collapse;
  margin-bottom: 8px;
  font-size: 11px;
  line-height: 1.35;
}

.report-document table.report-compact {
  table-layout: fixed;
}

.report-document thead {
  display: table-header-group;
}

.report-document tbody {
  display: table-row-group;
}

.report-document tr {
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-document th {
  background: #f1f5f9;
  color: #0f172a;
  font-weight: 700;
  font-size: 10.5px;
  line-height: 1.35;
  padding: 4.5px 8px;
  text-align: left;
  border-top: 1px solid #cbd5e1;
  border-bottom: 1.5px solid #94a3b8;
}

.report-document td {
  font-size: 11px;
  line-height: 1.35;
  padding: 4px 8px;
  color: #0f172a;
  border-bottom: 1px solid #e2e8f0;
  vertical-align: top;
  font-variant-numeric: tabular-nums;
}

.report-document table.report-compact th {
  padding: 4.5px 8px;
}

.report-document table.report-compact td {
  padding: 4px 8px;
}

.report-document td.report-cat-cell {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  word-break: normal;
  overflow-wrap: normal;
}

.report-document .report-subcat {
  color: #64748b;
  font-size: 10.5px;
}

.report-document tbody tr:nth-child(even) td {
  background: #f8fafc;
}

.report-document .totals,
.report-document tr.totals,
.report-document tr.totals td {
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-document tr.totals td {
  background: #ecfdf5 !important;
  color: #0f172a;
  font-weight: 700;
  border-top: 1.5px solid #0f766e;
  border-bottom: 1.5px solid #0f766e;
}

.report-document tr.shop-group-row td {
  background: #f1f5f9 !important;
  color: #0f172a;
  font-weight: 700;
  border-top: 1px solid #cbd5e1;
  border-bottom: 1px solid #cbd5e1;
}

.report-document .num {
  text-align: right;
  white-space: nowrap;
  word-break: normal;
  overflow-wrap: normal;
  font-variant-numeric: tabular-nums;
}

.report-grand-banner {
  margin-top: 6px;
  margin-bottom: 8px;
  padding: 7px 12px;
  border-radius: 8px;
  background: #0f766e;
  color: #ffffff;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13.5px;
  font-weight: 700;
  break-before: avoid;
  page-break-before: avoid;
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-budget-track {
  position: relative;
  width: 100%;
  height: 10px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
  margin-top: 6px;
}

.report-budget-fill {
  height: 100%;
}

.report-budget-marker {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 3px;
  background: #0f172a;
}

.report-trip-meta {
  width: 100%;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #f8fafc;
  padding: 8px 10px;
  margin-top: 8px;
  margin-bottom: 6px;
  break-after: avoid;
  page-break-after: avoid;
}

.report-trip-meta-top,
.report-trip-summary-line,
.report-trip-debt-box {
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-action-list {
  margin: 6px 0 0 0;
  padding: 6px 8px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  list-style: none;
  font-size: 10.5px;
  color: #0f172a;
}

.report-action-list li {
  padding: 2px 0;
  break-inside: avoid;
  page-break-inside: avoid;
}

.report-doc-footer {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid #cbd5e1;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  font-size: 11px;
  color: #475569;
  break-inside: avoid;
  page-break-inside: avoid;
}
`;

function escapeHtmlAttr(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildStandaloneReportPdfHtml(opts: {
  documentTitle: string;
  bodyHtml: string;
  lang: Language;
  fontFaceCss: string;
}): string {
  const htmlLang = opts.lang === 'en' ? 'en' : 'bn';
  return `<!doctype html>
<html lang="${htmlLang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtmlAttr(opts.documentTitle)}</title>
    <style>
${opts.fontFaceCss}
${REPORT_PDF_STYLES}
    </style>
  </head>
  <body>
    ${opts.bodyHtml}
  </body>
</html>`;
}
