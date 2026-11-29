/**
 * Reports (HANDOFF §6.6): daily summary, quarterly tax estimate, and the
 * Senior/PWD log — shown only when the period has at least one such order.
 */
import { useId, useState } from 'react';
import { useDayCloses, useOrders, useOrdersWithItems, useSettings } from '../../data/index.ts';
import {
  TAX_DISCLAIMER,
  centavosToDisplay,
  closeIsStale,
  closeStatusText,
  closesForDate,
  estimateTax,
  manilaDateKey,
  manilaDateTime,
  percentageTaxDeadline,
  quarterDayRange,
  quarterLabel,
  recentQuarters,
  salesByOption,
  seniorPwdLog,
  summarizeSales,
  varianceLabel,
  yearToDateRange,
  type DayRange,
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

function SummaryCard({ title, summary }: { title: string; summary: SalesSummary }) {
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
        <dt className="due">Net sales</dt>
        <dd className="due" data-testid="net-sales"><Money c={summary.netCentavos} /></dd>
        <dt>Voided</dt>
        <dd data-testid="voided">
          {summary.voidedCount} ({centavosToDisplay(summary.voidedNetCentavos)})
        </dd>
      </dl>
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
      <p className="small">Based on {baseText}. Voided orders are left out.</p>
      {est.regime === 'percentage3' && (
        <p className="small">BIR Form 2551Q is due by {formatManilaDate(`${percentageTaxDeadline(quarter)}T04:00:00Z`)}.</p>
      )}
      <p className="disclaimer" role="note">{TAX_DISCLAIMER}</p>
    </section>
  );
}

function SeniorPwdLog({ rows }: { rows: SeniorPwdLogRow[] }) {
  return (
    <section className="card stack" aria-label="Senior/PWD log">
      <h2 className="section-title">Senior / PWD log</h2>
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th>Date</th><th>Type</th><th>Name</th><th>ID number</th><th>Items</th>
              <th>Gross</th><th>Discount</th><th>Net</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.orderId}>
                <td className="nowrap">{manilaDateTime(r.createdAt)}</td>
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
function SalesByOption({ rows }: { rows: OptionSalesRow[] }) {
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
            <tr><th>{group}</th><th>Sold</th><th>Net</th></tr>
          </thead>
          <tbody>
            {rows
              .filter((r) => r.groupName === group)
              .map((r) => (
                <tr key={r.optionName}>
                  <td>{r.optionName}</td>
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

/** HANDOFF_v2 §4.2: "Closed by Ana's phone · Short ₱20.00", one line per phone, plus a combined line. */
function CloseStatus({ date, orders }: { date: string; orders: readonly Order[] }) {
  const closes = useDayCloses();
  if (!closes) return null;
  const { closes: current, combined } = closesForDate(closes, date);
  return (
    <section className="card close-status" aria-label="Day close">
      <h2 className="section-title">Day close</h2>
      {current.length === 0 && <p className="muted">Not closed yet.</p>}
      {current.map((c) => (
        <p key={c.id}>
          {closeStatusText(c)}
          {closeIsStale(c, orders) && <span className="tag tag-warn">Sales changed</span>}
        </p>
      ))}
      {current.length > 1 && (
        <p data-testid="combined-close">
          <strong>All phones</strong> · Expected {centavosToDisplay(combined.expectedCashCentavos)} · Counted{' '}
          {centavosToDisplay(combined.countedCashCentavos)} · {varianceLabel(combined.varianceCentavos)}
        </p>
      )}
    </section>
  );
}

function PeriodReport({ range, title, quarter, settings }: { range: DayRange; title: string; quarter?: QuarterRef; settings: Settings }) {
  const data = useOrdersWithItems(range);
  if (!data) return <div aria-busy="true" />;
  const log = seniorPwdLog(data.orders, data.items, range, settings.deviceId);
  const byOption = salesByOption(data.orders, data.items, range);
  return (
    <>
      <SummaryCard title={title} summary={summarizeSales(data.orders, range)} />
      <SyncCoverage deviceId={settings.deviceId} dateKey={range.toKey} />
      {range.fromKey === range.toKey && !quarter && <CloseStatus date={range.fromKey} orders={data.orders} />}
      {byOption.length > 0 && <SalesByOption rows={byOption} />}
      {quarter && <TaxCard quarter={quarter} settings={settings} />}
      {log.length > 0 && <SeniorPwdLog rows={log} />}
    </>
  );
}

export function Reports() {
  const settings = useSettings();
  const dayId = useId();
  const quarterId = useId();
  const today = manilaDateKey(new Date());
  const quarters = recentQuarters(new Date(), QUARTER_CHOICES);
  const [mode, setMode] = useState<Mode>('day');
  const [day, setDay] = useState(today);
  const [qIndex, setQIndex] = useState(0);

  if (!settings) return <main className="screen" aria-busy="true" />;
  const quarter = quarters[qIndex] ?? quarters[0]!;

  return (
    <main className="screen">
      <header className="screen-header">
        <h1>Reports</h1>
      </header>
      <a className="button secondary" href={href(ROUTES.close)}>Close day</a>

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
          <PeriodReport key={day} range={{ fromKey: day, toKey: day }}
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
          <PeriodReport key={qIndex} range={quarterDayRange(quarter)} title={quarterLabel(quarter)} quarter={quarter}
            settings={settings} />
        </>
      )}
    </main>
  );
}
