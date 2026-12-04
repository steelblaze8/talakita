import { useState } from 'react';
import { useBusinesses, useOrder } from '../../data/index.ts';
import { buildSlip, type Settings } from '../../domain/index.ts';
import { OrderSlip } from '../components/OrderSlip.tsx';
import { VoidSheet } from '../components/VoidSheet.tsx';
import { ROUTES, href, navigate } from '../router.ts';

/**
 * One order's slip. `justSaved`: shown right after Save (with "New order").
 * Otherwise opened from History (with "Back to history").
 */
export function SlipScreen({ orderId, settings, justSaved }: { orderId: string; settings: Settings; justSaved: boolean }) {
  const data = useOrder(orderId);
  const businesses = useBusinesses();
  const [voiding, setVoiding] = useState(false);

  if (data === undefined) return <main className="screen" aria-busy="true" />;

  return (
    <main className="screen slip-screen">
      {!justSaved && <a href={href(ROUTES.history)} className="link">‹ Back to history</a>}
      {data === null ? (
        <p className="error" role="alert">This order could not be found.</p>
      ) : (
        <>
          {justSaved && !data.order.voided && <p className="notice" role="status">Order saved.</p>}
          <OrderSlip slip={buildSlip(data.order, data.items, settings.businessName)}
            business={businesses?.find((b) => b.id === data.order.businessId)} />
          {!data.order.voided && (
            <button type="button" className="danger-outline" onClick={() => setVoiding(true)}>
              Void order…
            </button>
          )}
          {voiding && <VoidSheet order={data.order} onClose={() => setVoiding(false)} />}
        </>
      )}
      {justSaved && (
        <div className="cart-bar">
          <button type="button" className="cart-bar-button center" onClick={() => navigate(ROUTES.order)} autoFocus>
            New order
          </button>
        </div>
      )}
    </main>
  );
}
