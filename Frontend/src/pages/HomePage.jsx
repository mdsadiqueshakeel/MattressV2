import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  Phone,
  ShoppingBag,
} from 'lucide-react';
import RoleGate from '../components/RoleGate.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { ROLES, getRoleLabel } from '../lib/auth.js';
import { formatINR, resolveMediaUrl } from '../lib/format.js';
import {
  fetchProductCategories,
  fetchProducts,
  getDiscountPercent,
} from '../services/productService.js';
import '../styles/home.css';

// Update these shop details anytime with your exact showroom address & phone number.
const SHOP_INFO = {
  name: 'DIY Mattress Studio & Workshop',
  tagline:
    'Thoughtful design, natural materials, and factory-direct craftsmanship — choose a ready-made mattress or build every layer of foam, thickness, and fabric yourself.',
  address: 'Showroom Address (Update in HomePage.jsx)',
  cityRegion: 'India · Direct Workshop Delivery',
  phone: 'Add Showroom Phone',
  email: 'diymattress1@gmail.com',
  hours: 'Mon – Sun · 10:00 AM – 8:00 PM',
};

const FALLBACK_COVERS = [
  '/images/hero-bedroom.jpg',
  '/images/materials-edge.jpg',
  '/images/materials-tuft.jpg',
];

const ANATOMY_LAYERS = [
  {
    id: 'cover',
    title: 'Organic cotton cover',
    desc: 'Breathable, soft and naturally cool.',
    top: '18%',
    left: '6%',
    lineFrom: [25.5, 23.5],
    lineTo: [52.8, 28.5],
  },
  {
    id: 'wool',
    title: 'Natural wool layer',
    desc: 'Regulates temperature through every season.',
    top: '34%',
    left: '6%',
    lineFrom: [25.5, 39.5],
    lineTo: [53.2, 38.5],
  },
  {
    id: 'foam',
    title: 'Responsive foam',
    desc: 'Contours to your body for pressure relief.',
    top: '50%',
    left: '6%',
    lineFrom: [25.5, 55.5],
    lineTo: [53.2, 48.0],
  },
  {
    id: 'coils',
    title: 'Pocketed coils',
    desc: 'Targeted support and reduced motion transfer.',
    top: '66%',
    left: '6%',
    lineFrom: [25.5, 71.5],
    lineTo: [54.0, 58.5],
  },
];

export default function HomePage() {
  const { isAuthenticated, user, role } = useAuth();
  const { addToCart } = useCart();

  const [featured, setFeatured] = useState([]);
  const [featuredLoading, setFeaturedLoading] = useState(true);
  const [categories, setCategories] = useState([]);
  const [activeSlide, setActiveSlide] = useState(0);
  const [activeLayer, setActiveLayer] = useState('cover');
  const trackRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();

    fetchProducts({ featured: true, perPage: 6, signal: controller.signal })
      .then((res) => setFeatured(Array.isArray(res.items) ? res.items : []))
      .catch((err) => {
        if (err.name !== 'AbortError') setFeatured([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setFeaturedLoading(false);
      });

    fetchProductCategories(controller.signal)
      .then((rows) => setCategories(Array.isArray(rows) ? rows : []))
      .catch(() => {});

    return () => controller.abort();
  }, []);

  function scrollToSlide(index) {
    const track = trackRef.current;
    if (!track || !track.children[index]) return;
    setActiveSlide(index);
    const child = track.children[index];
    track.scrollTo({ left: child.offsetLeft, behavior: 'smooth' });
  }

  function handleTrackScroll() {
    const track = trackRef.current;
    if (!track || track.children.length === 0) return;
    const scrollLeft = track.scrollLeft;
    let closest = 0;
    let minDist = Infinity;
    Array.from(track.children).forEach((el, idx) => {
      const dist = Math.abs(el.offsetLeft - scrollLeft);
      if (dist < minDist) {
        minDist = dist;
        closest = idx;
      }
    });
    setActiveSlide(closest);
  }

  function handleQuickAdd(event, product) {
    event.preventDefault();
    event.stopPropagation();
    const sizes = product.specifications?.available_sizes;
    const defaultSize = Array.isArray(sizes) && sizes.length > 0 ? sizes[0] : '';
    addToCart(product, { selectedSize: defaultSize, quantity: 1 }).catch(() => {});
  }

  const displayFeatured =
    featured.length > 0
      ? featured
      : [
          {
            id: 'showcase-fallback',
            slug: '',
            name: 'The DIY Classic',
            short_description: 'Balanced support and lasting comfort.',
            selling_price_minor: 1149900,
            actual_price_minor: 1149900,
            stock_quantity: 10,
            is_fallback: true,
          },
        ];

  return (
    <div className="ed-home">
      {/* =====================================================
          SCREEN 1 — Full-Bleed Editorial Hero
          ===================================================== */}
      <section className="ed-hero">
        <img
          src="/images/hero-bedroom.jpg"
          alt="Sunlit bedroom with a handcrafted cream organic cotton mattress"
          className="ed-hero-img"
        />
        <div className="ed-hero-scrim" aria-hidden="true" />

        <div className="ed-hero-inner">
          <h1 className="ed-hero-title">
            Rest is
            <br />
            <em>personal</em>
          </h1>

          <Link to="/products" className="ed-pill-outline">
            <span>Shop mattresses</span>
            <ArrowRight size={17} strokeWidth={1.6} aria-hidden="true" />
          </Link>
        </div>

        <div className="ed-hero-dock-wrap">
          <div className="ed-hero-dock" role="navigation" aria-label="Quick storefront actions">
            <Link to="/products" className="ed-dock-item">
              <ShoppingBag size={18} strokeWidth={1.6} aria-hidden="true" />
              <span>Shop</span>
            </Link>
            <Link to="/customizer" className="ed-dock-item">
              <Box size={18} strokeWidth={1.6} aria-hidden="true" />
              <span>3D Studio</span>
            </Link>
          </div>
        </div>
      </section>

      {/* =====================================================
          SCREEN 2 — Materials Editorial + Live Featured Carousel
          ===================================================== */}
      <section className="ed-story-section">
        <div className="ed-story-grid">
          <div className="ed-story-left-photo">
            <img
              src="/images/materials-linen.jpg"
              alt="Natural oatmeal linen folds in soft morning sunlight"
              loading="lazy"
            />
          </div>

          <div className="ed-story-right">
            <div className="ed-story-copy">
              <h2 className="ed-story-heading">
                A mattress for
                <br />
                how you sleep
              </h2>
              <p className="ed-story-text">
                Thoughtful design, natural materials and timeless comfort that
                adapts to you — handcrafted directly in our workshop.
              </p>
            </div>

            <div className="ed-story-right-photo">
              <img
                src="/images/materials-edge.jpg"
                alt="Hand-stitched vertical channel mattress border detail"
                loading="lazy"
              />
            </div>
          </div>
        </div>

        {/* Live Featured Products Carousel */}
        <div className="ed-carousel-wrap">
          <div className="ed-carousel-head">
            <span className="ed-eyebrow">
              {featuredLoading ? 'Loading featured picks...' : 'Featured Collection'}
            </span>

            {displayFeatured.length > 1 && (
              <div className="ed-carousel-arrows">
                <button
                  type="button"
                  className="ed-arrow-btn"
                  aria-label="Previous featured mattress"
                  disabled={activeSlide <= 0}
                  onClick={() => scrollToSlide(Math.max(0, activeSlide - 1))}
                >
                  <ArrowLeft size={16} strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  className="ed-arrow-btn"
                  aria-label="Next featured mattress"
                  disabled={activeSlide >= displayFeatured.length - 1}
                  onClick={() =>
                    scrollToSlide(Math.min(displayFeatured.length - 1, activeSlide + 1))
                  }
                >
                  <ArrowRight size={16} strokeWidth={1.6} />
                </button>
              </div>
            )}
          </div>

          <div
            ref={trackRef}
            className="ed-carousel-track"
            onScroll={handleTrackScroll}
          >
            {featuredLoading ? (
              Array.from({ length: 2 }).map((_, idx) => (
                <div
                  key={idx}
                  className="ed-feature-card sk-block"
                  aria-hidden="true"
                />
              ))
            ) : (
              displayFeatured.map((product, idx) => {
              const primaryImage =
                product.images?.find((img) => img.is_primary) || product.images?.[0];
              const imageSrc = primaryImage
                ? resolveMediaUrl(primaryImage.image_url)
                : FALLBACK_COVERS[idx % FALLBACK_COVERS.length];
              const discount = getDiscountPercent(
                product.actual_price_minor,
                product.discounted_price_minor
              );
              const isOut = !product.is_fallback && product.stock_quantity <= 0;
              const targetUrl = product.slug ? `/product/${product.slug}` : '/products';

              return (
                <Link key={product.id} to={targetUrl} className="ed-feature-card">
                  <img src={imageSrc} alt={product.name} loading="lazy" />
                  <div className="ed-feature-scrim" aria-hidden="true" />

                  <div className="ed-feature-top-badges">
                    <span className="ed-feature-tag">★ Featured</span>
                    {discount > 0 && (
                      <span className="ed-feature-discount">{discount}% Off</span>
                    )}
                  </div>

                  <div className="ed-feature-body">
                    <div>
                      <h3 className="ed-feature-name">{product.name}</h3>
                      {product.short_description && (
                        <p className="ed-feature-desc">{product.short_description}</p>
                      )}
                    </div>

                    <div className="ed-feature-price-col">
                      <span className="ed-feature-price">
                        From {formatINR(product.selling_price_minor)}
                      </span>
                      {!product.is_fallback && (
                        <button
                          type="button"
                          className="ed-feature-cart-btn"
                          disabled={isOut}
                          onClick={(e) => handleQuickAdd(e, product)}
                        >
                          {isOut ? 'Sold Out' : '+ Add to Cart'}
                        </button>
                      )}
                    </div>
                  </div>
                </Link>
              );
            }))}
          </div>

          {displayFeatured.length > 1 && (
            <div className="ed-dots" role="tablist" aria-label="Featured slides">
              {displayFeatured.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeSlide}
                  aria-label={`View featured mattress ${idx + 1}`}
                  className={idx === activeSlide ? 'ed-dot active' : 'ed-dot'}
                  onClick={() => scrollToSlide(idx)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Bottom 2-up editorial diptych */}
        <div className="ed-diptych">
          <div className="ed-diptych-item">
            <img
              src="/images/materials-tuft.jpg"
              alt="Plush tufted organic cotton and wool mattress surface"
              loading="lazy"
            />
          </div>
          <div className="ed-diptych-item">
            <img
              src="/images/materials-shadow.jpg"
              alt="Soft botanical olive branch shadows on warm plaster wall"
              loading="lazy"
            />
          </div>
        </div>
      </section>

      {/* =====================================================
          SCREEN 3 — Exploded Layer Anatomy ("Build your own")
          ===================================================== */}
      <section className="ed-anatomy-section" aria-label="Mattress layer breakdown">
        <div className="ed-anatomy-stage">
          <img
            src="/images/exploded-mattress.jpg"
            alt="Exploded view of cotton cover, natural wool, responsive foam, and pocketed coil layers"
            className="ed-anatomy-img"
            loading="lazy"
          />

          <svg
            className="ed-anatomy-svg"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {ANATOMY_LAYERS.map((layer) => {
              const isAct = activeLayer === layer.id;
              return (
                <g key={layer.id}>
                  <line
                    x1={layer.lineFrom[0]}
                    y1={layer.lineFrom[1]}
                    x2={layer.lineTo[0]}
                    y2={layer.lineTo[1]}
                    stroke={isAct ? '#1f1b17' : 'rgba(31, 27, 23, 0.45)'}
                    strokeWidth={isAct ? '0.18' : '0.12'}
                  />
                  <circle
                    cx={layer.lineTo[0]}
                    cy={layer.lineTo[1]}
                    r={isAct ? '0.52' : '0.4'}
                    fill="#1f1b17"
                  />
                </g>
              );
            })}
          </svg>

          {ANATOMY_LAYERS.map((layer) => (
            <div
              key={layer.id}
              className={`ed-callout-desktop${activeLayer === layer.id ? ' active' : ''}`}
              style={{ top: layer.top, left: layer.left }}
              onMouseEnter={() => setActiveLayer(layer.id)}
              onFocus={() => setActiveLayer(layer.id)}
            >
              <h3 className="ed-callout-title">{layer.title}</h3>
              <p className="ed-callout-desc">{layer.desc}</p>
            </div>
          ))}

          <div className="ed-anatomy-cta-bar">
            <div className="ed-anatomy-dots" aria-hidden="true">
              {ANATOMY_LAYERS.map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  aria-label={`Highlight ${layer.title}`}
                  className={
                    activeLayer === layer.id ? 'ed-anatomy-dot active' : 'ed-anatomy-dot'
                  }
                  onClick={() => setActiveLayer(layer.id)}
                />
              ))}
            </div>
            <Link to="/customizer" className="ed-pill-solid">
              <span>Build your own</span>
              <ArrowRight size={17} strokeWidth={1.6} aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Clean stacked layer breakdown for small mobile screens */}
        <div className="ed-anatomy-mobile-list">
          {ANATOMY_LAYERS.map((layer) => (
            <div key={layer.id} className="ed-anatomy-mobile-item">
              <h3 className="ed-callout-title">{layer.title}</h3>
              <p className="ed-callout-desc">{layer.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* =====================================================
          Categories & Calm Shop Details Band
          ===================================================== */}
      <section id="shop-details" className="ed-info-section">
        {categories.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="ed-carousel-head">
              <div>
                <span className="ed-eyebrow">Browse the Catalog</span>
                <h2 className="ed-shop-title">Shop by category</h2>
              </div>
              <Link to="/products" className="text-link">
                View all products →
              </Link>
            </div>

            <div className="ed-cat-strip">
              {categories.map((cat) => (
                <Link
                  key={cat.category}
                  to={`/products?category=${encodeURIComponent(cat.category)}`}
                  className="ed-cat-tile"
                >
                  <strong>{cat.category}</strong>
                  <span>
                    {cat.count} {Number(cat.count) === 1 ? 'model' : 'models'}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="ed-shop-grid">
          <div className="ed-shop-card">
            <div>
              <span className="ed-eyebrow">Visit &amp; Contact</span>
              <h2 className="ed-shop-title">{SHOP_INFO.name}</h2>
              <p className="ed-story-text" style={{ maxWidth: 'none', marginTop: 10 }}>
                {SHOP_INFO.tagline}
              </p>
            </div>

            <div className="ed-detail-grid">
              <div className="ed-detail-item">
                <MapPin size={18} strokeWidth={1.6} />
                <div>
                  <span className="ed-detail-label">Showroom</span>
                  <span className="ed-detail-value">{SHOP_INFO.address}</span>
                  <span className="ed-callout-desc">{SHOP_INFO.cityRegion}</span>
                </div>
              </div>

              <div className="ed-detail-item">
                <Clock size={18} strokeWidth={1.6} />
                <div>
                  <span className="ed-detail-label">Hours</span>
                  <span className="ed-detail-value">{SHOP_INFO.hours}</span>
                </div>
              </div>

              <div className="ed-detail-item">
                <Mail size={18} strokeWidth={1.6} />
                <div>
                  <span className="ed-detail-label">Email</span>
                  <span className="ed-detail-value">
                    <a href={`mailto:${SHOP_INFO.email}`}>{SHOP_INFO.email}</a>
                  </span>
                </div>
              </div>

              <div className="ed-detail-item">
                <Phone size={18} strokeWidth={1.6} />
                <div>
                  <span className="ed-detail-label">Phone</span>
                  <span className="ed-detail-value">{SHOP_INFO.phone}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="ed-shop-card" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <span className="ed-eyebrow">Our Promise</span>
                <h2 className="ed-shop-title">Built to last</h2>
              </div>

              <ul className="ed-why-list">
                <li>
                  <CheckCircle2 size={17} strokeWidth={1.7} />
                  <span>Direct workshop pricing with honest MRP and zero hidden fees.</span>
                </li>
                <li>
                  <CheckCircle2 size={17} strokeWidth={1.7} />
                  <span>Shop freely as a guest — your cart merges automatically on sign-in.</span>
                </li>
                <li>
                  <CheckCircle2 size={17} strokeWidth={1.7} />
                  <span>Map-pinned doorstep delivery with Cash on Delivery support.</span>
                </li>
                <li>
                  <CheckCircle2 size={17} strokeWidth={1.7} />
                  <span>Live order status timeline from workshop dispatch to delivery.</span>
                </li>
              </ul>
            </div>

            <div className="action-row">
              <Link to="/products" className="btn btn-primary btn-sm">
                Shop Mattresses
              </Link>
              {isAuthenticated ? (
                <Link to="/order-history" className="btn btn-google btn-sm">
                  My Orders
                </Link>
              ) : (
                <Link to="/login" className="btn btn-google btn-sm">
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Staff Bar only visible for Admin / Delivery roles */}
      <RoleGate allowedRoles={[ROLES.ADMIN, ROLES.DELIVERY]}>
        <div className="ed-staff-bar">
          <div className="ed-staff-inner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className={`role-badge role-${role}`}>{getRoleLabel(role)}</span>
              <span style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
                Signed in as{' '}
                <strong style={{ color: 'var(--ink)' }}>
                  {user?.full_name || user?.email}
                </strong>
              </span>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <RoleGate allowedRoles={[ROLES.ADMIN]}>
                <Link to="/admin" className="btn btn-primary btn-sm">
                  Admin Panel
                </Link>
              </RoleGate>
              <RoleGate allowedRoles={[ROLES.DELIVERY, ROLES.ADMIN]}>
                <Link to="/delivery" className="btn btn-google btn-sm">
                  Delivery Portal
                </Link>
              </RoleGate>
            </div>
          </div>
        </div>
      </RoleGate>
    </div>
  );
}
