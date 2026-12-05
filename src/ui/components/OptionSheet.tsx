/**
 * Choose options for a product (HANDOFF_v2 §2.5): one section per group with
 * large chips (radio behaviour for choose-one, toggles for choose-several),
 * defaults preselected, live unit price, quantity, and an Add button that
 * stays disabled, saying what's missing, until required groups are chosen.
 */
import { useState } from 'react';
import {
  activeOptions,
  centavosToDisplay,
  defaultSelection,
  missingRequired,
  multiplyCentavos,
  selectionProblems,
  sortedGroups,
  unitPriceFor,
  type OptionGroup,
  type OptionSelection,
  type PricedProduct,
} from '../../domain/index.ts';
import { useCart } from '../cart/store.ts';
import { QtyStepper } from './QtyStepper.tsx';
import { Sheet } from './Sheet.tsx';

function groupHint(g: OptionGroup): string {
  if (g.multi) return g.required ? 'Choose at least one' : 'Optional · choose any';
  return g.required ? 'Choose one' : 'Optional · choose one';
}

function toggle(sel: OptionSelection, g: OptionGroup, optionId: string): OptionSelection {
  const chosen = sel[g.id] ?? [];
  const on = chosen.includes(optionId);
  let next: readonly string[];
  if (g.multi) next = on ? chosen.filter((id) => id !== optionId) : [...chosen, optionId];
  // Choose-one: tapping the chosen chip clears it only when the group is optional.
  else next = on ? (g.required ? chosen : []) : [optionId];
  return { ...sel, [g.id]: next };
}

export function OptionSheet({ product, onClose }: { product: PricedProduct; onClose: () => void }) {
  const { dispatch } = useCart();
  const [sel, setSel] = useState<OptionSelection>(() => defaultSelection(product));
  const [qty, setQty] = useState(1);

  const missing = missingRequired(product, sel);
  const valid = selectionProblems(product, sel).length === 0;
  const unit = unitPriceFor(product, sel);

  return (
    <Sheet title={product.name} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          dispatch({ type: 'addConfigured', product, selection: sel, qty });
          onClose();
        }}
      >
        {sortedGroups(product).map((g) => {
          const options = activeOptions(g);
          if (options.length === 0) return null;
          return (
            <fieldset key={g.id} className="option-group">
              <legend>
                {g.name} <span className="muted small">{groupHint(g)}</span>
              </legend>
              <div className="chips" role="group" aria-label={g.name}>
                {options.map((o) => {
                  const on = (sel[g.id] ?? []).includes(o.id);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      className="chip"
                      aria-pressed={on}
                      onClick={() => setSel((s) => toggle(s, g, o.id))}
                    >
                      <span>{o.name}</span>
                      {o.priceDeltaCentavos > 0 && (
                        <span className="chip-price">+{centavosToDisplay(o.priceDeltaCentavos)}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}

        <p className="option-price" aria-live="polite">
          <span data-testid="option-unit-price">{centavosToDisplay(unit)}</span> each
          {qty > 1 && <> · {centavosToDisplay(multiplyCentavos(unit, qty))} for {qty}</>}
        </p>

        <QtyStepper label="Quantity" value={qty} min={1} onChange={setQty} />

        {missing.length > 0 && (
          <p className="muted" role="status">
            Choose {missing.join(' and ')} to add.
          </p>
        )}
        <div className="row">
          <button type="button" className="secondary grow" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="grow" disabled={!valid}>
            Add to order
          </button>
        </div>
      </form>
    </Sheet>
  );
}
