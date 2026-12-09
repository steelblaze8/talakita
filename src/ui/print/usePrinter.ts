/**
 * The app's one PrinterService (specs/v4 F8), backed by Web Bluetooth and
 * this phone's memory of the chosen printer, and a hook to read its state.
 */
import { useSyncExternalStore } from 'react';
import { PRINTER_COPY } from '../../copy.ts';
import { PrinterService, localPrinterMemory, type PrinterState } from '../../print/printerService.ts';
import { WebBluetoothPrinter } from '../../print/webBluetoothPrinter.ts';

let service: PrinterService | null = null;

export function printerService(): PrinterService {
  service ??= new PrinterService(new WebBluetoothPrinter(), localPrinterMemory());
  return service;
}

export function usePrinter(): PrinterState & { service: PrinterService } {
  const s = printerService();
  const state = useSyncExternalStore(s.subscribe, s.getState, s.getState);
  return { ...state, service: s };
}

/** F8-04: the connection status in words. */
export function printerStatusText({ status, printer }: PrinterState): string {
  const name = printer?.name ?? 'Printer';
  switch (status) {
    case 'unsupported':
      return PRINTER_COPY.needsChrome;
    case 'none':
      return 'No printer yet';
    case 'disconnected':
      return `${name}: not connected`;
    case 'connecting':
      return `Connecting to ${name}…`;
    case 'connected':
      return `${name}: connected`;
    case 'printing':
      return `${name}: printing…`;
    case 'error':
      return `${name}: problem`;
  }
}
