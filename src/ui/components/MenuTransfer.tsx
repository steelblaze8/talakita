import { useState } from 'react';
import { exportMenu, getDb, importMenuFile } from '../../data/index.ts';
import { backupFilename } from '../../domain/index.ts';
import { errorMessage } from '../format.ts';
import { shareOrDownload, shareOutcomeText } from '../files.ts';
import { FilePickButton } from './FilePickButton.tsx';

type Status = { kind: 'ok' | 'error'; text: string } | null;

function StatusLine({ status }: { status: Status }) {
  if (!status) return null;
  return (
    <p className={status.kind === 'error' ? 'error' : 'notice'} role="status">
      {status.text}
    </p>
  );
}

/** "Import menu from main phone". Takes only products from a menu file or a full backup. */
export function ImportMenuButton({ label = 'Import menu', className, onImported }: {
  label?: string;
  className?: string;
  /** Called with the success message, for screens that unmount this button once products exist. */
  onImported?: (text: string) => void;
}) {
  const [status, setStatus] = useState<Status>(null);

  async function onFile(file: File) {
    try {
      const result = await importMenuFile(getDb(), await file.text());
      if (!result.ok) return setStatus({ kind: 'error', text: result.error });
      const p = result.plan;
      const text = `Menu imported: ${p.added} new, ${p.updated} updated.`;
      setStatus({ kind: 'ok', text });
      onImported?.(text);
    } catch (e) {
      setStatus({ kind: 'error', text: errorMessage(e) });
    }
  }

  return (
    <div className="stack">
      <FilePickButton className={className} onFile={(f) => void onFile(f)}>
        {label}
      </FilePickButton>
      <StatusLine status={status} />
    </div>
  );
}

export function ShareMenuButton({ staffName, className }: { staffName: string; className?: string }) {
  const [status, setStatus] = useState<Status>(null);

  async function share() {
    try {
      const menu = await exportMenu(getDb());
      const outcome = await shareOrDownload(backupFilename(staffName, menu.exportedAt, 'menu'), JSON.stringify(menu, null, 2));
      setStatus({ kind: 'ok', text: `Menu file: ${shareOutcomeText[outcome]}` });
    } catch (e) {
      setStatus({ kind: 'error', text: errorMessage(e) });
    }
  }

  return (
    <div className="stack">
      <button type="button" className={className} onClick={() => void share()}>
        Share menu
      </button>
      <StatusLine status={status} />
    </div>
  );
}
