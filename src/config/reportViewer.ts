/**
 * Fixed URL of the hosted standalone report viewer page (image-only, no PDF).
 * Can also be overridden in Settings → রিপোর্ট লিংক without rebuilding the app.
 */
export const REPORT_PAGE_URL =
  'https://ais-dev-2jysncjjhrc6rtlynxmu6o-147596968582.asia-northeast1.run.app/report.html';

/**
 * Maximum safe URL length for passing compressed report data in location.hash.
 * Reports exceeding this limit are split cleanly into multiple parts (never truncated).
 */
export const REPORT_MAX_URL_LENGTH = 200_000;

export function normalizeReportPageUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return REPORT_PAGE_URL;
  }
  const withoutHash = trimmed.split('#')[0].trim();
  if (!/^https?:\/\/\S+$/i.test(withoutHash)) {
    return REPORT_PAGE_URL;
  }
  return withoutHash;
}

export function getReportPageUrl(configuredUrl?: string): string {
  return normalizeReportPageUrl(configuredUrl);
}

