import { authFetch } from '../lib/auth.js';

export const GUEST_CART_KEY = 'diy_mattress_guest_cart_v1';
export const MAX_CART_QTY = 20;

export function readGuestCart() {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.product_id === 'string' &&
        typeof item.quantity === 'number' &&
        item.quantity > 0
    );
  } catch {
    return [];
  }
}

export function writeGuestCart(items) {
  try {
    if (!items || items.length === 0) {
      localStorage.removeItem(GUEST_CART_KEY);
    } else {
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

export function clearGuestCart() {
  try {
    localStorage.removeItem(GUEST_CART_KEY);
  } catch {
    // Ignore.
  }
}

export function computeGuestCartSummary(guestItems) {
  let itemCount = 0;
  let subtotalMinor = 0;
  let discountMinor = 0;
  let hasIssues = false;

  const items = guestItems.map((entry) => {
    const qty = Math.max(1, Math.min(MAX_CART_QTY, Math.floor(entry.quantity)));
    const actual = Number(entry.unit_actual_price_minor || 0);
    const selling = Number(
      entry.unit_selling_price_minor ?? entry.unit_actual_price_minor ?? 0
    );
    const lineActual = actual * qty;
    const lineSelling = selling * qty;
    const lineDiscount = Math.max(0, lineActual - lineSelling);
    const stock =
      entry.stock_quantity === undefined || entry.stock_quantity === null
        ? MAX_CART_QTY
        : Number(entry.stock_quantity);
    let stockIssue = null;
    if (stock <= 0) {
      stockIssue = 'Currently out of stock.';
      hasIssues = true;
    } else if (qty > stock) {
      stockIssue = `Only ${stock} left in stock.`;
      hasIssues = true;
    }

    itemCount += qty;
    subtotalMinor += lineActual;
    discountMinor += lineDiscount;

    return {
      id: `guest:${entry.product_id}:${entry.selected_size || ''}`,
      product_id: entry.product_id,
      name: entry.name || 'Mattress',
      slug: entry.slug || entry.product_id,
      category: entry.category || 'Mattress',
      image_url: entry.image_url || null,
      selected_size: entry.selected_size || '',
      quantity: qty,
      unit_actual_price_minor: actual,
      unit_discounted_price_minor: entry.unit_discounted_price_minor ?? null,
      unit_selling_price_minor: selling,
      line_actual_minor: lineActual,
      line_discount_minor: lineDiscount,
      line_selling_minor: lineSelling,
      currency: entry.currency || 'INR',
      stock_quantity: stock,
      is_active: true,
      is_available: stock > 0,
      stock_issue: stockIssue,
    };
  });

  return {
    items,
    item_count: itemCount,
    unique_items: items.length,
    subtotal_minor: subtotalMinor,
    discount_minor: discountMinor,
    total_minor: Math.max(0, subtotalMinor - discountMinor),
    currency: 'INR',
    has_issues: hasIssues,
    warnings: [],
  };
}

async function parseJsonOrThrow(res, fallbackMessage) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || fallbackMessage);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function apiGetCart(token) {
  const res = await authFetch('/api/v1/cart', {}, token);
  return parseJsonOrThrow(res, 'Could not load your cart.');
}

export async function apiAddCartItem({ product_id, selected_size, quantity }, token) {
  const res = await authFetch(
    '/api/v1/cart/items',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product_id,
        selected_size: selected_size || '',
        quantity,
      }),
    },
    token
  );
  return parseJsonOrThrow(res, 'Could not add item to cart.');
}

export async function apiUpdateCartItem(itemId, quantity, token) {
  const res = await authFetch(
    `/api/v1/cart/items/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity }),
    },
    token
  );
  return parseJsonOrThrow(res, 'Could not update quantity.');
}

export async function apiRemoveCartItem(itemId, token) {
  const res = await authFetch(
    `/api/v1/cart/items/${encodeURIComponent(itemId)}`,
    { method: 'DELETE' },
    token
  );
  return parseJsonOrThrow(res, 'Could not remove item.');
}

export async function apiClearCart(token) {
  const res = await authFetch('/api/v1/cart', { method: 'DELETE' }, token);
  return parseJsonOrThrow(res, 'Could not clear cart.');
}

export async function apiMergeGuestCart(items, token) {
  const res = await authFetch(
    '/api/v1/cart/merge',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items.map((entry) => ({
          product_id: entry.product_id,
          selected_size: entry.selected_size || '',
          quantity: entry.quantity,
        })),
      }),
    },
    token
  );
  return parseJsonOrThrow(res, 'Could not merge guest cart.');
}

export async function apiPlaceOrder({ address_id, payment_method, note }, token) {
  const res = await authFetch(
    '/api/v1/orders',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address_id,
        payment_method,
        note: note?.trim() || null,
      }),
    },
    token
  );
  return parseJsonOrThrow(res, 'Could not place your order.');
}

export async function apiListMyOrders({ page = 1, perPage = 10 } = {}, token) {
  const res = await authFetch(
    `/api/v1/orders?page=${page}&per_page=${perPage}`,
    {},
    token
  );
  return parseJsonOrThrow(res, 'Could not load your orders.');
}

export async function apiGetMyOrder(orderId, token) {
  const res = await authFetch(
    `/api/v1/orders/${encodeURIComponent(orderId)}`,
    {},
    token
  );
  return parseJsonOrThrow(res, 'Could not load order details.');
}

export async function apiCancelMyOrder(orderId, note, token) {
  const res = await authFetch(
    `/api/v1/orders/${encodeURIComponent(orderId)}/cancel`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: note?.trim() || null }),
    },
    token
  );
  return parseJsonOrThrow(res, 'Could not cancel this order.');
}

export async function apiListMyAddresses(token) {
  const res = await authFetch('/api/v1/addresses', {}, token);
  return parseJsonOrThrow(res, 'Could not load delivery addresses.');
}
