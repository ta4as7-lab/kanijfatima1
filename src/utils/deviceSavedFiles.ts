import { HisabData } from '../types';
import { getTodayISO } from './bengali';
import {
  FileExportResult,
  SavedDeviceFileCategory,
  shareCachedNativeFile,
} from './exports';
import {
  blobToBase64,
  getNativePlugins,
  isNativeFileEnvironment,
  NativeFilesystemEntry,
} from './nativeFiles';

export const HISAB_FILE_SAVED_EVENT = 'hisab:file-saved';
export const HISAB_EXTERNAL_BACKUP_SHARED_EVENT = 'hisab:external-backup-shared';
export const HISAB_OPEN_SAVED_FILES_EVENT = 'hisab:open-saved-files';

export interface SavedFileToastPayload {
  path: string;
  filename: string;
  category: SavedDeviceFileCategory;
  shareTitle?: string;
  shareText?: string;
}

export function emitSavedFileNotice(payload: SavedFileToastPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<SavedFileToastPayload>(HISAB_FILE_SAVED_EVENT, { detail: payload }));
}

export function emitExternalBackupShared(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(HISAB_EXTERNAL_BACKUP_SHARED_EVENT));
}

export function emitOpenSavedFiles(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(HISAB_OPEN_SAVED_FILES_EVENT));
}

export interface SavedDeviceFile {
  id: string;
  category: SavedDeviceFileCategory;
  name: string;
  path: string;
  size: number;
  mtime: number;
  isAutoBackup: boolean;
}

export interface SavedDeviceFilesListResult {
  supported: boolean;
  files: SavedDeviceFile[];
  totalBytes: number;
}

const CATEGORIES: SavedDeviceFileCategory[] = ['backups', 'reports', 'exports'];
const AUTO_BACKUP_FILENAME_RE = /^auto-(\d{4}-\d{2}-\d{2})\.json$/;
const AUTO_BACKUP_META_KEY = 'hisab_auto_backup_meta';

function normalizeTimestamp(raw: number | string | undefined, filename: string): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum < 1e12 ? asNum * 1000 : asNum;
    }
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  const dateMatch = filename.match(/(\d{4}-\d{2}-\d{2})/);
  if (dateMatch) {
    const parsed = Date.parse(`${dateMatch[1]}T12:00:00`);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function isTextFilename(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith('.json') || lower.endsWith('.csv') || lower.endsWith('.txt');
}

export async function listSavedDeviceFiles(): Promise<SavedDeviceFilesListResult> {
  if (!isNativeFileEnvironment()) {
    return { supported: false, files: [], totalBytes: 0 };
  }
  const plugins = getNativePlugins();
  if (!plugins?.Filesystem?.readdir) {
    return { supported: false, files: [], totalBytes: 0 };
  }

  const collected: SavedDeviceFile[] = [];

  for (const category of CATEGORIES) {
    const dirPath = `AmarHisab/${category}`;
    let entries: Array<string | NativeFilesystemEntry> = [];
    try {
      const res = await plugins.Filesystem.readdir({
        path: dirPath,
        directory: 'DATA',
      });
      entries = Array.isArray(res?.files) ? res.files : [];
    } catch {
      entries = [];
    }

    for (const rawEntry of entries) {
      const name = typeof rawEntry === 'string' ? rawEntry : rawEntry?.name;
      if (!name || name.startsWith('.')) continue;
      const entryObj = typeof rawEntry === 'string' ? undefined : rawEntry;
      if (entryObj?.type === 'directory') continue;

      const fullPath = `${dirPath}/${name}`;
      let size = typeof entryObj?.size === 'number' && Number.isFinite(entryObj.size) ? entryObj.size : 0;
      let mtime = normalizeTimestamp(entryObj?.mtime ?? entryObj?.ctime, name);

      if ((size <= 0 || mtime <= 0) && plugins.Filesystem.stat) {
        try {
          const st = await plugins.Filesystem.stat({
            path: fullPath,
            directory: 'DATA',
          });
          if (st?.type === 'directory') continue;
          if (typeof st?.size === 'number' && Number.isFinite(st.size)) {
            size = st.size;
          }
          const stTime = normalizeTimestamp(st?.mtime ?? st?.ctime, name);
          if (stTime > 0) {
            mtime = stTime;
          }
        } catch {
          // ignore stat failures on individual entries
        }
      }

      collected.push({
        id: fullPath,
        category,
        name,
        path: fullPath,
        size: Math.max(0, size),
        mtime,
        isAutoBackup: category === 'backups' && AUTO_BACKUP_FILENAME_RE.test(name),
      });
    }
  }

  collected.sort((a, b) => {
    if (b.mtime !== a.mtime) return b.mtime - a.mtime;
    return b.name.localeCompare(a.name);
  });

  const totalBytes = collected.reduce((sum, item) => sum + item.size, 0);
  return { supported: true, files: collected, totalBytes };
}

export async function shareSavedDeviceFile(opts: {
  path: string;
  name: string;
  category: SavedDeviceFileCategory;
  shareTitle?: string;
  shareText?: string;
}): Promise<FileExportResult> {
  const plugins = getNativePlugins();
  if (!plugins?.Filesystem?.readFile || !plugins?.Filesystem?.writeFile) {
    return { status: 'failed', error: 'Native Filesystem plugin is unavailable' };
  }

  try {
    const textMode = isTextFilename(opts.name);
    const readRes = await plugins.Filesystem.readFile({
      path: opts.path,
      directory: 'DATA',
      ...(textMode ? { encoding: 'utf8' } : {}),
    });

    let writeData: string;
    if (typeof readRes?.data === 'string') {
      writeData = readRes.data;
    } else if (readRes?.data instanceof Blob) {
      writeData = textMode ? await readRes.data.text() : await blobToBase64(readRes.data);
    } else {
      return { status: 'failed', error: 'Could not read saved file' };
    }

    await plugins.Filesystem.writeFile({
      path: opts.name,
      data: writeData,
      directory: 'CACHE',
      ...(textMode ? { encoding: 'utf8' } : {}),
      recursive: true,
    });

    const shareRes = await shareCachedNativeFile(opts.name, {
      shareTitle: opts.shareTitle || opts.name,
      shareText: opts.shareText,
      dialogTitle: opts.shareTitle || opts.name,
    });

    if (shareRes.status === 'shared' && opts.category === 'backups') {
      emitExternalBackupShared();
    }

    return {
      ...shareRes,
      category: opts.category,
      filename: opts.name,
    };
  } catch (err) {
    return {
      status: 'failed',
      error: err instanceof Error ? err.message : 'Could not share file',
    };
  }
}

export async function readSavedBackupText(path: string): Promise<string | null> {
  const plugins = getNativePlugins();
  if (!plugins?.Filesystem?.readFile) return null;
  try {
    const res = await plugins.Filesystem.readFile({
      path,
      directory: 'DATA',
      encoding: 'utf8',
    });
    if (typeof res?.data === 'string') return res.data;
    if (res?.data instanceof Blob) return await res.data.text();
    return null;
  } catch {
    return null;
  }
}

export async function deleteSavedDeviceFile(path: string): Promise<boolean> {
  const plugins = getNativePlugins();
  if (!plugins?.Filesystem?.deleteFile) return false;
  try {
    await plugins.Filesystem.deleteFile({
      path,
      directory: 'DATA',
    });
    return true;
  } catch {
    return false;
  }
}

export function hasAnyUserRecords(data: HisabData): boolean {
  if (
    data.expenses.length > 0 ||
    data.incomes.length > 0 ||
    data.transfers.length > 0 ||
    data.debtTransactions.length > 0 ||
    data.upcoming.length > 0 ||
    data.loans.length > 0 ||
    data.friends.length > 0 ||
    data.bazarHistory.length > 0 ||
    (data.errands && data.errands.length > 0) ||
    data.savingsGoals.length > 0
  ) {
    return true;
  }
  const ob = data.openingBalances;
  return Boolean(
    (ob &&
      (Math.abs(ob.bkash || 0) > 0 ||
        Math.abs(ob.bank || 0) > 0 ||
        Math.abs(ob.cash || 0) > 0)) ||
      Math.abs(data.openingReserve || 0) > 0
  );
}

function computeDataSignature(data: HisabData): string {
  // Ignore UI-only reminder timestamps so dismissing a banner doesn't trigger a spurious backup
  const normalizedForHash: HisabData = {
    ...data,
    settings: {
      ...data.settings,
      externalBackupReminderDismissedDate: undefined,
    },
  };
  const json = JSON.stringify(normalizedForHash);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${json.length}`;
}

interface AutoBackupMeta {
  lastDate?: string;
  lastSignature?: string;
}

function readAutoBackupMeta(): AutoBackupMeta {
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAutoBackupMeta(meta: AutoBackupMeta): void {
  try {
    localStorage.setItem(AUTO_BACKUP_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota errors
  }
}

export async function runAutoDeviceBackupIfNeeded(
  data: HisabData,
  keepCount: 3 | 7 | 14 = 7
): Promise<void> {
  try {
    if (!isNativeFileEnvironment()) return;
    if (data.settings.autoDeviceBackupEnabled === false) return;
    if (!hasAnyUserRecords(data)) return;

    const plugins = getNativePlugins();
    if (!plugins?.Filesystem?.writeFile) return;

    const today = getTodayISO();
    const meta = readAutoBackupMeta();
    if (meta.lastDate === today) return;

    const sig = computeDataSignature(data);
    if (meta.lastSignature === sig) return;

    const dirPath = 'AmarHisab/backups';
    const filePath = `${dirPath}/auto-${today}.json`;
    const json = JSON.stringify(data, null, 2);

    await plugins.Filesystem.writeFile({
      path: filePath,
      data: json,
      directory: 'DATA',
      encoding: 'utf8',
      recursive: true,
    });

    writeAutoBackupMeta({ lastDate: today, lastSignature: sig });

    // Prune ONLY auto-YYYY-MM-DD.json files older than the newest `keepCount`.
    // Manual backups (e.g. amar-hisab-backup-*.json) are never touched.
    if (plugins.Filesystem.readdir && plugins.Filesystem.deleteFile) {
      const listing = await plugins.Filesystem.readdir({
        path: dirPath,
        directory: 'DATA',
      });
      const autoFiles = (Array.isArray(listing?.files) ? listing.files : [])
        .map((entry) => (typeof entry === 'string' ? entry : entry?.name))
        .filter((name): name is string => typeof name === 'string' && AUTO_BACKUP_FILENAME_RE.test(name))
        .sort((a, b) => b.localeCompare(a));

      const toDelete = autoFiles.slice(keepCount);
      for (const oldName of toDelete) {
        try {
          await plugins.Filesystem.deleteFile({
            path: `${dirPath}/${oldName}`,
            directory: 'DATA',
          });
        } catch {
          // ignore individual prune errors
        }
      }
    }
  } catch {
    // Silent by design: never toast or block UI
  }
}
