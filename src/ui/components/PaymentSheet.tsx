import { useId, useState, type CSSProperties } from 'react';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL, centavosToDisplay, centavosToPlain, computeChange, parsePesos, type Business, type PaymentMethod } from '../../domain/index.ts';
import { Sheet } from './Sheet.tsx';

/** Quick cash amounts (specs/v4 F3-04), in centavos. */
const CASH_CHIPS = [10_000, 20_000, 50_000, 100_000];

export interface PaymentPart {
  business: Pick<Business, 'id' | 'label' | 'color'>;
  totalCentavos: number;
}

/**
 * The payment sheet (F3-04), used by Paid on Review, Mark paid (F4-04) and
 * Pay all (F4-05, F4-12, with one line per business). Cash is optional;
 * below the amount due is blocked. Opens on the chips, so the keyboard doesn't
 * cover Done. Cash is chosen first, so a cash sale takes no extra tap; GCash
 * and Maya need no cash or change (specs/v4 F10-01, F10-02).
 */
export function PaymentSheet({ dueCentavos, cashInput, onCashChange, parts, saving, error, onDone, onClose }: {
  dueCentavos: number;
  cashInput: string;
  onCashChange: (cashInput: string) => void;
  /** Pay all: what each business gets. */
  parts?: readonly PaymentPart[] | undefined;
  saving: boolean;
  error: string | null;
  onDone: (cashCentavos: number | undefined, method: PaymentMethod) => void;
  onClose: () => void;
}) {
  const cashId = useId();
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const isCash = method === 'cash';
  const cash = cashInput.trim() ? parsePesos(cashInput) : undefined;
  const change = cash === undefined || cash === null ? null : computeChange(cash, dueCentavos);
  const problem = !isCash ? null : cash === null ? 'Enter cash like 200 or 500.' : change && !change.ok ? `Short by ${centavosToDisplay(change.shortByCentavos)}` : null;

  return (
    <Sheet title="Payment" onClose={onClose}>
      {parts && (
        <ul className="payment-parts" aria-label="By business">
          {parts.map((p) => (
            <li key={p.business.id} data-testid="payment-business" style={{ '--business-color': p.business.color } as CSSProperties}>
              <span className="business-tag">{p.business.label}</span>
              <span className="amount">{centavosToDisplay(p.totalCentavos)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="payment-due">Amount due <strong data-testid="payment-due">{centavosToDisplay(dueCentavos)}</strong></p>
      <div className="segmented" role="radiogroup" aria-label="Paid by">
        {PAYMENT_METHODS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === method} onClick={() => setMethod(m)}>
            {PAYMENT_METHOD_LABEL[m]}
          </button>
        ))}
      </div>
      {isCash && (<>
      <div className="chips" role="group" aria-label="Quick cash">
        <button type="button" className="chip" onClick={() => onCashChange(centavosToPlain(dueCentavos))}>Exact</button>
        {CASH_CHIPS.map((c) => (
          <button key={c} type="button" className="chip" disabled={c < dueCentavos} onClick={() => onCashChange(centavosToPlain(c))}>
            ₱{c / 100}
          </button>
        ))}
      </div>
      <div className="field">
        <label htmlFor={cashId}>Cash received (optional)</label>
        <input id={cashId} value={cashInput} inputMode="decimal" placeholder="0.00" autoComplete="off"
          onChange={(e) => onCashChange(e.target.value)} aria-invalid={problem ? true : undefined} />
      </div>
      {problem && <p className="error" role="alert">{problem}</p>}
      {change?.ok && <p className="change" data-testid="change">Change: <strong>{centavosToDisplay(change.changeCentavos)}</strong></p>}
      </>)}
      {!isCash && <p className="muted small">Check that the {PAYMENT_METHOD_LABEL[method]} payment arrived, then tap Done. It isn’t counted in the cash box.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="cart-bar-button center" disabled={saving || problem !== null} onClick={() => onDone(isCash ? (cash ?? undefined) : undefined, method)}>
        Done
      </button>
    </Sheet>
  );
}
