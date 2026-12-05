/** The business the app is showing (specs/v4 F1-03, F1-04), shared by the order and checkout screens. */
import { getDb, setCurrentBusiness, useBusinesses, useLastBusinessId, useProducts } from '../../data/index.ts';
import { resolveBusinessId, type Business } from '../../domain/index.ts';

export interface CurrentBusiness {
  /** undefined while loading or when the phone has no businesses (then the app behaves as before v4). */
  business: Business | undefined;
  businesses: Business[];
  loading: boolean;
  switchTo: (id: string) => Promise<void>;
}

export function useCurrentBusiness(): CurrentBusiness {
  const businesses = useBusinesses();
  const lastId = useLastBusinessId();
  const products = useProducts(true);
  const loading = businesses === undefined || lastId === undefined || products === undefined;
  const id = loading ? undefined : resolveBusinessId(lastId ?? undefined, businesses, products);
  return {
    business: businesses?.find((b) => b.id === id),
    businesses: businesses ?? [],
    loading,
    switchTo: (next) => setCurrentBusiness(getDb(), next),
  };
}
