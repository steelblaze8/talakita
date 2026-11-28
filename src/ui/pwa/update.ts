/**
 * Service worker updates (HANDOFF §6.9). Registration happens in UpdatePrompt;
 * this keeps the registration so Settings can "Check for update".
 */
let registration: ServiceWorkerRegistration | undefined;

export function rememberRegistration(r: ServiceWorkerRegistration | undefined): void {
  registration = r;
}

export type UpdateCheck = 'found' | 'latest' | 'offline' | 'unavailable';

/** Asks the server for a newer version. A found update shows the refresh banner. */
export async function checkForUpdate(): Promise<UpdateCheck> {
  if (!registration) return 'unavailable';
  if (!navigator.onLine) return 'offline';
  try {
    await registration.update();
  } catch {
    return 'offline';
  }
  return registration.installing || registration.waiting ? 'found' : 'latest';
}

export const updateCheckText: Record<UpdateCheck, string> = {
  found: 'A new version is downloading. A banner will ask you to refresh.',
  latest: 'You have the latest version.',
  offline: 'Can’t check while offline. Try again when you have internet.',
  unavailable: 'Updates aren’t available in this browser view.',
};
