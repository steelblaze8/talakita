import { useEffect } from 'react';
import { readableColor } from '../../domain/index.ts';
import { useCurrentBusiness } from './useCurrentBusiness.ts';

/** The current business's colour becomes the app's main colour (specs/v4 F14-02, F14-03). */
export function useBusinessTheme(): void {
  const { business } = useCurrentBusiness();
  const color = business ? readableColor(business.color) : undefined;
  useEffect(() => {
    if (!color) return;
    const root = document.documentElement.style;
    root.setProperty('--color-brand', color);
    root.setProperty('--color-brand-soft', `${color}1a`); // 10% of it
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }, [color]);
}
