interface CapWindow {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      AppLauncher?: {
        openUrl?: (opts: { url: string }) => Promise<{ completed?: boolean }>;
      };
      Browser?: {
        open?: (opts: { url: string }) => Promise<void>;
      };
      Clipboard?: {
        write?: (opts: { string?: string }) => Promise<void>;
      };
    };
  };
}

function getCapPlugins() {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as CapWindow).Capacitor?.Plugins;
}

export async function openReportLinkExternally(
  url: string,
  isNative: boolean
): Promise<'app_launcher' | 'window_system' | 'capacitor_browser' | 'new_tab'> {
  if (!isNative) {
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (opened) {
      return 'new_tab';
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return 'new_tab';
  }

  const plugins = getCapPlugins();
  let lastError: unknown = null;

  // 1. Primary: @capacitor/app-launcher
  if (plugins?.AppLauncher?.openUrl) {
    try {
      const res = await plugins.AppLauncher.openUrl({ url });
      if (res && res.completed === false) {
        throw new Error('AppLauncher could not open external URL');
      }
      return 'app_launcher';
    } catch (err) {
      lastError = err;
    }
  }

  // 2. Fallback 1: window.open(url, "_system")
  try {
    const sysWin = window.open(url, '_system');
    if (sysWin) {
      return 'window_system';
    }
    lastError = new Error('window.open(_system) returned null');
  } catch (err) {
    lastError = err;
  }

  // 3. Fallback 2: @capacitor/browser
  if (plugins?.Browser?.open) {
    try {
      await plugins.Browser.open({ url });
      return 'capacitor_browser';
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to open report link in Chrome');
}

export async function copyReportLinkToClipboard(url: string): Promise<boolean> {
  const plugins = getCapPlugins();
  if (plugins?.Clipboard?.write) {
    try {
      await plugins.Clipboard.write({ string: url });
      return true;
    } catch {
      // fall through
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      // fall through
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, url.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) return true;
    } catch {
      // ignore
    }
  }

  return false;
}
