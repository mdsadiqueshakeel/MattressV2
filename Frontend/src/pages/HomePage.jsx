import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Layers,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Star,
  Store,
  Truck,
  Wallet,
} from 'lucide-react';
import ProductVisual from '../components/ProductVisual.jsx';
import RoleGate from '../components/RoleGate.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { ROLES, getRoleLabel } from '../lib/auth.js';
import { formatINR } from '../lib/format.js';
import {
  fetchProductCategories,
  fetchProducts,
  getDiscountPercent,
} from '../services/productService.js';
import '../styles/storefront.css';
import '../styles/home.css';

// Update these shop details anytime with your exact showroom address & phone number.
const SHOP_INFO = {
  name: 'DIY Mattress Studio & Workshop',
  tagline:
    'We craft mattresses directly in our workshop — allowing you to pick ready-made orthopedic, memory foam, or latex mattresses, or customize every foam density, thickness, and fabric cover layer.',
  address: 'Showroom Address (Update in HomePage.jsx)',
  cityRegion: 'India · Direct Workshop Delivery',
  phone: 'Add Showroom Phone',
  email: 'diymattress1@gmail.com',
  hours: 'Mon – Sun · 10:00 AM – 8:00 PM',
};

export default function HomePage() {
  const { isAuthenticated, user, role } = useAuth();
  const { addToCart } = useCart();

  const [featured, setFeatured] = useState([]);
  const [featuredLoading, setFeaturedLoading] = useState(true);
  const [categories, setCategories] = useState([]);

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

  function handleQuickAdd(event, product) {
    event.preventDefault();
    event.stopPropagation();
    const sizes = product.specifications?.available_sizes;
    const defaultSize = Array.isArray(sizes) && sizes.length > 0 ? sizes[0] : '';
    addToCart(product, { selectedSize: defaultSize, quantity: 1 }).catch(() => {});
  }

  return (
    <div className="home-page">
      {/* Staff quick bar when signed in as Admin or Delivery Partner */}
      <RoleGate allowedRoles={[ROLES.ADMIN, ROLES.DELIVERY]}>
        <div className="home-staff-strip">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className={`role-badge role-${role}`}>{getRoleLabel(role)}</span>
            <span style={{ fontSize: '0.9rem', color: 'var(--muted)' }}>
              Signed in as <strong style={{ color: 'var(--ink)' }}>{user?.full_name || user?.email}</strong>
            </span>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <RoleGate allowedRoles={[ROLES.ADMIN]}>
              <Link to="/admin" className="btn btn-primary btn-sm">
                Open Admin Panel
              </Link>
            </RoleGate>
            <RoleGate allowedRoles={[ROLES.DELIVERY, ROLES.ADMIN]}>
              <Link to="/delivery" className="btn btn-google btn-sm">
                Delivery Portal
              </Link>
            </RoleGate>
          </div>
        </div>
      </RoleGate>

      {/* 1. Split Hero Banner */}
      <section className="home-hero">
        <div className="home-hero-copy">
          <span className="eyebrow">
            {isAuthenticated
              ? `Welcome back${user?.full_name ? `, ${user.full_name}` : ''} · ${SHOP_INFO.name}`
              : 'Direct From Workshop · Custom 3D Mattress Studio'}
          </span>

          <h1 className="home-headline">
            Sleep Built <em>Around You.</em>
          </h1>

          <p className="home-hero-sub">
            Shop factory-direct orthopedic, memory foam, and natural latex
            mattresses — or design every layer of foam, thickness, and fabric
            yourself before we build and deliver it to your door.
          </p>

          <div className="action-row">
            <Link to="/products" className="btn btn-primary">
              Shop Mattresses
            </Link>
            <Link to="/customizer" className="btn btn-google">
              Customize in 3D
            </Link>
          </div>

          <div className="home-hero-stats">
            <div className="home-stat">
              <strong>Direct</strong>
              <span>Workshop pricing</span>
            </div>
            <div className="home-stat">
              <strong>Custom</strong>
              <span>Sizes &amp; foam layers</span>
            </div>
            <div className="home-stat">
              <strong>COD</strong>
              <span>Pay at doorstep</span>
            </div>
          </div>
        </div>

        <div className="home-hero-stage" aria-label="Layered mattress construction preview">
          <span className="home-stage-pill home-stage-pill-top">
            <Layers size={14} color="#b85d35" />
            Custom Layer Stack
          </span>

          <div className="home-stack" aria-hidden="true">
            <div className="home-slab home-slab-cover">Breathable Fabric Cover</div>
            <div className="home-slab home-slab-comfort">Cooling Comfort Layer</div>
            <div className="home-slab home-slab-support">High-Density Foam Core</div>
            <div className="home-slab home-slab-base">Orthopedic Base</div>
          </div>

          <span className="home-stage-pill home-stage-pill-bot">
            <Truck size={14} color="#1e5b3a" />
            Map-Pinned Delivery
          </span>
        </div>
      </section>

      {/* 2. Trust / Value Pillars */}
      <section className="home-trust-strip" aria-label="Store highlights">
        <div className="home-trust-card">
          <span className="home-trust-icon">
            <Store size={19} />
          </span>
          <div>
            <strong>Factory-Direct Store</strong>
            <span>Built in-house with transparent pricing and zero middlemen markup.</span>
          </div>
        </div>
        <div className="home-trust-card">
          <span className="home-trust-icon">
            <Layers size={19} />
          </span>
          <div>
            <strong>Made to Your Feel</strong>
            <span>Pick soft, medium, or firm foam density plus your exact mattress size.</span>
          </div>
        </div>
        <div className="home-trust-card">
          <span className="home-trust-icon">
            <Truck size={19} />
          </span>
          <div>
            <strong>Pin-Drop Delivery</strong>
            <span>Pin your exact location on the map and track delivery step by step.</span>
          </div>
        </div>
        <div className="home-trust-card">
          <span className="home-trust-icon">
            <Wallet size={19} />
          </span>
          <div>
            <strong>Cash on Delivery</strong>
            <span>Shop freely as a guest, merge your cart on login, and pay at your door.</span>
          </div>
        </div>
      </section>

      {/* 3. Featured Products Showcase */}
      {(featuredLoading || featured.length > 0) && (
        <section className="home-section">
          <div className="home-section-head">
            <div>
              <span
                className="eyebrow"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Star size={14} fill="currentColor" aria-hidden="true" />
                Handpicked by Our Shop
              </span>
              <h2 className="home-section-title">Featured Mattresses</h2>
            </div>
            <Link to="/products" className="text-link">
              View All Products →
            </Link>
          </div>

          {featuredLoading ? (
            <div className="sf-grid" aria-busy="true" aria-label="Loading featured products">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="sf-card">
                  <div className="sf-skeleton sf-skel-media" />
                  <div className="sf-card-body">
                    <div className="sf-skeleton sf-skel-line" style={{ width: '40%' }} />
                    <div className="sf-skeleton sf-skel-line" style={{ width: '80%', height: 20 }} />
                    <div className="sf-skeleton sf-skel-line" style={{ width: '55%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="sf-grid">
              {featured.map((product) => {
                const primaryImage =
                  product.images?.find((img) => img.is_primary) || product.images?.[0];
                const discount = getDiscountPercent(
                  product.actual_price_minor,
                  product.discounted_price_minor
                );
                const isOut = product.stock_quantity <= 0;

                return (
                  <Link
                    key={product.id}
                    to={`/product/${product.slug}`}
                    className="sf-card"
                  >
                    <div className="sf-media">
                      <ProductVisual product={product} image={primaryImage} compact />
                      <div className="sf-badges">
                        <span className="sf-badge sf-badge-featured">★ Featured</span>
                        {discount > 0 ? (
                          <span className="sf-badge sf-badge-discount">
                            {discount}% OFF
                          </span>
                        ) : isOut ? (
                          <span className="sf-badge sf-badge-out">Sold Out</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="sf-card-body">
                      <span className="sf-card-category">{product.category}</span>
                      <h3 className="sf-card-title">{product.name}</h3>
                      {product.short_description && (
                        <p className="sf-card-desc">{product.short_description}</p>
                      )}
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
          )}
        </section>
      )}

      {/* 4. Browse by Category */}
      {categories.length > 0 && (
        <section className="home-section">
          <div className="home-section-head">
            <div>
              <span className="eyebrow">Explore the Catalog</span>
              <h2 className="home-section-title">Shop by Category</h2>
            </div>
            <Link to="/products" className="text-link">
              All Categories →
            </Link>
          </div>

          <div className="home-cat-grid">
            {categories.map((cat) => (
              <Link
                key={cat.category}
                to={`/products?category=${encodeURIComponent(cat.category)}`}
                className="home-cat-card"
              >
                <strong>{cat.category}</strong>
                <div className="home-cat-meta">
                  <span>
                    {cat.count} {Number(cat.count) === 1 ? 'product' : 'products'}
                  </span>
                  <span className="home-cat-arrow">Explore →</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 5. 3D Customizer Highlight Band */}
      <section className="home-customizer-band">
        <div>
          <span className="eyebrow">3D Mattress Studio</span>
          <h2>Design Your Own Mattress Layer by Layer</h2>
          <p>
            Not sure which ready-made model fits your back? Choose your exact
            dimensions, pair foam grades and densities, and pick your outer
            fabric finish — built specifically for your bed frame.
          </p>
          <div className="action-row">
            <Link to="/customizer" className="btn btn-primary">
              Launch Customizer →
            </Link>
            <Link
              to="/products"
              className="btn btn-google"
              style={{
                background: 'transparent',
                color: '#f6f4ef',
                borderColor: 'rgba(246, 244, 239, 0.3)',
              }}
            >
              Compare Ready Models
            </Link>
          </div>
        </div>

        <div className="home-steps-grid">
          <div className="home-step-item">
            <span className="home-step-num">1</span>
            <div>
              <strong>Choose Foam Core &amp; Density</strong>
              <span>From plush memory foam to firm bonded &amp; orthopedic support cores.</span>
            </div>
          </div>
          <div className="home-step-item">
            <span className="home-step-num">2</span>
            <div>
              <strong>Set Thickness &amp; Bed Size</strong>
              <span>Tailored dimensions with transparent layer-by-layer pricing.</span>
            </div>
          </div>
          <div className="home-step-item">
            <span className="home-step-num">3</span>
            <div>
              <strong>Pick Fabric &amp; Color Swatch</strong>
              <span>Breathable knitted cotton, quilted jacquard, velvet, and waterproof covers.</span>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Shop Details & Contact */}
      <section id="shop-details" className="home-section">
        <div className="home-section-head">
          <div>
            <span className="eyebrow">Visit &amp; Contact</span>
            <h2 className="home-section-title">About Our Shop</h2>
          </div>
          <Link to="/addresses" className="text-link">
            Pin Your Delivery Location →
          </Link>
        </div>

        <div className="home-shop-grid">
          <div className="home-shop-card">
            <div>
              <h3 className="card-heading" style={{ margin: '0 0 8px' }}>
                {SHOP_INFO.name}
              </h3>
              <p className="home-shop-copy">{SHOP_INFO.tagline}</p>
            </div>

            <div className="home-shop-details">
              <div className="home-detail-row">
                <MapPin size={18} />
                <div>
                  <span>Showroom / Workshop</span>
                  <strong>{SHOP_INFO.address}</strong>
                  <span style={{ textTransform: 'none', fontWeight: 500, marginTop: 2 }}>
                    {SHOP_INFO.cityRegion}
                  </span>
                </div>
              </div>

              <div className="home-detail-row">
                <Clock size={18} />
                <div>
                  <span>Opening Hours</span>
                  <strong>{SHOP_INFO.hours}</strong>
                </div>
              </div>

              <div className="home-detail-row">
                <Mail size={18} />
                <div>
                  <span>Email Support</span>
                  <strong>
                    <a href={`mailto:${SHOP_INFO.email}`}>{SHOP_INFO.email}</a>
                  </strong>
                </div>
              </div>

              <div className="home-detail-row">
                <Phone size={18} />
                <div>
                  <span>Phone / WhatsApp</span>
                  <strong>{SHOP_INFO.phone}</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="home-shop-card" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldCheck size={20} color="#b85d35" />
                <h3 className="card-heading" style={{ margin: 0 }}>
                  Why Buy From Us
                </h3>
              </div>

              <ul className="home-why-list">
                <li>
                  <CheckCircle2 size={17} />
                  <span>Every mattress is inspected for foam density, finish, and edge support.</span>
                </li>
                <li>
                  <CheckCircle2 size={17} />
                  <span>Honest MRP vs selling price with zero hidden checkout fees.</span>
                </li>
                <li>
                  <CheckCircle2 size={17} />
                  <span>Live order status timeline from workshop to your doorstep.</span>
                </li>
                <li>
                  <CheckCircle2 size={17} />
                  <span>Dedicated local delivery partners with map-pinned accuracy.</span>
                </li>
              </ul>
            </div>

            <div className="action-row" style={{ marginTop: 8 }}>
              <Link to="/products" className="btn btn-primary btn-sm">
                Browse Store
              </Link>
              {isAuthenticated ? (
                <Link to="/order-history" className="btn btn-google btn-sm">
                  My Orders
                </Link>
              ) : (
                <Link to="/login" className="btn btn-google btn-sm">
                  Login / Sign Up
                </Link>
              )}
              <Link to="/cart" className="btn btn-google btn-sm">
                View Cart
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
