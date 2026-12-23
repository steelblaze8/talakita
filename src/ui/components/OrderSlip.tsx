import { centavosToDisplay, type Business, type SlipModel } from '../../domain/index.ts';
import { BusinessTag } from './BusinessTag.tsx';

/** On-screen renderer of the slip model (Phase 2 adds text/image renderers). */
export function OrderSlip({ slip, business }: { slip: SlipModel; business?: Pick<Business, 'label' | 'color'> | undefined }) {
  return (
    <article className={`slip ${slip.voided ? 'is-voided' : ''}`} aria-label={slip.title}>
      <header className="slip-head">
        <h2 className="slip-business">{slip.businessName}</h2>
        <BusinessTag business={business} />
        <p className="slip-title">{slip.title}</p>
        <p className="slip-meta">
          <span>{slip.dateTime}</span>
          <span>#{slip.orderRef}</span>
        </p>
        <p className="slip-meta">{slip.staffName}</p>
        {slip.customer && <p className="slip-meta slip-customer" data-testid="slip-customer">Customer: {slip.customer}</p>}
      </header>

      {slip.voided && (
        <p className="slip-void" role="note">
          VOIDED{slip.voidReason ? `: ${slip.voidReason}` : ''}
        </p>
      )}

      <ul className="slip-lines">
        {slip.lines.map((l, i) => (
          <li key={i}>
            <div className="slip-row">
              <span>{l.qty} × {l.name}</span>
              <span className="amount">{centavosToDisplay(l.lineTotalCentavos)}</span>
            </div>
            {l.qty > 1 && <div className="slip-sub">@ {centavosToDisplay(l.unitPriceCentavos)}</div>}
            {l.note && <div className="slip-sub">Note: {l.note}</div>}
            {l.discount && (
              <div className="slip-row slip-sub">
                <span>{l.discount.label}</span>
                <span className="amount">−{centavosToDisplay(l.discount.amountCentavos)}</span>
              </div>
            )}
          </li>
        ))}
      </ul>

      {slip.note && <p data-testid="slip-note">Note: {slip.note}</p>}

      <dl className="slip-totals">
        {slip.discountCentavos > 0 && (
          <>
            <dt>Gross</dt>
            <dd>{centavosToDisplay(slip.grossCentavos)}</dd>
            <dt>Discount</dt>
            <dd>−{centavosToDisplay(slip.discountCentavos)}</dd>
          </>
        )}
        <dt className="due">Amount due</dt>
        <dd className="due" data-testid="slip-amount-due">{centavosToDisplay(slip.netCentavos)}</dd>
        {slip.cashCentavos !== undefined && slip.changeCentavos !== undefined && (
          <>
            <dt>Cash</dt>
            <dd>{centavosToDisplay(slip.cashCentavos)}</dd>
            <dt>Change</dt>
            <dd data-testid="slip-change">{centavosToDisplay(slip.changeCentavos)}</dd>
          </>
        )}
      </dl>

      <p className={`slip-status ${slip.status === 'UNPAID' ? 'is-unpaid' : 'is-paid'}`} data-testid="slip-status">{slip.status}</p>
      {slip.paidBy && <p className="slip-together" data-testid="slip-paid-by">{slip.paidBy}</p>}
      {slip.paidTogether && <p className="slip-together" data-testid="slip-paid-together">{slip.paidTogether}</p>}

      <p className="slip-powered-by" data-testid="slip-powered-by">{slip.poweredBy}</p>
      <footer className="slip-footer" data-testid="slip-footer">{slip.footer}</footer>
    </article>
  );
}
