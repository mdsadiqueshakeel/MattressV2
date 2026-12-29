import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import ProductVisual from '../components/ProductVisual.jsx';
import { useCart } from '../context/CartContext.jsx';
import { formatINR } from '../lib/format.js';
import {
  fetchProductCategories,
  fetchProducts,
  getDiscountPercent,
} from '../services/productService.js';
import '../styles/storefront.css';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'name_asc', label: 'Name: A to Z' },
];

export default function ProductPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { addToCart } = useCart();

  const urlSearch = searchParams.get('search') || '';
  const urlCategory = searchParams.get('category') || '';
  const urlSort = searchParams.get('sort') || 'newest';
  const urlInStock = searchParams.get('in_stock') === 'true';
  const urlPage = Math.max(1, Number(searchParams.get('page') || 1));

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Keep input synced with URL back/forward navigation.
  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  // Debounce search input into URL query param.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() === urlSearch.trim()) return;
      updateParams({ search: searchInput.trim(), page: 1 });
    }, 260);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  // Load categories once for filter chips.
  useEffect(() => {
    const controller = new AbortController();
    fetchProductCategories(controller.signal)
      .then(setCategories)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // Fetch products whenever URL filters change.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    fetchProducts({
      page: urlPage,
      perPage: 12,
      search: urlSearch,
      category: urlCategory,
      sort: urlSort,
      inStock: urlInStock,
      signal: controller.signal,
    })
      .then((res) => {
        setProducts(Array.isArray(res.items) ? res.items : []);
        setMeta({
          total: res.total ?? 0,
          page: res.page ?? 1,
          total_pages: res.total_pages ?? 1,
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setError(err.message || 'Could not load products.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [urlPage, urlSearch, urlCategory, urlSort, urlInStock]);

  function updateParams(patch) {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(patch)) {
      if (val === '' || val === null || val === undefined || val === false || (key === 'page' && Number(val) <= 1) || (key === 'sort' && val === 'newest')) {
        next.delete(key);
      } else {
        next.set(key, String(val));
      }
    }
    setSearchParams(next, { replace: true });
  }

  function clearFilters() {
    setSearchInput('');
    setSearchParams({}, { replace: true });
  }

  function handleQuickAdd(event, product) {
    event.preventDefault();
    event.stopPropagation();
    const sizes = product.specifications?.available_sizes;
    const defaultSize = Array.isArray(sizes) && sizes.length > 0 ? sizes[0] : '';
    addToCart(product, { selectedSize: defaultSize, quantity: 1 }).catch(() => {});
  }

  const hasFilters = Boolean(urlSearch || urlCategory || urlInStock || urlSort !== 'newest');
  const totalCategoryCount = categories.reduce((sum, c) => sum + Number(c.count || 0), 0);

  return (
    <section className="sf-page">
      {/* Toolbar: Search, Sort, In-Stock & Category Chips */}
      <div className="sf-toolbar">
        <div className="sf-toolbar-row">
          <div className="sf-search-wrap">
            <Search size={17} className="sf-search-icon" aria-hidden="true" />
            <input
              type="text"
              className="sf-search-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search memory foam, orthopedic, latex..."
              aria-label="Search products"
            />
            {searchInput && (
              <button
                type="button"
                className="sf-clear-btn"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <select
            className="sf-select"
            value={urlSort}
            onChange={(e) => updateParams({ sort: e.target.value, page: 1 })}
            aria-label="Sort products"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={urlInStock ? 'sf-toggle-pill active' : 'sf-toggle-pill'}
            onClick={() => updateParams({ in_stock: !urlInStock, page: 1 })}
          >
            In Stock Only
          </button>

          {hasFilters && (
            <button
              type="button"
              className="text-link link-btn"
              onClick={clearFilters}
            >
              Reset
            </button>
          )}

          <span className="sf-count" style={{ marginLeft: 'auto' }}>
            {loading ? 'Loading...' : `${meta.total} ${meta.total === 1 ? 'product' : 'products'}`}
          </span>
        </div>

        {categories.length > 0 && (
          <div className="sf-chip-row" role="group" aria-label="Filter by category">
            <button
              type="button"
              className={!urlCategory ? 'sf-chip active' : 'sf-chip'}
              onClick={() => updateParams({ category: '', page: 1 })}
            >
              <span>All</span>
              <span className="sf-chip-count">{totalCategoryCount}</span>
            </button>
            {categories.map((cat) => (
              <button
                key={cat.category}
                type="button"
                className={
                  urlCategory.toLowerCase() === cat.category.toLowerCase()
                    ? 'sf-chip active'
                    : 'sf-chip'
                }
                onClick={() =>
                  updateParams({
                    category:
                      urlCategory.toLowerCase() === cat.category.toLowerCase()
                        ? ''
                        : cat.category,
                    page: 1,
                  })
                }
              >
                <span>{cat.category}</span>
                <span className="sf-chip-count">{cat.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Error State */}
      {error && (
        <div className="sf-empty">
          <h2>Could not load products</h2>
          <p>{error}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Try Again
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {!error && loading && (
        <div className="sf-grid" aria-busy="true" aria-label="Loading products">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="sf-card">
              <div className="sf-skeleton sf-skel-media" />
              <div className="sf-card-body">
                <div className="sf-skeleton sf-skel-line" style={{ width: '38%' }} />
                <div className="sf-skeleton sf-skel-line" style={{ width: '82%', height: 20 }} />
                <div className="sf-skeleton sf-skel-line" style={{ width: '95%' }} />
                <div className="sf-skeleton sf-skel-line" style={{ width: '60%', marginTop: 10 }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!error && !loading && products.length === 0 && (
        <div className="sf-empty">
          <SlidersHorizontal size={28} color="#5c5850" />
          <h2>No mattresses match your filters</h2>
          <p>
            Try clearing your search or choosing another category to view all
            available mattresses.
          </p>
          <div className="action-row">
            {hasFilters && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={clearFilters}
              >
                Clear All Filters
              </button>
            )}
            <Link to="/customizer" className="btn btn-google">
              Build a Custom Mattress
            </Link>
          </div>
        </div>
      )}

      {/* Product Grid */}
      {!error && !loading && products.length > 0 && (
        <>
          <div className="sf-grid">
            {products.map((product) => {
              const primaryImage =
                product.images?.find((img) => img.is_primary) ||
                product.images?.[0];
              const discount = getDiscountPercent(
                product.actual_price_minor,
                product.discounted_price_minor
              );
              const specs = product.specifications || {};
              const isOut = product.stock_quantity <= 0;
              const isLow = !isOut && product.stock_quantity <= 5;

              return (
                <Link
                  key={product.id}
                  to={`/product/${product.slug}`}
                  className="sf-card"
                >
                  <div className="sf-media">
                    <ProductVisual
                      product={product}
                      image={primaryImage}
                      compact
                    />
                    <div className="sf-badges">
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {product.is_featured && (
                          <span className="sf-badge sf-badge-featured">
                            ★ Featured
                          </span>
                        )}
                        {discount > 0 && (
                          <span className="sf-badge sf-badge-discount">
                            {discount}% OFF
                          </span>
                        )}
                      </div>
                      {isOut ? (
                        <span className="sf-badge sf-badge-out">Sold Out</span>
                      ) : isLow ? (
                        <span className="sf-badge sf-badge-low">
                          Only {product.stock_quantity} left
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="sf-card-body">
                    <span className="sf-card-category">{product.category}</span>
                    <h2 className="sf-card-title">{product.name}</h2>
                    {product.short_description && (
                      <p className="sf-card-desc">{product.short_description}</p>
                    )}

                    <div className="sf-spec-pills">
                      {specs.firmness && (
                        <span className="sf-spec-pill">{specs.firmness}</span>
                      )}
                      {specs.height_in && (
                        <span className="sf-spec-pill">{specs.height_in}&Prime; thick</span>
                      )}
                      {specs.warranty && (
                        <span className="sf-spec-pill">{specs.warranty}</span>
                      )}
                    </div>

                    <div className="sf-card-footer">
                      <div className="sf-price-group">
                        <span className="sf-price">
                          {formatINR(product.selling_price_minor)}
                        </span>
                        {discount > 0 && (
                          <span className="sf-price-old">
                            {formatINR(product.actual_price_minor)}
                          </span>
                        )}
                      </div>
                      <div className="sf-card-actions">
                        <button
                          type="button"
                          className="sf-quick-add"
                          disabled={isOut}
                          onClick={(e) => handleQuickAdd(e, product)}
                        >
                          {isOut ? 'Sold Out' : '+ Cart'}
                        </button>
                        <span className="sf-view-cta">View →</span>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          {meta.total_pages > 1 && (
            <div className="sf-pagination">
              <button
                type="button"
                className="btn btn-google btn-sm"
                disabled={meta.page <= 1}
                onClick={() => updateParams({ page: meta.page - 1 })}
              >
                ← Previous
              </button>
              <span className="sf-count">
                Page {meta.page} of {meta.total_pages}
              </span>
              <button
                type="button"
                className="btn btn-google btn-sm"
                disabled={meta.page >= meta.total_pages}
                onClick={() => updateParams({ page: meta.page + 1 })}
              >
                Next →
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
