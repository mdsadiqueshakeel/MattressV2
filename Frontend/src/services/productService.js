import { buildApiUrl } from '../lib/auth.js';

export async function fetchProducts({
  page = 1,
  perPage = 12,
  search = '',
  category = '',
  sort = 'newest',
  inStock = false,
  featured,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
    sort,
  });
  if (search.trim()) params.set('search', search.trim());
  if (category.trim()) params.set('category', category.trim());
  if (inStock) params.set('in_stock', 'true');
  if (featured === true || featured === false) {
    params.set('featured', String(featured));
  }

  const res = await fetch(buildApiUrl(`/api/v1/products?${params.toString()}`), {
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Could not load products.');
  }
  return data;
}

export async function fetchProductCategories(signal) {
  const res = await fetch(buildApiUrl('/api/v1/products/categories'), {
    signal,
  });
  const data = await res.json().catch(() => []);
  if (!res.ok) {
    throw new Error('Could not load product categories.');
  }
  return Array.isArray(data) ? data : [];
}

export async function fetchProductByIdOrSlug(idOrSlug, signal) {
  const res = await fetch(
    buildApiUrl(`/api/v1/products/${encodeURIComponent(idOrSlug)}`),
    { signal }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      res.status === 404
        ? 'This product could not be found or is no longer available.'
        : data.error || 'Could not load product details.'
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

export function getDiscountPercent(actualMinor, discountedMinor) {
  if (
    discountedMinor === null ||
    discountedMinor === undefined ||
    !actualMinor ||
    discountedMinor >= actualMinor
  ) {
    return 0;
  }
  return Math.round(((actualMinor - discountedMinor) / actualMinor) * 100);
}

const SPEC_LABELS = {
  firmness: 'Firmness',
  material: 'Material',
  warranty: 'Warranty',
  foam_type: 'Foam Type',
  mattress_type: 'Mattress Type',
  height_in: 'Thickness',
  length_in: 'Length',
  width_in: 'Width',
  foam_density_kg_m3: 'Foam Density',
  recommended_usage: 'Best For',
  sleeping_position: 'Sleeping Position',
};

export function formatSpecEntries(specs) {
  if (!specs || typeof specs !== 'object' || Array.isArray(specs)) return [];
  const entries = [];
  for (const [key, raw] of Object.entries(specs)) {
    if (key === 'available_sizes' || raw === null || raw === undefined || raw === '') {
      continue;
    }
    const label =
      SPEC_LABELS[key] ||
      key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    let value = String(raw);
    if (key === 'height_in' || key === 'length_in' || key === 'width_in') {
      value = `${raw} in`;
    } else if (key === 'foam_density_kg_m3') {
      value = `${raw} kg/m³`;
    } else if (Array.isArray(raw)) {
      value = raw.join(', ');
    } else if (typeof raw === 'boolean') {
      value = raw ? 'Yes' : 'No';
    }
    entries.push({ key, label, value });
  }
  return entries;
}
