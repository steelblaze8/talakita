/**
 * Unpaid (specs/v4 F4): who owes, grouped by customer, oldest first, with a
 * business filter, Pay all per business, and Copy summary on a long-press.
 */
import { useId, useRef, useState, type CSSProperties } from 'react';
import { getDb, payOrders, useBusinesses, useUnpaidOrders } from '../../data/index.ts';
import {
  readableColor,
  centavosToDisplay,
  groupUnpaid,
  itemsSummary,
  manilaDateKey,
  manilaDateTime,
  sumCentavos,
  unpaidSummary,
  type Business,
  type OrderItem,
  type PaymentMethod,
  type UnpaidGroup,
} from '../../domain/index.ts';
import { BusinessTag } from '../components/BusinessTag.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { PaymentSheet, type PaymentPart } from '../components/PaymentSheet.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { usePress } from '../components/usePress.ts';
import { errorMessage } from '../format.ts';
import { PrintButton } from '../components/PrintButton.tsx';
import { getAutoPrint } from '../print/autoPrint.ts';
import { printOrders } from '../print/printOrders.ts';
import { href, unpaidOrderRoute } from '../router.ts';

const SHORT_DATE = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });

/** "09:12" today, else "Dec 4 · 09:12" (Manila). */
function when(createdAt: string, today: string): string {
  const time = manilaDateTime(createdAt).slice(11);
  return manilaDateKey(createdAt) === today ? time : `${SHORT_DATE.format(new Date(createdAt))} · ${time}`;
}

/** Pay all (F4-05, F4-12): the group's orders, one payment per business; one cash amount for all. */
function PayAllSheet({ group, businesses, onClose, onPaid }: {
  group: UnpaidGroup;
  businesses: Map<string, Business>;
  onClose: () => void;
  onPaid: (orderIds: string[]) => void;
}) {
  const [cash, setCash] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const parts: PaymentPart[] = group.businessIds.map((id) => ({
    business: businesses.get(id) ?? { id, label: id, color: '#666666' },
    totalCentavos: sumCentavos(group.orders.filter((o) => o.businessId === id).map((o) => o.netCentavos)),
  }));
  const labels = Object.fromEntries(parts.map((p) => [p.business.id, p.business.label]));
  async function done(cashCentavos: number | undefined, method: PaymentMethod) {
    setSaving(true);
    try {
      const ids = group.orders.map((o) => o.id);
      await payOrders(getDb(), ids, cashCentavos, undefined, labels, method);
      onClose();
      onPaid(ids);
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }
  return (
    <PaymentSheet dueCentavos={group.totalCentavos} parts={parts} cashInput={cash} onCashChange={setCash} saving={saving} error={error}
      onDone={(c, m) => void done(c, m)} onClose={onClose} />
  );
}

/** Copy summary (F4-11): the text to paste into Messenger, copied with one tap where the phone allows. */
function SummarySheet({ group, text, onClose }: { group: UnpaidGroup; text: string; onClose: () => void }) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState<string | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setNote('Summary copied.');
    } catch {
      area.current?.select();
      setNote('Select the text and copy it.');
    }
  }
  return (
    <Sheet title={`Summary for ${group.customer}`} onClose={onClose}>
      <button type="button" onClick={() => void copy()}>Copy summary</button>
      {note && <p className="notice" role="status">{note}</p>}
      <div className="field">
        <label htmlFor={id}>Summary</label>
        <textarea id={id} ref={area} className="summary-text" readOnly value={text} rows={Math.min(12, text.split('\n').length)} />
      </div>
    </Sheet>
  );
}

function GroupCard({ group, businesses, items, today, onPayAll, onSummary }: {
  group: UnpaidGroup;
  businesses: Map<string, Business>;
  items: Map<string, OrderItem[]>;
  today: string;
  onPayAll: () => void;
  onSummary: () => void;
}) {
  // Long-press offers Copy summary (F4-11); a tap does the same, so it's reachable without one.
  const press = usePress(onSummary, onSummary);
  const count = group.orders.length;
  return (
    <section className="card stack unpaid-group" aria-label={`Customer ${group.customer}`}>
      <div className="row-between">
        <button type="button" className="unpaid-customer" data-testid="group-customer" {...press}>{group.customer}</button>
        <strong className="amount" data-testid="group-total">{centavosToDisplay(group.totalCentavos)}</strong>
      </div>
      <p className="muted small" data-testid="group-meta">{count} {count === 1 ? 'order' : 'orders'} · {group.age}</p>
      <ul className="list">
        {group.orders.map((o) => (
          <li key={o.id} className="list-row history-row">
            <a className="row-button" href={href(unpaidOrderRoute(o.id))}>
              <span className="grow">
                <span className="history-line">
                  <BusinessTag business={businesses.get(o.businessId)} /> <strong>{when(o.createdAt, today)}</strong>
                </span>
                <span className="block small history-items">{itemsSummary((items.get(o.id) ?? []).filter((i) => !i.removed))}</span>
              </span>
              <span className="amount">{centavosToDisplay(o.netCentavos)}</span>
            </a>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onPayAll}>Pay all</button>
    </section>
  );
}

export function Unpaid() {
  const data = useUnpaidOrders();
  const businessList = useBusinesses();
  const [filter, setFilter] = useState<string | null>(null);
  const [paying, setPaying] = useState<UnpaidGroup | null>(null);
  const [summary, setSummary] = useState<UnpaidGroup | null>(null);
  /** Ask (F8-08): the orders just paid with Pay all, to offer their slips. */
  const [printOffer, setPrintOffer] = useState<string[] | null>(null);

  /** After Pay all (F8-08): one slip per order. Always prints, Ask offers. Never awaited (F8-09). */
  function paid(ids: string[]) {
    const mode = getAutoPrint();
    if (mode === 'always') void printOrders(ids, { tap: false });
    else if (mode === 'ask') setPrintOffer(ids);
  }

  if (!data || !businessList) return <main className="screen" aria-busy="true" />;

  const now = new Date();
  const today = manilaDateKey(now);
  const businesses = new Map(businessList.map((b) => [b.id, b]));
  const groups = groupUnpaid(data.orders, now, filter ?? undefined);
  const items = new Map<string, OrderItem[]>();
  for (const it of data.items) items.set(it.orderId, [...(items.get(it.orderId) ?? []), it]);
  const labels = Object.fromEntries(businessList.map((b) => [b.id, b.label]));

  return (
    <main className="screen">
      <header className="screen-header">
        <h1>Unpaid</h1>
      </header>

      <div className="chips" role="group" aria-label="Business filter">
        <button type="button" className="chip" aria-pressed={filter === null} onClick={() => setFilter(null)}>All</button>
        {businessList.map((b) => (
          <button key={b.id} type="button" className="chip" aria-pressed={filter === b.id}
            style={{ '--business-color': readableColor(b.color) } as CSSProperties} onClick={() => setFilter(b.id)}>
            {b.label}
          </button>
        ))}
      </div>

      {groups.length === 0 && <EmptyState icon="👍" title="No unpaid orders.">Orders saved with Pay later wait here until they’re paid.</EmptyState>}

      {groups.map((g) => (
        <GroupCard key={g.key} group={g} businesses={businesses} items={items} today={today}
          onPayAll={() => setPaying(g)} onSummary={() => setSummary(g)} />
      ))}

      {paying && <PayAllSheet group={paying} businesses={businesses} onClose={() => setPaying(null)} onPaid={paid} />}
      {printOffer && (
        <Sheet title={`Paid ${printOffer.length} ${printOffer.length === 1 ? 'order' : 'orders'}`} onClose={() => setPrintOffer(null)}>
          <p>Print the updated {printOffer.length === 1 ? 'slip' : 'slips'}? One slip per order.</p>
          <PrintButton orderIds={printOffer} label={printOffer.length === 1 ? 'Print slip' : `Print ${printOffer.length} slips`} large />
          <button type="button" className="secondary" onClick={() => setPrintOffer(null)}>Not now</button>
        </Sheet>
      )}
      {summary && <SummarySheet group={summary} text={unpaidSummary(summary, data.items, labels)} onClose={() => setSummary(null)} />}
    </main>
  );
}
