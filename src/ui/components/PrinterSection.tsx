import { useState } from 'react';
import { PRINTER_COPY } from '../../copy.ts';
import { printerStatusText, usePrinter } from '../print/usePrinter.ts';
import { Radio, Section } from '../screens/Settings.tsx';
import { setAutoPrint, useAutoPrint } from '../print/autoPrint.ts';
import type { AutoPrint } from '../../print/autoPrint.ts';
import { SlipLogos } from './SlipLogos.tsx';

/** Settings → Printer (specs/v4 F8-01..04). */
export function PrinterSection() {
  const printer = usePrinter();
  const { status, service } = printer;
  const [note, setNote] = useState<string | null>(null);
  const busy = status === 'connecting' || status === 'printing';
  const autoPrint = useAutoPrint();

  if (status === 'unsupported') {
    return (
      <Section title="Printer">
        <p className="notice" role="note">{PRINTER_COPY.needsChrome}</p>
        {/* The logo is saved with the business and syncs (D80), so any phone can set it. */}
        <SlipLogos />
      </Section>
    );
  }

  const testPrint = async () => {
    setNote(null);
    if (await service.testPrint()) setNote('Test slip sent.');
  };

  return (
    <Section title="Printer">
      <p role="status" data-testid="printer-status" data-status={status}>{printerStatusText(printer)}</p>
      {status === 'error' && printer.error && <p className="error" role="alert">{printer.error}</p>}
      {status === 'none' && (
        <>
          <p className="small muted">{PRINTER_COPY.connectHelp}</p>
          <button type="button" disabled={busy} onClick={() => void service.connect()}>Connect printer</button>
        </>
      )}
      {printer.printer && status !== 'connected' && status !== 'printing' && (
        <>
          {status === 'disconnected' && <p className="small muted">{PRINTER_COPY.reconnectHelp}</p>}
          <button type="button" disabled={busy} onClick={() => void service.reconnect()}>Reconnect printer</button>
        </>
      )}
      {(status === 'connected' || status === 'printing') && (
        <button type="button" disabled={busy} onClick={() => void testPrint()}>Test print</button>
      )}
      {note && status === 'connected' && <p className="notice" role="status">{note}</p>}
      {printer.printer && (
        <button type="button" className="secondary" disabled={busy} onClick={() => { setNote(null); void service.forget(); }}>
          Forget printer
        </button>
      )}
      <fieldset className="stack">
        <legend className="field-legend">Print after saving an order</legend>
        <Radio<AutoPrint> name="auto-print" value="off" current={autoPrint} onPick={setAutoPrint} label="Off" detail="Print from the slip when you need one." />
        <Radio<AutoPrint> name="auto-print" value="ask" current={autoPrint} onPick={setAutoPrint} label="Ask" detail="A big Print slip button after saving or paying." />
        <Radio<AutoPrint> name="auto-print" value="always" current={autoPrint} onPick={setAutoPrint} label="Always" detail="Prints right after saving or paying, when the printer is connected." />
      </fieldset>
      <SlipLogos />
    </Section>
  );
}
