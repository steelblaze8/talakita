import { useId, useState, type FormEvent } from 'react';
import { changeOrderCustomer, getDb, markOrderPaid, useBusinesses, useOrder, type OrderWithItems } from '../../data/index.ts';
import { buildSlip, canEdit, cartFromItems, cleanCustomerLabel, type Order, type PaymentMethod, type Settings } from '../../domain/index.ts';
import { useCurrentBusiness } from '../business/useCurrentBusiness.ts';
import { useCart } from '../cart/store.ts';
import { CustomerSuggestions } from '../components/CustomerSuggestions.tsx';
import { OrderSlip } from '../components/OrderSlip.tsx';
import { PrintButton } from '../components/PrintButton.tsx';
import { PaymentSheet } from '../components/PaymentSheet.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { VoidSheet } from '../components/VoidSheet.tsx';
import { errorMessage, formatManilaTime, formatMonthDay } from '../format.ts';
import { getAutoPrint } from '../print/autoPrint.ts';
import { printOrders } from '../print/printOrders.ts';
import { ROUTES, href, navigate } from '../router.ts';

type Action = 'void' | 'pay' | 'customer' | 'replaceCart';


/**
 * specs/v4 F9-10: "Late entry · Entered Dec 10, 9:14 AM" under the slip on
 * screen. The slip itself, and the printed one, show the sale time only.
 */
function LateEntryNote({ order }: { order: Pick<Order, 'enteredAt'> }) {
  if (!order.enteredAt) return null;
  return (
    <p className="late-entry-note" data-testid="late-entry">
      <span className="tag tag-warn">Late entry</span> Entered {formatMonthDay(order.enteredAt)}, {formatManilaTime(order.enteredAt)}
    </p>
  );
}
/** Change customer on an unpaid order (specs/v4 F4-10). */
function CustomerSheet({ data, onClose }: { data: OrderWithItems; onClose: () => void }) {
  const id = useId();
  const [label, setLabel] = useState(data.order.customerLabel ?? '');
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await changeOrderCustomer(getDb(), data.order.id, label);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }
  return (
    <Sheet title="Change customer" onClose={onClose}>
      <form className="stack" onSubmit={(e) => void submit(e)}>
        <div className="field">
          <label htmlFor={id}>Customer</label>
          <input id={id} value={label} autoComplete="off" onChange={(e) => setLabel(e.target.value)} />
        </div>
        <CustomerSuggestions query={label} onPick={setLabel} />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={!cleanCustomerLabel(label)}>Save</button>
      </form>
    </Sheet>
  );
}

/** Mark paid (F4-04): the payment sheet; paid today, with cash and change if entered. */
function MarkPaidSheet({ data, onClose, onPaid }: { data: OrderWithItems; onClose: () => void; onPaid: () => void }) {
  const [cash, setCash] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  async function done(cashCentavos: number | undefined, method: PaymentMethod) {
    setSaving(true);
    try {
      await markOrderPaid(getDb(), data.order.id, cashCentavos, undefined, method);
      onClose();
      onPaid();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }
  return (
    <PaymentSheet dueCentavos={data.order.netCentavos} cashInput={cash} onCashChange={setCash} saving={saving} error={error}
      onDone={(c, m) => void done(c, m)} onClose={onClose} />
  );
}

/**
 * One order's slip. `justSaved`: opened from the confirmation after saving
 * (with "New order"). Otherwise opened from History or Unpaid. An unpaid
 * order can be paid, edited, renamed or voided here (specs/v4 F4); a paid one
 * only voided (F4-08).
 */
export function SlipScreen({ orderId, settings, justSaved, from = 'history' }: {
  orderId: string;
  settings: Settings;
  justSaved: boolean;
  /** Where Back goes: the list the order was opened from. */
  from?: 'history' | 'unpaid';
}) {
  const data = useOrder(orderId);
  const businesses = useBusinesses();
  const { state, dispatch } = useCart();
  const { switchTo } = useCurrentBusiness();
  const [action, setAction] = useState<Action | null>(null);
  /** Ask (F8-08): after Mark paid, offer the updated slip. */
  const [paidOffer, setPaidOffer] = useState(false);

  if (data === undefined) return <main className="screen" aria-busy="true" />;

  // The slip is headed by the business's full name (F3-09); removed lines aren't on it (F4-07).
  const business = data ? businesses?.find((b) => b.id === data.order.businessId) : undefined;
  const open = data !== null && canEdit(data.order);
  const close = () => setAction(null);

  /** After Mark paid (F8-08): Always prints the updated slip, Ask offers it. Never awaited (F8-09). */
  function paid(id: string) {
    const mode = getAutoPrint();
    if (mode === 'always') void printOrders([id], { tap: false });
    else if (mode === 'ask') setPaidOffer(true);
  }

  /** Edit order (F4-06): the order's lines into the cart, on its business, then the order screen. */
  async function startEdit(d: OrderWithItems) {
    await switchTo(d.order.businessId);
    dispatch({
      type: 'startEdit',
      cart: cartFromItems(d.items),
      beneficiaries: d.order.beneficiaries,
      note: d.order.note,
      editing: {
        orderId: d.order.id,
        customer: d.order.customerLabel ?? '',
        businessId: d.order.businessId,
        itemIds: d.items.map((i) => i.id),
      },
    });
    navigate(ROUTES.order);
  }

  function edit(d: OrderWithItems) {
    const busy = state.cart.entries.length > 0 && state.editing?.orderId !== d.order.id;
    if (busy) setAction('replaceCart');
    else void startEdit(d);
  }

  return (
    <main className="screen slip-screen">
      {!justSaved &&
        (from === 'unpaid' ? (
          <a href={href(ROUTES.unpaid)} className="link">‹ Back to unpaid</a>
        ) : (
          <a href={href(ROUTES.history)} className="link">‹ Back to history</a>
        ))}
      {data === null ? (
        <p className="error" role="alert">This order could not be found.</p>
      ) : (
        <>
          {justSaved && !data.order.voided && <p className="notice" role="status">Order saved.</p>}
          <OrderSlip business={business}
            slip={buildSlip(data.order, data.items.filter((i) => !i.removed), business?.fullName ?? settings.businessName, data.group)} />
          <LateEntryNote order={data.order} />
          {paidOffer && !open && !data.order.voided && (
            <div className="stack" role="region" aria-label="Print the paid slip">
              <p className="notice">Paid. Print the updated slip?</p>
              <PrintButton orderIds={[data.order.id]} label="Print updated slip" large />
            </div>
          )}
          {!paidOffer && !data.order.voided && <PrintButton orderIds={[data.order.id]} />}
          {open && (
            <div className="slip-actions">
              <button type="button" onClick={() => setAction('pay')}>Mark paid</button>
              <button type="button" className="secondary" onClick={() => edit(data)}>Edit order</button>
              <button type="button" className="secondary" onClick={() => setAction('customer')}>Change customer</button>
            </div>
          )}
          {!data.order.voided && (
            <button type="button" className="danger-outline" onClick={() => setAction('void')}>
              Void order…
            </button>
          )}
          {action === 'void' && <VoidSheet order={data.order} onClose={close} />}
          {action === 'pay' && <MarkPaidSheet data={data} onClose={close} onPaid={() => paid(data.order.id)} />}
          {action === 'customer' && <CustomerSheet data={data} onClose={close} />}
          {action === 'replaceCart' && (
            <Sheet title="Clear the cart and edit this order?" onClose={close}>
              <p>The cart has items for a new order. Editing this order replaces them.</p>
              <div className="row">
                <button type="button" className="secondary grow" onClick={close}>Keep cart</button>
                <button type="button" className="grow" onClick={() => { close(); void startEdit(data); }}>Clear &amp; edit</button>
              </div>
            </Sheet>
          )}
        </>
      )}
      {justSaved && (
        <div className="cart-bar">
          <button type="button" className="cart-bar-button center" onClick={() => navigate(ROUTES.order)} autoFocus>
            New order
          </button>
        </div>
      )}
    </main>
  );
}
