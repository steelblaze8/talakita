/**
 * Reports (HANDOFF §6.6; periods, best sellers and chart specs/v4 F12): summary, quarterly tax estimate, and the
 * Senior/PWD log — shown only when the period has at least one such order.
 */
import { Fragment, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { useBusinesses, useDayCloses, useFlowOrders, useOrders, useOrdersWithItems, useProducts, useSettings } from '../../data/index.ts';
import {
  readableColor,
  PAYMENT_METHOD_LABEL,
  TAX_DISCLAIMER,
  addDays,
  collectedByMethod,
  customRange,
  percentChange,
  previousPeriod,
  rangeDays,
  recentMonths,
  recentWeeks,
  salesSeries,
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
  type PaymentMethod,
  type PeriodKind,
  type SalesBar,
  type Order,
  type QuarterRef,
  type SalesSummary,
  type SeniorPwdLogRow,
  type Settings,
} from '../../domain/index.ts';
import { SyncCoverage } from '../components/SyncCoverage.tsx';
import { BestSellers } from '../components/BestSellers.tsx';
import { SalesChart } from '../components/SalesChart.tsx';
import { dayKeyNoon, formatManilaDate, formatMonthDay, formatSaleDay } from '../format.ts';
import { ROUTES, href } from '../router.ts';

const PERIODS: { kind: PeriodKind; label: string }[] = [
  { kind: 'day', label: 'Day' },
  { kind: 'week', label: 'Week' },
  { kind: 'month', label: 'Month' },
  { kind: 'quarter', label: 'Quarter' },
  { kind: 'custom', label: 'Custom' },
];
const QUARTER_CHOICES = 8;
const WEEK_CHOICES = 12;
const MONTH_CHOICES = 12;

const monthName = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'long', year: 'numeric' });
const spanLabel = (r: DayRange) => `${formatMonthDay(dayKeyNoon(r.fromKey))} – ${formatMonthDay(dayKeyNoon(r.toKey))}`;

/** "▲ 12% vs the week before (₱1,200.00)" (F12-05). Today isn't over, so it only shows last week's figure. */
function Comparison({ kind, range, today, sold, businessId }: {
  kind: PeriodKind;
  range: DayRange;
  today: string;
  sold: number;
  businessId: string | undefined;
}) {
  const previous = previousPeriod(kind, range, today);
  const orders = useOrders(previous.range);
  if (!orders) return null;
  const before = summarizeSales(orders, previous.range, businessId).netCentavos;
  const day = formatSaleDay(dayKeyNoon(previous.range.fromKey));
  const full = kind === 'day' ? day : kind === 'custom' ? `the ${rangeDays(range)} days before` : `the ${kind} before`;
  const name = previous.soFar ? `the same days of ${full}` : full;
  const percent = percentChange(sold, before);
  let text: string;
  if (kind === 'day' && range.fromKey === today) text = `${day}: ${centavosToDisplay(before)} for the whole day`;
  else if (percent === null) text = `Nothing sold in ${name}`;
  else text = `${percent > 0 ? '▲' : percent < 0 ? '▼' : '='} ${Math.abs(percent)}% vs ${name} (${centavosToDisplay(before)})`;
  if (kind === 'day' && percent === null && range.fromKey !== today) text = `Nothing sold on ${day}`;
  return <p className="small muted" data-testid="comparison">{text}</p>;
}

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

function SummaryCard({ title, summary, flow, methods, bars, comparison, byBusiness, lateEntries = 0 }: {
  title: string;
  summary: SalesSummary;
  flow: MoneyFlow;
  /** Collected per payment method (F10-07). */
  methods: { method: PaymentMethod; totalCentavos: number }[];
  bars: readonly SalesBar[];
  comparison: ReactNode;
  byBusiness?: ReactNode | undefined;
  /** Late entries sold in the period (specs/v4 F9-11). */
  lateEntries?: number;
}) {
  return (
    <section className="card stack" aria-label={title}>
      <h2 className="section-title">{title}</h2>
      <div>
        <p className="muted small">Sold (net, paid or not)</p>
        <p className="hero-amount" data-testid="net-sales"><Money c={summary.netCentavos} /></p>
        {comparison}
      </div>
      <SalesChart bars={bars} />
      <dl className="totals">
        <dt>Orders</dt>
        <dd>{summary.orderCount}</dd>
        <dt>Gross sales</dt>
        <dd><Money c={summary.grossCentavos} /></dd>
        <dt>Senior/PWD discounts</dt>
        <dd>{summary.discountCentavos > 0 ? '−' : ''}<Money c={summary.discountCentavos} /></dd>
        <dt>Collected <span className="muted small">({flow.collectedCount} paid)</span></dt>
        <dd data-testid="collected"><Money c={flow.collectedCentavos} /></dd>
        {methods.some((m) => m.method !== 'cash') && methods.map((m) => (
          <Fragment key={m.method}>
            <dt className="sub">{PAYMENT_METHOD_LABEL[m.method]}</dt>
            <dd className="sub" data-testid={`collected-${m.method}`}><Money c={m.totalCentavos} /></dd>
          </Fragment>
        ))}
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

function PeriodReport({ kind, range, today, title, quarter, settings, businesses, businessId }: {
  kind: PeriodKind;
  range: DayRange;
  today: string;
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
  const summary = summarizeSales(data.orders, range, businessId);
  const byOption = salesByOption(orders, items, range, { byBusiness: labels !== undefined });
  const shown = businessId ? businesses.filter((b) => b.id === businessId) : businesses;
  return (
    <>
      <SummaryCard title={title} summary={summary} flow={moneyFlow(flowOrders, range, businessId)}
        methods={collectedByMethod(flowOrders, range, businessId)} bars={salesSeries(orders, range, today)}
        comparison={<Comparison kind={kind} range={range} today={today} sold={summary.netCentavos} businessId={businessId} />}
        lateEntries={lateEntryCount(data.orders, range, businessId)}
        byBusiness={!businessId && businesses.length > 1
          ? <ByBusiness rows={moneyFlowByBusiness(flowOrders, range, businesses.map((b) => b.id))} businesses={businesses} />
          : undefined} />
      <SyncCoverage deviceId={settings.deviceId} dateKey={range.toKey} />
      {kind === 'day' && <CloseStatus date={range.fromKey} orders={flowOrders} businesses={shown} />}
      <BestSellers orders={orders} items={items} range={range} businesses={labels ? businesses : undefined} />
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
  const pickerId = useId();
  const today = manilaDateKey(new Date());
  const quarters = recentQuarters(new Date(), QUARTER_CHOICES);
  const weeks = recentWeeks(today, WEEK_CHOICES);
  const months = recentMonths(today, MONTH_CHOICES);
  const [mode, setMode] = useState<PeriodKind>('day');
  const [day, setDay] = useState(today);
  const [qIndex, setQIndex] = useState(0);
  const [week, setWeek] = useState(0);
  const [month, setMonth] = useState(0);
  const [custom, setCustom] = useState<DayRange>({ fromKey: addDays(today, -6), toKey: today });

  const quarter = quarters[qIndex] ?? quarters[0]!;
  const ranges: Record<PeriodKind, DayRange> = {
    day: { fromKey: day, toKey: day },
    week: weeks[week] ?? weeks[0]!,
    month: months[month] ?? months[0]!,
    quarter: quarterDayRange(quarter),
    custom,
  };
  const range = ranges[mode];
  const monthLabel = (r: DayRange) => monthName.format(new Date(dayKeyNoon(r.fromKey)));
  const titles: Record<PeriodKind, string> = {
    day: day === today ? 'Today' : formatManilaDate(dayKeyNoon(day)),
    week: week === 0 ? 'This week' : spanLabel(ranges.week),
    month: monthLabel(ranges.month),
    quarter: quarterLabel(quarter),
    custom: spanLabel(custom),
  };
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
              style={{ '--business-color': readableColor(b.color) } as CSSProperties} onClick={() => setFilter(b.id)}>
              {b.label}
            </button>
          ))}
        </div>
      )}

      <div className="segmented periods" role="radiogroup" aria-label="Period">
        {PERIODS.map((p) => (
          <button key={p.kind} type="button" role="radio" aria-checked={mode === p.kind} onClick={() => setMode(p.kind)}>{p.label}</button>
        ))}
      </div>

      {mode === 'day' && (
        <div className="field">
          <label htmlFor={pickerId}>Date</label>
          <input id={pickerId} type="date" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} />
        </div>
      )}
      {mode === 'week' && (
        <div className="field">
          <label htmlFor={pickerId}>Week</label>
          <select id={pickerId} value={week} onChange={(e) => setWeek(Number(e.target.value))}>
            {weeks.map((w, i) => <option key={w.fromKey} value={i}>{i === 0 ? `This week (${spanLabel(w)})` : spanLabel(w)}</option>)}
          </select>
        </div>
      )}
      {mode === 'month' && (
        <div className="field">
          <label htmlFor={pickerId}>Month</label>
          <select id={pickerId} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {months.map((m, i) => <option key={m.fromKey} value={i}>{monthLabel(m)}</option>)}
          </select>
        </div>
      )}
      {mode === 'quarter' && (
        <div className="field">
          <label htmlFor={pickerId}>Quarter</label>
          <select id={pickerId} value={qIndex} onChange={(e) => setQIndex(Number(e.target.value))}>
            {quarters.map((q, i) => <option key={i} value={i}>{quarterLabel(q)}</option>)}
          </select>
        </div>
      )}
      {mode === 'custom' && (
        <div className="row">
          <div className="field grow">
            <label htmlFor={pickerId}>From</label>
            <input id={pickerId} type="date" value={custom.fromKey} max={custom.toKey}
              onChange={(e) => e.target.value && setCustom(customRange(e.target.value, custom.toKey, today))} />
          </div>
          <div className="field grow">
            <label htmlFor={`${pickerId}-to`}>To</label>
            <input id={`${pickerId}-to`} type="date" value={custom.toKey} max={today}
              onChange={(e) => e.target.value && setCustom(customRange(custom.fromKey, e.target.value, today))} />
          </div>
        </div>
      )}
      <PeriodReport key={`${mode} ${range.fromKey} ${range.toKey}`} kind={mode} range={range} today={today} title={titles[mode]}
        {...(mode === 'quarter' ? { quarter } : {})} businesses={active} businessId={businessId} settings={settings} />
    </main>
  );
}
