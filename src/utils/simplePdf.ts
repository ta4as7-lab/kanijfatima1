/**
 * Minimal dependency-free PDF writer: one JPEG image per A4 page.
 * Used for on-device report PDFs (no server, works offline). Text inside is not
 * selectable because pages are rendered images, but Bengali glyphs are exact.
 */
export interface PdfJpegPage {
  /** Raw JPEG bytes (baseline RGB JPEG, as produced by canvas / html-to-image). */
  data: Uint8Array;
  /** Image size in pixels. */
  width: number;
  height: number;
}

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

function toPdfNumber(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

/** Encodes a title as a PDF text string (UTF-16BE hex) so Bengali titles are safe. */
function toPdfTextString(text: string): string {
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i++) {
    hex += text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  }
  return `<${hex}>`;
}

export function buildPdfFromJpegPages(
  pages: PdfJpegPage[],
  options: { title?: string } = {}
): Blob {
  if (pages.length === 0) {
    throw new Error('No pages to write into the PDF');
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let position = 0;

  const push = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    chunks.push(bytes);
    position += bytes.length;
  };

  const beginObject = (id: number) => {
    offsets[id] = position;
    push(`${id} 0 obj\n`);
  };

  // Object ids: 1 catalog, 2 page tree, 3 info, then (page, content, image) per page.
  const pageObjectId = (i: number) => 4 + i * 3;
  const contentObjectId = (i: number) => 5 + i * 3;
  const imageObjectId = (i: number) => 6 + i * 3;
  const totalObjects = 3 + pages.length * 3;

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  beginObject(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  beginObject(2);
  const kids = pages.map((_, i) => `${pageObjectId(i)} 0 R`).join(' ');
  push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\nendobj\n`);

  beginObject(3);
  const titleEntry = options.title ? ` /Title ${toPdfTextString(options.title)}` : '';
  push(`<< /Producer (Amar Hisab)${titleEntry} >>\nendobj\n`);

  pages.forEach((page, i) => {
    const w = toPdfNumber(A4_WIDTH_PT);
    const h = toPdfNumber(A4_HEIGHT_PT);

    beginObject(pageObjectId(i));
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
        `/Resources << /XObject << /Im0 ${imageObjectId(i)} 0 R >> /ProcSet [/PDF /ImageC] >> ` +
        `/Contents ${contentObjectId(i)} 0 R >>\nendobj\n`
    );

    const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    beginObject(contentObjectId(i));
    push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);

    beginObject(imageObjectId(i));
    push(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.data.length} >>\nstream\n`
    );
    push(page.data);
    push('\nendstream\nendobj\n');
  });

  const xrefOffset = position;
  push(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjects; id++) {
    push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}
