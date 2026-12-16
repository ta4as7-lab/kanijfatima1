import { CustomCategory, CustomParentCategory, HisabData, Language } from '../types';
import {
  computeMonthSummary,
  formatBengaliMonthYear,
  formatDigits,
  formatPercent,
  formatTaka,
  normalizeCategoryId,
} from './bengali';
import {
  getParentCategoryDef,
  getParentCategoryLabel,
  PARENT_CATEGORIES,
  resolveTwoLevelCategory,
} from './categories';
import { computeMonthBalances } from './balanceCarryForward';
import { blobToBase64, getNativePlugins, isNativeFileEnvironment } from './nativeFiles';

export function matchesExpenseCategoryFilter(
  categoryId: string,
  filter: string | undefined,
  customCategories: CustomCategory[] = [],
  customParents: CustomParentCategory[] = [],
  subCategoryId?: string
): boolean {
  if (!filter || filter === 'all') return true;
  const pair = resolveTwoLevelCategory(
    categoryId,
    subCategoryId,
    customCategories,
    customParents
  );

  if (filter.startsWith('group:')) {
    const targetGroup = filter.slice(6);
    return pair.category === targetGroup;
  }

  if (filter.includes('::') && !filter.startsWith('sub:')) {
    const sepIdx = filter.indexOf('::');
    const targetParent = filter.slice(0, sepIdx);
    const targetSub = filter.slice(sepIdx + 2) || 'general';
    return pair.category === targetParent && pair.subCategory === targetSub;
  }

  if (filter.startsWith('sub:')) {
    const targetSub = filter.slice(4);
    return pair.subCategory === targetSub;
  }

  const isParentId =
    PARENT_CATEGORIES.some((p) => p.id === filter) ||
    customParents.some((p) => p.id === filter);
  if (isParentId) {
    return pair.category === filter;
  }

  const targetPair = resolveTwoLevelCategory(
    filter,
    undefined,
    customCategories,
    customParents
  );
  if (targetPair.subCategory !== 'general') {
    return pair.category === targetPair.category && pair.subCategory === targetPair.subCategory;
  }
  return (
    pair.category === targetPair.category ||
    normalizeCategoryId(categoryId) === normalizeCategoryId(filter)
  );
}

export type FileExportStatus = 'saved' | 'shared' | 'downloaded' | 'copied' | 'failed';
export type SavedDeviceFileCategory = 'backups' | 'reports' | 'exports';

export interface FileExportResult {
  status: FileExportStatus;
  path?: string;
  location?: 'app' | 'device';
  category?: SavedDeviceFileCategory;
  filename?: string;
  error?: string;
}

export interface DownloadFileOptions {
  mode?: 'auto' | 'share';
  category?: SavedDeviceFileCategory;
  dialogTitle?: string;
  shareTitle?: string;
  shareText?: string;
}

export function inferSavedFileCategory(
  filename: string,
  explicitCategory?: SavedDeviceFileCategory
): SavedDeviceFileCategory {
  if (explicitCategory) return explicitCategory;
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json') || lower.includes('backup')) {
    return 'backups';
  }
  if (
    lower.endsWith('.pdf') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.zip')
  ) {
    return 'reports';
  }
  return 'exports';
}

export function isUtf8TextFile(blob: Blob, filename: string): boolean {
  const mime = (blob.type || '').toLowerCase();
  if (
    mime.startsWith('text/') ||
    mime.includes('json') ||
    mime.includes('csv')
  ) {
    return true;
  }
  const lower = filename.toLowerCase();
  return lower.endsWith('.json') || lower.endsWith('.csv') || lower.endsWith('.txt');
}

async function prepareNativeWritePayload(
  blob: Blob,
  filename: string,
  fallbackText?: string
): Promise<{ data: string; encoding?: 'utf8' }> {
  if (isUtf8TextFile(blob, filename)) {
    const text =
      typeof fallbackText === 'string' && fallbackText.length > 0
        ? fallbackText
        : await blob.text();
    return { data: text, encoding: 'utf8' };
  }
  return { data: await blobToBase64(blob) };
}

export async function shareCachedNativeFile(
  filename: string,
  opts?: { shareTitle?: string; shareText?: string; dialogTitle?: string }
): Promise<FileExportResult> {
  const plugins = getNativePlugins();
  if (!plugins?.Filesystem?.getUri || !plugins?.Share?.share) {
    return {
      status: 'failed',
      error: 'Native Share or Filesystem plugin is unavailable',
    };
  }
  try {
    const uriRes = await plugins.Filesystem.getUri({
      path: filename,
      directory: 'CACHE',
    });
    if (!uriRes?.uri) {
      return { status: 'failed', error: 'Could not resolve cached file URI' };
    }
    await plugins.Share.share({
      title: opts?.shareTitle || filename,
      ...(opts?.shareText ? { text: opts.shareText } : {}),
      url: uriRes.uri,
      dialogTitle: opts?.dialogTitle || filename,
    });
    return { status: 'shared', filename };
  } catch (err) {
    return {
      status: 'failed',
      error: err instanceof Error ? err.message : 'Share failed',
    };
  }
}

async function shareViaNativeCache(
  blob: Blob,
  filename: string,
  fallbackText?: string,
  opts?: DownloadFileOptions
): Promise<FileExportResult> {
  const plugins = getNativePlugins();
  if (!plugins?.Filesystem?.writeFile || !plugins?.Filesystem?.getUri || !plugins?.Share?.share) {
    return {
      status: 'failed',
      error: 'Native Share or Filesystem plugin is unavailable',
    };
  }
  try {
    const payload = await prepareNativeWritePayload(blob, filename, fallbackText);
    await plugins.Filesystem.writeFile({
      path: filename,
      data: payload.data,
      directory: 'CACHE',
      ...(payload.encoding ? { encoding: payload.encoding } : {}),
      recursive: true,
    });
    return await shareCachedNativeFile(filename, opts);
  } catch (err) {
    return {
      status: 'failed',
      error: err instanceof Error ? err.message : 'Share failed',
    };
  }
}

export async function downloadFile(
  blob: Blob,
  filename: string,
  fallbackText?: string,
  opts?: DownloadFileOptions
): Promise<FileExportResult> {
  if (!blob || blob.size === 0) {
    return { status: 'failed', error: 'Empty file' };
  }

  // 1. Native Capacitor (Android APK): write to app-private DATA/AmarHisab/<category>/<filename>
  // (no storage permission needed), verify with stat, and optionally try a silent best-effort extra copy to Documents.
  if (isNativeFileEnvironment()) {
    const category = inferSavedFileCategory(filename, opts?.category);
    if (opts?.mode === 'share') {
      const shareRes = await shareViaNativeCache(blob, filename, fallbackText, opts);
      return { ...shareRes, category, filename };
    }

    const plugins = getNativePlugins();
    let writeError: string | undefined;
    if (plugins?.Filesystem?.writeFile) {
      try {
        const relativePath = `AmarHisab/${category}/${filename}`;
        const payload = await prepareNativeWritePayload(blob, filename, fallbackText);
        const writeRes = await plugins.Filesystem.writeFile({
          path: relativePath,
          data: payload.data,
          directory: 'DATA',
          ...(payload.encoding ? { encoding: payload.encoding } : {}),
          recursive: true,
        });

        let verified = false;
        if (plugins.Filesystem.stat) {
          try {
            const statRes = await plugins.Filesystem.stat({
              path: relativePath,
              directory: 'DATA',
            });
            verified = Boolean(
              statRes?.uri || (typeof statRes?.size === 'number' && statRes.size > 0)
            );
          } catch {
            verified = false;
          }
        } else {
          verified = Boolean(writeRes?.uri);
        }

        if (verified) {
          // Optional silent best-effort extra copy to Documents (never primary, never errors)
          try {
            await plugins.Filesystem.writeFile({
              path: `AmarHisab/${filename}`,
              data: payload.data,
              directory: 'DOCUMENTS',
              ...(payload.encoding ? { encoding: payload.encoding } : {}),
              recursive: true,
            });
          } catch {
            // Silent best-effort only
          }
          return {
            status: 'saved',
            path: relativePath,
            location: 'app',
            category,
            filename,
          };
        }
        writeError = 'Write succeeded without a verifiable file path';
      } catch (err) {
        writeError = err instanceof Error ? err.message : 'Could not write to app storage';
      }
    } else {
      writeError = 'Native Filesystem plugin is unavailable';
    }

    const shareRes = await shareViaNativeCache(blob, filename, fallbackText, opts);
    if (shareRes.status === 'shared') {
      return { ...shareRes, category, filename };
    }
    return {
      status: 'failed',
      error: shareRes.error || writeError || 'Could not save or share file',
    };
  }

  // 2. Browser / PWA
  if (opts?.mode === 'share') {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
        const navWithCanShare = navigator as Navigator & {
          canShare?: (d: { files?: File[] }) => boolean;
        };
        if (!navWithCanShare.canShare || navWithCanShare.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: opts?.shareTitle || filename,
            ...(opts?.shareText ? { text: opts.shareText } : {}),
          });
          return { status: 'shared' };
        }
      } catch (err) {
        return {
          status: 'failed',
          error: err instanceof Error ? err.message : 'Share cancelled or unavailable',
        };
      }
    }
    return { status: 'failed', error: 'Web Share API unavailable' };
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { status: 'downloaded' };
  } catch {
    // ignore and try share / clipboard
  }

  if (typeof navigator !== 'undefined' && 'share' in navigator) {
    try {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      const navWithCanShare = navigator as Navigator & {
        canShare?: (d: { files?: File[] }) => boolean;
      };
      if (!navWithCanShare.canShare || navWithCanShare.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: opts?.shareTitle || filename,
        });
        return { status: 'shared' };
      }
    } catch {
      // ignore
    }
  }

  if (fallbackText && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(fallbackText);
      return { status: 'copied' };
    } catch {
      // ignore
    }
  }

  return { status: 'failed', error: 'Download, share, and clipboard unavailable' };
}

export async function deliverFileOrFallback(
  blob: Blob,
  filename: string,
  fallbackText?: string,
  opts?: DownloadFileOptions
): Promise<FileExportResult> {
  return downloadFile(blob, filename, fallbackText, opts);
}

export async function shareFile(
  blob: Blob,
  filename: string,
  opts?: Omit<DownloadFileOptions, 'mode'>
): Promise<FileExportResult> {
  return downloadFile(blob, filename, undefined, { ...opts, mode: 'share' });
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  const plugins = getNativePlugins();
  if (plugins?.Clipboard?.write) {
    try {
      await plugins.Clipboard.write({ string: text });
      return true;
    } catch {
      // fall through
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

export async function exportMonthSummaryImage(
  data: HisabData,
  monthKey: string
): Promise<FileExportResult> {
  const lang: Language = data.settings.language;
  const isEn = lang === 'en';
  const summary = computeMonthSummary(data, monthKey);
  const mb = computeMonthBalances(data, monthKey);
  const W = 1080;
  const H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { status: 'failed', error: 'Canvas unavailable' };

  const fontFamily = '"Noto Sans Bengali", system-ui, sans-serif';
  ctx.fillStyle = '#F6F6F8';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#E2136E';
  ctx.fillRect(0, 0, W, 200);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 42px ${fontFamily}`;
  ctx.fillText(isEn ? 'Amar Hisab Monthly Summary' : 'আমার হিসাব — মাস শেষের সারসংক্ষেপ', 64, 90);
  ctx.font = `500 28px ${fontFamily}`;
  ctx.fillText(formatBengaliMonthYear(monthKey, lang), 64, 146);

  ctx.font = `600 22px ${fontFamily}`;
  const hasReserveFlow =
    mb.reserveOpening !== 0 ||
    mb.reserveClosing !== 0 ||
    mb.reserveDeposits !== 0 ||
    mb.reserveWithdrawals !== 0 ||
    mb.reserveDirectPaid !== 0;
  const flowText = `${isEn ? 'Spendable Open: ' : 'খরচযোগ্য শুরু: '}${formatTaka(mb.totalOpening, { lang })} → ${isEn ? 'Close: ' : 'শেষ: '}${formatTaka(mb.totalClosing, { lang })}`;
  ctx.fillText(flowText, W - 64 - ctx.measureText(flowText).width, hasReserveFlow ? 132 : 146);
  if (hasReserveFlow) {
    ctx.font = `600 19px ${fontFamily}`;
    ctx.fillStyle = '#FCE7F3';
    const resLine = `${isEn ? 'Reserve: ' : 'রিজার্ভ: '}${formatTaka(mb.reserveOpening, { lang })} → ${formatTaka(mb.reserveClosing, { lang })} · ${isEn ? 'Total: ' : 'মোট: '}${formatTaka(mb.totalWithReserveClosing, { lang })}`;
    ctx.fillText(resLine, W - 64 - ctx.measureText(resLine).width, 168);
    ctx.fillStyle = '#FFFFFF';
  }

  const drawBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    val: string,
    accent: string
  ) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#ECECF1';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = '#7A8190';
    ctx.font = `600 22px ${fontFamily}`;
    ctx.fillText(label, x + 24, y + 42);

    ctx.fillStyle = accent;
    ctx.font = `700 36px ${fontFamily}`;
    ctx.fillText(val, x + 24, y + 92);
  };

  // Row 1: Opening & Closing Balances (Spendable)
  drawBox(
    64,
    224,
    460,
    124,
    isEn ? 'Spendable Opening' : 'খরচযোগ্য শুরুর ব্যালেন্স',
    formatTaka(mb.totalOpening, { lang }),
    '#6366F1'
  );
  drawBox(
    556,
    224,
    460,
    124,
    isEn ? 'Spendable Closing' : 'খরচযোগ্য শেষ ব্যালেন্স',
    formatTaka(mb.totalClosing, { lang }),
    mb.totalClosing >= 0 ? '#1FA971' : '#E8590C'
  );

  // Row 2: Income & Expense
  drawBox(
    64,
    372,
    460,
    124,
    isEn ? 'Total Income' : 'মোট আয়',
    formatTaka(summary.totalIncome, { lang }),
    '#1FA971'
  );
  drawBox(
    556,
    372,
    460,
    124,
    isEn ? 'Total Expense' : 'মোট খরচ',
    formatTaka(summary.totalExpense, { lang }),
    '#E8590C'
  );

  // Row 3: Savings & No-Spend
  drawBox(
    64,
    520,
    460,
    124,
    isEn ? 'Net Savings' : 'নিট সঞ্চয়',
    formatTaka(summary.netSavings, { lang }),
    '#1FA971'
  );
  drawBox(
    556,
    520,
    460,
    124,
    isEn ? 'No-Spend Days' : 'খরচ ছাড়া দিন',
    formatDigits(summary.noSpendDaysCount, lang),
    '#7C5CFC'
  );

  // Top categories card
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(64, 672, 952, 330);
  ctx.strokeStyle = '#ECECF1';
  ctx.strokeRect(64, 672, 952, 330);

  ctx.fillStyle = '#1F2430';
  ctx.font = `700 26px ${fontFamily}`;
  ctx.fillText(isEn ? 'Top 3 Spending Categories' : 'শীর্ষ ৩ খরচের খাত', 92, 722);

  let ry = 780;
  summary.topCategories.forEach((cat, idx) => {
    const pDef = getParentCategoryDef(
      cat.categoryId,
      data.customParentCategories,
      data.categoryOverrides
    );
    ctx.fillStyle = pDef.color || '#64748B';
    ctx.fillRect(92, ry - 18, 18, 18);

    ctx.fillStyle = '#1F2430';
    ctx.font = `600 24px ${fontFamily}`;
    ctx.fillText(
      `${formatDigits(idx + 1, lang)}. ${getParentCategoryLabel(
        cat.categoryId,
        lang,
        data.customParentCategories,
        data.categoryOverrides
      )}`,
      126,
      ry
    );
    ctx.fillText(
      `${formatTaka(cat.amount, { lang })} (${formatPercent(cat.percent, lang)})`,
      680,
      ry
    );
    ry += 58;
  });


  let footerInfoY = 928;
  if (summary.totalDiscountsReceived > 0) {
    ctx.fillStyle = '#059669';
    ctx.font = `600 24px ${fontFamily}`;
    ctx.fillText(
      isEn
        ? `Discounts received (info): ${formatTaka(summary.totalDiscountsReceived, { lang })}`
        : `পাওয়া ছাড় (তথ্যমূলক): ${formatTaka(summary.totalDiscountsReceived, { lang })}`,
      92,
      footerInfoY
    );
    footerInfoY += 34;
  }

  if (summary.unsettledLoanDebtsCarriedOver > 0) {
    ctx.fillStyle = '#E8590C';
    ctx.font = `600 24px ${fontFamily}`;
    ctx.fillText(
      isEn
        ? `Unsettled Loan Carried Over: ${formatTaka(summary.unsettledLoanDebtsCarriedOver, { lang })}`
        : `অপরিশোধিত ঋণের জের: ${formatTaka(summary.unsettledLoanDebtsCarriedOver, { lang })}`,
      92,
      footerInfoY
    );
  }

  ctx.fillStyle = '#7A8190';
  ctx.font = `500 22px ${fontFamily}`;
  ctx.fillText(isEn ? 'Generated by Amar Hisab' : 'আমার হিসাব অ্যাপ থেকে তৈরি', 64, 1026);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return { status: 'failed', error: 'Image export failed' };

  const discountLine =
    summary.totalDiscountsReceived > 0
      ? `\n${isEn ? 'Discounts received (info)' : 'পাওয়া ছাড় (তথ্যমূলক)'}: ${formatTaka(summary.totalDiscountsReceived, { lang })}`
      : '';
  const summaryText = isEn
    ? `Amar Hisab (${formatBengaliMonthYear(monthKey, lang)})\nIncome: ${formatTaka(summary.totalIncome, { lang })}\nExpense: ${formatTaka(summary.totalExpense, { lang })}\nSavings: ${formatTaka(summary.netSavings, { lang })}\nNo-Spend Days: ${summary.noSpendDaysCount}${discountLine}`
    : `আমার হিসাব (${formatBengaliMonthYear(monthKey, lang)})\nমোট আয়: ${formatTaka(summary.totalIncome, { lang })}\nমোট খরচ: ${formatTaka(summary.totalExpense, { lang })}\nসঞ্চয়: ${formatTaka(summary.netSavings, { lang })}\nখরচ ছাড়া দিন: ${formatDigits(summary.noSpendDaysCount, lang)}${discountLine}`;

  return downloadFile(blob, `amar-hisab-summary-${monthKey}.png`, summaryText, {
    category: 'reports',
  });
}
