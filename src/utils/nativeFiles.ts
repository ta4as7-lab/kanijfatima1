export interface NativeCapPlugins {
  Filesystem?: {
    writeFile?: (opts: {
      path: string;
      data: string;
      directory: string;
      encoding?: string;
      recursive?: boolean;
    }) => Promise<{ uri?: string }>;
    stat?: (opts: {
      path: string;
      directory: string;
    }) => Promise<{ uri?: string; size?: number; type?: string }>;
    getUri?: (opts: { path: string; directory: string }) => Promise<{ uri: string }>;
  };
  Share?: {
    share?: (opts: {
      title?: string;
      text?: string;
      url?: string;
      files?: string[];
      dialogTitle?: string;
    }) => Promise<unknown>;
  };
  Clipboard?: {
    write?: (opts: { string?: string }) => Promise<void>;
  };
}

interface CapacitorWindowLike {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: NativeCapPlugins;
  };
}

export function getNativePlugins(): NativeCapPlugins | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as CapacitorWindowLike).Capacitor?.Plugins;
}

export function isNativeFileEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as CapacitorWindowLike).Capacitor;
  return Boolean(cap?.isNativePlatform?.() || cap?.Plugins?.Filesystem?.writeFile);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
