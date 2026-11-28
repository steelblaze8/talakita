import { useEffect, useMemo, useReducer, type ReactNode } from 'react';
import { CartContext, cartReducer, loadCartState, saveCartState } from './store.ts';

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, undefined, loadCartState);
  useEffect(() => saveCartState(state), [state]);
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <CartContext value={value}>{children}</CartContext>;
}
