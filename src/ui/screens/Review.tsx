/**
 * Review (specs/v4 F3-02, replaces Checkout, HANDOFF §6.3): the business,
 * lines, Senior/PWD (unchanged rules; details optional and phone-only),
 * totals, an optional customer, and two ways to save: Paid (with the payment
 * sheet, F3-04) or Pay later (needs a customer, F3-06). In edit mode (F4-06)
 * it saves the changes to an unpaid order instead. A sale can be recorded for
 * an earlier time (late entry, specs/v4 F9), with a warning when this phone
 * already closed that day.
 */
import { useId, useState, type FormEvent } from 'react';
import { getDb, recordSale, saveOrderEdit, useDayCloses, useOrder, useSettings } from '../../data/index.ts';
import { getAutoPrint } from '../print/autoPrint.ts';
import { printOrders } from '../print/printOrders.ts';
import {
  cartLines,
  cartTotals,
  centavosToDisplay,
  checkSaleTime,
  cleanCustomerLabel,
  currentClose,
  editLines,
  entryName,
  MAX_NOTE,
  hasMarkedLines,
  isCashless,
  manilaDateKey,
  saveConfirmation,
  type Beneficiary,
  type BeneficiaryType,
  type CartEntry,
  type DiscountType,
  type OrderTotals,
  type PaymentMethod,
} from '../../domain/index.ts';
import { useCurrentBusiness } from '../business/useCurrentBusiness.ts';
import { useCart, type EditTarget } from '../cart/store.ts';
import { BusinessTag } from '../components/BusinessTag.tsx';
import { CustomerSuggestions } from '../components/CustomerSuggestions.tsx';
import { NoteSheet } from '../components/NoteSheet.tsx';
import { PaymentSheet } from '../components/PaymentSheet.tsx';
import { SaleTimeBanner, SaleTimeRow } from '../components/SaleTime.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { VoidSheet } from '../components/VoidSheet.tsx';
import { dayKeyNoon, errorMessage, formatMonthDay } from '../format.ts';
import { ROUTES, href, navigate, unpaidOrderRoute } from '../router.ts';

const TYPE_LABEL: Record<DiscountType, string> = { none: 'None', senior: 'Senior', pwd: 'PWD' };

function Line({ entry, discount, marking }: { entry: CartEntry; discount: number; marking: boolean }) {
  const { dispatch } = useCart();
  const [noting, setNoting] = useState(false);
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
          {/* One at its own price says nothing the amount doesn't (F14-08). */}
          {(entry.qty > 1 || discount > 0) && <div className="muted small">
            {centavosToDisplay(entry.unitPriceCentavos)} × {entry.qty}
            {discount > 0 && <> · <span className="discount">−{centavosToDisplay(discount)}</span></>}
          </div>}
        </div>
        <span className="amount">{centavosToDisplay(entry.unitPriceCentavos * entry.qty)}</span>
      </div>
      <div className="row line-actions">
        <button type="button" className="line-note" aria-label={`${entry.note ? 'Change' : 'Add'} note for ${name}`} onClick={() => setNoting(true)}>
          {entry.note ? `“${entry.note}”` : '+ Add note'}
        </button>
        <button type="button" className="secondary" aria-label={`Less ${name}`} onClick={() => setQty(entry.qty - 1)}>−</button>
        <span className="qty" aria-label={`Quantity of ${name}`}>{entry.qty}</span>
        <button type="button" className="secondary" aria-label={`More ${name}`} onClick={() => setQty(entry.qty + 1)}>+</button>
        <button type="button" className="line-remove" aria-label={`Remove ${name}`} onClick={() => setQty(0)}>✕</button>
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
      {noting && (
        <NoteSheet name={name} initial={entry.note ?? ''} onClose={() => setNoting(false)}
          onSave={(note) => dispatch({ type: 'setLineNote', key: entry.key, note })} />
      )}
    </li>
  );
}

/** "Deliver at 3" (specs/v4 F11-03): folded away until it's wanted. */
function OrderNote() {
  const id = useId();
  const { state, dispatch } = useCart();
  const [open, setOpen] = useState(state.noteInput !== '');
  if (!open) return <button type="button" className="link-button" onClick={() => setOpen(true)}>+ Add order note</button>;
  return (
    <div className="field">
      <label htmlFor={id}>Order note</label>
      <input id={id} value={state.noteInput} maxLength={MAX_NOTE} autoComplete="off" placeholder="Deliver at 3"
        onChange={(e) => dispatch({ type: 'setNote', noteInput: e.target.value })} />
    </div>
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

/** Edit mode with every line removed (F4-07): an unpaid order can't be emptied, so offer to void it. */
function NothingLeft({ editing }: { editing: EditTarget }) {
  const { dispatch } = useCart();
  const data = useOrder(editing.orderId);
  const [voiding, setVoiding] = useState(false);
  return (
    <main className="screen">
      <header className="screen-header"><h1>Edit order</h1></header>
      <p>Nothing left on this order. An unpaid order can’t be emptied: void it instead, or add items.</p>
      <a className="button secondary" href={href(ROUTES.order)}>‹ Add items</a>
      <button type="button" className="danger-outline" disabled={!data} onClick={() => setVoiding(true)}>Void order…</button>
      {voiding && data && (
        <VoidSheet order={data.order} onClose={() => setVoiding(false)} onVoided={() => {
          dispatch({ type: 'clear' });
          navigate(unpaidOrderRoute(editing.orderId), { replace: true });
        }} />
      )}
    </main>
  );
}

export function Review() {
  const customerId = useId();
  const { state, dispatch } = useCart();
  // The sale is saved with the current business (F1-06): saving waits until it is known,
  // or a fast tap saved it under the default business (caught by an E2E run, T4).
  const { business, loading: businessLoading } = useCurrentBusiness();
  const [marking, setMarking] = useState(() => hasMarkedLines(state.cart));
  const [sheet, setSheet] = useState<'paid' | 'customer' | 'closed' | null>(null);
  /** Cash from the payment sheet, held while the closed-day warning asks (F9-08). */
  const [pendingCash, setPendingCash] = useState<number | undefined>(undefined);
  const settings = useSettings();
  const closes = useDayCloses();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editing = state.editing;

  if (state.cart.entries.length === 0) {
    if (editing) return <NothingLeft editing={editing} />;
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
  // Late entry (F9-02): a sale time that went stale (past the 14 days) blocks saving until changed.
  const saleCheck = state.saleTime ? checkSaleTime(state.saleTime, new Date()) : null;
  const saleTimeError = saleCheck && !saleCheck.ok ? saleCheck.message : null;
  // F9-08: this phone already closed the sale's business and day. Only a late entry warns, and only
  // a paid one: pay later brings no cash, so it doesn't change the close.
  const saleDate = state.saleTime ? manilaDateKey(state.saleTime) : null;
  const closedDay = saleDate && settings && closes && business ? currentClose(closes, settings.deviceId, saleDate, business.id) : undefined;
  const saleDay = saleDate ? formatMonthDay(dayKeyNoon(saleDate)) : '';

  async function save(payment: { cashCentavos?: number | undefined; method?: PaymentMethod } | { payLater: string }) {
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
        ...(!later && payment.method ? { paymentMethod: payment.method } : {}),
        ...(state.noteInput ? { note: state.noteInput } : {}),
        ...(state.saleTime ? { saleTime: state.saleTime } : {}),
      });
      // F9-09: saved into a closed day: the confirmation offers to close it again.
      const closeAgain = closedDay && saleDate && order.paymentStatus === 'paid' && !isCashless(order) ? { businessId: closedDay.businessId, date: saleDate } : undefined;
      dispatch({ type: 'saved', note: { orderId: order.id, message: saveConfirmation(order), ...(closeAgain ? { closeAgain } : {}) } });
      navigate(ROUTES.order, { replace: true });
      // specs/v4 F8-05 "Always": print after saving, never waiting for the printer (F8-09).
      if (getAutoPrint() === 'always') void printOrders([order.id], { tap: false });
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  async function saveChanges(target: EditTarget) {
    setSaving(true);
    setError(null);
    try {
      await saveOrderEdit(getDb(), target.orderId, editLines(state.cart, target.itemIds.map((id) => ({ id }))), marked ? state.beneficiaries : [], undefined, state.noteInput);
      dispatch({ type: 'clear' });
      navigate(unpaidOrderRoute(target.orderId), { replace: true });
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  /** Paid → Done: when the day is already closed, warn first (F9-08); GCash and Maya don't change its cash (F10-06). */
  function paid(cashCentavos: number | undefined, method: PaymentMethod) {
    if (closedDay && method === 'cash') {
      setPendingCash(cashCentavos);
      setSheet('closed');
    } else void save({ cashCentavos, method });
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
        <h1>{editing ? 'Edit order' : 'Review'} <BusinessTag business={business} /></h1>
        <a href={href(ROUTES.order)} className="link">‹ Add more</a>
      </header>
      {editing && <p className="muted">{editing.customer}’s order · unpaid</p>}
      {!editing && <SaleTimeBanner />}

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
        {!editing && (
          <>
            <SaleTimeRow />
            {saleTimeError && <p className="error" role="alert">{saleTimeError}</p>}
            <div className="field">
              <label htmlFor={customerId}>Customer (optional)</label>
              <input id={customerId} value={state.customerInput} autoComplete="off" placeholder="Ate Joy, Table 2"
                onChange={(e) => dispatch({ type: 'setCustomer', customerInput: e.target.value })} />
            </div>
            <CustomerSuggestions query={state.customerInput} onPick={(customerInput) => dispatch({ type: 'setCustomer', customerInput })} />
          </>
        )}
        <OrderNote />
      </section>

      {error && sheet === null && <p className="error" role="alert">{error}</p>}

      {editing ? (
        <div className="cart-bar">
          <button type="button" className="cart-bar-button save" disabled={saving} onClick={() => void saveChanges(editing)}>
            <span>Save changes</span>
            <strong>{centavosToDisplay(totals.netCentavos)}</strong>
          </button>
        </div>
      ) : (
        <div className="cart-bar review-actions">
          <button type="button" className="cart-bar-button secondary center" disabled={saving || businessLoading || !!saleTimeError} onClick={payLater}>
            Pay later
          </button>
          <button type="button" className="cart-bar-button save" disabled={saving || businessLoading || !!saleTimeError}
            onClick={() => { setError(null); setSheet('paid'); }}>
            <span>Paid</span>
            <strong>{centavosToDisplay(totals.netCentavos)}</strong>
          </button>
        </div>
      )}

      {sheet === 'paid' && (
        <PaymentSheet dueCentavos={totals.netCentavos} cashInput={state.cashInput}
          onCashChange={(cashInput) => dispatch({ type: 'setCash', cashInput })} saving={saving} error={error}
          onDone={paid} onClose={() => setSheet(null)} />
      )}
      {sheet === 'closed' && (
        <Sheet title={`${saleDay} is already closed for ${business?.label ?? 'this business'}.`} onClose={() => setSheet(null)}>
          <p>This sale will change its expected cash.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row">
            <button type="button" className="secondary grow" onClick={() => setSheet(null)}>Cancel</button>
            <button type="button" className="grow" disabled={saving} onClick={() => void save({ cashCentavos: pendingCash })}>Save anyway</button>
          </div>
        </Sheet>
      )}
      {sheet === 'customer' && (
        <CustomerPrompt saving={saving} error={error} onSave={(label) => void save({ payLater: label })} onClose={() => setSheet(null)} />
      )}
    </main>
  );
}
