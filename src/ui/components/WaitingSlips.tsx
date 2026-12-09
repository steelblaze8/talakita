import { useState } from 'react';
import { useOrder } from '../../data/index.ts';
import { centavosToDisplay, orderRef } from '../../domain/index.ts';
import { slipPrinter } from '../print/printOrders.ts';
import { usePrintBook } from '../print/usePrintBook.ts';
import { usePrinter } from '../print/usePrinter.ts';
import { Sheet } from './Sheet.tsx';

const slipsText = (n: number) => (n === 1 ? '1 slip waiting' : `${n} slips waiting`);

function WaitingRow({ orderId }: { orderId: string }) {
  const data = useOrder(orderId);
  const ref = `#${orderRef(orderId)}`;
  const order = data?.order;
  return (
    <li className="waiting-row">
      <span>
        <strong>{ref}</strong>
        {order && (
          <span className="muted small block">
            {centavosToDisplay(order.netCentavos)}
            {order.customerLabel ? ` · ${order.customerLabel}` : ''}
          </span>
        )}
      </span>
      <button type="button" className="secondary" aria-label={`Remove ${ref} from the queue`}
        onClick={() => slipPrinter().remove([orderId])}>
        Remove
      </button>
    </li>
  );
}

/**
 * "N slips waiting" (specs/v4 F8-10): slips that couldn't print yet. They
 * print by themselves when the printer connects, or with Print waiting slips;
 * each can be taken off the queue.
 */
export function WaitingSlips() {
  const { waiting } = usePrintBook();
  const printer = usePrinter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (printer.status === 'unsupported' || waiting.length === 0) return null;
  const busy = printer.status === 'printing' || printer.status === 'connecting';

  async function printNow() {
    setNote(null);
    const n = await slipPrinter().printWaiting({ tap: true });
    if (n > 0) setNote(n === 1 ? 'Slip sent to the printer.' : `${n} slips sent to the printer.`);
  }

  const printButton = (
    <button type="button" disabled={busy} onClick={() => void printNow()}>
      {busy ? 'Printing…' : 'Print waiting slips'}
    </button>
  );

  return (
    <>
      <section className="waiting-slips" aria-label="Waiting slips">
        <p role="status" data-testid="waiting-slips-count">{slipsText(waiting.length)}</p>
        <div className="waiting-actions">
          {printButton}
          <button type="button" className="secondary" onClick={() => setOpen(true)}>Show</button>
        </div>
        {note && <p className="notice small">{note}</p>}
      </section>
      {open && (
        <Sheet title={slipsText(waiting.length)} onClose={() => setOpen(false)}>
          <p className="small muted">They print by themselves when the printer connects.</p>
          <ul className="waiting-list" aria-label="Waiting slips list">
            {waiting.map((w) => <WaitingRow key={w.orderId} orderId={w.orderId} />)}
          </ul>
          {printButton}
        </Sheet>
      )}
    </>
  );
}
