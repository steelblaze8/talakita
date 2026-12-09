/** Settings (HANDOFF §6.8). Business details and tax; data and app sections are added below. */
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { getDb, updateSettings } from '../../data/index.ts';
import { MAX_BUSINESS_NAME, MAX_STAFF_NAME, type Settings as SettingsRecord, type TaxBase, type TaxRegime } from '../../domain/index.ts';
import { errorMessage } from '../format.ts';

export function Radio<T extends string>(props: { name: string; value: T; current: T; label: string; detail?: string; onPick: (v: T) => void }) {
  const id = useId();
  return (
    <label className="choice" htmlFor={id}>
      <input id={id} type="radio" name={props.name} checked={props.current === props.value} onChange={() => props.onPick(props.value)} />
      <span>
        <strong>{props.label}</strong>
        {props.detail && <span className="muted small block">{props.detail}</span>}
      </span>
    </label>
  );
}

function BusinessForm({ settings }: { settings: SettingsRecord }) {
  const id = useId();
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [staffName, setStaffName] = useState(settings.staffName);
  const [taxRegime, setTaxRegime] = useState<TaxRegime>(settings.taxRegime);
  const [taxBase, setTaxBase] = useState<TaxBase>(settings.taxBase);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await updateSettings(getDb(), { businessName, staffName, taxRegime, taxBase });
      setStatus({ ok: true, text: 'Settings saved.' });
    } catch (err) {
      setStatus({ ok: false, text: errorMessage(err) });
    }
  }

  return (
    <form className="stack" onSubmit={(e) => void save(e)} noValidate aria-label="Business and tax">
      <div className="field">
        <label htmlFor={`${id}-b`}>Business name</label>
        <input id={`${id}-b`} value={businessName} maxLength={MAX_BUSINESS_NAME} onChange={(e) => setBusinessName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-s`}>Staff / phone name</label>
        <input id={`${id}-s`} value={staffName} maxLength={MAX_STAFF_NAME} onChange={(e) => setStaffName(e.target.value)} />
        <p className="muted small">New orders use this name. Past orders keep the name they were saved with.</p>
      </div>
      <fieldset className="stack">
        <legend className="field-legend">Tax type</legend>
        <Radio name="regime" value="percentage3" current={taxRegime} onPick={setTaxRegime} label="3% percentage tax" detail="Quarterly BIR Form 2551Q" />
        <Radio name="regime" value="eight" current={taxRegime} onPick={setTaxRegime} label="8% option" detail="8% of sales above ₱250,000 a year" />
        <Radio name="regime" value="unset" current={taxRegime} onPick={setTaxRegime} label="Not sure yet" detail="Hides the estimate" />
      </fieldset>
      <fieldset className="stack">
        <legend className="field-legend">Sales used for the estimate</legend>
        <Radio name="base" value="gross" current={taxBase} onPick={setTaxBase} label="Gross (before discounts)" detail="Default. The safer, higher estimate." />
        <Radio name="base" value="net" current={taxBase} onPick={setTaxBase} label="Net (after Senior/PWD discounts)" />
        <p className="muted small">Ask your bookkeeper which one applies to you.</p>
      </fieldset>
      {status && <p className={status.ok ? 'notice' : 'error'} role={status.ok ? 'status' : 'alert'}>{status.text}</p>}
      <button type="submit">Save settings</button>
    </form>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card stack" aria-label={title}>
      <h2 className="section-title">{title}</h2>
      {children}
    </section>
  );
}

export function SettingsScreen({ settings, extra }: { settings: SettingsRecord; extra?: ReactNode }) {
  return (
    <main className="screen">
      <header className="screen-header">
        <h1>Settings</h1>
      </header>
      <Section title="Business and tax">
        <BusinessForm key={settings.deviceId} settings={settings} />
      </Section>
      {extra}
    </main>
  );
}
