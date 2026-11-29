/**
 * Starter menus (HANDOFF_v2 §3.2): template cards and the review checklist.
 * Used by onboarding ("Choose a starter menu") and Products ("Add from template").
 */
import { useId, useState } from 'react';
import { addProducts, addProductsIfEmpty, getDb } from '../../data/index.ts';
import {
  centavosToPlain,
  parsePesos,
  productsFromTemplate,
  templateReviewRows,
  type Product,
  type StarterTemplate,
  type TemplateChoice,
} from '../../domain/index.ts';
import { STARTER_TEMPLATES } from '../../templates/index.ts';
import { errorMessage } from '../format.ts';

export function TemplateCards({ onPick, templates = STARTER_TEMPLATES }: {
  onPick: (t: StarterTemplate) => void;
  templates?: readonly StarterTemplate[];
}) {
  return (
    <ul className="stack template-cards" aria-label="Starter menus">
      {templates.map((t) => (
        <li key={t.key}>
          <button type="button" className="template-card" onClick={() => onPick(t)}>
            <strong>{t.name}</strong>
            <span className="muted small">
              {t.products.length} items{t.description ? ` · ${t.description}` : ''}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

interface RowState {
  checked: boolean;
  price: string;
}

/**
 * Checklist of a template's products by category: checkbox (default on),
 * editable price, options summary. Saves only checked items; items whose
 * price wasn't changed here get "Check price".
 */
export function TemplateReview(props: {
  template: StarterTemplate;
  existing: readonly Product[];
  submitLabel: string;
  onSaved: (count: number) => void;
  /** Omit to hide the Back button (e.g. the seed shown inline on first setup). */
  onCancel?: () => void;
  /** First-run seed: save only if this phone has no products at all (DECISIONS D41). */
  firstRunOnly?: boolean;
}) {
  const { template, existing, submitLabel, onSaved, onCancel, firstRunOnly } = props;
  const id = useId();
  const rows = templateReviewRows(template, existing);
  const [state, setState] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(rows.map((r) => [r.templateKey, { checked: !r.alreadyAdded, price: centavosToPlain(r.basePriceCentavos) }])),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: string, patch: Partial<RowState>) => setState((s) => ({ ...s, [key]: { ...s[key]!, ...patch } }));
  const selectable = rows.filter((r) => !r.alreadyAdded);
  const checkedCount = selectable.filter((r) => state[r.templateKey]?.checked).length;

  async function save() {
    const choices: Record<string, TemplateChoice> = {};
    for (const r of rows) {
      const s = state[r.templateKey]!;
      const priceCentavos = parsePesos(s.price);
      if (s.checked && !r.alreadyAdded && priceCentavos === null) return setError(`Enter a price like 89 or 89.50 for ${r.name}.`);
      choices[r.templateKey] = { checked: s.checked, priceCentavos: priceCentavos ?? r.basePriceCentavos };
    }
    setBusy(true);
    try {
      const inputs = productsFromTemplate(template, choices, existing, () => crypto.randomUUID());
      const saved = firstRunOnly ? await addProductsIfEmpty(getDb(), inputs) : await addProducts(getDb(), inputs);
      if (firstRunOnly && saved.length === 0 && inputs.length > 0) {
        setError('This phone already has products, so the starter menu was not added.');
        return setBusy(false);
      }
      onSaved(saved.length);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <section className="stack" aria-label={`Review ${template.name}`}>
      <p className="muted small">
        {template.pricesConfirmed
          ? 'These are your prices. Untick anything you don’t sell, or change a price.'
          : 'Untick what you don’t sell and fix prices. Prices are only examples: items you don’t change are marked “Check price” until you confirm them.'}
      </p>
      {template.categories.map((category) => {
        const inCategory = rows.filter((r) => r.category === category);
        return (
          <div key={category} className="stack">
            <h3 className="section-title">{category}</h3>
            <ul className="list template-review">
              {inCategory.map((r) => {
                const s = state[r.templateKey]!;
                const inputId = `${id}-${r.templateKey}`;
                return (
                  <li key={r.templateKey} className={`template-row ${r.alreadyAdded ? 'is-hidden' : ''}`}>
                    <label className="check grow">
                      <input type="checkbox" aria-label={r.name} checked={s.checked && !r.alreadyAdded} disabled={r.alreadyAdded}
                        onChange={(e) => set(r.templateKey, { checked: e.target.checked })} />
                      <span>
                        {r.name}
                        {r.alreadyAdded && <span className="tag">Already added</span>}
                        {r.optionSummary && <span className="block muted small">{r.optionSummary}</span>}
                      </span>
                    </label>
                    <div className="template-price">
                      <label htmlFor={inputId} className="visually-hidden">Price of {r.name}</label>
                      <span aria-hidden="true">₱</span>
                      <input id={inputId} value={s.price} inputMode="decimal" autoComplete="off"
                        disabled={r.alreadyAdded || !s.checked} onChange={(e) => set(r.templateKey, { price: e.target.value })} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        {onCancel && <button type="button" className="secondary grow" onClick={onCancel}>Back</button>}
        <button type="button" className="grow" disabled={busy || checkedCount === 0} onClick={() => void save()}>
          {submitLabel} ({checkedCount})
        </button>
      </div>
    </section>
  );
}
