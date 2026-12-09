import { useId, useState, type FormEvent } from 'react';
import { getDb, voidOrderById } from '../../data/index.ts';
import { centavosToDisplay, type Order } from '../../domain/index.ts';
import { errorMessage } from '../format.ts';
import { slipPrinter } from '../print/printOrders.ts';
import { Sheet } from './Sheet.tsx';

const QUICK_REASONS = ['Wrong item', 'Entered twice', 'Customer cancelled'];
/** Quick picks for an unpaid order (specs/v4 F4-09). */
const UNPAID_REASONS = ['Cancelled', 'Mistake', "Customer didn't pay"];

/** Void needs a reason (HANDOFF §6.5). The order stays in history, struck through. */
export function VoidSheet({ order, onClose, onVoided }: { order: Order; onClose: () => void; onVoided?: () => void }) {
  const reasons = order.paymentStatus === 'unpaid' ? UNPAID_REASONS : QUICK_REASONS;
  const id = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return setError('Enter a reason for voiding.');
    setBusy(true);
    try {
      await voidOrderById(getDb(), order.id, reason);
      slipPrinter().remove([order.id]); // F8-12
      onClose();
      onVoided?.();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Sheet title="Void this order?" onClose={onClose}>
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
        <p>
          {centavosToDisplay(order.netCentavos)} will be taken out of the totals. The order stays in history, marked as
          voided. This can’t be undone.
        </p>
        <div className="field">
          <label htmlFor={id}>Reason</label>
          <input id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} autoComplete="off" />
        </div>
        <div className="row wrap">
          {reasons.map((r) => (
            <button key={r} type="button" className="secondary chip" onClick={() => setReason(r)}>{r}</button>
          ))}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button type="button" className="secondary grow" onClick={onClose}>Keep order</button>
          <button type="submit" className="danger grow" disabled={busy}>Void order</button>
        </div>
      </form>
    </Sheet>
  );
}
