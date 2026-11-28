import { useId } from 'react';
import { MAX_QTY } from '../../domain/index.ts';

interface Props {
  label: string;
  value: number;
  min?: number;
  onChange: (qty: number) => void;
}

/** − [n] + with a typeable number in the middle. */
export function QtyStepper({ label, value, min = 0, onChange }: Props) {
  const id = useId();
  const set = (n: number) => onChange(Math.min(MAX_QTY, Math.max(min, Number.isFinite(n) ? Math.floor(n) : min)));
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="stepper">
        <button type="button" className="secondary" aria-label={`${label}: less`} onClick={() => set(value - 1)}
          disabled={value <= min}>
          −
        </button>
        <input id={id} inputMode="numeric" pattern="[0-9]*" value={String(value)}
          onChange={(e) => set(Number(e.target.value.replace(/\D/g, '') || 0))} />
        <button type="button" className="secondary" aria-label={`${label}: more`} onClick={() => set(value + 1)}
          disabled={value >= MAX_QTY}>
          +
        </button>
      </div>
    </div>
  );
}
