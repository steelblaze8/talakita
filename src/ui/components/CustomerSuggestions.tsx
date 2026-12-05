import { useCustomerSuggestions } from '../../data/index.ts';
import { cleanCustomerLabel } from '../../domain/index.ts';

/** "Ate Joy", "Kuya Ben": recent customers matching what's typed (specs/v4 F3-03). Tapping one fills the field. */
export function CustomerSuggestions({ query, onPick }: { query: string; onPick: (label: string) => void }) {
  const found = useCustomerSuggestions(query);
  const typed = cleanCustomerLabel(query).toLowerCase();
  const shown = (found ?? []).filter((label) => label.toLowerCase() !== typed);
  if (shown.length === 0) return null;
  return (
    <div className="chips" role="group" aria-label="Recent customers">
      {shown.map((label) => (
        <button key={label} type="button" className="chip" onClick={() => onPick(label)}>
          {label}
        </button>
      ))}
    </div>
  );
}
