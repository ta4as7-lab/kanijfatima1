/**
 * Access layer for the Capacitor "App" plugin (@capacitor/app), reached dynamically
 * through window.Capacitor so the web bundle does not require importing the package directly.
 * Returns undefined in browser / PWA environments where native Capacitor is not present.
 */

export interface NativeAppPlugin {
  addListener?: (
    event: string,
    cb: (info?: { canGoBack?: boolean }) => void
  ) => Promise<{ remove: () => Promise<void> | void }> | { remove: () => Promise<void> | void };
  exitApp?: () => Promise<void> | void;
  minimizeApp?: () => Promise<void> | void;
  getInfo?: () => Promise<{ name: string; id: string; build: string; version: string }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  isPluginAvailable?: (name: string) => boolean;
  Plugins?: Record<string, unknown>;
  registerPlugin?: (name: string, options?: unknown) => unknown;
}

declare global {
  interface Window {
    Capacitor?: CapacitorGlobal;
  }
}

/** Check if running inside a native Capacitor shell (Android / iOS). False in browser / PWA. */
export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

let cachedPlugin: NativeAppPlugin | undefined;
let backHandlerActiveState = false;

/**
 * Synchronous attempt to resolve the Capacitor App plugin:
 * 1. Checks window.Capacitor.isNativePlatform() -> returns undefined if false.
 * 2. Checks window.Capacitor.Plugins.App if present.
 * 3. Otherwise calls window.Capacitor.registerPlugin('App') if isPluginAvailable('App') is true.
 */
export function getNativeAppPluginSync(): NativeAppPlugin | undefined {
  if (typeof window === 'undefined') return undefined;
  const cap = window.Capacitor;
  if (!cap?.isNativePlatform?.()) return undefined;

  // If already cached and valid, reuse
  if (cachedPlugin?.addListener) return cachedPlugin;

  // 1. Check window.Capacitor.Plugins.App
  const pluginsApp = cap.Plugins?.App as NativeAppPlugin | undefined;
  if (pluginsApp && typeof pluginsApp.addListener === 'function') {
    cachedPlugin = pluginsApp;
    return cachedPlugin;
  }

  // 2. Try registering plugin dynamically through Capacitor bridge
  if (typeof cap.registerPlugin === 'function') {
    try {
      const isAvailable =
        typeof cap.isPluginAvailable === 'function' ? cap.isPluginAvailable('App') : true;
      if (isAvailable) {
        const registered = cap.registerPlugin('App') as NativeAppPlugin | undefined;
        if (registered && typeof registered.addListener === 'function') {
          cachedPlugin = registered;
          return cachedPlugin;
        }
      }
    } catch {
      // ignore registration failure
    }
  }

  return undefined;
}

/**
 * Returns the resolved native App plugin, or attempts synchronous lookup.
 */
export function getNativeAppPlugin(): NativeAppPlugin | undefined {
  return cachedPlugin || getNativeAppPluginSync();
}

/**
 * Resolves the native App plugin with retries on native platform.
 * If not available right away on a native platform, retries up to maxTries times (default 5, 300ms apart).
 */
export async function resolveNativeAppPlugin(
  maxTries = 5,
  delayMs = 300
): Promise<NativeAppPlugin | undefined> {
  if (typeof window === 'undefined') return undefined;
  const cap = window.Capacitor;
  if (!cap?.isNativePlatform?.()) return undefined;

  for (let i = 0; i < maxTries; i++) {
    const plugin = getNativeAppPluginSync();
    if (plugin) return plugin;
    if (i < maxTries - 1) {
      await new Promise((res) => setTimeout(res, delayMs));
    }
  }
  return undefined;
}

/** Tracks whether the native backButton listener is currently registered and active. */
export function isNativeBackHandlerActive(): boolean {
  return backHandlerActiveState;
}

export function setNativeBackHandlerActive(active: boolean): void {
  backHandlerActiveState = active;
}

export function setNativeAppBackHandlerActive(active: boolean): void {
  setNativeBackHandlerActive(active);
}

/** Close the Android app. Falls back to sending it to the background if exit fails. */
export function exitNativeApp(): void {
  const app = getNativeAppPlugin();
  if (!app) return;
  try {
    if (app.exitApp) {
      void Promise.resolve(app.exitApp()).catch(() => {
        try {
          void app.minimizeApp?.();
        } catch {
          // ignore
        }
      });
      return;
    }
    void app.minimizeApp?.();
  } catch {
    // ignore
  }
}
