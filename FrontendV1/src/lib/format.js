import { API_BASE_URL } from './auth.js';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const intFormatter = new Intl.NumberFormat('en-IN');

/**
 * Formats integer minor units (paise) as Indian Rupee currency string (e.g. ₹12,000.00).
 */
export function formatINR(minorUnits, currency = 'INR') {
  if (currency && currency !== 'INR' && /^[A-Z]{3}$/.test(currency)) {
    return new Intl.NumberFormat('en-IN', {style:'currency', currency}).format(minorUnits / 100);
  }
  const numeric = typeof minorUnits === 'number' ? minorUnits : Number(minorUnits || 0);
  if (!Number.isFinite(numeric)) return '₹0.00';
  return inrFormatter.format(numeric / 100);
}

/**
 * Formats a plain count using Indian number grouping (e.g. 1,23,456).
 */
export function formatCount(value) {
  const numeric = typeof value === 'number' ? value : Number(value || 0);
  if (!Number.isFinite(numeric)) return '0';
  return intFormatter.format(numeric);
}

/**
 * Converts integer paise to a rupee decimal string suitable for `<input type="number">`.
 */
export function paiseToRupeesInput(minorUnits) {
  if (minorUnits === null || minorUnits === undefined || minorUnits === '') return '';
  const n = Number(minorUnits);
  if (!Number.isFinite(n)) return '';
  return (n / 100).toFixed(2).replace(/\.00$/, '');
}

/**
 * Safely converts a rupee input string/number into exact integer paise (no float drift).
 * Returns `null` if blank or invalid.
 */
export function rupeesToPaise(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return NaN;
  return Math.round(num * 100);
}

export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Resolves a backend media URL safely.
 * Relative `/media/...` paths work cleanly with Vite's dev proxy or prepend `VITE_API_BASE_URL`.
 */
export function resolveMediaUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/')) return `${API_BASE_URL}${url}`;
  return '';
}

export function slugify(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-_]+/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function humanizeStatus(status) {
  if (!status) return 'Unknown';
  return String(status)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Exact mirror of `Backend/src/utils/order_status.rs::can_admin_transition`.
 * Backend remains the final authority.
 */
export const ADMIN_ALLOWED_TRANSITIONS = {
  ordered: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'ready_for_dispatch', 'cancelled'],
  processing: ['ready_for_dispatch', 'cancelled'],
  ready_for_dispatch: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'failed_delivery'],
  failed_delivery: ['ready_for_dispatch', 'out_for_delivery', 'cancelled'],
  delivered: [],
  cancelled: [],
};

export const ORDER_TIMELINE_STEPS = [
  'ordered',
  'confirmed',
  'processing',
  'ready_for_dispatch',
  'out_for_delivery',
  'delivered',
];

export const PRICING_STRATEGY_LABELS = {
  density_range: 'Density Range Pricing',
  per_density: 'Per-Density Pricing',
  fixed_thickness: 'Fixed by Thickness',
};
