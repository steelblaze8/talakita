import { useState } from 'react';
import { promptInstall, useInstallState } from '../pwa/install.ts';

/**
 * Install to home screen (HANDOFF §6.1 step 6). Android/Chrome: the browser's
 * own dialog. iPhone: Safari's Share → Add to Home Screen steps. Others: menu hint.
 */
export function InstallHelp() {
  const install = useInstallState();
  const [outcome, setOutcome] = useState<string | null>(null);

  if (install.standalone || install.justInstalled) {
    return <p className="notice" data-testid="install-state">TalaKita is on your home screen.</p>;
  }
  return (
    <div className="stack" data-testid="install-state">
      <p>
        Add TalaKita to your home screen. It opens like an app, works without internet, and helps keep your sales
        records from being cleared by the browser.
      </p>
      {install.isIos && (
        <p className="small">
          <strong>Important on iPhone:</strong> Safari may delete data of websites you haven’t opened for a while.
          Installed apps are kept.
        </p>
      )}
      {install.canPrompt ? (
        <button type="button" onClick={() =>
          void promptInstall().then((r) => setOutcome(r === 'accepted' ? 'Installed.' : 'You can install it later.'))}>
          Install TalaKita
        </button>
      ) : install.isIos ? (
        <ol className="steps-list">
          <li>Tap the <strong>Share</strong> button in Safari.</li>
          <li>Choose <strong>Add to Home Screen</strong>.</li>
          <li>Tap <strong>Add</strong>.</li>
        </ol>
      ) : (
        <p className="muted">
          Open your browser menu (⋮) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
        </p>
      )}
      {outcome && <p className="notice">{outcome}</p>}
    </div>
  );
}
