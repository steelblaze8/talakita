import type { CSSProperties } from 'react';
import type { Business } from '../../domain/index.ts';
import { readableColor } from '../../domain/index.ts';

/** "Grumpy's" in its colour: on slips, history rows and later unpaid rows and reports (specs/v4 F1-06). */
export function BusinessTag({ business }: { business: Pick<Business, 'label' | 'color'> | undefined }) {
  if (!business) return null;
  return (
    <span className="business-tag" style={{ '--business-color': readableColor(business.color) } as CSSProperties} data-testid="business-tag">
      {business.label}
    </span>
  );
}
