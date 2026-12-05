/**
 * Option groups editor inside a product (HANDOFF_v2 §2.6): add, edit,
 * reorder and hide groups and options. A group is hidden by hiding all its
 * options; options are never deleted once saved (old orders keep snapshots
 * anyway, but hiding keeps "Sales by option" names recognisable).
 */
import { useId, useState } from 'react';
import { getDb, updateProduct } from '../../data/index.ts';
import {
  basePrice,
  MAX_GROUP_NAME,
  MAX_OPTION_NAME,
  centavosToDisplay,
  centavosToPlain,
  parsePesos,
  priceRange,
  sortedGroups,
  type OptionGroup,
  type Product,} from '../../domain/index.ts';
import { errorMessage } from '../format.ts';

interface DraftOption {
  id: string;
  name: string;
  price: string;
  isDefault: boolean;
  active: boolean;
  /** Not saved yet: may be removed instead of hidden. */
  isNew: boolean;
}

interface DraftGroup {
  id: string;
  name: string;
  required: boolean;
  multi: boolean;
  options: DraftOption[];
  isNew: boolean;
}

const newId = () => crypto.randomUUID();

function toDraft(p: Product): DraftGroup[] {
  return sortedGroups(p).map((g) => ({
    id: g.id,
    name: g.name,
    required: g.required,
    multi: g.multi,
    isNew: false,
    options: g.options.map((o) => ({
      id: o.id,
      name: o.name,
      price: centavosToPlain(o.priceDeltaCentavos),
      isDefault: !!o.isDefault,
      active: o.active,
      isNew: false,
    })),
  }));
}

/** Draft → OptionGroup[]; a string is the first price problem. */
function fromDraft(groups: readonly DraftGroup[]): OptionGroup[] | string {
  const out: OptionGroup[] = [];
  for (const [gi, g] of groups.entries()) {
    const options = [];
    for (const o of g.options) {
      const priceDeltaCentavos = o.price.trim() === '' ? 0 : parsePesos(o.price);
      if (priceDeltaCentavos === null) return `${g.name || 'Group'}: enter a price like 20 or 10.50 for ${o.name || 'each option'}.`;
      options.push({ id: o.id, name: o.name, priceDeltaCentavos, active: o.active, ...(o.isDefault ? { isDefault: true } : {}) });
    }
    out.push({ id: g.id, name: g.name, required: g.required, multi: g.multi, sortOrder: gi, options });
  }
  return out;
}

function move<T>(list: readonly T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= list.length) return [...list];
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

export function OptionGroupsEditor({ product }: { product: Product }) {
  const id = useId();
  const [groups, setGroups] = useState<DraftGroup[]>(() => toDraft(product));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const draft = fromDraft(groups);
  const range = typeof draft === 'string' ? null : priceRange({ priceCentavos: basePrice(product), optionGroups: draft });

  const setGroup = (gi: number, patch: Partial<DraftGroup>) =>
    setGroups((gs) => gs.map((g, i) => (i === gi ? { ...g, ...patch } : g)));
  const setOption = (gi: number, oi: number, patch: Partial<DraftOption>) =>
    setGroups((gs) =>
      gs.map((g, i) => {
        if (i !== gi) return g;
        let options = g.options.map((o, j) => (j === oi ? { ...o, ...patch } : o));
        // Only one default in a choose-one group.
        if (patch.isDefault && !g.multi) options = options.map((o, j) => (j === oi ? o : { ...o, isDefault: false }));
        return { ...g, options };
      }),
    );

  async function save() {
    if (typeof draft === 'string') return setStatus({ ok: false, text: draft });
    setBusy(true);
    try {
      await updateProduct(getDb(), product.id, { optionGroups: draft });
      setGroups((gs) => gs.map((g) => ({ ...g, isNew: false, options: g.options.map((o) => ({ ...o, isNew: false })) })));
      setStatus({ ok: true, text: 'Options saved.' });
    } catch (e) {
      setStatus({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack option-editor" aria-label={`Options for ${product.name}`}>
      <h3 className="section-title">Options</h3>
      {groups.length === 0 && (
        <p className="muted small">No options: one tap adds it. Add a group for sizes, flavors or add-ons.</p>
      )}

      {groups.map((g, gi) => {
        const allHidden = g.options.length > 0 && g.options.every((o) => !o.active);
        return (
          <fieldset key={g.id} className="card stack option-editor-group" aria-label={`Option group ${g.name || gi + 1}`}>
            <div className="field">
              <label htmlFor={`${id}-g${gi}`}>Group name</label>
              <input id={`${id}-g${gi}`} value={g.name} maxLength={MAX_GROUP_NAME} placeholder="e.g. Size"
                onChange={(e) => setGroup(gi, { name: e.target.value })} autoComplete="off" />
            </div>
            <div className="segmented" role="radiogroup" aria-label={`${g.name || 'Group'}: how many`}>
              <button type="button" role="radio" aria-checked={!g.multi}
                onClick={() => setGroup(gi, { multi: false, options: g.options.map((o, j) => ({ ...o, isDefault: o.isDefault && g.options.findIndex((x) => x.isDefault) === j })) })}>
                Choose one
              </button>
              <button type="button" role="radio" aria-checked={g.multi} onClick={() => setGroup(gi, { multi: true })}>
                Choose several
              </button>
            </div>
            <label className="check">
              <input type="checkbox" checked={g.required} onChange={(e) => setGroup(gi, { required: e.target.checked })} />
              Required (must choose before adding)
            </label>

            <ul className="stack option-editor-options">
              {g.options.map((o, oi) => (
                <li key={o.id} className={`option-editor-option ${o.active ? '' : 'is-hidden'}`}>
                  <div className="row">
                    <div className="field grow">
                      <label htmlFor={`${id}-g${gi}o${oi}`}>Option</label>
                      <input id={`${id}-g${gi}o${oi}`} value={o.name} maxLength={MAX_OPTION_NAME} placeholder="e.g. 700ml"
                        onChange={(e) => setOption(gi, oi, { name: e.target.value })} autoComplete="off" />
                    </div>
                    <div className="field option-price-field">
                      <label htmlFor={`${id}-g${gi}p${oi}`}>+ Price (₱)</label>
                      <input id={`${id}-g${gi}p${oi}`} value={o.price} inputMode="decimal" placeholder="0.00"
                        onChange={(e) => setOption(gi, oi, { price: e.target.value })} autoComplete="off" />
                    </div>
                  </div>
                  <div className="row wrap">
                    <label className="check">
                      <input type="checkbox" checked={o.isDefault}
                        onChange={(e) => setOption(gi, oi, { isDefault: e.target.checked })} />
                      Default
                    </label>
                    <button type="button" className="secondary small-button" aria-label={`Move ${o.name || 'option'} up`}
                      disabled={oi === 0} onClick={() => setGroup(gi, { options: move(g.options, oi, -1) })}>↑</button>
                    <button type="button" className="secondary small-button" aria-label={`Move ${o.name || 'option'} down`}
                      disabled={oi === g.options.length - 1} onClick={() => setGroup(gi, { options: move(g.options, oi, 1) })}>↓</button>
                    {o.isNew ? (
                      <button type="button" className="secondary small-button push-right"
                        onClick={() => setGroup(gi, { options: g.options.filter((_, j) => j !== oi) })}>
                        Remove
                      </button>
                    ) : (
                      <button type="button" className="secondary small-button push-right"
                        onClick={() => setOption(gi, oi, { active: !o.active, isDefault: o.active ? false : o.isDefault })}>
                        {o.active ? `Hide ${o.name}` : `Show ${o.name}`}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <button type="button" className="secondary"
              onClick={() => setGroup(gi, { options: [...g.options, { id: newId(), name: '', price: '', isDefault: false, active: true, isNew: true }] })}>
              + Add option to {g.name || 'group'}
            </button>
            <div className="row wrap">
              <button type="button" className="secondary small-button" disabled={gi === 0}
                aria-label={`Move group ${g.name} up`} onClick={() => setGroups((gs) => move(gs, gi, -1))}>↑ Group</button>
              <button type="button" className="secondary small-button" disabled={gi === groups.length - 1}
                aria-label={`Move group ${g.name} down`} onClick={() => setGroups((gs) => move(gs, gi, 1))}>↓ Group</button>
              {g.isNew ? (
                <button type="button" className="secondary small-button push-right"
                  onClick={() => setGroups((gs) => gs.filter((_, i) => i !== gi))}>Remove group</button>
              ) : (
                <button type="button" className="secondary small-button push-right"
                  onClick={() => setGroup(gi, { options: g.options.map((o) => ({ ...o, active: allHidden, isDefault: allHidden ? o.isDefault : false })) })}>
                  {allHidden ? 'Show group' : 'Hide group'}
                </button>
              )}
            </div>
          </fieldset>
        );
      })}

      <button type="button" className="secondary"
        onClick={() => setGroups((gs) => [...gs, { id: newId(), name: '', required: false, multi: false, options: [], isNew: true }])}>
        + Add option group
      </button>

      <p className="muted" data-testid="price-range">
        {range
          ? range.min === range.max
            ? `Price: ${centavosToDisplay(range.min)}`
            : `Price: ${centavosToDisplay(range.min)} – ${centavosToDisplay(range.max)}`
          : 'Price: check the option prices'}
      </p>
      {status && (
        <p className={status.ok ? 'notice' : 'error'} role={status.ok ? 'status' : 'alert'}>
          {status.text}
        </p>
      )}
      <button type="button" disabled={busy} onClick={() => void save()}>
        Save options
      </button>
    </section>
  );
}
