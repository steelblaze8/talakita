import { ROUTES, type Route } from '../router.ts';

/** 24×24 line drawings for the bottom bar (specs/v4 F14-05). */
const PATHS: Partial<Record<Route, string>> = {
  [ROUTES.order]: 'M4 5h2l2.2 10h9.6L20 8H7M9.5 19.5h.01M16.5 19.5h.01',
  [ROUTES.unpaid]: 'M12 7v5l3 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z',
  [ROUTES.history]: 'M8.5 6H20M8.5 12H20M8.5 18H20M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  [ROUTES.reports]: 'M4 20h16M7 16.5v-5M12 16.5v-10M17 16.5v-7',
  [ROUTES.products]: 'M4 4h6.5v6.5H4ZM13.5 4H20v6.5h-6.5ZM4 13.5h6.5V20H4ZM13.5 13.5H20V20h-6.5Z',
  [ROUTES.settings]: 'M4 7h8M17 7h3M4 17h3M12 17h8M14.5 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM9.5 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
};

export function NavIcon({ route }: { route: Route }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-testid="nav-icon">
      <path d={PATHS[route]} />
    </svg>
  );
}
