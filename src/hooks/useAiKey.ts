import { useSyncExternalStore } from 'react';
import { getAiKeyVersion, getMaskedAiKey, hasSavedAiKey, subscribeAiKey } from '../utils/aiClient';

/**
 * Live status of the user's own Gemini key. Exposes only whether a key exists and its
 * masked form (last 4 characters) — the full key never reaches the UI.
 */
export function useAiKeyStatus(): { hasKey: boolean; masked: string } {
  useSyncExternalStore(subscribeAiKey, getAiKeyVersion, getAiKeyVersion);
  return { hasKey: hasSavedAiKey(), masked: getMaskedAiKey('gemini') };
}
