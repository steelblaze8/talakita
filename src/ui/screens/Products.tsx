/** Products management (HANDOFF §6.7): add, edit, hide/show, reorder, share/import menu. */
import { useState } from 'react';
import { addProduct, getDb, reorder, setProductActive, updateProduct, useProducts, useSettings } from '../../data/index.ts';
import { centavosToDisplay, listCategories, priceRange, type Product } from '../../domain/index.ts';
import { ImportMenuButton, ShareMenuButton } from '../components/MenuTransfer.tsx';
import { OptionGroupsEditor } from '../components/OptionGroupsEditor.tsx';
import { ProductForm } from '../components/ProductForm.tsx';

/** "₱89.00" or "₱89.00 – ₱129.00" for products with options. */
function priceText(p: Product): string {
  const { min, max } = priceRange(p);
  return min === max ? centavosToDisplay(min) : `${centavosToDisplay(min)} – ${centavosToDisplay(max)}`;
}

/** New global order after moving `id` one step up/down within its own category. */
function moveWithinCategory(products: readonly Product[], id: string, dir: -1 | 1): string[] | null {
  const ids = products.map((p) => p.id);
  const i = ids.indexOf(id);
  const category = products[i]?.category;
  let j = i + dir;
  while (j >= 0 && j < products.length && products[j]?.category !== category) j += dir;
  if (i < 0 || j < 0 || j >= products.length) return null;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  return ids;
}

function ProductRow(props: { product: Product; products: readonly Product[]; categories: string[]; editing: boolean; onEdit: (id: string | null) => void }) {
  const { product: p, products, categories, editing, onEdit } = props;
  const db = getDb();
  const up = moveWithinCategory(products, p.id, -1);
  const down = moveWithinCategory(products, p.id, 1);

  if (editing) {
    return (
      <li className="list-row editing" aria-label={`Editing ${p.name}`}>
        <div className="stack grow">
          <ProductForm
            initial={p}
            categories={categories}
            submitLabel="Save"
            onSubmit={async (input) => {
              await updateProduct(db, p.id, input);
              onEdit(null);
            }}
            onCancel={() => onEdit(null)}
          />
          <OptionGroupsEditor product={p} />
          <div className="row">
            <button type="button" className="secondary grow" disabled={!up} onClick={() => up && void reorder(db, up)}
              aria-label={`Move ${p.name} up`}>
              ↑ Move up
            </button>
            <button type="button" className="secondary grow" disabled={!down} onClick={() => down && void reorder(db, down)}
              aria-label={`Move ${p.name} down`}>
              ↓ Move down
            </button>
          </div>
          <button type="button" className={p.active ? 'danger-outline' : 'secondary'}
            onClick={() => void setProductActive(db, p.id, !p.active)}>
            {p.active ? 'Hide from order screen' : 'Show on order screen'}
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className={`list-row ${p.active ? '' : 'is-hidden'}`}>
      <button type="button" className="row-button" onClick={() => onEdit(p.id)} aria-label={`Edit ${p.name}`}>
        <span>
          {p.name}
          {!p.active && <span className="tag">Hidden</span>}
        </span>
        <span className="amount">{priceText(p)}</span>
      </button>
    </li>
  );
}

export function Products() {
  const products = useProducts(true);
  const settings = useSettings();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  if (!products || !settings) return <main className="screen" aria-busy="true" />;
  const categories = listCategories(products);

  return (
    <main className="screen">
      <header className="screen-header">
        <h1>Products</h1>
        <p className="muted">
          {products.filter((p) => p.active).length} on the order screen
          {products.some((p) => !p.active) ? `, ${products.filter((p) => !p.active).length} hidden` : ''}
        </p>
      </header>

      {adding ? (
        <section className="card" aria-label="Add product">
          <ProductForm
            categories={categories}
            submitLabel="Add product"
            onSubmit={(input) => addProduct(getDb(), input)}
            onCancel={() => setAdding(false)}
          />
        </section>
      ) : (
        <button type="button" className="block" onClick={() => setAdding(true)}>
          + Add product
        </button>
      )}

      {products.length === 0 && <p className="muted center">No products yet. Add one, or import the menu.</p>}

      {categories.map((category) => (
        <section key={category} className="stack" aria-label={category}>
          <h2 className="section-title">{category}</h2>
          <ul className="list">
            {products
              .filter((p) => p.category === category)
              .map((p) => (
                <ProductRow key={p.id} product={p} products={products} categories={categories}
                  editing={editingId === p.id} onEdit={setEditingId} />
              ))}
          </ul>
        </section>
      ))}

      <section className="card stack" aria-label="Menu sharing">
        <h2 className="section-title">Share the menu with another phone</h2>
        <p className="muted small">
          {settings.menuOwner
            ? 'This is the main phone. Share the menu file, then import it on the other phone.'
            : 'The main phone manages the menu. Import its menu file to get the latest prices.'}
        </p>
        <div className="row wrap">
          <ShareMenuButton staffName={settings.staffName} className="secondary grow" />
          <ImportMenuButton className="secondary grow" />
        </div>
      </section>
    </main>
  );
}
