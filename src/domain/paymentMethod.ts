/** How a sale was paid (specs/v4 F10). Cash is stored as no method, like every sale before F10. */
import type { Order, PaymentMethod } from './types.ts';

export const PAYMENT_METHODS: readonly PaymentMethod[] = ['cash', 'gcash', 'maya'];

export const PAYMENT_METHOD_LABEL: Readonly<Record<PaymentMethod, string>> = { cash: 'Cash', gcash: 'GCash', maya: 'Maya' };

/** The method of a paid order, or undefined while it is unpaid. */
export function paymentMethodOf(o: Partial<Pick<Order, 'paymentStatus' | 'paymentMethod'>>): PaymentMethod | undefined {
  return o.paymentStatus === 'unpaid' ? undefined : (o.paymentMethod ?? 'cash');
}

/** Paid by GCash or Maya: money that never reached the cash box (F10-05). */
export const isCashless = (o: Partial<Pick<Order, 'paymentStatus' | 'paymentMethod'>>): boolean => {
  const m = paymentMethodOf(o);
  return m !== undefined && m !== 'cash';
};

/** The field to store: nothing for cash (F10-03). */
export const methodField = (method: PaymentMethod | undefined): { paymentMethod?: PaymentMethod } =>
  method === undefined || method === 'cash' ? {} : { paymentMethod: method };
