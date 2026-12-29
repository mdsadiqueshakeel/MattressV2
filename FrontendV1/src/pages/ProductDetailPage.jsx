import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Layers, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import ProductVisual from '../components/ProductVisual.jsx';
import { useCart } from '../context/CartContext.jsx';
import { formatINR, resolveMediaUrl } from '../lib/format.js';
import { MAX_CART_QTY } from '../services/cartService.js';
import {
  fetchProductByIdOrSlug,
  fetchProducts,
  formatSpecEntries,
  getDiscountPercent,
} from '../services/productService.js';
import '../styles/storefront.css';

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const [product, setProduct] = useState(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setActiveImageIdx(0);
    setQuantity(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    fetchProductByIdOrSlug(id, controller.signal)
      .then((data) => {
        setProduct(data);
        const sizes = data?.specifications?.available_sizes;
        setSelectedSize(Array.isArray(sizes) && sizes.length > 0 ? sizes[0] : '');

        // Load a few related products quietly in the background.
        fetchProducts({ perPage: 4, signal: controller.signal })
          .then((list) => {
            const others = (list.items || [])
              .filter((item) => item.id !== data.id)
              .slice(0, 3);
            setRelated(others);
          })
          .catch(() => {});
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setError(err.message || 'Could not load product.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [id]);

  if (loading) {
    return (
      <section className="sf-page">
        <div className="sf-detail-grid">
          <div className="sf-skeleton sf-gallery-main" />
          <div className="sf-detail-info">
            <div className="sf-skeleton sf-skel-line" style={{ width: '30%' }} />
            <div className="sf-skeleton sf-skel-line" style={{ width: '80%', height: 42 }} />
            <div className="sf-skeleton sf-skel-line" style={{ width: '95%' }} />
            <div className="sf-skeleton sf-skel-line" style={{ width: '100%', height: 90, borderRadius: 16 }} />
          </div>
        </div>
      </section>
    );
  }

  if (error || !product) {
    return (
      <section className="sf-page">
        <div className="sf-empty">
          <h2>Product not found</h2>
          <p>{error || 'We could not find the mattress you were looking for.'}</p>
          <div className="action-row">
            <Link to="/products" className="btn btn-primary">
              Browse All Products
            </Link>
            <Link to="/customizer" className="btn btn-google">
              Open Customizer
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const images = Array.isArray(product.images) ? product.images : [];
  const activeImage = images[activeImageIdx] || images[0];
  const discount = getDiscountPercent(
    product.actual_price_minor,
    product.discounted_price_minor
  );
  const savingsMinor =
    discount > 0
      ? product.actual_price_minor - product.selling_price_minor
      : 0;

  const sizes = Array.isArray(product.specifications?.available_sizes)
    ? product.specifications.available_sizes
    : [];
  const specEntries = formatSpecEntries(product.specifications);
  const isOut = product.stock_quantity <= 0;
  const isLow = !isOut && product.stock_quantity <= 5;
  const maxOrderQty = Math.min(product.stock_quantity || 0, MAX_CART_QTY);

  async function handleAddToCart(goToCheckout = false) {
    if (isOut || adding) return;
    setAdding(true);
    try {
      await addToCart(product, {
        selectedSize,
        quantity,
        silent: goToCheckout,
      });
      if (goToCheckout) {
        navigate('/checkout');
      }
    } catch {
      // Toast already surfaced by CartContext.
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="sf-page">
      <nav className="sf-breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Home</Link>
        <span>/</span>
        <Link to="/products">Products</Link>
        <span>/</span>
        <Link to={`/products?category=${encodeURIComponent(product.category)}`}>
          {product.category}
        </Link>
        <span>/</span>
        <span style={{ color: 'var(--ink)', fontWeight: 600 }}>
          {product.name}
        </span>
      </nav>

      <div className="sf-detail-grid">
        {/* Gallery */}
        <div className="sf-gallery">
          <div className="sf-gallery-main">
            <ProductVisual product={product} image={activeImage} />
            {(product.is_featured || discount > 0) && (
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
              </div>
            )}
          </div>

          {images.length > 1 && (
            <div className="sf-thumbs">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  className={idx === activeImageIdx ? 'sf-thumb active' : 'sf-thumb'}
                  onClick={() => setActiveImageIdx(idx)}
                  aria-label={`View image ${idx + 1}`}
                >
                  <img src={resolveMediaUrl(img.image_url)} alt={`${product.name} view ${idx + 1}`} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Info & Actions */}
        <div className="sf-detail-info">
          <span className="ed-eyebrow">{product.category}</span>
          <h1 className="sf-detail-title">{product.name}</h1>
          {product.short_description && (
            <p className="sf-detail-short">{product.short_description}</p>
          )}

          <div className="sf-price-panel">
            <div className="sf-price-group">
              <span className="sf-detail-price">
                {formatINR(product.selling_price_minor)}
              </span>
              {discount > 0 && (
                <span className="sf-price-old" style={{ fontSize: '1.1rem' }}>
                  {formatINR(product.actual_price_minor)}
                </span>
              )}
            </div>
            {savingsMinor > 0 && (
              <span className="sf-savings">
                You save {formatINR(savingsMinor)} ({discount}% off)
              </span>
            )}
            <span className="sf-tax-note">Inclusive of all taxes · Free delivery check at checkout</span>
          </div>

          <div
            className={
              isOut
                ? 'sf-stock-line sf-stock-out'
                : isLow
                ? 'sf-stock-line sf-stock-low'
                : 'sf-stock-line sf-stock-ok'
            }
          >
            <CheckCircle2 size={17} />
            <span>
              {isOut
                ? 'Currently out of stock'
                : isLow
                ? `Hurry — only ${product.stock_quantity} left in stock`
                : `In stock (${product.stock_quantity} available)`}
            </span>
          </div>

          {sizes.length > 0 && (
            <div className="field">
              <span className="sf-section-label">Available Sizes</span>
              <div className="role-pills" role="group" aria-label="Select mattress size">
                {sizes.map((size) => (
                  <button
                    key={size}
                    type="button"
                    className={
                      selectedSize === size ? 'role-pill selected' : 'role-pill'
                    }
                    onClick={() => setSelectedSize(size)}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="action-row" style={{ alignItems: 'center' }}>
            {!isOut && (
              <div className="qty-stepper" aria-label="Select quantity">
                <button
                  type="button"
                  className="qty-btn"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                >
                  −
                </button>
                <span className="qty-value">{quantity}</span>
                <button
                  type="button"
                  className="qty-btn"
                  disabled={quantity >= maxOrderQty}
                  onClick={() => setQuantity((q) => Math.min(maxOrderQty, q + 1))}
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              disabled={isOut || adding}
              onClick={() => handleAddToCart(false)}
            >
              <ShoppingBag size={17} />
              <span>{isOut ? 'Out of Stock' : adding ? 'Adding...' : 'Add to Cart'}</span>
            </button>

            {!isOut && (
              <button
                type="button"
                className="btn btn-google"
                disabled={adding}
                onClick={() => handleAddToCart(true)}
              >
                Buy Now
              </button>
            )}

            <Link to="/customizer" className="text-link">
              Customize in 3D →
            </Link>
          </div>

          <div className="sf-trust-row">
            {product.specifications?.warranty && (
              <div className="sf-trust-item">
                <ShieldCheck size={17} color="#b85d35" />
                <span>{product.specifications.warranty} Warranty</span>
              </div>
            )}
            <div className="sf-trust-item">
              <Truck size={17} color="#b85d35" />
              <span>Doorstep Delivery</span>
            </div>
            <div className="sf-trust-item">
              <Layers size={17} color="#b85d35" />
              <span>Custom Layer Ready</span>
            </div>
          </div>
        </div>
      </div>

      {/* Full Description */}
      {product.description && (
        <div className="sf-spec-section">
          <h2 className="card-heading">About This Mattress</h2>
          <p className="sf-description">{product.description}</p>
        </div>
      )}

      {/* Specifications */}
      {specEntries.length > 0 && (
        <div className="sf-spec-section">
          <h2 className="card-heading">Specifications</h2>
          <div className="sf-spec-grid">
            {specEntries.map((spec) => (
              <div key={spec.key} className="sf-spec-card">
                <span>{spec.label}</span>
                <strong>{spec.value}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Related Products */}
      {related.length > 0 && (
        <div className="sf-spec-section">
          <h2 className="card-heading">You May Also Like</h2>
          <div className="sf-grid">
            {related.map((item) => {
              const img =
                item.images?.find((x) => x.is_primary) || item.images?.[0];
              const pct = getDiscountPercent(
                item.actual_price_minor,
                item.discounted_price_minor
              );
              return (
                <Link
                  key={item.id}
                  to={`/product/${item.slug}`}
                  className="sf-card"
                >
                  <div className="sf-media">
                    <ProductVisual product={item} image={img} compact />
                    {pct > 0 && (
                      <div className="sf-badges">
                        <span className="sf-badge sf-badge-discount">
                          {pct}% OFF
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="sf-card-body">
                    <span className="sf-card-category">{item.category}</span>
                    <h3 className="sf-card-title">{item.name}</h3>
                    <div className="sf-card-footer">
                      <div className="sf-price-group">
                        <span className="sf-price">
                          {formatINR(item.selling_price_minor)}
                        </span>
                        {pct > 0 && (
                          <span className="sf-price-old">
                            {formatINR(item.actual_price_minor)}
                          </span>
                        )}
                      </div>
                      <span className="sf-view-cta">View →</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
