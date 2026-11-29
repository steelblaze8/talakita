/** Settings → App: install, storage protection, version, check for update (HANDOFF §6.8, §6.9). */
import { useEffect, useState } from 'react';
import { requestPersistentStorage } from '../pwa/install.ts';
import { checkForUpdate, updateCheckText } from '../pwa/update.ts';
import { AboutSection } from './AboutSection.tsx';
import { InstallHelp } from './InstallHelp.tsx';

type Persisted = 'yes' | 'no' | 'unsupported' | 'checking';

const canCheckPersistence = (): boolean => typeof navigator.storage?.persisted === 'function';

function StorageProtection() {
  const [state, setState] = useState<Persisted>(() => (canCheckPersistence() ? 'checking' : 'unsupported'));
  useEffect(() => {
    if (!canCheckPersistence()) return;
    navigator.storage.persisted().then((p) => setState(p ? 'yes' : 'no'), () => setState('unsupported'));
  }, []);

  return (
    <div className="stack" data-testid="storage-state">
      {state === 'yes' && <p className="notice">Your data is protected from automatic clean-up.</p>}
      {state === 'no' && (
        <>
          <p className="small">The browser may clear this app’s data when the phone is low on space.</p>
          <button type="button" className="secondary" onClick={() =>
            void requestPersistentStorage().then((ok) => setState(ok ? 'yes' : 'no'))}>
            Protect my data
          </button>
          <p className="muted small">If this doesn’t stick, install TalaKita to your home screen and keep regular backups.</p>
        </>
      )}
      {state === 'unsupported' && <p className="small">Keep regular backups: this browser can’t promise to keep data.</p>}
    </div>
  );
}

function Version() {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="stack">
      <p>Version <strong data-testid="app-version">{__APP_VERSION__}</strong></p>
      <button type="button" className="secondary" disabled={busy} onClick={() => {
        setBusy(true);
        void checkForUpdate().then((r) => setStatus(updateCheckText[r])).finally(() => setBusy(false));
      }}>
        Check for update
      </button>
      {status && <p className="notice" role="status">{status}</p>}
    </div>
  );
}

export function AppSections() {
  return (
    <>
      <section className="card stack" aria-label="Install">
        <h2 className="section-title">Home screen</h2>
        <InstallHelp />
      </section>
      <section className="card stack" aria-label="Storage">
        <h2 className="section-title">Storage</h2>
        <StorageProtection />
      </section>
      <section className="card stack" aria-label="App version">
        <h2 className="section-title">App</h2>
        <Version />
      </section>
      <AboutSection />
    </>
  );
}
