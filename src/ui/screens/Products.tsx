/** Products management (HANDOFF §6.7): add, edit, hide/show, reorder, share/import menu. */
import { useId, useState, type CSSProperties } from 'react';
import {
  addProduct,
  confirmPrice,
  getDb,
  reorder,
  setProductActive,
  updateProduct,
  useProducts,
  useSettings,
} from '../../data/index.ts';
import {
  readableColor,
  countPricesToCheck,
  listCategories,
  priceSummary,
  searchMenu,
  type Business,
  type Product,
} from '../../domain/index.ts';
import { useCurrentBusiness } from '../business/useCurrentBusiness.ts';
import { ImportMenuButton, ShareMenuButton } from '../components/MenuTransfer.tsx';
import { OptionGroupsEditor } from '../components/OptionGroupsEditor.tsx';
import { ProductForm } from '../components/ProductForm.tsx';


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

function ProductRow(props: {
  product: Product;
  products: readonly Product[];
  categories: string[];
  businesses: Business[];
  editing: boolean;
  onEdit: (id: string | null) => void;
}) {
  const { product: p, products, categories, businesses, editing, onEdit } = props;
  const db = getDb();
  const up = moveWithinCategory(products, p.id, -1);
  const down = moveWithinCategory(products, p.id, 1);

  if (editing) {
    return (
      <li className="list-row editing" aria-label={`Editing ${p.name}`}>
        <div className="stack grow">
          {p.needsPriceReview && (
            <div className="price-banner">
              <span>Price not checked yet ({priceSummary(p, businesses)})</span>
              <button type="button" className="secondary small-button" onClick={() => void confirmPrice(db, p.id)}>
                Price is correct
              </button>
            </div>
          )}
          <ProductForm
            initial={p}
            categories={categories}
            businesses={businesses}
            defaultBusinessId={undefined}
            submitLabel="Save"
            onSubmit={async ({ offers, ...fields }) => {
              await updateProduct(db, p.id, { ...fields, perBusiness: offers });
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
          {p.needsPriceReview && <span className="tag tag-warn">Check price</span>}
        </span>
        <span className="amount">{priceSummary(p, businesses)}</span>
      </button>
    </li>
  );
}

export function Products() {
  const products = useProducts(true);
  const settings = useSettings();
  const { business: current, businesses } = useCurrentBusiness();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [soldAt, setSoldAt] = useState<string | null>(null);

  if (!products || !settings) return <main className="screen" aria-busy="true" />;
  const categories = listCategories(products);
  // F13-04. The product being edited stays, even if its new name no longer matches.
  const found = new Set(searchMenu(products, query).map((p) => p.id));
  const shown = products.filter((p) => p.id === editingId || (found.has(p.id) && (soldAt === null || p.perBusiness[soldAt]?.available)));
  const toCheck = countPricesToCheck(products);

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
            businesses={businesses}
            defaultBusinessId={current?.id}
            submitLabel="Add product"
            onSubmit={({ offers, ...fields }) => addProduct(getDb(), { ...fields, offers })}
            onCancel={() => setAdding(false)}
          />
        </section>
      ) : (
        <button type="button" className="block" onClick={() => setAdding(true)}>
          + Add product
        </button>
      )}

      {toCheck > 0 && (
        <p className="price-banner stacked" role="status">
          {toCheck} {toCheck === 1 ? 'price' : 'prices'} to check
          <span className="block small">Tap a product marked “Check price”.</span>
        </p>
      )}


      {products.length === 0 && <p className="muted center">No products yet. Add one, or import the menu.</p>}

      {products.length > 0 && (
        <div className="menu-search">
          <label htmlFor={searchId} className="visually-hidden">Search products</label>
          <input id={searchId} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products" autoComplete="off" enterKeyHint="search" />
        </div>
      )}
      {products.length > 0 && businesses.length > 1 && (
        <div className="chips" role="group" aria-label="Business filter">
          <button type="button" className="chip" aria-pressed={soldAt === null} onClick={() => setSoldAt(null)}>All</button>
          {businesses.map((b) => (
            <button key={b.id} type="button" className="chip" aria-pressed={soldAt === b.id} style={{ '--business-color': readableColor(b.color) } as CSSProperties}
              onClick={() => setSoldAt(b.id)}>
              {b.label}
            </button>
          ))}
        </div>
      )}
      {products.length > 0 && shown.length === 0 && <p className="muted center">No products match.</p>}

      {categories.filter((c) => shown.some((p) => p.category === c)).map((category) => (
        <section key={category} className="stack" aria-label={category}>
          <h2 className="section-title">{category}</h2>
          <ul className="list">
            {shown
              .filter((p) => p.category === category)
              .map((p) => (
                <ProductRow key={p.id} product={p} products={products} categories={categories} businesses={businesses}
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
