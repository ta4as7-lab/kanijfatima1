import { Language } from '../types';
import { formatDigits } from './bengali';

export const A4_PAGE_WIDTH = 794;
export const A4_PAGE_HEIGHT = 1123;
export const PAGE_PADDING_PX = 45; // ~12mm at 96dpi
export const PAGE_CONTENT_WIDTH = A4_PAGE_WIDTH - PAGE_PADDING_PX * 2; // 704px
export interface PaginatedReportResult {
  pages: HTMLElement[];
  pageCount: number;
  /** Raw (unscaled) height the paginator measured for each page body, in px. */
  measuredPageHeights: number[];
}

export interface PaginateOptions {
  /**
   * Multiplier applied to every height the paginator measures (0.4 - 1).
   * Used to correct engines (some Android WebViews) whose off-screen measurements
   * come out larger than the real layout, which would leave blank space on pages.
   */
  measureScale?: number;
}

let activeMeasureScale = 1;

function buildPageNumberLabel(pageNum: number, totalPages: number, lang: Language): string {
  const numStr = formatDigits(pageNum, lang);
  const totStr = formatDigits(totalPages, lang);
  return lang === 'en' ? `Page ${numStr} / ${totStr}` : `পৃষ্ঠা ${numStr} / ${totStr}`;
}

function buildFooterWithPageNumber(
  templateFooter: HTMLElement | null,
  pageNum: number,
  totalPages: number,
  lang: Language
): HTMLElement {
  const footer = templateFooter
    ? (templateFooter.cloneNode(true) as HTMLElement)
    : document.createElement('footer');
  if (!footer.classList.contains('report-doc-footer')) {
    footer.className = 'report-doc-footer';
  }
  const pageText = buildPageNumberLabel(pageNum, totalPages, lang);

  // Remove any previously injected page indicator
  const existingPageSpan = footer.querySelector('.report-page-number');
  if (existingPageSpan) {
    existingPageSpan.textContent = pageText;
    return footer;
  }

  const pageSpan = document.createElement('span');
  pageSpan.className = 'report-page-number';
  pageSpan.textContent = pageText;
  footer.appendChild(pageSpan);
  return footer;
}

function createPartialTable(sourceTable: HTMLTableElement): {
  table: HTMLTableElement;
  tbody: HTMLTableSectionElement;
} {
  const table = document.createElement('table');
  for (const attr of Array.from(sourceTable.attributes)) {
    table.setAttribute(attr.name, attr.value);
  }
  const thead = sourceTable.querySelector('thead');
  if (thead) {
    table.appendChild(thead.cloneNode(true));
  }
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  return { table, tbody };
}

function createMinimalCompanionNode(nextEl: HTMLElement): HTMLElement {
  if (nextEl.tagName !== 'TABLE') {
    return nextEl.cloneNode(true) as HTMLElement;
  }
  const tableEl = nextEl as HTMLTableElement;
  const { table, tbody } = createPartialTable(tableEl);
  const rows = Array.from(tableEl.querySelectorAll('tbody > tr'));
  if (rows.length > 0) {
    tbody.appendChild(rows[0].cloneNode(true));
    if (rows[0].classList.contains('shop-group-row') && rows.length > 1) {
      tbody.appendChild(rows[1].cloneNode(true));
    }
  }
  return table;
}

function buildSandboxPageShell(
  headerEl: HTMLElement | null,
  footerEl: HTMLElement | null,
  lang: Language
): {
  sandbox: HTMLDivElement;
  maxBodyHeight: number;
  probeDoc: HTMLDivElement;
} {
  const sandbox = document.createElement('div');
  sandbox.className = 'report-measure-sandbox';
  sandbox.setAttribute('aria-hidden', 'true');
  sandbox.style.cssText = [
    'position: fixed',
    'left: -20000px',
    'top: 0',
    `width: ${A4_PAGE_WIDTH}px`,
    'pointer-events: none',
    'visibility: visible',
    'opacity: 1',
    'z-index: -1',
  ].join(';');

  // Measure header + footer heights inside exact .report-page geometry
  const samplePage = document.createElement('section');
  samplePage.className = 'report-page';

  const sampleDocWrap = document.createElement('div');
  sampleDocWrap.className = 'report-document report-page-chrome';

  let headerH = 0;
  if (headerEl) {
    const hClone = headerEl.cloneNode(true) as HTMLElement;
    sampleDocWrap.appendChild(hClone);
    samplePage.appendChild(sampleDocWrap);
  }

  const sampleBody = document.createElement('div');
  sampleBody.className = 'report-page-body';
  samplePage.appendChild(sampleBody);

  const sampleFooterWrap = document.createElement('div');
  sampleFooterWrap.className = 'report-document report-page-chrome';
  const fClone = buildFooterWithPageNumber(footerEl, 10, 10, lang);
  sampleFooterWrap.appendChild(fClone);
  samplePage.appendChild(sampleFooterWrap);

  sandbox.appendChild(samplePage);
  document.body.appendChild(sandbox);

  if (headerEl) {
    const hNode = sampleDocWrap.firstElementChild as HTMLElement;
    const hStyle = window.getComputedStyle(hNode);
    headerH =
      hNode.getBoundingClientRect().height +
      parseFloat(hStyle.marginTop || '0') +
      parseFloat(hStyle.marginBottom || '0');
  }

  const fNode = sampleFooterWrap.firstElementChild as HTMLElement;
  const fStyle = window.getComputedStyle(fNode);
  const footerH =
    fNode.getBoundingClientRect().height +
    parseFloat(fStyle.marginTop || '0') +
    parseFloat(fStyle.marginBottom || '0');

  const innerPageH = A4_PAGE_HEIGHT - PAGE_PADDING_PX * 2;
  const maxBodyHeight = Math.max(240, Math.floor(innerPageH - headerH - footerH - 4));

  // Build the probe inside an exact replica of a real page (.report-page > .report-page-body),
  // so it is laid out in the same context as the final rendered pages. Measuring in a
  // free-standing block can differ on some Android WebViews (for example text autosizing is
  // skipped inside fixed-height, overflow-hidden pages but applied to loose blocks), which
  // makes the paginator think content is taller than it is and leaves blank space.
  const probePage = document.createElement('section');
  probePage.className = 'report-page';
  const probeBody = document.createElement('div');
  probeBody.className = 'report-page-body';
  const probeDoc = document.createElement('div');
  probeDoc.className = 'report-document';
  probeDoc.style.display = 'flow-root';
  probeBody.appendChild(probeDoc);
  probePage.appendChild(probeBody);
  sandbox.appendChild(probePage);

  return { sandbox, maxBodyHeight, probeDoc };
}

function measureRawProbeHeight(probeDoc: HTMLDivElement): number {
  return Math.ceil(probeDoc.getBoundingClientRect().height);
}

function measureProbeHeight(probeDoc: HTMLDivElement): number {
  return Math.ceil(measureRawProbeHeight(probeDoc) * activeMeasureScale);
}

/**
 * Measures DOM heights after fonts are loaded and splits `.report-document`
 * content cleanly into fixed 794x1123 .report-page elements without ever
 * cutting a table row, chart, card, or section heading from its first row.
 */
export function paginateReportHtml(
  bodyHtml: string,
  lang: Language,
  options: PaginateOptions = {}
): PaginatedReportResult {
  activeMeasureScale = Math.min(1, Math.max(0.4, options.measureScale ?? 1));
  try {
    return paginateReportHtmlInternal(bodyHtml, lang);
  } finally {
    activeMeasureScale = 1;
  }
}

function paginateReportHtmlInternal(
  bodyHtml: string,
  lang: Language
): PaginatedReportResult {
  const parserHost = document.createElement('div');
  parserHost.innerHTML = bodyHtml;
  const sourceDoc = parserHost.querySelector('.report-document') || parserHost;

  const headerEl = sourceDoc.querySelector('header.report-doc-header') as HTMLElement | null;
  const footerEl = sourceDoc.querySelector('footer.report-doc-footer') as HTMLElement | null;

  const contentNodes = Array.from(sourceDoc.children).filter((child) => {
    if (headerEl && child === headerEl) return false;
    if (footerEl && child === footerEl) return false;
    return true;
  }) as HTMLElement[];

  const { sandbox, maxBodyHeight, probeDoc } = buildSandboxPageShell(
    headerEl,
    footerEl,
    lang
  );

  const pageBodyHtmlList: string[] = [];
  const measuredPageHeights: number[] = [];

  const flushCurrentPage = () => {
    if (probeDoc.children.length === 0) return;
    measuredPageHeights.push(measureRawProbeHeight(probeDoc));
    pageBodyHtmlList.push(probeDoc.innerHTML);
    probeDoc.innerHTML = '';
  };

  try {
    for (let idx = 0; idx < contentNodes.length; idx++) {
      const el = contentNodes[idx];
      const nextEl = idx + 1 < contentNodes.length ? contentNodes[idx + 1] : null;

      // Prevent orphaned section headings or Bazar trip meta cards at page bottom
      const isStickyLead =
        (el.classList.contains('report-section-heading') ||
          el.classList.contains('report-trip-meta')) &&
        nextEl !== null;

      if (isStickyLead && probeDoc.children.length > 0 && nextEl) {
        const leadClone = el.cloneNode(true) as HTMLElement;
        const companionClone = createMinimalCompanionNode(nextEl);
        probeDoc.appendChild(leadClone);
        probeDoc.appendChild(companionClone);
        const hWithNext = measureProbeHeight(probeDoc);
        probeDoc.removeChild(companionClone);
        probeDoc.removeChild(leadClone);
        if (hWithNext > maxBodyHeight) {
          flushCurrentPage();
        }
      }

      if (el.tagName !== 'TABLE') {
        const clone = el.cloneNode(true) as HTMLElement;
        probeDoc.appendChild(clone);
        const h = measureProbeHeight(probeDoc);
        if (h > maxBodyHeight && probeDoc.children.length > 1) {
          probeDoc.removeChild(clone);
          flushCurrentPage();
          probeDoc.appendChild(clone);
        }
        continue;
      }

      // Table handling: fit whole table if possible; otherwise split by rows with repeated <thead>
      const fullClone = el.cloneNode(true) as HTMLTableElement;
      probeDoc.appendChild(fullClone);
      if (measureProbeHeight(probeDoc) <= maxBodyHeight) {
        continue;
      }
      probeDoc.removeChild(fullClone);

      const sourceTable = el as HTMLTableElement;
      const tbodyRows = Array.from(sourceTable.querySelectorAll('tbody > tr')) as HTMLTableRowElement[];
      if (tbodyRows.length === 0) {
        continue;
      }

      let { table: partialTable, tbody: partialTbody } = createPartialTable(sourceTable);
      probeDoc.appendChild(partialTable);

      for (let rIdx = 0; rIdx < tbodyRows.length; rIdx++) {
        const row = tbodyRows[rIdx];
        const rowClone = row.cloneNode(true) as HTMLTableRowElement;
        partialTbody.appendChild(rowClone);

        let overflows = measureProbeHeight(probeDoc) > maxBodyHeight;

        // Avoid orphaning a shop/category group sub-header row at the very bottom of a page
        if (
          !overflows &&
          row.classList.contains('shop-group-row') &&
          rIdx + 1 < tbodyRows.length
        ) {
          const nextRowPeek = tbodyRows[rIdx + 1].cloneNode(true) as HTMLTableRowElement;
          partialTbody.appendChild(nextRowPeek);
          const groupPlusNextOverflows = measureProbeHeight(probeDoc) > maxBodyHeight;
          partialTbody.removeChild(nextRowPeek);
          if (groupPlusNextOverflows && (partialTbody.children.length > 1 || probeDoc.children.length > 1)) {
            overflows = true;
          }
        }

        if (overflows) {
          partialTbody.removeChild(rowClone);

          if (partialTbody.children.length === 0) {
            // Even thead + this first row couldn't fit alongside earlier blocks
            probeDoc.removeChild(partialTable);
            if (probeDoc.children.length > 0) {
              flushCurrentPage();
            }
            const nextTable = createPartialTable(sourceTable);
            partialTable = nextTable.table;
            partialTbody = nextTable.tbody;
            probeDoc.appendChild(partialTable);
            partialTbody.appendChild(rowClone);
          } else {
            // Keep rows already placed in partialTable, move this overflowing row to the next page
            flushCurrentPage();
            const nextTable = createPartialTable(sourceTable);
            partialTable = nextTable.table;
            partialTbody = nextTable.tbody;
            probeDoc.appendChild(partialTable);
            partialTbody.appendChild(rowClone);
          }
        }
      }

      if (partialTbody.children.length === 0 && partialTable.parentNode === probeDoc) {
        probeDoc.removeChild(partialTable);
      }
    }

    flushCurrentPage();
  } finally {
    if (sandbox.parentNode) {
      sandbox.parentNode.removeChild(sandbox);
    }
  }

  if (pageBodyHtmlList.length === 0) {
    pageBodyHtmlList.push('');
    measuredPageHeights.push(0);
  }

  const totalPages = pageBodyHtmlList.length;
  const pages: HTMLElement[] = pageBodyHtmlList.map((innerHtml, idx) => {
    const pageEl = document.createElement('section');
    pageEl.className = 'report-page';
    pageEl.setAttribute('data-page-number', String(idx + 1));
    pageEl.setAttribute('data-page-total', String(totalPages));

    if (headerEl) {
      const hWrap = document.createElement('div');
      hWrap.className = 'report-document report-page-chrome';
      hWrap.appendChild(headerEl.cloneNode(true));
      pageEl.appendChild(hWrap);
    }

    const bodyWrap = document.createElement('div');
    bodyWrap.className = 'report-page-body';
    const docWrap = document.createElement('div');
    docWrap.className = 'report-document';
    docWrap.innerHTML = innerHtml;
    bodyWrap.appendChild(docWrap);
    pageEl.appendChild(bodyWrap);

    const footerWrap = document.createElement('div');
    footerWrap.className = 'report-document report-page-chrome report-page-footer-wrap';
    footerWrap.appendChild(buildFooterWithPageNumber(footerEl, idx + 1, totalPages, lang));
    pageEl.appendChild(footerWrap);

    return pageEl;
  });

  return {
    pages,
    pageCount: totalPages,
    measuredPageHeights,
  };
}
