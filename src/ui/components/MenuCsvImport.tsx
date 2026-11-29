/**
 * Products → Import from CSV (HANDOFF_v2 §3.5): preview with per-row errors
 * before saving; only valid rows are imported; duplicates (same name and
 * category) are skipped or get the file's price, as the seller chooses.
 */
import { useState } from 'react';
import { applyMenuCsv, getDb } from '../../data/index.ts';
import {
  SAMPLE_MENU_CSV,
  SAMPLE_MENU_CSV_FILENAME,
  centavosToDisplay,
  parseMenuCsv,
  planMenuCsv,
  type DuplicateMode,
  type MenuCsvRow,
  type Product,
} from '../../domain/index.ts';
import { shareOrDownload } from '../files.ts';
import { errorMessage } from '../format.ts';
import { FilePickButton } from './FilePickButton.tsx';

const key = (name: string, category: string) => `${name.trim().toLowerCase()}|${category.trim().toLowerCase()}`;

export function MenuCsvImport({ products }: { products: readonly Product[] }) {
  const [rows, setRows] = useState<MenuCsvRow[] | null>(null);
  const [mode, setMode] = useState<DuplicateMode>('skip');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const existingKeys = new Set(products.map((p) => key(p.name, p.category)));
  const plan = rows ? planMenuCsv(rows, products, mode) : null;
  const toImport = plan ? plan.toAdd.length + plan.toUpdate.length : 0;

  async function pick(file: File) {
    setStatus(null);
    const parsed = parseMenuCsv(await file.text());
    if (!parsed.ok) {
      setRows(null);
      return setStatus({ ok: false, text: parsed.error });
    }
    if (parsed.rows.length === 0) {
      setRows(null);
      return setStatus({ ok: false, text: 'No products found under the header line.' });
    }
    setRows(parsed.rows);
  }

  async function save() {
    if (!plan) return;
    setBusy(true);
    try {
      const r = await applyMenuCsv(getDb(), plan);
      setRows(null);
      setStatus({ ok: true, text: `Imported: ${r.added} added, ${r.updated} updated.` });
    } catch (e) {
      setStatus({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack" aria-label="Import from CSV">
      <h2 className="section-title">Import from a spreadsheet (CSV)</h2>
      <p className="muted small">
        Columns: name, category, price, and optionally active (yes/no). Products with options are added here in the
        app instead.
      </p>
      <div className="row wrap">
        <FilePickButton className="secondary grow" accept=".csv,text/csv" testId="csv-file-input"
          onFile={(f) => void pick(f)}>
          Import from CSV
        </FilePickButton>
        <button type="button" className="secondary grow"
          onClick={() => void shareOrDownload(SAMPLE_MENU_CSV_FILENAME, SAMPLE_MENU_CSV, 'text/csv')}>
          Download sample CSV
        </button>
      </div>

      {rows && plan && (
        <div className="stack csv-preview">
          <p role="status">
            {plan.toAdd.length} new, {plan.duplicates} already on the menu
            {plan.invalid > 0 ? `, ${plan.invalid} with errors (not imported)` : ''}
            {plan.repeated > 0 ? `, ${plan.repeated} repeated in the file` : ''}.
          </p>
          <div className="table-scroll">
            <table className="table" aria-label="CSV preview">
              <thead>
                <tr><th>Line</th><th>Name</th><th>Category</th><th>Price</th><th>Status</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className={r.error ? 'row-error' : ''}>
                    <td>{r.line}</td>
                    <td>{r.name || '—'}</td>
                    <td>{r.category}</td>
                    <td className="nowrap">{r.priceCentavos === null ? '—' : centavosToDisplay(r.priceCentavos)}</td>
                    <td>{r.error ?? (existingKeys.has(key(r.name, r.category)) ? 'Already on menu' : r.active ? 'New' : 'New (hidden)')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {plan.duplicates > 0 && (
            <fieldset className="stack">
              <legend>Products already on the menu</legend>
              <label className="check">
                <input type="radio" name="csv-dupes" checked={mode === 'skip'} onChange={() => setMode('skip')} />
                Skip them
              </label>
              <label className="check">
                <input type="radio" name="csv-dupes" checked={mode === 'update'} onChange={() => setMode('update')} />
                Update their price
              </label>
            </fieldset>
          )}
          <div className="row">
            <button type="button" className="secondary grow" onClick={() => setRows(null)}>Cancel</button>
            <button type="button" className="grow" disabled={busy || toImport === 0} onClick={() => void save()}>
              Import {toImport} {toImport === 1 ? 'product' : 'products'}
            </button>
          </div>
        </div>
      )}
      {status && (
        <p className={status.ok ? 'notice' : 'error'} role={status.ok ? 'status' : 'alert'}>{status.text}</p>
      )}
    </section>
  );
}
