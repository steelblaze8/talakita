// Scratchpad for poking at the domain module by hand. Edit freely, then run:
//   node scripts/try-domain.ts
import {
  centavosToDisplay as peso,
  computeChange,
  computeOrder,
  estimateTax,
  manilaDateKey,
  parsePesos,
  createOrder,
  ordersCsv,
} from '../src/domain/index.ts';

// 1. Price input parsing
console.log('parsePesos("1,234.50") =', parsePesos('1,234.50'));
console.log('parsePesos("1.234")    =', parsePesos('1.234'), '(rejected: 3 decimals)');

// 2. Senior/PWD discount — case A from the spec
const totals = computeOrder([
  { productName: 'Pancit', unitPriceCentavos: parsePesos('120')!, qty: 1, discountType: 'senior' },
  { productName: 'Iced tea', unitPriceCentavos: parsePesos('35')!, qty: 2, discountType: 'none' },
]);
console.log('\nCase A:', { gross: peso(totals.grossCentavos), discount: peso(totals.discountCentavos), net: peso(totals.netCentavos) });

// 3. Change
console.log('Change from ₱200:', computeChange(20_000, totals.netCentavos));
console.log('Change from ₱100:', computeChange(10_000, totals.netCentavos));

// 4. Manila day boundary
console.log('\n2026-03-31T16:30Z in Manila is', manilaDateKey('2026-03-31T16:30:00Z'));

// 5. Tax estimate
let n = 0;
const { order } = createOrder(
  {
    deviceId: 'dev-a',
    staffName: "Ana's phone",
    lines: [{ productName: 'Big catering', unitPriceCentavos: 150_000_00, qty: 1, discountType: 'none' }],
  },
  { now: '2026-05-15T04:00:00.000Z', newId: () => `id-${++n}` },
);
console.log('\n3% estimate Q2 2026:', estimateTax([order], 'percentage3', 'gross', { year: 2026, quarter: 2 }));

// 6. CSV output (open the printed text in a .csv file to check in Excel)
console.log('\n' + ordersCsv([order], { fromKey: '2026-04-01', toKey: '2026-06-30' }));
