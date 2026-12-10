/**
 * Late entries (specs/v4 F9): the Sale time row and sheet on Review (F9-01)
 * and the "Recording for …" banner on the Order and Review screens (F9-05).
 */
import { useId, useState } from 'react';
import {
  addDays,
  checkSaleTime,
  defaultSaleTime,
  manilaDateKey,
  manilaParts,
  saleDayKeys,
  saleQuarterNote,
  saleTimeOn,
  LATE_ENTRY_DEFAULT_TIME,
} from '../../domain/index.ts';
import { useCart } from '../cart/store.ts';
import { dayKeyNoon, formatSaleDay, formatSaleTime } from '../format.ts';
import { Sheet } from './Sheet.tsx';

const pad = (n: number) => String(n).padStart(2, '0');
/** 'HH:mm' in Manila time, for the time field. */
const manilaHhMm = (iso: string) => {
  const p = manilaParts(iso);
  return `${pad(p.hour)}:${pad(p.minute)}`;
};

/** "Recording for Wed, Dec 9 · 6:30 PM · Back to now" (F9-05), in the warning colour. */
export function SaleTimeBanner() {
  const { state, dispatch } = useCart();
  if (!state.saleTime) return null;
  return (
    <section className="price-banner sale-time-banner" aria-label="Sale time">
      <span>Recording for {formatSaleTime(state.saleTime)}</span>
      <button type="button" className="secondary small-button" onClick={() => dispatch({ type: 'setSaleTime' })}>
        Back to now
      </button>
    </section>
  );
}

/** Sale time sheet (F9-01): Now, Yesterday, or a day in the last 14, plus a time. */
function SaleTimeSheet({ onClose }: { onClose: () => void }) {
  const id = useId();
  const { state, dispatch } = useCart();
  const [now] = useState(() => new Date().toISOString());
  const today = manilaDateKey(now);
  const yesterday = addDays(today, -1);
  const start = state.saleTime ?? defaultSaleTime(today, now);
  const [day, setDay] = useState(() => manilaDateKey(start));
  const [time, setTime] = useState(() => manilaHhMm(start));

  const pickDay = (key: string) => {
    setDay(key);
    // F9-01: 12:00 PM for a past day, the current time for today.
    setTime(key === today ? manilaHhMm(defaultSaleTime(today, new Date())) : LATE_ENTRY_DEFAULT_TIME);
  };

  let saleTime: string | null = null;
  try {
    saleTime = saleTimeOn(day, time);
  } catch {
    saleTime = null;
  }
  // Checked against the moment of the tap, so "now" in the sheet is never stale.
  const check = saleTime ? checkSaleTime(saleTime, new Date()) : { ok: false as const, message: 'Choose a time' };
  const quarterNote = saleTime && check.ok ? saleQuarterNote(saleTime, new Date()) : undefined;

  return (
    <Sheet title="Sale time" onClose={onClose}>
      <div className="stack">
        <div className="row">
          <button type="button" className="secondary grow" onClick={() => { dispatch({ type: 'setSaleTime' }); onClose(); }}>
            Now
          </button>
          <button type="button" className="secondary grow" aria-pressed={day === yesterday} onClick={() => pickDay(yesterday)}>
            Yesterday
          </button>
        </div>
        <div className="field">
          <label htmlFor={`${id}-day`}>Pick a day</label>
          <select id={`${id}-day`} value={day} onChange={(e) => pickDay(e.target.value)}>
            {saleDayKeys(now).map((key) => (
              <option key={key} value={key}>
                {key === today ? 'Today' : key === yesterday ? `Yesterday, ${formatSaleDay(dayKeyNoon(key))}` : formatSaleDay(dayKeyNoon(key))}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-time`}>Time</label>
          <input id={`${id}-time`} type="time" value={time} required onChange={(e) => setTime(e.target.value)} />
        </div>
        {!check.ok && <p className="error" role="alert">{check.message}</p>}
        {quarterNote && <p className="notice" data-testid="quarter-note">{quarterNote}. It changes that quarter’s tax estimate.</p>}
        <button type="button" disabled={!check.ok || !saleTime}
          onClick={() => {
            if (!saleTime) return;
            dispatch({ type: 'setSaleTime', saleTime });
            onClose();
          }}>
          Use this sale time
        </button>
      </div>
    </Sheet>
  );
}

/** The Sale time row on Review (F9-01): "Now" by default, so a normal sale needs no extra tap. */
export function SaleTimeRow() {
  const { state } = useCart();
  const [open, setOpen] = useState(false);
  const label = state.saleTime ? formatSaleTime(state.saleTime) : 'Now';
  return (
    <>
      <div className="row-between sale-time-row">
        <span>Sale time</span>
        <button type="button" className="secondary small-button" aria-label={`Sale time: ${label}`} onClick={() => setOpen(true)}>
          {label} ›
        </button>
      </div>
      {open && <SaleTimeSheet onClose={() => setOpen(false)} />}
    </>
  );
}
