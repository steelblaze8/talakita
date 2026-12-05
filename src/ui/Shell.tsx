import { useUnpaidCount } from '../data/index.ts';
import type { Settings } from '../domain/index.ts';
import { CartProvider } from './cart/CartProvider.tsx';
import { AdvancedSection } from './components/AdvancedSection.tsx';
import { AppSections } from './components/AppSection.tsx';
import { BusinessesSection } from './components/BusinessesSection.tsx';
import { CloudSyncSection } from './components/CloudSyncSection.tsx';
import { SyncChip } from './components/SyncChip.tsx';
import { DataSections } from './components/DataSection.tsx';
import { ROUTES, href, parseLocation, useRoute, type Location, type Route } from './router.ts';
import { Review } from './screens/Review.tsx';
import { CloseDay } from './screens/CloseDay.tsx';
import { History } from './screens/History.tsx';
import { OrderScreen } from './screens/OrderScreen.tsx';
import { Products } from './screens/Products.tsx';
import { Reports } from './screens/Reports.tsx';
import { SettingsScreen } from './screens/Settings.tsx';
import { SlipScreen } from './screens/SlipScreen.tsx';
import { Unpaid } from './screens/Unpaid.tsx';

const NAV: { route: Route; label: string; matches: Location['name'][] }[] = [
  { route: ROUTES.order, label: 'Order', matches: ['order', 'review', 'slip'] },
  { route: ROUTES.unpaid, label: 'Unpaid', matches: ['unpaid'] },
  { route: ROUTES.history, label: 'History', matches: ['history'] },
  { route: ROUTES.reports, label: 'Reports', matches: ['reports', 'close'] },
  { route: ROUTES.products, label: 'Products', matches: ['products'] },
  { route: ROUTES.settings, label: 'Settings', matches: ['settings'] },
];

function Screen({ location, settings }: { location: Location; settings: Settings }) {
  switch (location.name) {
    case 'review':
      return <Review />;
    case 'history':
      return <History />;
    case 'unpaid':
      return <Unpaid />;
    case 'products':
      return <Products />;
    case 'slip':
      return <SlipScreen orderId={location.orderId} settings={settings} justSaved />;
    case 'orderDetail':
      return <SlipScreen orderId={location.orderId} settings={settings} justSaved={false} from={location.from} />;
    case 'reports':
      return <Reports />;
    case 'close':
      return <CloseDay settings={settings} />;
    case 'settings':
      return (
        <SettingsScreen
          settings={settings}
          extra={
            <>
              <BusinessesSection />
              <CloudSyncSection businessName={settings.businessName} />
              <DataSections />
              <AdvancedSection />
              <AppSections />
            </>
          }
        />
      );
    case 'order':
      return <OrderScreen settings={settings} />;
  }
}

export function Shell({ settings }: { settings: Settings }) {
  const location = parseLocation(useRoute());
  const unpaid = useUnpaidCount() ?? 0;

  return (
    <CartProvider>
      <div className="shell">
        <SyncChip deviceId={settings.deviceId} />
        <Screen location={location} settings={settings} />
        <nav className="bottom-nav" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.route} href={href(n.route)} aria-current={n.matches.includes(location.name) || (location.name === 'orderDetail' && n.matches.includes(location.from)) ? 'page' : undefined}
              aria-describedby={n.route === ROUTES.unpaid && unpaid > 0 ? 'unpaid-count' : undefined}>
              {n.label}
              {n.route === ROUTES.unpaid && unpaid > 0 && (
                <>
                  {/* The count is described, not named, so the tab stays "Unpaid" (specs/v4 F4-01). */}
                  <span className="nav-badge" data-testid="unpaid-badge" aria-hidden="true">{unpaid}</span>
                  <span id="unpaid-count" hidden>{unpaid} unpaid {unpaid === 1 ? 'order' : 'orders'}</span>
                </>
              )}
            </a>
          ))}
        </nav>
      </div>
    </CartProvider>
  );
}
