/** Settings → Businesses (specs/v4 F1-07): each business's label, full name and colour. Adding or removing businesses is out of scope. */
import { useId, useState, type FormEvent } from 'react';
import { getDb, updateBusiness, useBusinesses } from '../../data/index.ts';
import { MAX_BUSINESS_FULL_NAME, MAX_BUSINESS_LABEL, type Business } from '../../domain/index.ts';
import { errorMessage } from '../format.ts';
import { BusinessTag } from './BusinessTag.tsx';

function BusinessForm({ business }: { business: Business }) {
  const id = useId();
  const [label, setLabel] = useState(business.label);
  const [fullName, setFullName] = useState(business.fullName);
  const [color, setColor] = useState(business.color);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await updateBusiness(getDb(), business.id, { label, fullName, color });
      setStatus({ ok: true, text: 'Saved.' });
    } catch (err) {
      setStatus({ ok: false, text: errorMessage(err) });
    }
  }

  return (
    <form className="stack business-form" onSubmit={(e) => void save(e)} noValidate aria-label={`Business: ${business.label}`}>
      <BusinessTag business={{ label, color }} />
      <div className="row">
        <div className="field grow">
          <label htmlFor={`${id}-label`}>Label</label>
          <input id={`${id}-label`} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={MAX_BUSINESS_LABEL} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-color`}>Colour</label>
          <input id={`${id}-color`} type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-full`}>Full name</label>
        <input id={`${id}-full`} value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={MAX_BUSINESS_FULL_NAME} />
      </div>
      {status && <p className={status.ok ? 'notice' : 'error'} role={status.ok ? 'status' : 'alert'}>{status.text}</p>}
      <button type="submit" className="secondary">Save {business.label}</button>
    </form>
  );
}

export function BusinessesSection() {
  const businesses = useBusinesses();
  if (!businesses || businesses.length === 0) return null;
  return (
    <section className="card stack" aria-label="Businesses">
      <h2 className="section-title">Businesses</h2>
      {businesses.map((b) => <BusinessForm key={b.id} business={b} />)}
    </section>
  );
}
