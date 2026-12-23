import { useState } from 'react';
import { centavosToDisplay, productSales, type Business, type DayRange, type Order, type OrderItem, type ProductRank } from '../../domain/index.ts';
import { BusinessTag } from './BusinessTag.tsx';

const SHORT_LIST = 5;

/** What sold most in the period (specs/v4 F12-01..03). */
export function BestSellers({ orders, items, range, businesses }: {
  orders: readonly Order[];
  items: readonly OrderItem[];
  range: DayRange;
  /** Set to split rows per business (All, with more than one). */
  businesses: readonly Business[] | undefined;
}) {
  const [rank, setRank] = useState<ProductRank>('qty');
  const [all, setAll] = useState(false);
  const rows = productSales(orders, items, range, { byBusiness: businesses !== undefined, rank });
  if (rows.length === 0) return null;
  const value = (r: (typeof rows)[number]) => (rank === 'qty' ? r.qty : r.netCentavos);
  const max = Math.max(1, value(rows[0]!));
  return (
    <section className="card stack" aria-label="Best sellers">
      <h2 className="section-title">Best sellers</h2>
      <div className="segmented" role="radiogroup" aria-label="Rank by">
        <button type="button" role="radio" aria-checked={rank === 'qty'} onClick={() => setRank('qty')}>Quantity</button>
        <button type="button" role="radio" aria-checked={rank === 'sales'} onClick={() => setRank('sales')}>Sales</button>
      </div>
      <ol className="best-list" aria-label="Products">
        {(all ? rows : rows.slice(0, SHORT_LIST)).map((r) => (
          <li key={r.key}>
            <span className="best-row">
              <span className="grow">{r.name} {businesses && <BusinessTag business={businesses.find((b) => b.id === r.businessId)} />}</span>
              <span className="muted">{r.qty} sold</span>
              <span className="amount">{centavosToDisplay(r.netCentavos)}</span>
            </span>
            <span className="best-track" aria-hidden="true"><span style={{ width: `${(value(r) / max) * 100}%` }} /></span>
          </li>
        ))}
      </ol>
      {rows.length > SHORT_LIST && (
        <button type="button" className="secondary" onClick={() => setAll((v) => !v)}>{all ? `Show top ${SHORT_LIST}` : `Show all ${rows.length}`}</button>
      )}
    </section>
  );
}
