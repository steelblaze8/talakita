/**
 * Reports (HANDOFF §6.6): daily summary, quarterly tax estimate, and the
 * Senior/PWD log — shown only when the period has at least one such order.
 */
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { useBusinesses, useDayCloses, useFlowOrders, useOrders, useOrdersWithItems, useProducts, useSettings } from '../../data/index.ts';
import {
  TAX_DISCLAIMER,
  centavosToDisplay,
  closeIsStale,
  closeStatusText,
  lateSinceClose,
  lateSinceCloseText,
  closesForDate,
  estimateTax,
  manilaDateKey,
  manilaDateTime,
  lateEntriesText,
  lateEntryCount,
  moneyFlow,
  moneyFlowByBusiness,
  percentageTaxDeadline,
  quarterDayRange,
  quarterLabel,
  recentQuarters,
  salesByOption,
  seniorPwdLog,
  summarizeSales,
  varianceLabel,
  yearToDateRange,
  type Business,
  type DayRange,
  type MoneyFlow,
  type OptionSalesRow,
  type Order,
  type QuarterRef,
  type SalesSummary,
  type SeniorPwdLogRow,
  type Settings,
} from '../../domain/index.ts';
import { SyncCoverage } from '../components/SyncCoverage.tsx';
import { formatManilaDate } from '../format.ts';
import { ROUTES, href } from '../router.ts';

type Mode = 'day' | 'quarter';
const QUARTER_CHOICES = 8;

function Money({ c }: { c: number }) {
  return <span className="amount">{centavosToDisplay(c)}</span>;
}

/** Sold / Collected / Unpaid now per business plus All (specs/v4 F5-01). */
function ByBusiness({ rows, businesses }: { rows: (MoneyFlow & { businessId: string | null })[]; businesses: Business[] }) {
  return (
    <table className="table compact" aria-label="By business">
      <thead>
        <tr><th>Business</th><th>Sold</th><th>Collected</th><th>Unpaid</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.businessId ?? 'all'} className={r.businessId === null ? 'total-row' : undefined}>
            <th scope="row">{r.businessId === null ? 'All' : (businesses.find((b) => b.id === r.businessId)?.label ?? r.businessId)}</th>
            <td><Money c={r.soldCentavos} /></td>
            <td><Money c={r.collectedCentavos} /></td>
            <td><Money c={r.unpaidCentavos} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SummaryCard({ title, summary, flow, byBusiness, lateEntries = 0 }: {
  title: string;
  summary: SalesSummary;
  flow: MoneyFlow;
  byBusiness?: ReactNode | undefined;
  /** Late entries sold in the period (specs/v4 F9-11). */
  lateEntries?: number;
}) {
  return (
    <section className="card stack" aria-label={title}>
      <h2 className="section-title">{title}</h2>
      <dl className="totals">
        <dt>Orders</dt>
        <dd>{summary.orderCount}</dd>
        <dt>Gross sales</dt>
        <dd><Money c={summary.grossCentavos} /></dd>
        <dt>Senior/PWD discounts</dt>
        <dd>{summary.discountCentavos > 0 ? '−' : ''}<Money c={summary.discountCentavos} /></dd>
        <dt className="due">Sold <span className="muted small">(net, paid or not)</span></dt>
        <dd className="due" data-testid="net-sales"><Money c={summary.netCentavos} /></dd>
        <dt>Collected <span className="muted small">({flow.collectedCount} paid)</span></dt>
        <dd data-testid="collected"><Money c={flow.collectedCentavos} /></dd>
        <dt>Unpaid now <span className="muted small">({flow.unpaidCount} {flow.unpaidCount === 1 ? 'order' : 'orders'}, any day)</span></dt>
        <dd data-testid="unpaid-now"><Money c={flow.unpaidCentavos} /></dd>
        <dt>Voided</dt>
        <dd data-testid="voided">
          {summary.voidedCount} ({centavosToDisplay(summary.voidedNetCentavos)})
        </dd>
      </dl>
      {lateEntries > 0 && <p className="muted small" data-testid="late-entries">{lateEntriesText(lateEntries)}</p>}
      {byBusiness}
      {summary.byStaff.length > 1 && (
        <table className="table" aria-label="By phone">
          <thead>
            <tr><th>Phone</th><th>Orders</th><th>Net</th></tr>
          </thead>
          <tbody>
            {summary.byStaff.map((s) => (
              <tr key={s.deviceId}>
                <td>{s.staffName}</td>
                <td>{s.orderCount}</td>
                <td><Money c={s.netCentavos} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function TaxCard({ quarter, settings }: { quarter: QuarterRef; settings: Settings }) {
  const ytd = useOrders(yearToDateRange(quarter));
  if (settings.taxRegime === 'unset') {
    return (
      <section className="card stack" aria-label="Tax estimate">
        <h2 className="section-title">Tax estimate</h2>
        <p>Set your tax type in Settings to see a quarterly estimate.</p>
        <a className="button secondary" href={href(ROUTES.settings)}>Open Settings</a>
      </section>
    );
  }
  if (!ytd) return <section className="card" aria-busy="true" />;
  const est = estimateTax(ytd, settings.taxRegime, settings.taxBase, quarter);
  const baseText = settings.taxBase === 'gross' ? 'gross sales (before Senior/PWD discounts)' : 'net sales (after Senior/PWD discounts)';

  return (
    <section className="card stack" aria-label="Tax estimate">
      <h2 className="section-title">Tax estimate · {quarterLabel(quarter)}</h2>
      {est.regime === 'percentage3' && (
        <dl className="totals">
          <dt>Quarter sales</dt>
          <dd><Money c={est.quarterSalesCentavos} /></dd>
          <dt className="due">3% percentage tax</dt>
          <dd className="due" data-testid="tax-estimate"><Money c={est.estimateCentavos} /></dd>
        </dl>
      )}
      {est.regime === 'eight' && (
        <dl className="totals">
          <dt>Quarter sales</dt>
          <dd><Money c={est.quarterSalesCentavos} /></dd>
          <dt>Sales Jan 1 – end of {quarterLabel(quarter)}</dt>
          <dd><Money c={est.ytdSalesCentavos} /></dd>
          <dt>8% on sales above ₱250,000 (year to date)</dt>
          <dd data-testid="tax-ytd"><Money c={est.ytdEstimateCentavos} /></dd>
          <dt className="due">This quarter’s part</dt>
          <dd className="due" data-testid="tax-estimate"><Money c={est.quarterEstimateCentavos} /></dd>
        </dl>
      )}
      <p className="small">Based on {baseText}, when sold (paid or not). Voided orders are left out.</p>
      <p className="small">Both businesses, one tax registration: the estimate is for both.</p>
      {est.regime === 'percentage3' && (
        <p className="small">BIR Form 2551Q is due by {formatManilaDate(`${percentageTaxDeadline(quarter)}T04:00:00Z`)}.</p>
      )}
      <p className="disclaimer" role="note">{TAX_DISCLAIMER}</p>
    </section>
  );
}

function SeniorPwdLog({ rows, labels }: { rows: SeniorPwdLogRow[]; labels: Map<string, string> | undefined }) {
  return (
    <section className="card stack" aria-label="Senior/PWD log">
      <h2 className="section-title">Senior / PWD log</h2>
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>{labels && <th>Business</th>}<th>Type</th><th>Name</th><th>ID number</th><th>Items</th>
              <th>Gross</th><th>Discount</th><th>Net</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.orderId}>
                <td className="nowrap">{manilaDateTime(r.createdAt)}</td>
                {labels && <td>{labels.get(r.businessId) ?? r.businessId}</td>}
                <td>{r.types.map((t) => (t === 'pwd' ? 'PWD' : 'Senior')).join(', ')}</td>
                {r.recordedOn ? (
                  <td colSpan={2} className="muted">{r.recordedOn}</td>
                ) : (
                  <>
                    <td>{r.names.join(', ') || '—'}</td>
                    <td>{r.idNumbers.join(', ') || '—'}</td>
                  </>
                )}
                <td>{r.items.join(', ')}</td>
                <td><Money c={r.discountedGrossCentavos} /></td>
                <td><Money c={r.discountCentavos} /></td>
                <td><Money c={r.netCentavos} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** HANDOFF_v2 §2.7. Shown only when something with options sold in the period. */
function SalesByOption({ rows, labels }: { rows: OptionSalesRow[]; labels: Map<string, string> | undefined }) {
  const groups = [...new Set(rows.map((r) => r.groupName))];
  return (
    <section className="card stack" aria-label="Sales by option">
      <h2 className="section-title">Sales by option</h2>
      <p className="muted small">
        Voided orders not included. Each group counts the same items, so don’t add groups together.
      </p>
      {groups.map((group) => (
        <table key={group} className="table" aria-label={`By ${group}`}>
          <thead>
            <tr><th>{group}</th>{labels && <th>Business</th>}<th>Sold</th><th>Net</th></tr>
          </thead>
          <tbody>
            {rows
              .filter((r) => r.groupName === group)
              .map((r) => (
                <tr key={`${r.businessId ?? ''} ${r.optionName}`}>
                  <td>{r.optionName}</td>
                  {labels && <td>{labels.get(r.businessId ?? '') ?? r.businessId}</td>}
                  <td>{r.qty}</td>
                  <td><Money c={r.netCentavos} /></td>
                </tr>
              ))}
          </tbody>
        </table>
      ))}
    </section>
  );
}

/**
 * HANDOFF_v2 §4.2: "Closed by Ana's phone · Short ₱20.00", one line per phone,
 * plus a combined line; per business since v4 (specs/v4 F5-04), each prefixed
 * with the business when there's more than one.
 */
function CloseStatus({ date, orders, businesses }: { date: string; orders: readonly Order[]; businesses: Business[] }) {
  const closes = useDayCloses();
  if (!closes) return null;
  const prefix = (b: Business) => (businesses.length > 1 ? `${b.label} · ` : '');
  return (
    <section className="card close-status" aria-label="Day close">
      <h2 className="section-title">Day close</h2>
      {businesses.map((b) => {
        const { closes: current, combined } = closesForDate(closes, date, b.id);
        return (
          <div key={b.id} className="stack">
            {current.length === 0 && <p className="muted">{prefix(b)}Not closed yet.</p>}
            {current.map((c) => {
              // specs/v4 F9-09: late entries saved after this close, until the day is closed again.
              const late = lateSinceClose(c, orders);
              return (
                <p key={c.id}>
                  {prefix(b)}{closeStatusText(c)}
                  {late.count > 0 ? (
                    <span className="tag tag-warn">{lateSinceCloseText(late.count)}</span>
                  ) : (
                    closeIsStale(c, orders) && <span className="tag tag-warn">Sales changed</span>
                  )}
                </p>
              );
            })}
            {current.length > 1 && (
              <p data-testid="combined-close">
                <strong>{prefix(b)}All phones</strong> · Expected {centavosToDisplay(combined.expectedCashCentavos)} · Counted{' '}
                {centavosToDisplay(combined.countedCashCentavos)} · {varianceLabel(combined.varianceCentavos)}
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}

function PeriodReport({ range, title, quarter, settings, businesses, businessId }: {
  range: DayRange;
  title: string;
  quarter?: QuarterRef;
  settings: Settings;
  /** The businesses this phone uses (with a menu or orders). */
  businesses: Business[];
  /** The business filter (F5-02); undefined = All. */
  businessId: string | undefined;
}) {
  const data = useOrdersWithItems(range);
  const flowOrders = useFlowOrders(range);
  if (!data || !flowOrders) return <div aria-busy="true" />;
  // The selector filters every card but the tax estimate, which is for both businesses (F5-03).
  const orders = businessId ? data.orders.filter((o) => o.businessId === businessId) : data.orders;
  const ids = new Set(orders.map((o) => o.id));
  const items = data.items.filter((i) => ids.has(i.orderId));
  const log = seniorPwdLog(orders, items, range, settings.deviceId);
  // Under All with more than one business, rows say whose sales they are (F5-07).
  const labels = !businessId && businesses.length > 1 ? new Map(businesses.map((b) => [b.id, b.label])) : undefined;
  const byOption = salesByOption(orders, items, range, { byBusiness: labels !== undefined });
  const shown = businessId ? businesses.filter((b) => b.id === businessId) : businesses;
  return (
    <>
      <SummaryCard title={title} summary={summarizeSales(data.orders, range, businessId)} flow={moneyFlow(flowOrders, range, businessId)}
        lateEntries={lateEntryCount(data.orders, range, businessId)}
        byBusiness={!businessId && businesses.length > 1
          ? <ByBusiness rows={moneyFlowByBusiness(flowOrders, range, businesses.map((b) => b.id))} businesses={businesses} />
          : undefined} />
      <SyncCoverage deviceId={settings.deviceId} dateKey={range.toKey} />
      {range.fromKey === range.toKey && !quarter && <CloseStatus date={range.fromKey} orders={flowOrders} businesses={shown} />}
      {byOption.length > 0 && <SalesByOption rows={byOption} labels={labels} />}
      {quarter && <TaxCard quarter={quarter} settings={settings} />}
      {log.length > 0 && <SeniorPwdLog rows={log} labels={labels} />}
    </>
  );
}

/** Businesses that have a menu or orders on this phone: the others would only add ₱0.00 rows. */
function useActiveBusinesses(range: DayRange): Business[] | undefined {
  const businesses = useBusinesses();
  const products = useProducts(true);
  const flow = useFlowOrders(range);
  if (!businesses || !products || !flow) return undefined;
  return businesses.filter((b) => products.some((p) => p.perBusiness?.[b.id]?.available) || flow.some((o) => o.businessId === b.id));
}

export function Reports() {
  const settings = useSettings();
  const [filter, setFilter] = useState<string | null>(null);
  const dayId = useId();
  const quarterId = useId();
  const today = manilaDateKey(new Date());
  const quarters = recentQuarters(new Date(), QUARTER_CHOICES);
  const [mode, setMode] = useState<Mode>('day');
  const [day, setDay] = useState(today);
  const [qIndex, setQIndex] = useState(0);

  const quarter = quarters[qIndex] ?? quarters[0]!;
  const range = mode === 'day' ? { fromKey: day, toKey: day } : quarterDayRange(quarter);
  const active = useActiveBusinesses(range);
  if (!settings || !active) return <main className="screen" aria-busy="true" />;
  const businessId = filter !== null && active.some((b) => b.id === filter) ? filter : undefined;

  return (
    <main className="screen">
      <header className="screen-header">
        <h1>Reports</h1>
      </header>
      <a className="button secondary" href={href(ROUTES.close)}>Close day</a>

      {active.length > 1 && (
        <div className="chips" role="group" aria-label="Business filter">
          <button type="button" className="chip" aria-pressed={businessId === undefined} onClick={() => setFilter(null)}>All</button>
          {active.map((b) => (
            <button key={b.id} type="button" className="chip" aria-pressed={businessId === b.id}
              style={{ '--business-color': b.color } as CSSProperties} onClick={() => setFilter(b.id)}>
              {b.label}
            </button>
          ))}
        </div>
      )}

      <div className="segmented" role="radiogroup" aria-label="Period">
        <button type="button" role="radio" aria-checked={mode === 'day'} onClick={() => setMode('day')}>Day</button>
        <button type="button" role="radio" aria-checked={mode === 'quarter'} onClick={() => setMode('quarter')}>Quarter</button>
      </div>

      {mode === 'day' ? (
        <>
          <div className="field">
            <label htmlFor={dayId}>Date</label>
            <input id={dayId} type="date" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} />
          </div>
          <PeriodReport key={day} range={range} businesses={active} businessId={businessId}
            title={day === today ? 'Today' : formatManilaDate(`${day}T04:00:00Z`)} settings={settings} />
        </>
      ) : (
        <>
          <div className="field">
            <label htmlFor={quarterId}>Quarter</label>
            <select id={quarterId} value={qIndex} onChange={(e) => setQIndex(Number(e.target.value))}>
              {quarters.map((q, i) => <option key={i} value={i}>{quarterLabel(q)}</option>)}
            </select>
          </div>
          <PeriodReport key={qIndex} range={range} title={quarterLabel(quarter)} quarter={quarter}
            businesses={active} businessId={businessId} settings={settings} />
        </>
      )}
    </main>
  );
}
