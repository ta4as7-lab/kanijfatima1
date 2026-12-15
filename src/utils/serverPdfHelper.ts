import { buildReportDocumentFromPayload } from './reportBuilder';
import {
  buildStandaloneReportPdfHtml,
  sanitizePdfDownloadFilename,
} from './reportPdfCss';
import { CompactReportPayload, isValidPayload } from './reportPayload';

export { buildReportDocumentFromPayload, buildStandaloneReportPdfHtml, sanitizePdfDownloadFilename };

export function validateCompactReportPayload(obj: unknown): obj is CompactReportPayload {
  return isValidPayload(obj);
}
