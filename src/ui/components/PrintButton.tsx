import { useState } from 'react';
import { printOrders } from '../print/printOrders.ts';
import { formatManilaDate, formatManilaTime } from '../format.ts';
import { usePrintBook } from '../print/usePrintBook.ts';
import { printerStatusText, usePrinter } from '../print/usePrinter.ts';

/**
 * Print one or more slips (specs/v4 F8-06, F8-08). The button says what a tap
 * does (F8-04): Print slip when connected, Connect / Reconnect printer (then
 * prints) when not, Printing… while sending. Hidden without Web Bluetooth (F8-03).
 */
export function PrintButton({ orderIds, label = 'Print slip', large = false }: {
  orderIds: readonly string[];
  label?: string;
  /** The big button of "Ask" (F8-05, F8-08). */
  large?: boolean;
}) {
  const printer = usePrinter();
  const [sent, setSent] = useState<string | null>(null);
  const book = usePrintBook();
  const { status } = printer;
  if (status === 'unsupported') return null;
  // F8-11: one slip's print record on this phone, e.g. "Printed 2 times · last 9:41 AM".
  const record = orderIds.length === 1 && orderIds[0] ? book.printed[orderIds[0]] : undefined;
  const waiting = orderIds.length === 1 && book.waiting.some((w) => w.orderId === orderIds[0]);

  const text =
    status === 'printing' ? 'Printing…'
    : status === 'connecting' ? 'Connecting…'
    : status === 'none' ? 'Connect printer'
    : status === 'disconnected' ? 'Reconnect printer'
    : label;

  async function tap() {
    setSent(null);
    const n = await printOrders(orderIds, { tap: true });
    if (n > 0) setSent(n === 1 ? 'Slip sent to the printer.' : `${n} slips sent to the printer.`);
  }

  return (
    <div className="print-action stack" role="group" aria-label="Print" data-status={status}>
      <button type="button" className={large ? undefined : 'secondary'} disabled={status === 'printing' || status === 'connecting'}
        onClick={() => void tap()}>
        {text}
      </button>
      {status !== 'connected' && status !== 'printing' && <p className="small muted">{printerStatusText(printer)}</p>}
      {status === 'error' && printer.error && <p className="error" role="alert">{printer.error}</p>}
      {sent && (status === 'connected' || status === 'printing') && <p className="notice" role="status">{sent}</p>}
      {waiting && <p className="small muted" data-testid="print-record">Waiting for the printer</p>}
      {!waiting && record && (
        <p className="small muted" data-testid="print-record">
          {record.printCount === 1 ? 'Printed once' : `Printed ${record.printCount} times`} · last{' '}
          {formatManilaDate(record.printedAt) === formatManilaDate(new Date()) ? formatManilaTime(record.printedAt) : formatManilaDate(record.printedAt)}
        </p>
      )}
    </div>
  );
}
