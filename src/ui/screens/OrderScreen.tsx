/**
 * Order screen (HANDOFF §6.2). Typical sale: tap item(s) → tap the total bar
 * → tap Save on checkout. Tap = +1, long-press = set quantity.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react';
import { addProduct, dismissTip, getDb, useDayCloses, useProducts } from '../../data/index.ts';
import {
  MAX_CATEGORY_NAME,
  MAX_PRODUCT_NAME,
  cartGross,
  cartUnits,
  cartTotals,
  categoryColor,
  centavosToDisplay,
  closeReminderDue,
  hasOptions,
  lastAddedEntry,
  menuCategories,
  parsePesos,
  pricedMenu,
  quickAddSelection,
  readableColor,
  searchMenu,
  tilePrice,
  stepperName,
  unmarkedQtyOf,
  type Business,
  type CartEntry,
  type PricedProduct,
  type Product,
  type RemovedLine,
  type Settings,
} from '../../domain/index.ts';
import { useCurrentBusiness } from '../business/useCurrentBusiness.ts';
import { useCart, type EditTarget, type SavedNote } from '../cart/store.ts';
import { BackupReminder } from '../components/BackupReminder.tsx';
import { OptionSheet } from '../components/OptionSheet.tsx';
import { QtyStepper } from '../components/QtyStepper.tsx';
import { SaleTimeBanner } from '../components/SaleTime.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { usePress } from '../components/usePress.ts';
import { dayKeyNoon, errorMessage, formatManilaDate, formatMonthDay } from '../format.ts';
import { ROUTES, closeDayRoute, href, navigate, unpaidOrderRoute, slipRoute } from '../router.ts';
import { PrintButton } from '../components/PrintButton.tsx';
import { useAutoPrint } from '../print/autoPrint.ts';

function ProductButton({ product, color, inCart, onTap, onLongPress }: {
  product: PricedProduct;
  /** Its category's colour (F14-06). */
  color: string;
  inCart: number;
  onTap: () => void;
  onLongPress: () => void;
}) {
  const press = usePress(onTap, onLongPress);
  const withOptions = hasOptions(product);
  const price = tilePrice(product); // "from ₱69" for a product with options (F2-06, F14-07)
  return (
    <button type="button" className="product-tile" data-testid="product-tile" style={{ '--category-color': color } as CSSProperties} {...press}
      aria-label={`${product.name}, ${price}${inCart ? `, ${inCart} in order` : ''}`}
      aria-description={withOptions
        ? 'Tap to choose options. Long-press to add one with the usual options.'
        : 'Tap to add one. Long-press to set quantity.'}>
      {product.icon && <span className="product-tile-icon" aria-hidden="true">{product.icon}</span>}
      <span className="product-tile-name">{product.name}</span>
      <span className="product-tile-price">{price}</span>
      {product.needsPriceReview && <span className="price-dot" title="Check price in Products" aria-hidden="true" data-testid="price-dot" />}
      {inCart > 0 && <span className="product-tile-badge" aria-hidden="true">{inCart}</span>}
    </button>
  );
}

function SetQtySheet({ product, initial, onClose }: { product: PricedProduct; initial: number; onClose: () => void }) {
  const { dispatch } = useCart();
  const [qty, setQty] = useState(initial || 1);
  return (
    <Sheet title={product.name} onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        dispatch({ type: 'setProductQty', product, qty });
        onClose();
      }}>
        <QtyStepper label="Quantity" value={qty} onChange={setQty} />
        <div className="row">
          <button type="button" className="secondary grow" onClick={onClose}>Cancel</button>
          <button type="submit" className="grow">{qty === 0 ? 'Remove' : 'Set quantity'}</button>
        </div>
      </form>
    </Sheet>
  );
}

function CustomItemSheet({ categories, businessId, onClose }: { categories: string[]; businessId: string | undefined; onClose: () => void }) {
  const id = useId();
  const { dispatch } = useCart();
  const [price, setPrice] = useState('');
  const [name, setName] = useState('');
  const [qty, setQty] = useState(1);
  const [save, setSave] = useState(false);
  const [category, setCategory] = useState(categories[0] ?? '');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const priceCentavos = parsePesos(price);
    if (priceCentavos === null || priceCentavos === 0) return setError('Enter a price like 120 or 35.50.');
    if (save && !name.trim()) return setError('Enter a name to save it to products.');
    try {
      if (save) {
        const product = await addProduct(getDb(), { name, priceCentavos, category, ...(businessId ? { businessId } : {}) });
        dispatch({ type: 'add', product: { ...product, priceCentavos }, qty });
      } else {
        dispatch({ type: 'addCustom', input: { name, priceCentavos, qty } });
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Sheet title="Custom item" onClose={onClose}>
      <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
        <div className="field">
          <label htmlFor={`${id}-price`}>Price (₱)</label>
          <input id={`${id}-price`} value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal"
            placeholder="0.00" autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor={`${id}-name`}>Name {save ? '' : '(optional)'}</label>
          <input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_PRODUCT_NAME}
            placeholder="Custom item" autoComplete="off" />
        </div>
        <QtyStepper label="Quantity" value={qty} min={1} onChange={setQty} />
        <label className="check">
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
          Save to products
        </label>
        {save && (
          <div className="field">
            <label htmlFor={`${id}-category`}>Category</label>
            <input id={`${id}-category`} value={category} onChange={(e) => setCategory(e.target.value)}
              list={`${id}-cats`} maxLength={MAX_CATEGORY_NAME} autoComplete="off" />
            <datalist id={`${id}-cats`}>{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button type="button" className="secondary grow" onClick={onClose}>Cancel</button>
          <button type="submit" className="grow">Add to order</button>
        </div>
      </form>
    </Sheet>
  );
}

/** HANDOFF_v2 §4.2: after 8 PM Manila, until this phone closes today's business (specs/v4 F5-04). "Later" hides it until the next visit. */
function CloseReminder({ deviceId, businessId }: { deviceId: string; businessId: string | undefined }) {
  const closes = useDayCloses();
  const [later, setLater] = useState(false);
  if (!closes || later || !closeReminderDue(new Date(), closes, deviceId, businessId)) return null;
  return (
    <div className="reminder" role="region" aria-label="Close day reminder">
      <p>Today isn’t closed yet. Count the cash before you go.</p>
      <div className="row">
        <a className="button grow" href={href(ROUTES.close)}>Close day</a>
        <button type="button" className="secondary grow" onClick={() => setLater(true)}>Later</button>
      </div>
    </div>
  );
}

/**
 * HANDOFF_v3 E6: `[ − ] Milktea – Okinawa, 700ml ×2 [ + ]` for the most
 * recently added line. + adds one more of exactly that line; − takes one off,
 * and at ×1 removes it (with Undo) and moves to the previous line.
 */
function RepeatLastStepper({ entry }: { entry: CartEntry }) {
  const { dispatch } = useCart();
  const name = stepperName(entry);
  return (
    <div className="last-stepper" role="group" aria-label="Last added">
      <button type="button" className="secondary last-stepper-button" aria-label={`Decrease quantity of ${name}`}
        onClick={() => dispatch({ type: 'decreaseLast' })}>
        −
      </button>
      <span className="last-stepper-line" data-testid="last-line">
        <span className="last-stepper-name">{name}</span> <span className="last-stepper-qty">×{entry.qty}</span>
      </span>
      <button type="button" className="secondary last-stepper-button" aria-label={`Increase quantity of ${name}`}
        onClick={() => dispatch({ type: 'increaseLast' })}>
        +
      </button>
    </div>
  );
}

const UNDO_MS = 5000;

/** Shown for UNDO_MS after the stepper's − removes a line (the timer restarts for each removal). */
function UndoToast({ removed }: { removed: RemovedLine }) {
  const { dispatch } = useCart();
  useEffect(() => {
    const t = window.setTimeout(() => dispatch({ type: 'dismissUndo' }), UNDO_MS);
    return () => window.clearTimeout(t);
  }, [removed, dispatch]);
  return (
    <div className="undo-toast" role="status">
      <span>Removed {stepperName(removed.entry)}.</span>
      <button type="button" className="undo-toast-button" onClick={() => dispatch({ type: 'undoRemoval' })}>Undo</button>
    </div>
  );
}

/**
 * "Saved · Unpaid · Ate Joy · ₱238.00" after saving (specs/v4 F3-07), with the
 * slip one tap away. Stays until the next order starts or it is closed.
 */
function SavedToast({ note }: { note: SavedNote }) {
  const { dispatch } = useCart();
  // specs/v4 F8-05 "Ask": a large Print slip button with the confirmation.
  const ask = useAutoPrint() === 'ask';
  return (
    <>
      <div className="undo-toast saved-toast" role="status">
        <span>{note.message}</span>
        <a className="undo-toast-button" href={href(slipRoute(note.orderId))} onClick={() => dispatch({ type: 'dismissSaved' })}>View slip</a>
        <button type="button" className="undo-toast-close" aria-label="Close" onClick={() => dispatch({ type: 'dismissSaved' })}>✕</button>
      </div>
      {note.closeAgain && (
        // specs/v4 F9-09: a late entry went into a closed day; re-close it from here.
        <a className="button secondary saved-close-again" href={href(closeDayRoute(note.closeAgain.businessId, note.closeAgain.date))}
          onClick={() => dispatch({ type: 'dismissSaved' })}>
          Close {formatMonthDay(dayKeyNoon(note.closeAgain.date))} again
        </a>
      )}
      {ask && <div className="saved-print"><PrintButton orderIds={[note.orderId]} large /></div>}
    </>
  );
}

/** Grumpy's | Food Stall at the top of the order screen (specs/v4 F1-02). */
function BusinessSwitcher({ businesses, current, onPick, locked }: {
  businesses: Business[];
  current: Business;
  onPick: (b: Business) => void;
  /** Edit mode: an order never moves business (specs/v4 F4-06). */
  locked: boolean;
}) {
  return (
    <div className="business-switcher" role="group" aria-label="Business">
      {businesses.map((b) => (
        <button key={b.id} type="button" className="business-option" aria-pressed={b.id === current.id}
          disabled={locked && b.id !== current.id}
          style={{ '--business-color': readableColor(b.color) } as CSSProperties} onClick={() => onPick(b)}>
          {b.label}
        </button>
      ))}
    </div>
  );
}

/** "Editing Ate Joy's order · ₱238.00 · Cancel" (specs/v4 F4-06): the live total of the edited order. */
function EditBanner({ editing, netCentavos }: { editing: EditTarget; netCentavos: number }) {
  const { dispatch } = useCart();
  return (
    <section className="edit-banner" aria-label="Edit mode">
      <span>Editing {editing.customer}'s order · <strong>{centavosToDisplay(netCentavos)}</strong></span>
      <button type="button" className="secondary" onClick={() => {
        dispatch({ type: 'clear' });
        navigate(unpaidOrderRoute(editing.orderId), { replace: true });
      }}>
        Cancel
      </button>
    </section>
  );
}

/** One-time tips on first launch (specs/v4 F7-06); "Got it" remembers it on this phone. */
function Tip({ id, text, shown }: { id: string; text: string; shown: readonly string[] | undefined }) {
  if ((shown ?? []).includes(id)) return null;
  return (
    <div className="tip" role="note" aria-label="Tip">
      <span>{text}</span>
      <button type="button" className="secondary small-button" onClick={() => void dismissTip(getDb(), id)}>Got it</button>
    </div>
  );
}

const SWIPE_MIN_PX = 60;
/** The first tab: every product of the business (F2-05). */
const ALL = 'All';

export function OrderScreen({ settings }: { settings: Settings }) {
  const products = useProducts();
  const { business, businesses, loading: businessLoading, switchTo } = useCurrentBusiness();
  const { state, dispatch } = useCart();
  const [switchFor, setSwitchFor] = useState<Business | null>(null);
  const [query, setQuery] = useState('');
  const searchId = useId();
  const [category, setCategory] = useState<string | null>(null);
  const [qtyFor, setQtyFor] = useState<PricedProduct | null>(null);
  const [optionsFor, setOptionsFor] = useState<PricedProduct | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const editing = state.editing;

  // Edit mode stays on the order's business, also after a reload (F4-06).
  useEffect(() => {
    if (editing && business && business.id !== editing.businessId) void switchTo(editing.businessId);
  }, [editing, business, switchTo]);

  // Until the business is known, show no products: showing every product first and then the
  // business's menu moved tiles under the seller's finger (caught by a flaky E2E run, T4).
  const all = products === undefined || businessLoading ? [] : products;
  // The current business's menu, priced and named for it (F1-03). Every product belongs to a business (v4 T5).
  const list = business ? pricedMenu(all, business.id, business.categories) : [];
  const categories = business ? menuCategories(list, business.categories) : [];
  // Colours go by the business's own category list, so hiding a product never recolours the rest.
  const colorOrder = [...new Set([...(business?.categories ?? []), ...categories])];
  const colorOf = (c: string) => categoryColor(colorOrder, c);
  // Tabs: All first, then the business's categories that have products (F2-05). One category needs no tabs.
  const tabs = categories.length > 1 ? [ALL, ...categories] : [];
  const current = category && tabs.includes(category) ? category : ALL;
  const searching = query.trim() !== '';
  const visible = searching
    ? searchMenu(list, query) // the whole menu of this business, any category (F2-10)
    : current === ALL
      ? list
      : list.filter((p) => p.category === current);
  const units = cartUnits(state.cart);
  const last = lastAddedEntry(state.cart);
  const inCart = (p: Pick<Product, 'id'>) => state.cart.entries.filter((e) => e.productId === p.id).reduce((n, e) => n + e.qty, 0);

  const pickBusiness = (b: Business) => {
    if (b.id === business?.id) return;
    // A cart never mixes businesses (F1-05).
    if (units > 0) return setSwitchFor(b);
    setCategory(null);
    setQuery('');
    void switchTo(b.id);
  };

  const onSwipeEnd = (e: PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || tabs.length < 2 || searching) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(e.clientY - s.y) > Math.abs(dx) / 2) return;
    const i = tabs.indexOf(current) + (dx < 0 ? 1 : -1);
    const next = tabs[Math.min(tabs.length - 1, Math.max(0, i))];
    if (next) setCategory(next);
  };

  return (
    <main className="screen order-screen">
      {business && businesses.length > 1 && (
        <BusinessSwitcher businesses={businesses} current={business} onPick={pickBusiness} locked={editing !== undefined} />
      )}
      {business && businesses.length > 1 && !editing && <Tip id="switcher" text="↑ Switch businesses here." shown={settings.tipsShown} />}
      {editing && <EditBanner editing={editing} netCentavos={cartTotals(state.cart).netCentavos} />}
      {!editing && <SaleTimeBanner />}
      {/* F14-04: the switcher already names the business; the title stays for screen readers. */}
      <h1 className={businesses.length > 1 ? 'visually-hidden' : undefined}>{settings.businessName}</h1>
      <div className="order-top">
        <p className="muted small" data-testid="today">Today: {formatManilaDate(new Date())}</p>
        {list.length > 0 && (
          <div className="menu-search grow">
            <label htmlFor={searchId} className="visually-hidden">Search menu</label>
            <input id={searchId} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Search" autoComplete="off" enterKeyHint="search" />
          </div>
        )}
      </div>

      <BackupReminder />
      <CloseReminder deviceId={settings.deviceId} businessId={business?.id} />

      {tabs.length > 0 && !searching && (
        <div className="tabs" role="tablist" aria-label="Categories">
          {tabs.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={c === current} className="tab"
              onClick={() => setCategory(c)}>
              {c !== ALL && <span className="category-dot" aria-hidden="true" style={{ background: colorOf(c) }} />}
              {c}
            </button>
          ))}
        </div>
      )}

      <div className="product-grid" role={tabs.length > 0 && !searching ? 'tabpanel' : undefined}
        aria-label={searching ? 'Search results' : current}
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={onSwipeEnd}>
        {visible.map((p) => (
          <ProductButton key={p.id} product={p} color={colorOf(p.category)} inCart={inCart(p)}
            onTap={() => (hasOptions(p) ? setOptionsFor(p) : dispatch({ type: 'add', product: p }))}
            onLongPress={() => {
              if (!hasOptions(p)) return setQtyFor(p);
              const quick = quickAddSelection(p);
              if (quick) dispatch({ type: 'addConfigured', product: p, selection: quick, qty: 1 });
              else setOptionsFor(p); // a required group has no default
            }} />
        ))}
        <button type="button" className="product-tile custom-tile" onClick={() => setCustomOpen(true)}>
          + Custom item
        </button>
      </div>
      {searching && visible.length === 0 && (
        <p className="muted center">Nothing on the menu matches “{query.trim()}”.</p>
      )}
      {list.length === 0 && !businessLoading && products !== undefined && (
        <p className="muted center">No products yet. Use “+ Custom item”, or add products in the Products tab.</p>
      )}

      <div className="cart-bar">
        {!editing && <Tip id="unpaid" text="Pay later orders appear in Unpaid ↓" shown={settings.tipsShown} />}
        {state.saved && !state.undo && !editing && <SavedToast note={state.saved} />}
        {state.undo && <UndoToast removed={state.undo} />}
        {last && <RepeatLastStepper entry={last} />}
        {units > 0 ? (
          <button type="button" className="cart-bar-button" onClick={() => navigate(ROUTES.review)}>
            <span>{units} {units === 1 ? 'item' : 'items'} · <strong>{centavosToDisplay(cartGross(state.cart))}</strong></span>
            <span>Review ›</span>
          </button>
        ) : (
          <p className="cart-bar-empty">Tap a product to start an order</p>
        )}
      </div>

      {optionsFor && <OptionSheet product={optionsFor} onClose={() => setOptionsFor(null)} />}
      {qtyFor && <SetQtySheet product={qtyFor} initial={unmarkedQtyOf(state.cart, qtyFor.id)} onClose={() => setQtyFor(null)} />}
      {customOpen && <CustomItemSheet categories={categories} businessId={business?.id} onClose={() => setCustomOpen(false)} />}
      {switchFor && (
        <Sheet title={`Clear cart and switch to ${switchFor.label}?`} onClose={() => setSwitchFor(null)}>
          <p>The cart has {units} {units === 1 ? 'item' : 'items'} for {business?.label}. A cart is for one business only.</p>
          <div className="row">
            <button type="button" className="secondary grow" onClick={() => setSwitchFor(null)}>Keep cart</button>
            <button type="button" className="grow" onClick={() => {
              dispatch({ type: 'clear' });
              setCategory(null);
              setQuery('');
              void switchTo(switchFor.id);
              setSwitchFor(null);
            }}>
              Clear &amp; switch
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
