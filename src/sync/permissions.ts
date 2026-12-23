/**
 * What staff phones may write (HANDOFF_E9 roles; specs/v4 F6-06). One list for
 * Dexie Cloud's member permissions and the FakeCloud, so both agree.
 *
 * Dexie Cloud permissions are per table and field: they can't say "only while
 * the order is unpaid". The app's order rules (isAllowedOrderChange) keep paid
 * orders locked on every phone; the FakeCloud also enforces it in tests.
 */

/** Tables staff may add rows to. Products, businesses and settings stay owner-only. */
export const STAFF_TABLES = ['orders', 'orderItems', 'dayCloses', 'phoneSyncs', 'paymentGroups'] as const;

/** Order fields staff may change on any order: void and print. */
export const ORDER_VOID_FIELDS = ['voided', 'voidReason', 'voidedAt', 'printStatus', 'updatedAt'] as const;

/** Order fields staff may also change while the order is unpaid: totals, customer, payment (F4). */
export const ORDER_UNPAID_FIELDS = [
  ...ORDER_VOID_FIELDS,
  'grossCentavos',
  'discountCentavos',
  'netCentavos',
  'customerLabel',
  'paymentStatus',
  'paidAt',
  'paymentGroupId',
  'cashReceivedCentavos',
  'changeCentavos',
  'paymentMethod', // F10
  'note', // F11
] as const;

/** Item fields staff may change while its order is unpaid: quantity, Senior/PWD, soft-remove (F4-07), note (F11-05). */
export const ITEM_EDIT_FIELDS = ['qty', 'discountType', 'lineTotalCentavos', 'discountCentavos', 'removed', 'note', 'updatedAt'] as const;
