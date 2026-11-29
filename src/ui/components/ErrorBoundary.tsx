import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { backUpNow, backupOutcomeText } from '../backupActions.ts';
import { classifyCrash, type CrashInfo } from '../crash.ts';

type State = { crash: CrashInfo | null };

/**
 * Catches render errors anywhere below it, including IndexedDB failures
 * (useLiveQuery rethrows them during render), and shows a recovery screen
 * instead of a blank page.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { crash: null };

  static getDerivedStateFromError(error: unknown): State {
    return { crash: classifyCrash(error) };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('TalaKita crashed', error, info.componentStack);
  }

  override render(): ReactNode {
    return this.state.crash ? <CrashScreen crash={this.state.crash} /> : this.props.children;
  }
}

function CrashScreen({ crash }: { crash: CrashInfo }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <main className="screen" role="alert">
      <h1>Something went wrong</h1>
      {crash.kind === 'storage' ? (
        <div className="stack">
          <p>TalaKita can’t open its storage on this phone, so your sales list can’t be shown.</p>
          <p>
            This can happen in private browsing, when site data is blocked for this app, or when the phone is
            almost full. This screen doesn’t delete anything. Free up space or leave private browsing, then reload.
          </p>
        </div>
      ) : (
        <div className="stack">
          <p>This screen hit an error. Your saved sales are still on this phone.</p>
          <p>Try reloading. If it keeps happening, back up now and send the backup with the details below.</p>
        </div>
      )}
      <div className="stack">
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
        {crash.kind === 'screen' && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              backUpNow()
                .then((o) => setStatus(backupOutcomeText[o]))
                .catch((e: unknown) => setStatus(`Backup failed: ${classifyCrash(e).detail}`))
                .finally(() => setBusy(false));
            }}
          >
            Back up now
          </button>
        )}
        {status && (
          <p className="notice" role="status">
            {status}
          </p>
        )}
      </div>
      <details>
        <summary>Details</summary>
        <p>{crash.detail}</p>
      </details>
    </main>
  );
}
