import { useEffect, useRef } from 'react';

interface DialogBackEntry {
  id: number;
  onClose: () => void;
  canClose: () => boolean;
}

const dialogStack: DialogBackEntry[] = [];
let nextDialogId = 1;
let lastDialogClosedAt = 0;

/**
 * Mark that a modal/dialog just closed so underlying list rows ignore bounce taps
 * for a short cooldown window (300ms).
 */
export function markDialogClosed(): void {
  lastDialogClosedAt = Date.now();
}

export function isInDialogCloseCooldown(windowMs = 300): boolean {
  return Date.now() - lastDialogClosedAt < windowMs;
}

export function hasDialogOnBackStack(): boolean {
  return dialogStack.length > 0;
}

/**
 * Try closing the top-most registered dialog (on Android hardware back / browser back).
 * Returns true if a dialog consumed the back event (either closed or blocked by submitting).
 */
export function tryPopDialogBackHandler(): boolean {
  if (dialogStack.length === 0) return false;
  const top = dialogStack[dialogStack.length - 1];
  if (top.canClose()) {
    markDialogClosed();
    top.onClose();
  }
  return true;
}

/**
 * Register a modal/bottom-sheet with the global Android back stack and close cooldown.
 * Ensures only a single back press dismisses the top dialog cleanly without saving.
 */
export function useDialogBackAndCooldown(
  isOpen: boolean,
  onClose: () => void,
  canClose: boolean = true
): void {
  const onCloseRef = useRef(onClose);
  const canCloseRef = useRef(canClose);
  const wasOpenRef = useRef(false);

  onCloseRef.current = onClose;
  canCloseRef.current = canClose;

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        markDialogClosed();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevLen = dialogStack.length;
    const entry: DialogBackEntry = {
      id: nextDialogId++,
      onClose: () => onCloseRef.current(),
      canClose: () => canCloseRef.current,
    };
    dialogStack.push(entry);

    if (prevLen === 0 && typeof window !== 'undefined') {
      try {
        window.history.pushState({ hisabDialog: true }, '');
      } catch {
        // ignore history restrictions
      }
    }

    return () => {
      const idx = dialogStack.findIndex((item) => item.id === entry.id);
      if (idx >= 0) {
        dialogStack.splice(idx, 1);
      }
      markDialogClosed();
    };
  }, [isOpen]);
}
