/**
 * End-of-day close (HANDOFF_v2 §4): count the cash on this phone and compare
 * it with what this phone collected for the day. Each business has its own
 * cash box and close, and only what was paid counts (specs/v4 F5-04); unpaid
 * orders are shown as information (F5-05). Closing never locks orders; if
 * payments change afterwards the day can be re-closed, and history keeps
 * every close.
 */
import { useId, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { getDb, saveDayClose, useBusinesses, useDayCloses, useFlowOrders, useProducts } from '../../data/index.ts';
import {
  readableColor,
  BILL_DENOMINATIONS,
  COINS_KEY,
  PAYMENT_METHOD_LABEL,
  cashlessFor,
  MAX_CLOSE_NOTE,
  centavosToDisplay,
  centavosToPlain,
  closeHistory,
  closeIsStale,
  currentClose,
  denominationTotal,
  expectedSalesFor,
  lastStartingCash,
  manilaDateKey,
  manilaDateTime,
  parsePesos,
  unpaidOwed,
  unpaidOwedText,
  varianceKind,
  varianceLabel,
  type Business,
  type DayClose,
  type Order,
  type Settings,
} from '../../domain/index.ts';
import { useCurrentBusiness } from '../business/useCurrentBusiness.ts';
import { BusinessTag } from '../components/BusinessTag.tsx';
import { errorMessage, formatManilaDate } from '../format.ts';
import { ROUTES, href } from '../router.ts';

const dateLabel = (key: string, today: string) => (key === today ? 'Today' : formatManilaDate(`${key}T04:00:00Z`));
const countText = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`;

function VarianceText({ v }: { v: number }) {
  return <span className={`variance variance-${varianceKind(v)}`}>{varianceLabel(v)}</span>;
}

/** Bills by count, coins by amount; returns centavos (null while something is invalid). */
function DenominationCounter({ onTotal }: { onTotal: (total: number | null, d: Record<string, number> | null) => void }) {
  const id = useId();
  const [bills, setBills] = useState<Record<string, string>>({});
  const [coins, setCoins] = useState('');

  function update(nextBills: Record<string, string>, nextCoins: string) {
    setBills(nextBills);
    setCoins(nextCoins);
    const d: Record<string, number> = {};
    for (const b of BILL_DENOMINATIONS) {
      const raw = (nextBills[b] ?? '').trim();
      if (raw === '') continue;
      if (!/^\d+$/.test(raw)) return onTotal(null, null);
      d[String(b)] = Number(raw);
    }
    const coinsCentavos = nextCoins.trim() === '' ? 0 : parsePesos(nextCoins);
    if (coinsCentavos === null) return onTotal(null, null);
    if (coinsCentavos > 0) d[COINS_KEY] = coinsCentavos;
    onTotal(denominationTotal(d), d);
  }

  return (
    <div className="stack denominations" role="group" aria-label="Count bills and coins">
      {BILL_DENOMINATIONS.map((b) => (
        <div key={b} className="denomination-row">
          <label htmlFor={`${id}-${b}`}>₱{b} bills</label>
          <input id={`${id}-${b}`} inputMode="numeric" placeholder="0" autoComplete="off" value={bills[b] ?? ''}
            onChange={(e) => update({ ...bills, [b]: e.target.value }, coins)} />
          <span className="amount muted small">
            {/^\d+$/.test(bills[b] ?? '') ? centavosToDisplay(b * 100 * Number(bills[b])) : ''}
          </span>
        </div>
      ))}
      <div className="denomination-row">
        <label htmlFor={`${id}-coins`}>Coins (₱)</label>
        <input id={`${id}-coins`} inputMode="decimal" placeholder="0.00" autoComplete="off" value={coins}
          onChange={(e) => update(bills, e.target.value)} />
        <span />
      </div>
      <p className="muted small">₱20 coins go in the coins amount.</p>
    </div>
  );
}

function CloseForm(props: {
  businessId: string;
  date: string;
  orders: readonly Order[];
  closes: readonly DayClose[];
  settings: Settings;
  current: DayClose | undefined;
  countRef: RefObject<HTMLInputElement | null>;
}) {
  const { businessId, date, orders, closes, settings, current, countRef } = props;
  const id = useId();
  const expected = expectedSalesFor(orders, settings.deviceId, date, businessId);
  const cashless = cashlessFor(orders, settings.deviceId, date, businessId);
  const [starting, setStarting] = useState(() =>
    centavosToPlain(current?.startingCashCentavos ?? lastStartingCash(closes, settings.deviceId, businessId)),
  );
  const [useCounter, setUseCounter] = useState(false);
  const [counted, setCounted] = useState('');
  const [counterTotal, setCounterTotal] = useState<{ total: number | null; d: Record<string, number> | null }>({
    total: 0,
    d: {},
  });
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const startingCentavos = starting.trim() === '' ? 0 : parsePesos(starting);
  const countedCentavos = useCounter ? counterTotal.total : counted.trim() === '' ? null : parsePesos(counted);
  const expectedCash = startingCentavos === null ? null : startingCentavos + expected.salesCentavos;
  const variance = expectedCash !== null && countedCentavos !== null ? countedCentavos - expectedCash : null;

  async function save() {
    if (startingCentavos === null) return setStatus({ ok: false, text: 'Enter the starting cash like 500 or 500.00.' });
    if (countedCentavos === null) return setStatus({ ok: false, text: 'Enter the cash you counted.' });
    setBusy(true);
    try {
      const close = await saveDayClose(getDb(), {
        businessId,
        businessDate: date,
        startingCashCentavos: startingCentavos,
        countedCashCentavos: countedCentavos,
        ...(useCounter && counterTotal.d ? { denominations: counterTotal.d } : {}),
        ...(note.trim() ? { note } : {}),
        ...(current ? { supersedesId: current.id } : {}),
      });
      setStatus({ ok: true, text: `Day closed: ${varianceLabel(close.varianceCentavos)}.` });
      setCounted('');
      setNote('');
    } catch (e) {
      setStatus({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack" aria-label={current ? 'Re-close this day' : 'Close this day'}>
      <h2 className="section-title">{current ? 'Re-close this day' : 'Count the cash'}</h2>
      <p className="muted small">Only cash payments count here. Pay-later orders count on the day they’re paid.</p>
      <div className="field">
        <label htmlFor={`${id}-start`}>Starting cash (₱)</label>
        <input id={`${id}-start`} value={starting} inputMode="decimal" autoComplete="off"
          onChange={(e) => setStarting(e.target.value)} />
      </div>
      <dl className="totals">
        <dt>Cash collected <span className="muted small">({countText(expected.orderCount)} paid on this phone)</span></dt>
        <dd data-testid="expected-sales">{centavosToDisplay(expected.salesCentavos)}</dd>
        <dt>Expected cash</dt>
        <dd data-testid="expected-cash">{expectedCash === null ? '—' : centavosToDisplay(expectedCash)}</dd>
      </dl>
      {cashless.length > 0 && (
        <p className="muted small" data-testid="cashless">
          Not in the cash box: {cashless.map((c) => `${PAYMENT_METHOD_LABEL[c.method]} ${centavosToDisplay(c.totalCentavos)}`).join(' · ')}
        </p>
      )}

      <div className="segmented" role="radiogroup" aria-label="How to enter counted cash">
        <button type="button" role="radio" aria-checked={!useCounter} onClick={() => setUseCounter(false)}>Enter total</button>
        <button type="button" role="radio" aria-checked={useCounter} onClick={() => setUseCounter(true)}>Count bills and coins</button>
      </div>
      {useCounter ? (
        <>
          <DenominationCounter onTotal={(total, d) => setCounterTotal({ total, d })} />
          <p className="option-price">
            Counted: <span data-testid="counted-total">{countedCentavos === null ? 'check the counts' : centavosToDisplay(countedCentavos)}</span>
          </p>
        </>
      ) : (
        <div className="field">
          <label htmlFor={`${id}-counted`}>Counted cash (₱)</label>
          <input ref={countRef} id={`${id}-counted`} value={counted} inputMode="decimal" placeholder="0.00" autoComplete="off"
            onChange={(e) => setCounted(e.target.value)} />
        </div>
      )}

      <p className="variance-line" aria-live="polite">
        {variance === null ? <span className="muted">Variance shows after you count.</span> : <VarianceText v={variance} />}
      </p>

      <div className="field">
        <label htmlFor={`${id}-note`}>{variance ? 'Note: why is it over or short?' : 'Note (optional)'}</label>
        <input id={`${id}-note`} value={note} maxLength={MAX_CLOSE_NOTE} autoComplete="off"
          onChange={(e) => setNote(e.target.value)} />
      </div>
      {status && <p className={status.ok ? 'notice' : 'error'} role={status.ok ? 'status' : 'alert'}>{status.text}</p>}
      <button type="button" disabled={busy} onClick={() => void save()}>
        {current ? 'Save re-close' : 'Save close'}
      </button>
    </section>
  );
}

/** "₱500 × 1, ₱100 × 2, coins ₱20.00" in bill order (object keys would sort ₱20 first). */
function denominationText(d: Readonly<Record<string, number>>): string {
  const bills = BILL_DENOMINATIONS.flatMap((b) => (d[String(b)] ? [`₱${b} × ${d[String(b)]}`] : []));
  const coins = d[COINS_KEY] ? [`coins ${centavosToDisplay(d[COINS_KEY])}`] : [];
  return [...bills, ...coins].join(', ') || 'none';
}

function HistoryList({ closes, today, businesses }: { closes: readonly DayClose[]; today: string; businesses: Business[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = closeHistory(closes);
  if (rows.length === 0) return null;
  return (
    <section className="stack" aria-label="Close history">
      <h2 className="section-title">Close history</h2>
      <ul className="list">
        {rows.map(({ close: c, superseded }) => (
          <li key={c.id} className={`list-row close-row ${superseded ? 'is-hidden' : ''}`}>
            <button type="button" className="row-button" aria-expanded={open === c.id}
              onClick={() => setOpen(open === c.id ? null : c.id)}>
              <span>
                <BusinessTag business={businesses.find((b) => b.id === c.businessId)} /> {dateLabel(c.businessDate, today)} · {c.staffName}
                {superseded && <span className="tag">Re-closed</span>}
                <span className="block small muted">
                  Expected {centavosToDisplay(c.expectedCashCentavos)} · Counted {centavosToDisplay(c.countedCashCentavos)}
                </span>
              </span>
              <VarianceText v={c.varianceCentavos} />
            </button>
            {open === c.id && (
              <dl className="totals close-details">
                <dt>Starting cash</dt><dd>{centavosToDisplay(c.startingCashCentavos)}</dd>
                <dt>Collected</dt><dd>{centavosToDisplay(c.expectedSalesCentavos)}</dd>
                <dt>Expected cash</dt><dd>{centavosToDisplay(c.expectedCashCentavos)}</dd>
                <dt>Counted cash</dt><dd>{centavosToDisplay(c.countedCashCentavos)}</dd>
                {c.denominations && (
                  <>
                    <dt>Count</dt>
                    <dd>{denominationText(c.denominations)}</dd>
                  </>
                )}
                {c.note && (<><dt>Note</dt><dd>{c.note}</dd></>)}
                <dt>Closed at</dt><dd>{manilaDateTime(c.createdAt)}</dd>
              </dl>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CloseDay({ settings, initial }: {
  settings: Settings;
  /** Opened for a business and date, e.g. "Close Dec 9 again" after a late entry (specs/v4 F9-09). */
  initial?: { date: string; businessId: string } | undefined;
}) {
  const id = useId();
  const today = manilaDateKey(new Date());
  const [date, setDate] = useState(() => (initial && initial.date <= today ? initial.date : today));
  const [reclosing, setReclosing] = useState(false);
  const [picked, setPicked] = useState<string | null>(initial?.businessId ?? null);
  const countRef = useRef<HTMLInputElement>(null);
  const orders = useFlowOrders({ fromKey: date, toKey: date });
  const closes = useDayCloses();
  const businesses = useBusinesses();
  const products = useProducts(true);
  const { business: currentBusiness } = useCurrentBusiness();

  if (!orders || !closes || !businesses || !products) return <main className="screen" aria-busy="true" />;
  // Cash boxes: businesses with a menu or orders (F5-04); the one shown first is the business in use.
  const boxes = businesses.filter((b) => products.some((p) => p.perBusiness?.[b.id]?.available) || orders.some((o) => o.businessId === b.id));
  const businessId = picked ?? currentBusiness?.id ?? boxes[0]?.id ?? 'stall';
  const current = currentClose(closes, settings.deviceId, date, businessId);
  const stale = current ? closeIsStale(current, orders) : false;
  const showForm = !current || stale || reclosing;
  const owed = unpaidOwed(orders, businessId);

  return (
    <main className="screen">
      <header className="screen-header">
        <a className="back-link" href={href(ROUTES.reports)}>‹ Reports</a>
        <h1>Close day</h1>
      </header>

      <div className="field">
        <label htmlFor={`${id}-date`}>Date</label>
        <input id={`${id}-date`} type="date" value={date} max={today}
          onChange={(e) => {
            const v = e.target.value;
            if (v && v <= today) {
              setDate(v);
              setReclosing(false);
            }
          }} />
      </div>

      {boxes.length > 1 && (
        <div className="chips" role="group" aria-label="Cash box">
          {boxes.map((b) => (
            <button key={b.id} type="button" className="chip" aria-pressed={b.id === businessId}
              style={{ '--business-color': readableColor(b.color) } as CSSProperties}
              onClick={() => { setPicked(b.id); setReclosing(false); }}>
              {b.label}
            </button>
          ))}
        </div>
      )}

      {owed.count > 0 && <p className="muted" data-testid="unpaid-owed">{unpaidOwedText(owed)}</p>}

      {current && (
        <section className="card stack" aria-label="Current close">
          <p>
            <strong>Closed by {current.staffName}</strong> · <VarianceText v={current.varianceCentavos} />
          </p>
          <p className="muted small">
            Expected {centavosToDisplay(current.expectedCashCentavos)} · Counted {centavosToDisplay(current.countedCashCentavos)} ·{' '}
            {manilaDateTime(current.createdAt).slice(11)}
          </p>
          {stale ? (
            <div className="price-banner" role="alert">
              <span>Sales changed since this day was closed.</span>
              <button type="button" className="secondary small-button" onClick={() => countRef.current?.focus()}>
                Re-close
              </button>
            </div>
          ) : (
            !reclosing && (
              <button type="button" className="secondary" onClick={() => setReclosing(true)}>Re-close</button>
            )
          )}
        </section>
      )}

      {showForm && (
        <CloseForm key={`${businessId}-${date}-${current?.id ?? 'none'}`} businessId={businessId} date={date} orders={orders} closes={closes}
          settings={settings} current={current} countRef={countRef} />
      )}

      <HistoryList closes={closes} today={today} businesses={businesses} />
    </main>
  );
}
