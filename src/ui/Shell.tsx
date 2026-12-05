import type { Settings } from '../domain/index.ts';
import { CartProvider } from './cart/CartProvider.tsx';
import { AppSections } from './components/AppSection.tsx';
import { BusinessesSection } from './components/BusinessesSection.tsx';
import { CloudSyncSection } from './components/CloudSyncSection.tsx';
import { SyncChip } from './components/SyncChip.tsx';
import { DataSections } from './components/DataSection.tsx';
import { ROUTES, href, parseLocation, useRoute, type Location, type Route } from './router.ts';
import { Checkout } from './screens/Checkout.tsx';
import { CloseDay } from './screens/CloseDay.tsx';
import { History } from './screens/History.tsx';
import { OrderScreen } from './screens/OrderScreen.tsx';
import { Products } from './screens/Products.tsx';
import { Reports } from './screens/Reports.tsx';
import { SettingsScreen } from './screens/Settings.tsx';
import { SlipScreen } from './screens/SlipScreen.tsx';

const NAV: { route: Route; label: string; matches: Location['name'][] }[] = [
  { route: ROUTES.order, label: 'Order', matches: ['order', 'checkout', 'slip'] },
  { route: ROUTES.history, label: 'History', matches: ['history', 'orderDetail'] },
  { route: ROUTES.reports, label: 'Reports', matches: ['reports', 'close'] },
  { route: ROUTES.products, label: 'Products', matches: ['products'] },
  { route: ROUTES.settings, label: 'Settings', matches: ['settings'] },
];

function Screen({ location, settings }: { location: Location; settings: Settings }) {
  switch (location.name) {
    case 'checkout':
      return <Checkout />;
    case 'history':
      return <History />;
    case 'products':
      return <Products />;
    case 'slip':
      return <SlipScreen orderId={location.orderId} settings={settings} justSaved />;
    case 'orderDetail':
      return <SlipScreen orderId={location.orderId} settings={settings} justSaved={false} />;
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

  return (
    <CartProvider>
      <div className="shell">
        <SyncChip deviceId={settings.deviceId} />
        <Screen location={location} settings={settings} />
        <nav className="bottom-nav" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.route} href={href(n.route)} aria-current={n.matches.includes(location.name) ? 'page' : undefined}>
              {n.label}
            </a>
          ))}
        </nav>
      </div>
    </CartProvider>
  );
}
