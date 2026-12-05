import { useProducts } from '../../data/index.ts';
import { MenuCsvImport } from './MenuCsvImport.tsx';

/** Settings → Advanced (specs/v4 F7-03): the CSV menu import, moved here from Products. */
export function AdvancedSection() {
  const products = useProducts(true);
  return (
    <section className="card stack" aria-label="Advanced">
      <h2 className="section-title">Advanced</h2>
      {products ? <MenuCsvImport products={products} /> : <div aria-busy="true" />}
    </section>
  );
}
