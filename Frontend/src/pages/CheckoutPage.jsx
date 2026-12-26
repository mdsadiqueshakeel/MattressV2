import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { MapPin, ShieldCheck, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { formatINR } from '../lib/format.js';
import { apiListMyAddresses, apiPlaceOrder } from '../services/cartService.js';
import '../styles/storefront.css';

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isLoading: authLoading, accessToken } = useAuth();
  const { cart, loading: cartLoading, markCartEmptied, showToast } = useCart();

  const [addresses, setAddresses] = useState([]);
  const [addrLoading, setAddrLoading] = useState(true);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAuthenticated || !accessToken) return;
    let cancelled = false;
    setAddrLoading(true);
    apiListMyAddresses(accessToken)
      .then((list) => {
        if (cancelled) return;
        const rows = Array.isArray(list) ? list : [];
        setAddresses(rows);
        const def = rows.find((a) => a.is_default) || rows[0];
        if (def) setSelectedAddressId(def.id);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load delivery addresses.');
      })
      .finally(() => {
        if (!cancelled) setAddrLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, accessToken]);

  // Preserve guest cart and send guests straight to login, then back to /checkout.
  if (!authLoading && !isAuthenticated) {
    return <Navigate to="/login?next=/checkout" replace />;
  }

  const items = cart.items || [];

  async function handlePlaceOrder(event) {
    event.preventDefault();
    setError('');

    if (!selectedAddressId) {
      setError('Please select or add a delivery address to continue.');
      return;
    }
    if (items.length === 0) {
      setError('Your cart is empty.');
      return;
    }
    if (cart.has_issues) {
      setError('Please update stock issues in your cart before placing the order.');
      return;
    }

    setPlacing(true);
    try {
      const order = await apiPlaceOrder(
        {
          address_id: selectedAddressId,
          payment_method: paymentMethod,
          note,
        },
        accessToken
      );
      markCartEmptied();
      showToast(`Order ${order.order_number} placed successfully!`, {
        type: 'success',
        actionTo: `/order/${order.id}`,
        actionLabel: 'Track Order',
      });
      navigate(`/order/${order.id}?placed=1`, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not place your order. Please try again.');
    } finally {
      setPlacing(false);
    }
  }

  if (authLoading || cartLoading) {
    return (
      <section className="sf-page">
        <div className="sf-empty">
          <p>Preparing checkout...</p>
        </div>
      </section>
    );
  }

  if (items.length === 0) {
    return (
      <section className="sf-page">
        <div className="sf-empty">
          <h2>Your cart is empty</h2>
          <p>Add a mattress to your cart before proceeding to checkout.</p>
          <div className="action-row">
            <Link to="/products" className="btn btn-primary">
              Browse Products
            </Link>
            <Link to="/order-history" className="btn btn-google">
              View My Orders
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="sf-page">
      <div className="sf-header">
        <div className="sf-header-copy">
          <span className="eyebrow">Secure Checkout</span>
          <h1 className="sf-headline" style={{ fontSize: 'clamp(2.2rem, 5vw, 3.6rem)' }}>
            Checkout
          </h1>
        </div>
        <Link to="/cart" className="text-link">
          ← Back to Cart
        </Link>
      </div>

      <form className="cart-layout" onSubmit={handlePlaceOrder}>
        <div className="cart-list">
          {/* Step 1: Delivery Address */}
          <section className="co-section">
            <div className="co-section-head">
              <h2 className="co-step-title">
                <span className="co-step-num">1</span>
                Delivery Address
              </h2>
              <Link to="/addresses" className="text-link">
                + Add / Manage Addresses
              </Link>
            </div>

            {addrLoading ? (
              <p className="subtitle" style={{ fontSize: '0.92rem' }}>
                Loading saved addresses...
              </p>
            ) : addresses.length === 0 ? (
              <div className="cart-guest-note">
                <div style={{ marginBottom: 10 }}>
                  <strong>No delivery address saved yet.</strong> Pin your
                  delivery location and add house/floor details to place your
                  order.
                </div>
                <Link to="/addresses" className="btn btn-primary btn-sm">
                  <MapPin size={15} />
                  <span>Add Delivery Address</span>
                </Link>
              </div>
            ) : (
              <div className="co-option-grid">
                {addresses.map((addr) => {
                  const isSelected = addr.id === selectedAddressId;
                  return (
                    <label
                      key={addr.id}
                      className={isSelected ? 'co-option selected' : 'co-option'}
                    >
                      <input
                        type="radio"
                        name="address_id"
                        checked={isSelected}
                        onChange={() => setSelectedAddressId(addr.id)}
                      />
                      <div className="co-option-body">
                        <div className="co-option-title">
                          <span>{addr.recipient_name}</span>
                          <span className="cart-size-pill">{addr.label}</span>
                          {addr.is_default && (
                            <span className="sf-spec-pill">Default</span>
                          )}
                        </div>
                        <span className="co-option-sub">
                          {addr.house_no}
                          {addr.floor ? `, Floor ${addr.floor}` : ''}
                          {addr.landmark ? `, Near ${addr.landmark}` : ''}
                          {addr.area_locality ? `, ${addr.area_locality}` : ''}
                        </span>
                        <span className="co-option-sub">
                          {addr.city}, {addr.state} — {addr.pincode} · Phone:{' '}
                          {addr.recipient_phone}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </section>

          {/* Step 2: Payment Method */}
          <section className="co-section">
            <h2 className="co-step-title">
              <span className="co-step-num">2</span>
              Payment Method
            </h2>

            <div className="co-option-grid">
              <label
                className={paymentMethod === 'cash' ? 'co-option selected' : 'co-option'}
              >
                <input
                  type="radio"
                  name="payment_method"
                  value="cash"
                  checked={paymentMethod === 'cash'}
                  onChange={() => setPaymentMethod('cash')}
                />
                <div className="co-option-body">
                  <div className="co-option-title">
                    <Wallet size={16} />
                    <span>Cash on Delivery (COD)</span>
                  </div>
                  <span className="co-option-sub">
                    Pay in cash to our delivery partner when your mattress arrives.
                  </span>
                </div>
              </label>

              <label
                className={paymentMethod === 'online' ? 'co-option selected' : 'co-option'}
              >
                <input
                  type="radio"
                  name="payment_method"
                  value="online"
                  checked={paymentMethod === 'online'}
                  onChange={() => setPaymentMethod('online')}
                />
                <div className="co-option-body">
                  <div className="co-option-title">
                    <ShieldCheck size={16} />
                    <span>Online Payment (UPI / Card)</span>
                    <span className="sf-spec-pill">Pending verification</span>
                  </div>
                  <span className="co-option-sub">
                    Places your order immediately with payment status pending
                    until gateway payment is completed.
                  </span>
                </div>
              </label>
            </div>
          </section>

          {/* Step 3: Delivery Note */}
          <section className="co-section">
            <h2 className="co-step-title">
              <span className="co-step-num">3</span>
              Delivery Instructions (Optional)
            </h2>
            <label className="field">
              <input
                type="text"
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Call before delivery, lift available..."
              />
            </label>
          </section>
        </div>

        {/* Sticky Order Summary */}
        <aside className="cart-summary">
          <h2 className="cart-summary-title">
            Order Summary ({cart.item_count} {cart.item_count === 1 ? 'item' : 'items'})
          </h2>

          <div className="co-mini-items">
            {items.map((item) => (
              <div key={item.id} className="co-mini-item">
                <div>
                  <span className="co-mini-name">
                    {item.name} × {item.quantity}
                  </span>
                  {item.selected_size && (
                    <span className="co-mini-meta">{item.selected_size}</span>
                  )}
                </div>
                <strong>{formatINR(item.line_selling_minor, cart.currency)}</strong>
              </div>
            ))}
          </div>

          <div style={{ borderTop: '1px solid #eee8de', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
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
          </div>

          <div className="cart-summary-total">
            <span>Total Payable</span>
            <span>{formatINR(cart.total_minor, cart.currency)}</span>
          </div>

          {cart.discount_minor > 0 && (
            <div className="cart-savings-banner">
              Total savings: {formatINR(cart.discount_minor, cart.currency)}
            </div>
          )}

          {error && <p className="form-error">{error}</p>}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={placing || !selectedAddressId || cart.has_issues}
          >
            {placing ? 'Placing Order...' : `Place Order · ${formatINR(cart.total_minor, cart.currency)}`}
          </button>

          <p className="sf-tax-note" style={{ margin: 0, textAlign: 'center' }}>
            Prices &amp; stock are verified securely on our server when you place the order.
          </p>
        </aside>
      </form>
    </section>
  );
}
