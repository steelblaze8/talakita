/** Settings → Your data: backup, restore/merge, CSV export (HANDOFF §6.8, §7). */
import { useId, useState } from 'react';
import { exportCsv, getDb, importFile, useBusinesses, useLastBackupAt, useProducts } from '../../data/index.ts';
import {
  manilaDateKey,
  quarterDayRange,
  quarterLabel,
  quarterSlug,
  recentQuarters,
  type CsvKind,
  type DayRange,
} from '../../domain/index.ts';
import { backUpNow, backupOutcomeText } from '../backupActions.ts';
import { shareOrDownload, shareOutcomeText } from '../files.ts';
import { errorMessage, formatManilaDate } from '../format.ts';
import { FilePickButton } from './FilePickButton.tsx';

type Status = { ok: boolean; text: string } | null;

function StatusLine({ status }: { status: Status }) {
  if (!status) return null;
  return <p className={status.ok ? 'notice' : 'error'} role={status.ok ? 'status' : 'alert'}>{status.text}</p>;
}

function Backup() {
  const last = useLastBackupAt();
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="stack">
      <p data-testid="last-backup">
        Last backup: <strong>{last ? `${formatManilaDate(last)}` : last === null ? 'never' : '…'}</strong>
      </p>
      <button type="button" disabled={busy} onClick={() => {
        setBusy(true);
        backUpNow()
          .then((o) => setStatus({ ok: o !== 'cancelled', text: backupOutcomeText[o] }))
          .catch((e) => setStatus({ ok: false, text: errorMessage(e) }))
          .finally(() => setBusy(false));
      }}>
        Back up now
      </button>
      <StatusLine status={status} />
    </div>
  );
}

function Restore() {
  const [status, setStatus] = useState<Status>(null);
  return (
    <div className="stack">
      <p className="small">
        Pick a TalaKita backup from this phone or from the other phone. Sales are combined, nothing is duplicated, and
        newer voids are applied. Your settings here stay as they are.
      </p>
      <FilePickButton className="secondary" onFile={(file) => {
        setStatus(null);
        file.text()
          .then((text) => importFile(getDb(), text))
          .then((r) => setStatus(r.ok ? { ok: true, text: `Imported: ${r.summary}.` } : { ok: false, text: r.error }))
          .catch((e) => setStatus({ ok: false, text: errorMessage(e) }));
      }}>
        Restore / merge from a backup file
      </FilePickButton>
      <StatusLine status={status} />
    </div>
  );
}

const CUSTOM = 'custom';

function CsvExport() {
  const id = useId();
  const businesses = useBusinesses();
  const products = useProducts(true);
  const [businessId, setBusinessId] = useState('');
  // Businesses with a menu (specs/v4 F5-07): no choice to make on a one-business phone.
  const active = (businesses ?? []).filter((b) => (products ?? []).some((p) => p.perBusiness?.[b.id]?.available));
  const today = manilaDateKey(new Date());
  const quarters = recentQuarters(new Date(), 8);
  const [choice, setChoice] = useState('0');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [status, setStatus] = useState<Status>(null);

  const quarter = choice === CUSTOM ? null : (quarters[Number(choice)] ?? null);
  const range: DayRange = quarter ? quarterDayRange(quarter) : from <= to ? { fromKey: from, toKey: to } : { fromKey: to, toKey: from };
  const label = quarter ? quarterSlug(quarter) : undefined;

  async function run(kind: CsvKind) {
    try {
      const file = await exportCsv(getDb(), kind, range, label, businessId || undefined);
      const outcome = await shareOrDownload(file.filename, file.content, 'text/csv');
      setStatus({ ok: outcome !== 'cancelled', text: `${file.filename} (${file.rows} rows): ${shareOutcomeText[outcome]}` });
    } catch (e) {
      setStatus({ ok: false, text: errorMessage(e) });
    }
  }

  return (
    <div className="stack">
      <div className="field">
        <label htmlFor={`${id}-period`}>Period</label>
        <select id={`${id}-period`} value={choice} onChange={(e) => setChoice(e.target.value)}>
          {quarters.map((q, i) => <option key={i} value={String(i)}>{quarterLabel(q)}</option>)}
          <option value={CUSTOM}>Custom dates…</option>
        </select>
      </div>
      {active.length > 1 && (
        <div className="field">
          <label htmlFor={`${id}-business`}>Business</label>
          <select id={`${id}-business`} value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
            <option value="">All businesses</option>
            {active.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </div>
      )}
      {choice === CUSTOM && (
        <div className="row">
          <div className="field grow">
            <label htmlFor={`${id}-from`}>From</label>
            <input id={`${id}-from`} type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value || today)} />
          </div>
          <div className="field grow">
            <label htmlFor={`${id}-to`}>To</label>
            <input id={`${id}-to`} type="date" value={to} max={today} onChange={(e) => setTo(e.target.value || today)} />
          </div>
        </div>
      )}
      <div className="row wrap">
        <button type="button" className="secondary grow" onClick={() => void run('sales')}>Sales CSV</button>
        <button type="button" className="secondary grow" onClick={() => void run('orders')}>Orders CSV</button>
      </div>
      <button type="button" className="secondary" onClick={() => void run('day-closes')}>Day closes CSV</button>
      <button type="button" className="secondary" onClick={() => void run('unpaid')}>Unpaid CSV (who owes now)</button>
      <button type="button" className="secondary" onClick={() => void run('senior-pwd-log')}>Senior/PWD log CSV</button>
      <p className="muted small">The Senior/PWD log has names and ID numbers. Only share it with your bookkeeper.</p>
      <StatusLine status={status} />
    </div>
  );
}

export function DataSections() {
  return (
    <>
      <section className="card stack" aria-label="Backup">
        <h2 className="section-title">Backup</h2>
        <Backup />
      </section>
      <section className="card stack" aria-label="Restore or merge">
        <h2 className="section-title">Restore or merge</h2>
        <Restore />
      </section>
      <section className="card stack" aria-label="Export CSV">
        <h2 className="section-title">Export for Excel / Google Sheets</h2>
        <CsvExport />
      </section>
      <section className="card stack" aria-label="Privacy">
        <h2 className="section-title">Privacy</h2>
        <p className="small">
          Your data stays on this phone. Nothing is sent anywhere unless you share a file. Senior/PWD ID numbers are
          personal data: keep backups and exports private.
        </p>
      </section>
    </>
  );
}
