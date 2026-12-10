/** Order history (HANDOFF §6.5): grouped by Manila day, newest first, filter by phone. */
import { useId, useState } from 'react';
import { useBusinesses, useOrdersWithItems } from '../../data/index.ts';
import {
  addDays,
  centavosToDisplay,
  groupOrdersByDay,
  isLateEntry,
  itemsSummary,
  listStaff,
  manilaDateKey,
  manilaDateTime,
  orderRef,
  type OrderItem,
} from '../../domain/index.ts';
import { BusinessTag } from '../components/BusinessTag.tsx';
import { formatManilaDate } from '../format.ts';
import { href, orderRoute } from '../router.ts';

const PAGE_DAYS = 7;

export function History() {
  const filterId = useId();
  const [days, setDays] = useState(PAGE_DAYS);
  const [deviceId, setDeviceId] = useState('');
  const today = manilaDateKey(new Date());
  const range = { fromKey: addDays(today, -(days - 1)), toKey: today };
  const data = useOrdersWithItems(range);
  const businesses = useBusinesses();

  if (!data) return <main className="screen" aria-busy="true" />;

  const staff = listStaff(data.orders);
  const orders = deviceId ? data.orders.filter((o) => o.deviceId === deviceId) : data.orders;
  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const it of data.items) itemsByOrder.set(it.orderId, [...(itemsByOrder.get(it.orderId) ?? []), it]);
  const groups = groupOrdersByDay(orders);
  const businessById = new Map((businesses ?? []).map((b) => [b.id, b]));

  return (
    <main className="screen">
      <header className="screen-header">
        <h1>History</h1>
        <p className="muted">Last {days} days</p>
      </header>

      {staff.length > 1 && (
        <div className="field">
          <label htmlFor={filterId}>Phone</label>
          <select id={filterId} value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
            <option value="">All phones</option>
            {staff.map((s) => <option key={s.deviceId} value={s.deviceId}>{s.staffName}</option>)}
          </select>
        </div>
      )}

      {groups.length === 0 && <p className="muted center">No orders in the last {days} days.</p>}

      {groups.map((g) => (
        <section key={g.dateKey} className="stack" aria-label={g.dateKey}>
          <h2 className="day-header">
            <span>{g.dateKey === today ? 'Today' : formatManilaDate(`${g.dateKey}T04:00:00Z`)}</span>
            <span className="amount">{centavosToDisplay(g.netCentavos)}</span>
          </h2>
          <p className="muted small">
            {g.orderCount} {g.orderCount === 1 ? 'order' : 'orders'}
            {g.voidedCount > 0 ? ` · ${g.voidedCount} voided` : ''}
          </p>
          <ul className="list">
            {g.orders.map((o) => (
              <li key={o.id} className={`list-row history-row ${o.voided ? 'is-voided' : ''}`}>
                <a href={href(orderRoute(o.id))} className="row-button"
                  aria-label={`Order ${orderRef(o.id)}${o.voided ? ', voided' : o.paymentStatus === 'unpaid' ? ', unpaid' : ''}${isLateEntry(o) ? ', late entry' : ''}, ${centavosToDisplay(o.netCentavos)}`}>
                  <span className="grow">
                    <span className="history-line">
                      <BusinessTag business={businessById.get(o.businessId)} />{' '}
                      <strong>{manilaDateTime(o.createdAt).slice(11)}</strong>
                      <span className="muted small"> #{orderRef(o.id)} · {o.staffName}</span>
                      {o.paymentStatus === 'unpaid' && !o.voided && <span className="tag unpaid-tag">Unpaid · {o.customerLabel}</span>}
                      {isLateEntry(o) && <span className="tag tag-warn">Late entry</span>}
                    </span>
                    <span className="block small history-items">{itemsSummary(itemsByOrder.get(o.id) ?? [])}</span>
                    {o.voided && <span className="block small void-reason">Voided: {o.voidReason}</span>}
                  </span>
                  <span className="amount money" data-testid="order-amount">{centavosToDisplay(o.netCentavos)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <button type="button" className="secondary" onClick={() => setDays((d) => d + PAGE_DAYS)}>
        Show {PAGE_DAYS} more days
      </button>
    </main>
  );
}
