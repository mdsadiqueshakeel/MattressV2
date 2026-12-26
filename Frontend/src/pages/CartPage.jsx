import BuildSheet from '../studio/BuildSheet';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingBag, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { formatINR, resolveMediaUrl } from '../lib/format.js';
import { MAX_CART_QTY } from '../services/cartService.js';
import '../styles/storefront.css';

export default function CartPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const {
    cart,
    loading,
    busy,
    error,
    isGuestCart,
    updateItemQuantity,
    removeItem,
    clearCart,
  } = useCart();

  const items = cart.items || [];

  function handleCheckout() {
    if (!isAuthenticated) {
      navigate('/login?next=/checkout');
      return;
    }
    navigate('/checkout');
  }

  return (
    <section className="sf-page">
      <div className="sf-header">
        <div className="sf-header-copy">
          <span className="eyebrow">Shopping Bag</span>
          <h1 className="sf-headline" style={{ fontSize: 'clamp(2.2rem, 5vw, 3.6rem)' }}>
            Your Cart
          </h1>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            className="text-link link-btn"
            disabled={busy}
            onClick={() => clearCart().catch(() => {})}
          >
            Clear Cart
          </button>
        )}
      </div>

      {isGuestCart && items.length > 0 && (
        <div className="cart-guest-note">
          <strong>Saved in this browser.</strong> When you log in or sign up,
          these items will be merged automatically into your account cart.
        </div>
      )}

      {cart.warnings?.length > 0 && (
        <div className="cart-warning-box">
          {cart.warnings.map((msg, idx) => (
            <div key={idx}>{msg}</div>
          ))}
        </div>
      )}

      {error && <p className="form-error">{error}</p>}

      {loading ? (
        <div className="sf-empty">
          <p>Loading your cart...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="sf-empty">
          <ShoppingBag size={36} color="#5c5850" />
          <h2>Your cart is empty</h2>
          <p>
            Browse handcrafted mattresses and add items to your cart — even
            before signing in.
          </p>
          <div className="action-row">
            <Link to="/products" className="btn btn-primary">
              Browse Products
            </Link>
            {isAuthenticated && (
              <Link to="/order-history" className="btn btn-google">
                View My Orders
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="cart-layout">
          <div className="cart-list">
            {items.map((item) => {
              const maxAllowed = Math.min(
                item.stock_quantity ?? MAX_CART_QTY,
                MAX_CART_QTY
              );
              const saveAmt = item.line_discount_minor || 0;

              return (
                <article key={item.id} className="cart-item-card">
                  <Link
                    to={item.studio_snapshot?'/customizer':`/product/${item.slug || item.product_id}`} state={item.studio_snapshot?{design:item.studio_snapshot.design}:undefined}
                    className="cart-item-media"
                  >
                    {item.image_url ? (
                      <img src={resolveMediaUrl(item.image_url)} alt={item.name} />
                    ) : (
                      <div
                        className="sf-fallback sf-fallback-compact"
                        style={{ padding: 10, gap: 6 }}
                      >
                        <div className="sf-mattress-art" style={{ width: '80%' }}>
                          <div className="sf-layer sf-layer-top" style={{ height: 10 }} />
                          <div
                            className="sf-layer sf-layer-mid"
                            style={{ height: 9, background: '#b85d35' }}
                          />
                          <div className="sf-layer sf-layer-base" style={{ height: 11 }} />
                        </div>
                      </div>
                    )}
                  </Link>

                  <div className="cart-item-body">
                    <span className="sf-card-category">{item.category}</span>
                    <Link
                      to={item.studio_snapshot?'/customizer':`/product/${item.slug || item.product_id}`} state={item.studio_snapshot?{design:item.studio_snapshot.design}:undefined}
                      className="cart-item-title"
                    >
                      {item.name}
                    </Link>

                    <div className="cart-item-meta">
                      {item.selected_size && (
                        <span className="cart-size-pill">Size: {item.selected_size}</span>
                      )}
                      <span>Unit: {formatINR(item.unit_selling_price_minor, cart.currency)}</span>
                    </div>

                    <BuildSheet snapshot={item.studio_snapshot}/>
                    {item.stock_issue && (
                      <p className="cart-item-issue">{item.stock_issue}</p>
                    )}

                    <div className="cart-item-controls">
                      <div className="qty-stepper" aria-label={`Quantity for ${item.name}`}>
                        <button
                          type="button"
                          className="qty-btn"
                          disabled={busy || item.quantity <= 1}
                          onClick={() =>
                            updateItemQuantity(item.id, item.quantity - 1).catch(() => {})
                          }
                          aria-label="Decrease quantity"
                        >
                          −
                        </button>
                        <span className="qty-value">{item.quantity}</span>
                        <button
                          type="button"
                          className="qty-btn"
                          disabled={busy || item.quantity >= maxAllowed || maxAllowed <= 0}
                          onClick={() =>
                            updateItemQuantity(item.id, item.quantity + 1).catch(() => {})
                          }
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        className="cart-remove-btn"
                        disabled={busy}
                        onClick={() => removeItem(item.id).catch(() => {})}
                      >
                        <Trash2 size={15} />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>

                  <div className="cart-item-right">
                    <span className="cart-line-price">
                      {formatINR(item.line_selling_minor, cart.currency)}
                    </span>
                    {saveAmt > 0 && (
                      <>
                        <span className="cart-line-mrp">
                          {formatINR(item.line_actual_minor, cart.currency)}
                        </span>
                        <span className="cart-line-save">
                          Save {formatINR(saveAmt, cart.currency)}
                        </span>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <aside className="cart-summary">
            <h2 className="cart-summary-title">
              Price Details ({cart.item_count} {cart.item_count === 1 ? 'item' : 'items'})
            </h2>

            <div className="cart-summary-row">
              <span>Total MRP</span>
              <span>{formatINR(cart.subtotal_minor, cart.currency)}</span>
            </div>

            {cart.discount_minor > 0 && (
              <div className="cart-summary-row">
                <span>Product Discount</span>
                <span className="cart-summary-discount">
                  − {formatINR(cart.discount_minor, cart.currency)}
                </span>
              </div>
            )}

            <div className="cart-summary-row">
              <span>Delivery Charges</span>
              <span className="cart-summary-free">Free</span>
            </div>

            <div className="cart-summary-total">
              <span>Total Amount</span>
              <span>{formatINR(cart.total_minor, cart.currency)}</span>
            </div>

            {cart.discount_minor > 0 && (
              <div className="cart-savings-banner">
                You will save {formatINR(cart.discount_minor, cart.currency)} on this order
              </div>
            )}

            {cart.has_issues && (
              <p className="cart-item-issue" style={{ textAlign: 'center' }}>
                Please resolve stock warnings above before placing your order.
              </p>
            )}

            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || cart.has_issues}
              onClick={handleCheckout}
            >
              {isAuthenticated ? 'Proceed to Checkout' : 'Login & Checkout'}
            </button>

            <Link
              to="/products"
              className="btn btn-google"
              style={{ textAlign: 'center' }}
            >
              Continue Shopping
            </Link>
          </aside>
        </div>
      )}
    </section>
  );
}
