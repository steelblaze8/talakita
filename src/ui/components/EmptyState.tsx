import type { ReactNode } from 'react';
import { ROUTES, href } from '../router.ts';

/** An empty list: a picture, what will show here, and the way to the order screen (specs/v4 F14-09). */
export function EmptyState({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <section className="empty-state">
      <span className="empty-icon" aria-hidden="true">{icon}</span>
      <p className="empty-title">{title}</p>
      <p className="muted">{children}</p>
      <a className="button" href={href(ROUTES.order)}>Take an order</a>
    </section>
  );
}
