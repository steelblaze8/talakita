/**
 * Review (specs/v4 F3-02, replaces Checkout, HANDOFF §6.3): the business,
 * lines, Senior/PWD (unchanged rules; details optional and phone-only),
 * totals, an optional customer, and two ways to save: Paid (with the payment
 * sheet, F3-04) or Pay later (needs a customer, F3-06).
 */
import { useId, useState, type FormEvent } from 'react';
import { getDb, recordSale, useCustomerSuggestions } from '../../data/index.ts';
import {
  cartLines,
  cartTotals,
  centavosToDisplay,
  centavosToPlain,
  cleanCustomerLabel,
  computeChange,
  entryName,
  hasMarkedLines,
  parsePesos,
  saveConfirmation,
  type Beneficiary,
  type BeneficiaryType,
  type CartEntry,
  type DiscountType,
  type OrderTotals,
} from '../../domain/index.ts';
import { useCurrentBusiness } from '../business/useCurrentBusiness.ts';
import { useCart } from '../cart/store.ts';
import { BusinessTag } from '../components/BusinessTag.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { errorMessage } from '../format.ts';
import { ROUTES, href, navigate } from '../router.ts';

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

/** Quick cash amounts on the payment sheet (F3-04), in centavos. */
const CASH_CHIPS = [10_000, 20_000, 50_000, 100_000];

/** "Ate Joy", "Kuya Ben": recent customers matching what's typed (F3-03). Tapping one fills the field. */
function CustomerSuggestions({ query, onPick }: { query: string; onPick: (label: string) => void }) {
  const found = useCustomerSuggestions(query);
  const typed = cleanCustomerLabel(query).toLowerCase();
  const shown = (found ?? []).filter((label) => label.toLowerCase() !== typed);
  if (shown.length === 0) return null;
  return (
    <div className="chips" role="group" aria-label="Recent customers">
      {shown.map((label) => (
        <button key={label} type="button" className="chip" onClick={() => onPick(label)}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** Paid (F3-04): cash is optional; below the total is blocked. */
function PaymentSheet({ dueCentavos, saving, error, onDone, onClose }: {
  dueCentavos: number;
  saving: boolean;
  error: string | null;
  onDone: (cashCentavos: number | undefined) => void;
  onClose: () => void;
}) {
  const cashId = useId();
  const { state, dispatch } = useCart();
  const setCash = (cashInput: string) => dispatch({ type: 'setCash', cashInput });
  const cash = state.cashInput.trim() ? parsePesos(state.cashInput) : undefined;
  const change = cash === undefined || cash === null ? null : computeChange(cash, dueCentavos);
  const problem = cash === null ? 'Enter cash like 200 or 500.' : change && !change.ok ? `Short by ${centavosToDisplay(change.shortByCentavos)}` : null;

  return (
    <Sheet title="Payment" onClose={onClose}>
      <p className="payment-due">Amount due <strong data-testid="payment-due">{centavosToDisplay(dueCentavos)}</strong></p>
      <div className="chips" role="group" aria-label="Quick cash">
        <button type="button" className="chip" onClick={() => setCash(centavosToPlain(dueCentavos))}>Exact</button>
        {CASH_CHIPS.map((c) => (
          <button key={c} type="button" className="chip" disabled={c < dueCentavos} onClick={() => setCash(centavosToPlain(c))}>
            ₱{c / 100}
          </button>
        ))}
      </div>
      <div className="field">
        <label htmlFor={cashId}>Cash received (optional)</label>
        <input id={cashId} value={state.cashInput} inputMode="decimal" placeholder="0.00" autoComplete="off"
          onChange={(e) => setCash(e.target.value)} aria-invalid={problem ? true : undefined} />
      </div>
      {problem && <p className="error" role="alert">{problem}</p>}
      {change?.ok && <p className="change" data-testid="change">Change: <strong>{centavosToDisplay(change.changeCentavos)}</strong></p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="cart-bar-button center" disabled={saving || problem !== null}
        onClick={() => onDone(cash ?? undefined)}>
        Done
      </button>
    </Sheet>
  );
}

/** Pay later with no customer yet (F3-06): "Who will pay later?", the field focused, with suggestions. */
function CustomerPrompt({ saving, error, onSave, onClose }: {
  saving: boolean;
  error: string | null;
  onSave: (label: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [label, setLabel] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (cleanCustomerLabel(label)) onSave(label);
  };
  return (
    <Sheet title="Who will pay later?" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor={id}>Customer</label>
          <input id={id} value={label} autoComplete="off" placeholder="Ate Joy, Table 2" onChange={(e) => setLabel(e.target.value)} />
        </div>
        <CustomerSuggestions query={label} onPick={setLabel} />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={saving || !cleanCustomerLabel(label)}>Save unpaid</button>
      </form>
    </Sheet>
  );
}

export function Review() {
  const customerId = useId();
  const { state, dispatch } = useCart();
  // The sale is saved with the current business (F1-06): saving waits until it is known,
  // or a fast tap saved it under the default business (caught by an E2E run, T4).
  const { business, loading: businessLoading } = useCurrentBusiness();
  const [marking, setMarking] = useState(() => hasMarkedLines(state.cart));
  const [sheet, setSheet] = useState<'paid' | 'customer' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.cart.entries.length === 0) {
    return (
      <main className="screen">
        <header className="screen-header"><h1>Review</h1></header>
        <p className="muted">No items in this order yet.</p>
        <a className="button" href={href(ROUTES.order)}>Back to products</a>
      </main>
    );
  }

  const totals = cartTotals(state.cart);
  const marked = hasMarkedLines(state.cart);
  const firstMarked = state.cart.entries.find((e) => e.discountType !== 'none')?.discountType;
  const customer = cleanCustomerLabel(state.customerInput);

  async function save(payment: { cashCentavos?: number | undefined } | { payLater: string }) {
    if (businessLoading) return;
    setSaving(true);
    setError(null);
    try {
      const later = 'payLater' in payment;
      const label = later ? payment.payLater : customer;
      const { order } = await recordSale(getDb(), {
        lines: cartLines(state.cart),
        ...(business ? { businessId: business.id } : {}),
        beneficiaries: marked ? state.beneficiaries : [],
        ...(label ? { customerLabel: label } : {}),
        ...(later ? { payLater: true } : payment.cashCentavos !== undefined ? { cashReceivedCentavos: payment.cashCentavos } : {}),
      });
      dispatch({ type: 'saved', note: { orderId: order.id, message: saveConfirmation(order) } });
      navigate(ROUTES.order, { replace: true });
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  function payLater() {
    if (customer) void save({ payLater: customer });
    else {
      setError(null);
      setSheet('customer');
    }
  }

  return (
    <main className="screen checkout">
      <header className="screen-header row-between">
        <h1>Review <BusinessTag business={business} /></h1>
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
          <label htmlFor={customerId}>Customer (optional)</label>
          <input id={customerId} value={state.customerInput} autoComplete="off" placeholder="Ate Joy, Table 2"
            onChange={(e) => dispatch({ type: 'setCustomer', customerInput: e.target.value })} />
        </div>
        <CustomerSuggestions query={state.customerInput} onPick={(customerInput) => dispatch({ type: 'setCustomer', customerInput })} />
      </section>

      {error && sheet === null && <p className="error" role="alert">{error}</p>}

      <div className="cart-bar review-actions">
        <button type="button" className="cart-bar-button secondary center" disabled={saving || businessLoading} onClick={payLater}>
          Pay later
        </button>
        <button type="button" className="cart-bar-button save" disabled={saving || businessLoading}
          onClick={() => { setError(null); setSheet('paid'); }}>
          <span>Paid</span>
          <strong>{centavosToDisplay(totals.netCentavos)}</strong>
        </button>
      </div>

      {sheet === 'paid' && (
        <PaymentSheet dueCentavos={totals.netCentavos} saving={saving} error={error}
          onDone={(cashCentavos) => void save({ cashCentavos })} onClose={() => setSheet(null)} />
      )}
      {sheet === 'customer' && (
        <CustomerPrompt saving={saving} error={error} onSave={(label) => void save({ payLater: label })} onClose={() => setSheet(null)} />
      )}
    </main>
  );
}
