"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Lang, CopyKey } from "@/lib/i18n";
import { copy } from "@/lib/i18n";
import {
  clearSession,
  readStoredToken,
  readStoredUser,
  saveSession,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
} from "@/lib/auth";
import { authApi, cartApi } from "@/lib/services";
import { ApiError } from "@/lib/api";
import { getPrimaryImageUrl } from "@/lib/format";
import type {
  CartItemView,
  CartResponse,
  GuestCartItem,
  ProductDetail,
  StudioSnapshot,
  UserResponse,
  UserRole,
} from "@/lib/types";
import ToastViewport, { type ToastMessage } from "./Toast";

const GUEST_CART_KEY = "diy-guest-cart-v1";
const WISHLIST_KEY = "diy-wishlist";
const COMPARE_KEY = "diy-compare";
const LANG_KEY = "diy-lang";
const DARK_KEY = "diy-dark";

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isValidLang(value: string | null): value is Lang {
  return value === "en" || value === "hi" || value === "hinglish";
}

function guestItemsToCartResponse(items: GuestCartItem[]): CartResponse {
  let subtotal = 0;
  let discount = 0;
  let itemCount = 0;
  let currency = "INR";
  const mapped: CartItemView[] = items.map((g, idx) => {
    const qty = Math.max(1, g.quantity || 1);
    const lineActual = g.unit_actual_price_minor * qty;
    const lineSelling = g.unit_selling_price_minor * qty;
    const lineDiscount = Math.max(0, lineActual - lineSelling);
    subtotal += lineActual;
    discount += lineDiscount;
    itemCount += qty;
    if (idx === 0 && g.currency) currency = g.currency;
    return {
      id: `guest:${g.product_id}::${g.selected_size}`,
      product_id: g.product_id,
      name: g.name,
      slug: g.slug,
      category: g.category,
      image_url: g.image_url,
      selected_size: g.selected_size,
      quantity: qty,
      unit_actual_price_minor: g.unit_actual_price_minor,
      unit_discounted_price_minor: g.unit_discounted_price_minor,
      unit_selling_price_minor: g.unit_selling_price_minor,
      line_actual_minor: lineActual,
      line_discount_minor: lineDiscount,
      line_selling_minor: lineSelling,
      currency: g.currency || "INR",
      stock_quantity: g.stock_quantity,
      is_active: true,
      is_available: g.stock_quantity > 0,
      stock_issue: g.stock_quantity <= 0 ? "Currently out of stock." : null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  });
  return {
    items: mapped,
    item_count: itemCount,
    unique_items: mapped.length,
    subtotal_minor: subtotal,
    discount_minor: discount,
    total_minor: Math.max(0, subtotal - discount),
    currency,
    has_issues: mapped.some((i) => Boolean(i.stock_issue)),
    warnings: [],
  };
}

const EMPTY_CART: CartResponse = {
  items: [],
  item_count: 0,
  unique_items: 0,
  subtotal_minor: 0,
  discount_minor: 0,
  total_minor: 0,
  currency: "INR",
  has_issues: false,
  warnings: [],
};

// ---------------- Toast + App Preferences Context ----------------
type AppCtx = {
  lang: Lang;
  setLang: (v: Lang) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
  t: (k: CopyKey) => string;
  wishlist: string[];
  toggleWish: (id: string) => void;
  compare: string[];
  toggleCompare: (id: string) => void;
  clearCompare: () => void;
  notify: (message: string, tone?: ToastMessage["tone"]) => void;
};

const AppContext = createContext<AppCtx | null>(null);

// ---------------- Auth Context ----------------
type AuthCtx = {
  user: UserResponse | null;
  role: UserRole | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  loginWithSession: (token: string, user: UserResponse) => void;
  logout: () => void;
  refreshUser: () => Promise<UserResponse | null>;
};

const AuthContext = createContext<AuthCtx | null>(null);

// ---------------- Cart Context ----------------
type CartCtx = {
  cart: CartResponse;
  cartLoading: boolean;
  itemCount: number;
  cartError: string;
  refreshCart: () => Promise<void>;
  addProductToCart: (product: ProductDetail, selectedSize?: string, quantity?: number) => Promise<boolean>;
  addStudioToCart: (snapshot: StudioSnapshot) => Promise<boolean>;
  updateCartItemQty: (itemId: string, quantity: number) => Promise<boolean>;
  removeCartItem: (itemId: string) => Promise<boolean>;
  clearCart: () => Promise<boolean>;
};

const CartContext = createContext<CartCtx | null>(null);

function ProvidersInner({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [lang, setLangState] = useState<Lang>("en");
  const [dark, setDarkState] = useState(false);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [compare, setCompare] = useState<string[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimersRef = useRef<Map<number, number>>(new Map());
  const nextToastIdRef = useRef(1);

  // Auth state
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const sessionVersionRef = useRef(0);

  // Cart state
  const [guestItems, setGuestItems] = useState<GuestCartItem[]>([]);
  const [serverCart, setServerCart] = useState<CartResponse>(EMPTY_CART);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartError, setCartError] = useState("");
  const mergedForTokenRef = useRef<string | null>(null);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastMessage["tone"] = "info") => {
      const id = nextToastIdRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  // Safe single-pass hydration from localStorage (prevents StrictMode wipe race)
  useEffect(() => {
    try {
      const storedLang = window.localStorage.getItem(LANG_KEY);
      if (isValidLang(storedLang)) setLangState(storedLang);
      const storedDark = window.localStorage.getItem(DARK_KEY);
      if (storedDark === "true" || storedDark === "false") {
        setDarkState(storedDark === "true");
      }
      const w = safeParseJson<unknown>(window.localStorage.getItem(WISHLIST_KEY), []);
      if (Array.isArray(w)) setWishlist(w.filter((x): x is string => typeof x === "string"));

      const c = safeParseJson<unknown>(window.localStorage.getItem(COMPARE_KEY), []);
      if (Array.isArray(c)) setCompare(c.filter((x): x is string => typeof x === "string").slice(0, 3));

      const gc = safeParseJson<unknown>(window.localStorage.getItem(GUEST_CART_KEY), []);
      if (Array.isArray(gc)) {
        setGuestItems(
          gc.filter(
            (x): x is GuestCartItem =>
              Boolean(x) &&
              typeof x === "object" &&
              typeof (x as GuestCartItem).product_id === "string" &&
              typeof (x as GuestCartItem).quantity === "number",
          ),
        );
      }

      const token = readStoredToken();
      const cachedUser = readStoredUser();
      if (token) {
        setAccessToken(token);
        if (cachedUser) setUser(cachedUser);
      } else {
        setAuthLoading(false);
      }
    } catch {
      setAuthLoading(false);
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist preferences ONLY after hydration completes
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(LANG_KEY, lang);
    } catch {}
    document.documentElement.lang = lang === "hi" ? "hi" : "en";
  }, [hydrated, lang]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(DARK_KEY, String(dark));
    } catch {}
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [hydrated, dark]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlist));
    } catch {}
  }, [hydrated, wishlist]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(COMPARE_KEY, JSON.stringify(compare));
    } catch {}
  }, [hydrated, compare]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(guestItems));
    } catch {}
  }, [hydrated, guestItems]);

  const logout = useCallback(() => {
    sessionVersionRef.current += 1;
    mergedForTokenRef.current = null;
    clearSession();
    setAccessToken(null);
    setUser(null);
    setServerCart(EMPTY_CART);
    setCartError("");
  }, []);

  const loginWithSession = useCallback((token: string, nextUser: UserResponse) => {
    sessionVersionRef.current += 1;
    saveSession(token, nextUser);
    setAccessToken(token);
    setUser(nextUser);
    setAuthLoading(false);
  }, []);

  const refreshUser = useCallback(async (): Promise<UserResponse | null> => {
    const token = readStoredToken();
    if (!token) {
      logout();
      return null;
    }
    const version = sessionVersionRef.current;
    try {
      const fresh = await authApi.me({ token });
      if (sessionVersionRef.current !== version) return null;
      saveSession(token, fresh);
      setAccessToken(token);
      setUser(fresh);
      return fresh;
    } catch (err) {
      if (sessionVersionRef.current !== version) return null;
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        logout();
      }
      return null;
    }
  }, [logout]);

  // Verify token with /api/v1/auth/me once hydrated
  useEffect(() => {
    if (!hydrated) return;
    if (!accessToken) {
      setAuthLoading(false);
      return;
    }
    let active = true;
    const version = sessionVersionRef.current;
    const ctrl = new AbortController();
    authApi
      .me({ token: accessToken, signal: ctrl.signal })
      .then((fresh) => {
        if (!active || sessionVersionRef.current !== version) return;
        saveSession(accessToken, fresh);
        setUser(fresh);
      })
      .catch((err) => {
        if (!active || sessionVersionRef.current !== version) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          logout();
        }
      })
      .finally(() => {
        if (active && sessionVersionRef.current === version) {
          setAuthLoading(false);
        }
      });
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [hydrated, accessToken, logout]);

  // Cross-tab auth sync
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== TOKEN_STORAGE_KEY && e.key !== USER_STORAGE_KEY) return;
      const token = readStoredToken();
      const storedUser = readStoredUser();
      sessionVersionRef.current += 1;
      if (!token) {
        mergedForTokenRef.current = null;
        setAccessToken(null);
        setUser(null);
        setServerCart(EMPTY_CART);
      } else {
        setAccessToken(token);
        setUser(storedUser);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Load & merge server cart when authenticated
  const refreshCart = useCallback(async () => {
    if (!accessToken) {
      setCartError("");
      return;
    }
    setCartLoading(true);
    setCartError("");
    try {
      const next = await cartApi.get({ token: accessToken, onUnauthorized: logout });
      setServerCart(next);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setCartError(err instanceof Error ? err.message : "Could not load your cart.");
      }
    } finally {
      setCartLoading(false);
    }
  }, [accessToken, logout]);

  useEffect(() => {
    if (!hydrated || !accessToken) return;
    if (mergedForTokenRef.current === accessToken) return;

    let cancelled = false;
    const ctrl = new AbortController();

    async function syncCart() {
      setCartLoading(true);
      setCartError("");
      try {
        if (guestItems.length > 0) {
          const merged = await cartApi.merge(
            guestItems.map((g) => ({
              product_id: g.product_id,
              selected_size: g.selected_size || undefined,
              quantity: g.quantity,
            })),
            { token: accessToken, signal: ctrl.signal, onUnauthorized: logout },
          );
          if (cancelled) return;
          mergedForTokenRef.current = accessToken;
          setGuestItems([]);
          setServerCart(merged);
          if (merged.warnings.length > 0) {
            notify(merged.warnings[0], "info");
          }
        } else {
          const fetched = await cartApi.get({
            token: accessToken,
            signal: ctrl.signal,
            onUnauthorized: logout,
          });
          if (cancelled) return;
          mergedForTokenRef.current = accessToken;
          setServerCart(fetched);
        }
      } catch (err) {
        if (cancelled) return;
        // Do NOT mark mergedForTokenRef on failure so transient network errors retry.
        if (err instanceof Error && !(err instanceof DOMException && err.name === "AbortError")) {
          setCartError(err.message);
        }
      } finally {
        if (!cancelled) setCartLoading(false);
      }
    }

    syncCart();
    return () => {
      cancelled = true;
      ctrl.abort();
    };
    // Intentionally sync once per accessToken change (plus initial guestItems snapshot).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, accessToken, logout]);

  const addProductToCart = useCallback(
    async (product: ProductDetail, selectedSize = "", quantity = 1): Promise<boolean> => {
      const size = selectedSize.trim();
      const qty = Math.max(1, Math.min(20, Math.floor(quantity)));
      if (!accessToken) {
        setGuestItems((prev) => {
          const idx = prev.findIndex(
            (i) => i.product_id === product.id && i.selected_size === size,
          );
          const maxStock = Math.max(0, Math.min(20, product.stock_quantity));
          if (maxStock <= 0) {
            notify(`'${product.name}' is currently out of stock.`, "error");
            return prev;
          }
          if (idx >= 0) {
            const copyItems = [...prev];
            copyItems[idx] = {
              ...copyItems[idx],
              quantity: Math.min(maxStock, copyItems[idx].quantity + qty),
            };
            return copyItems;
          }
          return [
            ...prev,
            {
              product_id: product.id,
              selected_size: size,
              quantity: Math.min(maxStock, qty),
              name: product.name,
              slug: product.slug,
              category: product.category,
              image_url: getPrimaryImageUrl(product) || null,
              unit_actual_price_minor: product.actual_price_minor,
              unit_discounted_price_minor: product.discounted_price_minor,
              unit_selling_price_minor: product.selling_price_minor,
              currency: product.currency || "INR",
              stock_quantity: product.stock_quantity,
            },
          ];
        });
        notify(`Added ${product.name} to your bag`, "success");
        return true;
      }

      try {
        const updated = await cartApi.addItem(
          { product_id: product.id, selected_size: size || undefined, quantity: qty },
          { token: accessToken, onUnauthorized: logout },
        );
        setServerCart(updated);
        notify(`Added ${product.name} to your bag`, "success");
        return true;
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not add item to bag.", "error");
        return false;
      }
    },
    [accessToken, logout, notify],
  );

  const addStudioToCart = useCallback(
    async (snapshot: StudioSnapshot): Promise<boolean> => {
      if (!accessToken) {
        notify("Please sign in to save custom mattresses to your bag.", "error");
        return false;
      }
      try {
        const updated = await cartApi.addStudio(snapshot, {
          token: accessToken,
          onUnauthorized: logout,
        });
        setServerCart(updated);
        notify("Custom mattress added to your bag", "success");
        return true;
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not add custom mattress.", "error");
        return false;
      }
    },
    [accessToken, logout, notify],
  );

  const updateCartItemQty = useCallback(
    async (itemId: string, quantity: number): Promise<boolean> => {
      if (!accessToken || itemId.startsWith("guest:")) {
        setGuestItems((prev) => {
          if (quantity <= 0) {
            return prev.filter((g) => `guest:${g.product_id}::${g.selected_size}` !== itemId);
          }
          return prev.map((g) =>
            `guest:${g.product_id}::${g.selected_size}` === itemId
              ? { ...g, quantity: Math.min(Math.max(1, g.stock_quantity || 20), Math.min(20, quantity)) }
              : g,
          );
        });
        return true;
      }
      try {
        const updated = await cartApi.updateItem(itemId, quantity, {
          token: accessToken,
          onUnauthorized: logout,
        });
        setServerCart(updated);
        return true;
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not update quantity.", "error");
        return false;
      }
    },
    [accessToken, logout, notify],
  );

  const removeCartItem = useCallback(
    async (itemId: string): Promise<boolean> => {
      if (!accessToken || itemId.startsWith("guest:")) {
        setGuestItems((prev) => prev.filter((g) => `guest:${g.product_id}::${g.selected_size}` !== itemId));
        notify("Removed from bag", "info");
        return true;
      }
      try {
        const updated = await cartApi.removeItem(itemId, {
          token: accessToken,
          onUnauthorized: logout,
        });
        setServerCart(updated);
        notify("Removed from bag", "info");
        return true;
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not remove item.", "error");
        return false;
      }
    },
    [accessToken, logout, notify],
  );

  const clearCart = useCallback(async (): Promise<boolean> => {
    if (!accessToken) {
      setGuestItems([]);
      return true;
    }
    try {
      const updated = await cartApi.clear({ token: accessToken, onUnauthorized: logout });
      setServerCart(updated);
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not clear bag.", "error");
      return false;
    }
  }, [accessToken, logout, notify]);

  const effectiveCart = useMemo(
    () => (accessToken ? serverCart : guestItemsToCartResponse(guestItems)),
    [accessToken, serverCart, guestItems],
  );

  const toggleWish = useCallback(
    (id: string) => {
      setWishlist((prev) => {
        const exists = prev.includes(id);
        notify(exists ? "Removed from wishlist" : "Saved to wishlist", "info");
        return exists ? prev.filter((x) => x !== id) : [...prev, id];
      });
    },
    [notify],
  );

  const toggleCompare = useCallback(
    (id: string) => {
      setCompare((prev) => {
        if (prev.includes(id)) return prev.filter((x) => x !== id);
        if (prev.length >= 3) {
          notify("You can compare up to 3 mattresses at once.", "info");
          return prev;
        }
        return [...prev, id];
      });
    },
    [notify],
  );

  const appValue = useMemo<AppCtx>(
    () => ({
      lang,
      setLang: setLangState,
      dark,
      setDark: setDarkState,
      t: (k: CopyKey) => copy[lang][k] ?? copy.en[k],
      wishlist,
      toggleWish,
      compare,
      toggleCompare,
      clearCompare: () => setCompare([]),
      notify,
    }),
    [lang, dark, wishlist, compare, toggleWish, toggleCompare, notify],
  );

  const authValue = useMemo<AuthCtx>(
    () => ({
      user,
      role: user?.role ?? null,
      accessToken,
      isAuthenticated: Boolean(accessToken && user),
      authLoading,
      loginWithSession,
      logout,
      refreshUser,
    }),
    [user, accessToken, authLoading, loginWithSession, logout, refreshUser],
  );

  const cartValue = useMemo<CartCtx>(
    () => ({
      cart: effectiveCart,
      cartLoading,
      itemCount: effectiveCart.item_count,
      cartError,
      refreshCart,
      addProductToCart,
      addStudioToCart,
      updateCartItemQty,
      removeCartItem,
      clearCart,
    }),
    [
      effectiveCart,
      cartLoading,
      cartError,
      refreshCart,
      addProductToCart,
      addStudioToCart,
      updateCartItemQty,
      removeCartItem,
      clearCart,
    ],
  );

  return (
    <AppContext.Provider value={appValue}>
      <AuthContext.Provider value={authValue}>
        <CartContext.Provider value={cartValue}>
          {children}
          <ToastViewport toasts={toasts} onDismiss={dismissToast} />
        </CartContext.Provider>
      </AuthContext.Provider>
    </AppContext.Provider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return <ProvidersInner>{children}</ProvidersInner>;
}

export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error("useApp must be used inside Providers");
  return c;
}

export function useAuth() {
  const c = useContext(AuthContext);
  if (!c) throw new Error("useAuth must be used inside Providers");
  return c;
}

export function useCart() {
  const c = useContext(CartContext);
  if (!c) throw new Error("useCart must be used inside Providers");
  return c;
}
