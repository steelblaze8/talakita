import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Shows a banner when a new service worker is waiting. Never reloads on its
 * own: the seller taps to refresh, so an in-progress sale is never lost.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div className="banner" role="status">
      <span>New version available.</span>
      <button type="button" onClick={() => void updateServiceWorker(true)}>
        Tap to refresh
      </button>
      <button type="button" className="secondary" onClick={() => setNeedRefresh(false)}>
        Later
      </button>
    </div>
  );
}
