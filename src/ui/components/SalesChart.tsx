import { useState } from 'react';
import { centavosToDisplay, type SalesBar } from '../../domain/index.ts';

/** Up to a week every bar is labelled; after that about six of them, so labels don't collide. */
const labelEvery = (bars: number): number => (bars <= 7 ? 1 : Math.ceil(bars / 6));

/**
 * Sold over the period (specs/v4 F12-06): one bar per hour, day or month. The
 * line above reads out the tapped (or hovered) bar, and the best one until then.
 */
export function SalesChart({ bars }: { bars: readonly SalesBar[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  if (bars.length === 0) return null;
  const best = bars.reduce((a, b) => (b.netCentavos > a.netCentavos ? b : a));
  const shown = bars.find((b) => b.key === picked);
  const max = Math.max(1, best.netCentavos);
  return (
    <div className="sales-chart" role="group" aria-label="Sold over time">
      <p className="small" data-testid="chart-readout" aria-live="polite">
        <span className="muted">{shown ? shown.fullLabel : `Best: ${best.fullLabel}`}</span> <strong>{centavosToDisplay((shown ?? best).netCentavos)}</strong>
      </p>
      <div className="chart-bars">
        {bars.map((b, i) => (
          <button key={b.key} type="button" className="chart-column" aria-pressed={b.key === picked}
            aria-label={`${b.fullLabel}: ${centavosToDisplay(b.netCentavos)}`}
            onClick={() => setPicked(b.key)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setPicked(b.key)} onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(null)}>
            <span className="chart-plot"><span className="chart-bar" style={{ height: `${(b.netCentavos / max) * 100}%` }} /></span>
            <span className="chart-label">{i % labelEvery(bars.length) === 0 ? b.label : ''}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
