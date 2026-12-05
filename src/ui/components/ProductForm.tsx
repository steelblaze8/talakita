import { useId, useRef, useState, type FormEvent } from 'react';
import {
  MAX_CATEGORY_NAME,
  MAX_PRODUCT_NAME,
  centavosToPlain,
  parsePesos,
  type Business,
  type BusinessOffer,
  type Product,
} from '../../domain/index.ts';
import { errorMessage } from '../format.ts';

/** What the form produces: the product's fields and where it is sold at what price (specs/v4 F2-08). */
export interface ProductFormValue {
  name: string;
  category: string;
  icon: string;
  offers: Record<string, BusinessOffer>;
}

interface Props {
  /** Edit mode when given; add mode otherwise. */
  initial?: Product;
  categories: readonly string[];
  businesses: readonly Business[];
  /** Ticked when adding a product (the current business, F2-09). */
  defaultBusinessId: string | undefined;
  submitLabel: string;
  onSubmit: (value: ProductFormValue) => Promise<unknown>;
  onCancel?: () => void;
}

/**
 * Name, category, icon, and per business "Sold at …?" with a price (F2-08).
 * In add mode it opens with the current business ticked (F2-09) and clears
 * after saving for fast entry (the ticks stay).
 */
export function ProductForm({ initial, categories, businesses, defaultBusinessId, submitLabel, onSubmit, onCancel }: Props) {
  const id = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? categories[0] ?? '');
  const [icon, setIcon] = useState(initial?.icon ?? '');
  const [sold, setSold] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      businesses.map((b) => [b.id, initial ? initial.perBusiness[b.id]?.available === true : b.id === (defaultBusinessId ?? businesses[0]?.id)]),
    ),
  );
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(businesses.map((b) => [b.id, initial?.perBusiness[b.id] ? centavosToPlain(initial.perBusiness[b.id]!.priceCentavos) : ''])),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Enter a product name.');
    if (!businesses.some((b) => sold[b.id])) return setError('Tick at least one business that sells it.');
    // Keep what the form doesn't show (another business it was sold at, hidden here).
    const offers: Record<string, BusinessOffer> = { ...initial?.perBusiness };
    for (const b of businesses) {
      if (sold[b.id]) {
        const priceCentavos = parsePesos(prices[b.id] ?? '');
        if (priceCentavos === null) return setError(`Enter the price at ${b.label}, like 120 or 35.50.`);
        offers[b.id] = { available: true, priceCentavos };
      } else if (offers[b.id]) {
        offers[b.id] = { ...offers[b.id]!, available: false }; // hidden there, price kept (F2-11)
      }
    }
    setBusy(true);
    try {
      await onSubmit({ name, category, icon, offers });
      setError(null);
      if (!initial) {
        setName('');
        setIcon('');
        setPrices(Object.fromEntries(businesses.map((b) => [b.id, ''])));
        nameRef.current?.focus();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack product-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor={`${id}-name`}>Product name</label>
        <input ref={nameRef} id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)}
          maxLength={MAX_PRODUCT_NAME} autoComplete="off" enterKeyHint="next" />
      </div>
      <div className="row">
        <div className="field grow">
          <label htmlFor={`${id}-category`}>Category</label>
          <input id={`${id}-category`} value={category} onChange={(e) => setCategory(e.target.value)}
            list={`${id}-categories`} maxLength={MAX_CATEGORY_NAME} placeholder="e.g. Meals" autoComplete="off" />
          <datalist id={`${id}-categories`}>
            {categories.map((c) => <option key={c} value={c} />)}
          </datalist>
        </div>
        <div className="field icon-field">
          <label htmlFor={`${id}-icon`}>Icon (optional)</label>
          <input id={`${id}-icon`} value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={8} placeholder="🧋" autoComplete="off" />
        </div>
      </div>
      <fieldset className="stack sold-at">
        <legend className="field-legend">Where it’s sold</legend>
        {businesses.map((b) => (
          <div key={b.id} className="row sold-at-row">
            <label className="check grow">
              <input type="checkbox" checked={sold[b.id] ?? false}
                onChange={(e) => setSold((s) => ({ ...s, [b.id]: e.target.checked }))} />
              Sold at {b.label}?
            </label>
            {sold[b.id] && (
              <div className="field sold-at-price">
                <label htmlFor={`${id}-price-${b.id}`}>Price at {b.label} (₱)</label>
                <input id={`${id}-price-${b.id}`} value={prices[b.id] ?? ''}
                  onChange={(e) => setPrices((p) => ({ ...p, [b.id]: e.target.value }))}
                  inputMode="decimal" placeholder="0.00" autoComplete="off" />
              </div>
            )}
          </div>
        ))}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        {onCancel && <button type="button" className="secondary grow" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="grow" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  );
}
