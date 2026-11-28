/**
 * Install-to-home-screen support (HANDOFF §6.1 step 6) and persistent storage.
 * Android/Chrome fires `beforeinstallprompt` early, so capture starts in main.tsx.
 */
import { useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface InstallState {
  /** Android/Chrome: we can show the browser's own install dialog. */
  canPrompt: boolean;
  /** Already running from the home screen. */
  standalone: boolean;
  isIos: boolean;
  justInstalled: boolean;
}

let deferred: BeforeInstallPromptEvent | null = null;
let justInstalled = false;
let snapshot: InstallState | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  snapshot = null;
  for (const l of listeners) l();
}

export function startInstallCapture(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    justInstalled = true;
    emit();
  });
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true;
}

function detectIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function getSnapshot(): InstallState {
  snapshot ??= { canPrompt: deferred !== null, standalone: isStandalone(), isIos: detectIos(), justInstalled };
  return snapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, getSnapshot);
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = deferred;
  if (!event) return 'unavailable';
  deferred = null;
  emit();
  await event.prompt();
  return (await event.userChoice).outcome;
}

/** Asks the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
