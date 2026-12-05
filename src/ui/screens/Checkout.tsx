/**
 * Checkout (HANDOFF §6.3). Senior/PWD discount applies only to lines the
 * seller marks. Beneficiary details are optional and never block saving.
 */
import { useId, useState } from 'react';
import { getDb, recordSale } from '../../data/index.ts';
import {
  cartLines,
  cartTotals,
  centavosToDisplay,
  computeChange,
  entryName,
  hasMarkedLines,
  parsePesos,
  type Beneficiary,
  type BeneficiaryType,
  type CartEntry,
  type DiscountType,
  type OrderTotals,
} from '../../domain/index.ts';
import { useCurrentBusiness } from '../business/useCurrentBusiness.ts';
import { useCart } from '../cart/store.ts';
import { errorMessage } from '../format.ts';
import { ROUTES, href, navigate, slipRoute } from '../router.ts';

const TYPE_LABEL: Record<DiscountType, string> = { none: 'None', senior: 'Senior', pwd: 'PWD' };

function Line({ entry, discount, marking }: { entry: CartEntry; discount: number; marking: boolean }) {
  const { dispatch } = useCart();
  // Full "Milktea – Okinawa, 700ml" in labels so two lines of one product stay distinguishable.
  const name = entryName(entry);
  const options = entry.selectedOptions ?? [];
  const setQty = (qty: number) => dispatch({ type: 'setQty', key: entry.key, qty });

  return (
    <li className="checkout-line" aria-label={name}>
      <div className="checkout-line-main">
        <div className="grow">
          <div className="checkout-line-name">
            {entry.productName}
            {entry.discountType !== 'none' && <span className="tag">{TYPE_LABEL[entry.discountType]}</span>}
          </div>
          {options.length > 0 && (
            <div className="small line-options">{options.map((o) => o.optionName).join(', ')}</div>
          )}
          <div className="muted small">
            {centavosToDisplay(entry.unitPriceCentavos)} × {entry.qty}
            {discount > 0 && <> · <span className="discount">−{centavosToDisplay(discount)}</span></>}
          </div>
        </div>
        <span className="amount">{centavosToDisplay(entry.unitPriceCentavos * entry.qty)}</span>
      </div>
      <div className="row">
        <button type="button" className="secondary" aria-label={`Less ${name}`} onClick={() => setQty(entry.qty - 1)}>−</button>
        <span className="qty" aria-label={`Quantity of ${name}`}>{entry.qty}</span>
        <button type="button" className="secondary" aria-label={`More ${name}`} onClick={() => setQty(entry.qty + 1)}>+</button>
        <button type="button" className="secondary push-right" aria-label={`Remove ${name}`} onClick={() => setQty(0)}>✕</button>
      </div>
      {marking && (
        <div className="segmented" role="radiogroup" aria-label={`Discount for ${name}`}>
          {(['none', 'senior', 'pwd'] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={entry.discountType === t}
              onClick={() => dispatch({ type: 'mark', key: entry.key, discountType: t })}>
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

function Beneficiaries({ defaultType }: { defaultType: BeneficiaryType }) {
  const id = useId();
  const { state, dispatch } = useCart();
  const list = state.beneficiaries;
  const set = (next: Beneficiary[]) => dispatch({ type: 'setBeneficiaries', beneficiaries: next });
  const update = (i: number, patch: Partial<Beneficiary>) => set(list.map((b, j) => (i === j ? { ...b, ...patch } : b)));

  return (
    <section className="card stack" aria-label="Senior / PWD details">
      <h2 className="section-title">Senior / PWD details (optional)</h2>
      {list.map((b, i) => (
        <fieldset key={i} className="stack person">
          <legend className="small muted">Person {i + 1}</legend>
          <div className="segmented" role="radiogroup" aria-label={`Person ${i + 1} type`}>
            {(['senior', 'pwd'] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={b.type === t} onClick={() => update(i, { type: t })}>
                {TYPE_LABEL[t]}
              </button>
            ))}
          </div>
          <div className="field">
            <label htmlFor={`${id}-${i}-name`}>Name</label>
            <input id={`${id}-${i}-name`} value={b.name ?? ''} autoComplete="off"
              onChange={(e) => update(i, { name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor={`${id}-${i}-idno`}>ID number</label>
            <input id={`${id}-${i}-idno`} value={b.idNumber ?? ''} autoComplete="off"
              onChange={(e) => update(i, { idNumber: e.target.value })} />
          </div>
          <button type="button" className="secondary" onClick={() => set(list.filter((_, j) => j !== i))}>
            Remove person {i + 1}
          </button>
        </fieldset>
      ))}
      <button type="button" className="secondary" onClick={() => set([...list, { type: defaultType }])}>
        + Add name / ID
      </button>
      <p className="muted small">Kept only on this phone. ID numbers are personal data.</p>
    </section>
  );
}

function Totals({ totals }: { totals: OrderTotals }) {
  return (
    <dl className="totals" aria-label="Totals">
      {totals.discountCentavos > 0 && (
        <>
          <dt>Gross</dt>
          <dd>{centavosToDisplay(totals.grossCentavos)}</dd>
          <dt>Discount</dt>
          <dd className="discount">−{centavosToDisplay(totals.discountCentavos)}</dd>
        </>
      )}
      <dt className="due">Amount due</dt>
      <dd className="due" data-testid="amount-due">{centavosToDisplay(totals.netCentavos)}</dd>
    </dl>
  );
}

export function Checkout() {
  const cashId = useId();
  const { state, dispatch } = useCart();
  // The sale is saved with the current business (F1-06): Save waits until it is known,
  // or a fast tap saved it under the default business (caught by an E2E run, T4).
  const { business, loading: businessLoading } = useCurrentBusiness();
  const [marking, setMarking] = useState(() => hasMarkedLines(state.cart));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.cart.entries.length === 0) {
    return (
      <main className="screen">
        <header className="screen-header"><h1>Checkout</h1></header>
        <p className="muted">No items in this order yet.</p>
        <a className="button" href={href(ROUTES.order)}>Back to products</a>
      </main>
    );
  }

  const totals = cartTotals(state.cart);
  const marked = hasMarkedLines(state.cart);
  const cash = state.cashInput.trim() ? parsePesos(state.cashInput) : undefined;
  const change = cash === undefined || cash === null ? null : computeChange(cash, totals.netCentavos);
  const cashProblem = cash === null ? 'Enter cash like 200 or 500.' : change && !change.ok ? `Short by ${centavosToDisplay(change.shortByCentavos)}` : null;
  const firstMarked = state.cart.entries.find((e) => e.discountType !== 'none')?.discountType;

  async function save() {
    if (businessLoading) return;
    setSaving(true);
    setError(null);
    try {
      const { order } = await recordSale(getDb(), {
        lines: cartLines(state.cart),
        ...(business ? { businessId: business.id } : {}),
        beneficiaries: marked ? state.beneficiaries : [],
        ...(cash != null ? { cashReceivedCentavos: cash } : {}),
      });
      dispatch({ type: 'clear' });
      navigate(slipRoute(order.id), { replace: true });
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  return (
    <main className="screen checkout">
      <header className="screen-header row-between">
        <h1>Checkout</h1>
        <a href={href(ROUTES.order)} className="link">‹ Add more</a>
      </header>

      <ul className="list checkout-lines" aria-label="Order items">
        {state.cart.entries.map((e, i) => (
          <Line key={e.key} entry={e} discount={totals.lines[i]?.discountCentavos ?? 0} marking={marking} />
        ))}
      </ul>

      <button type="button" className={marking ? '' : 'secondary'} aria-pressed={marking} onClick={() => setMarking((m) => !m)}>
        Senior / PWD
      </button>
      {marking && (
        <p className="muted small">
          Mark only the senior’s or PWD’s own items. Marking a line with more than one splits off one at a time.
        </p>
      )}
      {marked && <Beneficiaries defaultType={firstMarked === 'pwd' ? 'pwd' : 'senior'} />}

      <section className="card stack">
        <Totals totals={totals} />
        <div className="field">
          <label htmlFor={cashId}>Cash received (optional)</label>
          <input id={cashId} value={state.cashInput} inputMode="decimal" placeholder="0.00" autoComplete="off"
            onChange={(e) => dispatch({ type: 'setCash', cashInput: e.target.value })}
            aria-invalid={cashProblem ? true : undefined} />
        </div>
        {cashProblem && <p className="error" role="alert">{cashProblem}</p>}
        {change?.ok && (
          <p className="change" data-testid="change">Change: <strong>{centavosToDisplay(change.changeCentavos)}</strong></p>
        )}
      </section>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="cart-bar">
        <button type="button" className="cart-bar-button save" disabled={saving || businessLoading || cashProblem !== null} onClick={() => void save()}>
          <span>Save</span>
          <strong>{centavosToDisplay(totals.netCentavos)}</strong>
        </button>
      </div>
    </main>
  );
}
