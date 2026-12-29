import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import {
  GUEST_CART_KEY,
  MAX_CART_QTY,
  apiAddCartItem,
  apiClearCart,
  apiGetCart,
  apiMergeGuestCart,
  apiRemoveCartItem,
  apiUpdateCartItem,
  clearGuestCart,
  computeGuestCartSummary,
  readGuestCart,
  writeGuestCart,
} from '../services/cartService.js';

const CartContext = createContext(null);

const EMPTY_CART = {
  items: [],
  item_count: 0,
  unique_items: 0,
  subtotal_minor: 0,
  discount_minor: 0,
  total_minor: 0,
  currency: 'INR',
  has_issues: false,
  warnings: [],
};

export function CartProvider({ children }) {
  const { isAuthenticated, isLoading: authLoading, accessToken } = useAuth();
  const [cart, setCart] = useState(() => {
    const guest = readGuestCart();
    return guest.length > 0 ? computeGuestCartSummary(guest) : EMPTY_CART;
  });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const mergedForToken = useRef(null);

  const showToast = useCallback((message, { type = 'success', actionTo = '/cart', actionLabel = 'View Cart' } = {}) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, type, actionTo, actionLabel });
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  const refreshCart = useCallback(async () => {
    if (!isAuthenticated || !accessToken) {
      const guest = readGuestCart();
      setCart(guest.length > 0 ? computeGuestCartSummary(guest) : EMPTY_CART);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await apiGetCart(accessToken);
      setCart(data);
    } catch (err) {
      setError(err.message || 'Could not load cart.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, accessToken]);

  // Flipkart / Myntra login flow: automatically merge guest localStorage cart into DB on login.
  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated || !accessToken) {
      mergedForToken.current = null;
      const guest = readGuestCart();
      setCart(guest.length > 0 ? computeGuestCartSummary(guest) : EMPTY_CART);
      return;
    }

    if (mergedForToken.current === accessToken) return;
    mergedForToken.current = accessToken;

    let cancelled = false;
    async function syncOnLogin() {
      setLoading(true);
      setError('');
      try {
        const guestItems = readGuestCart();
        if (guestItems.length > 0) {
          const merged = await apiMergeGuestCart(guestItems, accessToken);
          if (cancelled) return;
          clearGuestCart();
          setCart(merged);
          const mergedCount = guestItems.reduce((sum, x) => sum + Number(x.quantity || 0), 0);
          showToast(
            merged.warnings?.length > 0
              ? `Saved cart synced with adjustments (${merged.warnings[0]})`
              : `Merged ${mergedCount} saved ${mergedCount === 1 ? 'item' : 'items'} into your account cart!`,
            { type: merged.warnings?.length > 0 ? 'info' : 'success' }
          );
        } else {
          const serverCart = await apiGetCart(accessToken);
          if (cancelled) return;
          setCart(serverCart);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Could not sync your cart.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    syncOnLogin();
    return () => {
      cancelled = true;
    };
  }, [authLoading, isAuthenticated, accessToken, showToast]);

  // Sync guest cart across browser tabs.
  useEffect(() => {
    function handleStorage(event) {
      if (event.key !== GUEST_CART_KEY) return;
      if (isAuthenticated) return;
      const guest = readGuestCart();
      setCart(guest.length > 0 ? computeGuestCartSummary(guest) : EMPTY_CART);
    }
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [isAuthenticated]);

  const addToCart = useCallback(
    async (product, { selectedSize = '', quantity = 1, silent = false } = {}) => {
      const size = (selectedSize || '').trim();
      const qty = Math.max(1, Math.min(MAX_CART_QTY, Math.floor(Number(quantity) || 1)));
      setError('');

      if (!product?.id) {
        throw new Error('Invalid product.');
      }

      if (isAuthenticated && accessToken) {
        setBusy(true);
        try {
          const updated = await apiAddCartItem(
            { product_id: product.id, selected_size: size, quantity: qty },
            accessToken
          );
          setCart(updated);
          if (!silent) {
            showToast(`Added "${product.name}" to your cart.`);
          }
          return updated;
        } catch (err) {
          setError(err.message || 'Could not add item to cart.');
          if (!silent) showToast(err.message || 'Could not add item.', { type: 'error', actionTo: null });
          throw err;
        } finally {
          setBusy(false);
        }
      }

      // Guest mode — save in localStorage immediately (merges into DB upon login).
      const stock =
        product.stock_quantity === undefined || product.stock_quantity === null
          ? MAX_CART_QTY
          : Number(product.stock_quantity);
      if (stock <= 0) {
        const msg = `"${product.name}" is currently out of stock.`;
        if (!silent) showToast(msg, { type: 'error', actionTo: null });
        throw new Error(msg);
      }

      const maxAllowed = Math.min(stock, MAX_CART_QTY);
      const guest = readGuestCart();
      const existingIdx = guest.findIndex(
        (x) => x.product_id === product.id && (x.selected_size || '') === size
      );
      const currentQty = existingIdx >= 0 ? Number(guest[existingIdx].quantity || 0) : 0;
      const targetQty = currentQty + qty;
      if (targetQty > maxAllowed) {
        const msg = `Only ${maxAllowed} unit(s) of "${product.name}" can be added to your cart.`;
        if (!silent) showToast(msg, { type: 'error', actionTo: null });
        throw new Error(msg);
      }

      const primaryImage =
        product.images?.find((img) => img.is_primary)?.image_url ||
        product.images?.[0]?.image_url ||
        product.image_url ||
        null;

      const entry = {
        product_id: product.id,
        name: product.name,
        slug: product.slug || product.id,
        category: product.category || 'Mattress',
        image_url: primaryImage,
        selected_size: size,
        quantity: targetQty,
        unit_actual_price_minor: Number(product.actual_price_minor ?? 0),
        unit_discounted_price_minor: product.discounted_price_minor ?? null,
        unit_selling_price_minor: Number(
          product.selling_price_minor ?? product.discounted_price_minor ?? product.actual_price_minor ?? 0
        ),
        currency: product.currency || 'INR',
        stock_quantity: stock,
      };

      if (existingIdx >= 0) {
        guest[existingIdx] = entry;
      } else {
        guest.push(entry);
      }
      writeGuestCart(guest);
      const summary = computeGuestCartSummary(guest);
      setCart(summary);
      if (!silent) {
        showToast(`Added "${product.name}" to your cart.`);
      }
      return summary;
    },
    [isAuthenticated, accessToken, showToast]
  );

  const updateItemQuantity = useCallback(
    async (itemId, nextQuantity) => {
      setError('');
      const qty = Math.floor(Number(nextQuantity) || 0);

      if (isAuthenticated && accessToken) {
        setBusy(true);
        try {
          const updated = await apiUpdateCartItem(itemId, qty, accessToken);
          setCart(updated);
          return updated;
        } catch (err) {
          setError(err.message || 'Could not update quantity.');
          showToast(err.message || 'Could not update quantity.', { type: 'error', actionTo: null });
          throw err;
        } finally {
          setBusy(false);
        }
      }

      // Guest mode
      const guest = readGuestCart();
      const idx = guest.findIndex(
        (x) => `guest:${x.product_id}:${x.selected_size || ''}` === itemId
      );
      if (idx < 0) return cart;

      if (qty <= 0) {
        guest.splice(idx, 1);
      } else {
        const stock = Number(guest[idx].stock_quantity ?? MAX_CART_QTY);
        const maxAllowed = Math.min(stock, MAX_CART_QTY);
        if (qty > maxAllowed) {
          const msg = `Only ${maxAllowed} unit(s) available.`;
          showToast(msg, { type: 'error', actionTo: null });
          throw new Error(msg);
        }
        guest[idx] = { ...guest[idx], quantity: qty };
      }

      writeGuestCart(guest);
      const summary = guest.length > 0 ? computeGuestCartSummary(guest) : EMPTY_CART;
      setCart(summary);
      return summary;
    },
    [isAuthenticated, accessToken, cart, showToast]
  );

  const removeItem = useCallback(
    async (itemId) => {
      setError('');
      if (isAuthenticated && accessToken) {
        setBusy(true);
        try {
          const updated = await apiRemoveCartItem(itemId, accessToken);
          setCart(updated);
          return updated;
        } catch (err) {
          setError(err.message || 'Could not remove item.');
          throw err;
        } finally {
          setBusy(false);
        }
      }

      const guest = readGuestCart().filter(
        (x) => `guest:${x.product_id}:${x.selected_size || ''}` !== itemId
      );
      writeGuestCart(guest);
      const summary = guest.length > 0 ? computeGuestCartSummary(guest) : EMPTY_CART;
      setCart(summary);
      return summary;
    },
    [isAuthenticated, accessToken]
  );

  const clearCart = useCallback(async () => {
    setError('');
    if (isAuthenticated && accessToken) {
      setBusy(true);
      try {
        const updated = await apiClearCart(accessToken);
        setCart(updated);
        return updated;
      } finally {
        setBusy(false);
      }
    }
    clearGuestCart();
    setCart(EMPTY_CART);
    return EMPTY_CART;
  }, [isAuthenticated, accessToken]);

  // Reset cart state cleanly after a successful order placement (server already cleared DB cart).
  const markCartEmptied = useCallback(() => {
    clearGuestCart();
    setCart(EMPTY_CART);
  }, []);

  const value = useMemo(
    () => ({
      cart,
      itemCount: cart.item_count,
      loading,
      busy,
      error,
      isGuestCart: !isAuthenticated,
      refreshCart,
      addToCart,
      updateItemQuantity,
      removeItem,
      clearCart,
      markCartEmptied,
      showToast,
    }),
    [
      cart,
      loading,
      busy,
      error,
      isAuthenticated,
      refreshCart,
      addToCart,
      updateItemQuantity,
      removeItem,
      clearCart,
      markCartEmptied,
      showToast,
    ]
  );

  return (
    <CartContext.Provider value={value}>
      {children}
      {toast && (
        <div
          className={`cart-toast cart-toast-${toast.type}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
          <div className="cart-toast-actions">
            {toast.actionTo && (
              <Link to={toast.actionTo} className="cart-toast-link" onClick={dismissToast}>
                {toast.actionLabel}
              </Link>
            )}
            <button
              type="button"
              className="cart-toast-close"
              onClick={dismissToast}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used inside <CartProvider>');
  }
  return ctx;
}
