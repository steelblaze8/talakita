import { useRegisterSW } from 'virtual:pwa-register/react';
import { rememberRegistration } from './pwa/update.ts';

/**
 * Shows a banner when a new service worker is waiting (HANDOFF §6.9). Never
 * reloads on its own: the seller taps to refresh, and the cart is kept in
 * session storage, so an in-progress sale survives the refresh.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ onRegisteredSW: (_url, r) => rememberRegistration(r) });

  if (!needRefresh) return null;

  return (
    <div className="banner" role="alert" aria-label="Update available">
      <span>New version available</span>
      <button type="button" onClick={() => void updateServiceWorker(true)}>
        Tap to refresh
      </button>
      <button type="button" className="secondary" onClick={() => setNeedRefresh(false)}>
        Later
      </button>
    </div>
  );
}
