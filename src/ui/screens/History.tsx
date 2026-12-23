/** Order history (HANDOFF §6.5): grouped by Manila day, newest first, filter by phone. */
import { useDeferredValue, useId, useState, type CSSProperties } from 'react';
import { useBusinesses, useOrdersWithItems } from '../../data/index.ts';
import {
  readableColor,
  PAYMENT_METHOD_LABEL,
  SEARCH_DAYS,
  addDays,
  centavosToDisplay,
  filterOrders,
  groupOrdersByDay,
  isCashless,
  isFiltering,
  isLateEntry,
  itemsSummary,
  listStaff,
  manilaDateKey,
  manilaDateTime,
  orderRef,
  type OrderItem,
  type OrderStatusFilter,
} from '../../domain/index.ts';
import { BusinessTag } from '../components/BusinessTag.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { formatManilaDate } from '../format.ts';
import { href, orderRoute } from '../router.ts';

const PAGE_DAYS = 7;
const STATUS: { id: OrderStatusFilter; label: string }[] = [
  { id: 'unpaid', label: 'Unpaid' },
  { id: 'voided', label: 'Voided' },
  { id: 'cashless', label: 'GCash/Maya' },
];

export function History() {
  const filterId = useId();
  const searchId = useId();
  const [pages, setDays] = useState(PAGE_DAYS);
  const [query, setQuery] = useState('');
  const [businessId, setBusinessId] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<OrderStatusFilter | undefined>(undefined);
  const filter = { query: useDeferredValue(query), businessId, status };
  const filtering = isFiltering(filter);
  // Looking for something searches further back than the plain list (F13-03).
  const days = filtering ? Math.max(pages, SEARCH_DAYS) : pages;
  const [deviceId, setDeviceId] = useState('');
  const today = manilaDateKey(new Date());
  const range = { fromKey: addDays(today, -(days - 1)), toKey: today };
  const data = useOrdersWithItems(range);
  const businesses = useBusinesses();

  if (!data) return <main className="screen" aria-busy="true" />;

  const staff = listStaff(data.orders);
  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const it of data.items) itemsByOrder.set(it.orderId, [...(itemsByOrder.get(it.orderId) ?? []), it]);
  const orders = filterOrders(deviceId ? data.orders.filter((o) => o.deviceId === deviceId) : data.orders, itemsByOrder, filter);
  const groups = groupOrdersByDay(orders);
  const businessById = new Map((businesses ?? []).map((b) => [b.id, b]));

  return (
    <main className="screen">
      <header className="screen-header">
        <h1>History</h1>
        <p className="muted">Last {days} days</p>
      </header>

      <div className="menu-search">
        <label htmlFor={searchId} className="visually-hidden">Search orders</label>
        <input id={searchId} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Customer, item, amount or #order" autoComplete="off" enterKeyHint="search" />
      </div>
      <div className="chips scroll" role="group" aria-label="Filter orders">
        {(businesses ?? []).length > 1 && (businesses ?? []).map((b) => (
          <button key={b.id} type="button" className="chip" aria-pressed={businessId === b.id} style={{ '--business-color': readableColor(b.color) } as CSSProperties}
            onClick={() => setBusinessId(businessId === b.id ? undefined : b.id)}>
            {b.label}
          </button>
        ))}
        {STATUS.map((s) => (
          <button key={s.id} type="button" className="chip" aria-pressed={status === s.id} onClick={() => setStatus(status === s.id ? undefined : s.id)}>
            {s.label}
          </button>
        ))}
      </div>

      {staff.length > 1 && (
        <div className="field">
          <label htmlFor={filterId}>Phone</label>
          <select id={filterId} value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
            <option value="">All phones</option>
            {staff.map((s) => <option key={s.deviceId} value={s.deviceId}>{s.staffName}</option>)}
          </select>
        </div>
      )}

      {groups.length === 0 && (filtering
        ? <p className="muted center">Nothing found in the last {days} days.</p>
        : <EmptyState icon="🗒️" title={`No orders in the last ${days} days.`}>Every sale you save is listed here, newest first.</EmptyState>)}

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
                  aria-label={`Order ${orderRef(o.id)}${o.voided ? ', voided' : o.paymentStatus === 'unpaid' ? ', unpaid' : ''}${isCashless(o) && o.paymentMethod ? `, ${PAYMENT_METHOD_LABEL[o.paymentMethod]}` : ''}${isLateEntry(o) ? ', late entry' : ''}, ${centavosToDisplay(o.netCentavos)}`}>
                  <span className="grow">
                    <span className="history-line">
                      <BusinessTag business={businessById.get(o.businessId)} />{' '}
                      <strong>{manilaDateTime(o.createdAt).slice(11)}</strong>
                      <span className="muted small"> #{orderRef(o.id)} · {o.staffName}</span>
                      {o.paymentStatus === 'unpaid' && !o.voided && <span className="tag unpaid-tag">Unpaid · {o.customerLabel}</span>}
                      {isCashless(o) && o.paymentMethod && <span className="tag">{PAYMENT_METHOD_LABEL[o.paymentMethod]}</span>}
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

      <button type="button" className="secondary" onClick={() => setDays(days + PAGE_DAYS)}>
        Show {PAGE_DAYS} more days
      </button>
    </main>
  );
}
