import { useOrder } from '../../data/index.ts';
import { buildSlip, type Settings } from '../../domain/index.ts';
import { OrderSlip } from '../components/OrderSlip.tsx';
import { ROUTES, navigate } from '../router.ts';

export function SlipScreen({ orderId, settings }: { orderId: string; settings: Settings }) {
  const data = useOrder(orderId);

  if (data === undefined) return <main className="screen" aria-busy="true" />;

  return (
    <main className="screen">
      {data === null ? (
        <p className="error" role="alert">This order could not be found.</p>
      ) : (
        <>
          {!data.order.voided && <p className="notice" role="status">Order saved.</p>}
          <OrderSlip slip={buildSlip(data.order, data.items, settings.businessName)} />
        </>
      )}
      <div className="cart-bar">
        <button type="button" className="cart-bar-button center" onClick={() => navigate(ROUTES.order)} autoFocus>
          New order
        </button>
      </div>
    </main>
  );
}
