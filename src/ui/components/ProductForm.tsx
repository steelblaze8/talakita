import { useId, useRef, useState, type FormEvent } from 'react';
import {
  MAX_CATEGORY_NAME,
  MAX_PRODUCT_NAME,
  centavosToPlain,
  parsePesos,
  type Product,
  type ProductInput,
} from '../../domain/index.ts';
import { errorMessage } from '../format.ts';

interface Props {
  /** Edit mode when given; add mode otherwise. */
  initial?: Product;
  categories: readonly string[];
  submitLabel: string;
  onSubmit: (input: ProductInput) => Promise<unknown>;
  onCancel?: () => void;
}

/** Name, price, category. In add mode it clears after saving for fast entry. */
export function ProductForm({ initial, categories, submitLabel, onSubmit, onCancel }: Props) {
  const id = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [price, setPrice] = useState(initial ? centavosToPlain(initial.priceCentavos) : '');
  const [category, setCategory] = useState(initial?.category ?? categories[0] ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const priceCentavos = parsePesos(price);
    if (!name.trim()) return setError('Enter a product name.');
    if (priceCentavos === null) return setError('Enter a price like 120 or 35.50.');
    setBusy(true);
    try {
      await onSubmit({ name, priceCentavos, category });
      setError(null);
      if (!initial) {
        setName('');
        setPrice('');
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
        <input
          ref={nameRef}
          id={`${id}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_PRODUCT_NAME}
          autoComplete="off"
          enterKeyHint="next"
        />
      </div>
      <div className="row">
        <div className="field grow">
          <label htmlFor={`${id}-price`}>Price (₱)</label>
          <input
            id={`${id}-price`}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            autoComplete="off"
          />
        </div>
        <div className="field grow">
          <label htmlFor={`${id}-category`}>Category</label>
          <input
            id={`${id}-category`}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            list={`${id}-categories`}
            maxLength={MAX_CATEGORY_NAME}
            placeholder="e.g. Meals"
            autoComplete="off"
          />
          <datalist id={`${id}-categories`}>
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        {onCancel && (
          <button type="button" className="secondary grow" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="grow" disabled={busy}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
