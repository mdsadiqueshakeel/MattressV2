import BuildSheet from '../studio/BuildSheet';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { formatINR, resolveMediaUrl } from '../lib/format.js';
import { apiCancelMyOrder, apiGetMyOrder } from '../services/cartService.js';
import '../styles/storefront.css';

function formatStatus(s) {
  return String(s || '').replace(/_/g, ' ');
}

function formatDateTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const justPlaced = searchParams.get('placed') === '1';
  const { accessToken } = useAuth();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!accessToken || !id) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    apiGetMyOrder(id, accessToken)
      .then((data) => {
        if (!cancelled) setOrder(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load order details.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, accessToken]);

  async function handleCancel() {
    if (!window.confirm('Are you sure you want to cancel this order?')) return;
    setCancelling(true);
    setError('');
    try {
      const updated = await apiCancelMyOrder(id, 'Cancelled from order page', accessToken);
      setOrder(updated);
    } catch (err) {
      setError(err.message || 'Could not cancel this order.');
    } finally {
      setCancelling(false);
    }
  }

  if (loading) {
    return (
      <section className="sf-page">
        <div className="sf-empty">
          <p>Loading order details...</p>
        </div>
      </section>
    );
  }

  if (error && !order) {
    return (
      <section className="sf-page">
        <div className="sf-empty">
          <h2>Order not found</h2>
          <p>{error}</p>
          <div className="action-row">
            <Link to="/order-history" className="btn btn-primary">
              Back to My Orders
            </Link>
            <Link to="/products" className="btn btn-google">
              Browse Products
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const addr = order.delivery_address_snapshot || {};
  const canCancel =
    order.delivery_status === 'ordered' || order.delivery_status === 'confirmed';

  return (
    <section className="sf-page">
      <nav className="sf-breadcrumb" aria-label="Breadcrumb">
        <Link to="/order-history">My Orders</Link>
        <span>/</span>
        <span className="order-number">{order.order_number}</span>
      </nav>

      {justPlaced && (
        <div className="order-success-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <CheckCircle2 size={26} />
            <div>
              <strong>Order placed successfully!</strong>
              <span>
                Order <code>{order.order_number}</code> is confirmed and saved to your account.
              </span>
            </div>
          </div>
          <Link to="/products" className="btn btn-google btn-sm">
            Continue Shopping
          </Link>
        </div>
      )}

      <div className="sf-header">
        <div className="sf-header-copy">
          <span className="eyebrow">Placed on {formatDateTime(order.created_at)}</span>
          <h1 className="sf-headline" style={{ fontSize: 'clamp(1.8rem, 4vw, 2.8rem)' }}>
            {order.order_number}
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className={`order-status-pill status-${order.delivery_status}`}>
            {formatStatus(order.delivery_status)}
          </span>
          {canCancel && (
            <button
              type="button"
              className="btn btn-google btn-sm"
              disabled={cancelling}
              onClick={handleCancel}
            >
              {cancelling ? 'Cancelling...' : 'Cancel Order'}
            </button>
          )}
        </div>
      </div>

      {error && <p className="form-error">{error}</p>}

      <div className="cart-layout">
        <div className="cart-list">
          {/* Items */}
          <section className="co-section">
            <h2 className="co-step-title">Items ({order.items?.length || 0})</h2>
            {(order.items || []).map((item) => {
              const snap = item.configuration_snapshot || {};
              return (
                <div
                  key={item.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '84px minmax(0, 1fr) auto',
                    gap: 14,
                    alignItems: 'center',
                    paddingTop: 12,
                    borderTop: '1px solid #eee8de',
                  }}
                >
                  <div className="cart-item-media" style={{ width: 84 }}>
                    {snap.image_url ? (
                      <img
                        src={resolveMediaUrl(snap.image_url)}
                        alt={item.product_name_snapshot}
                      />
                    ) : (
                      <div
                        className="sf-fallback sf-fallback-compact"
                        style={{ padding: 6, gap: 4 }}
                      >
                        <div className="sf-mattress-art" style={{ width: '82%' }}>
                          <div className="sf-layer sf-layer-top" style={{ height: 8 }} />
                          <div
                            className="sf-layer sf-layer-mid"
                            style={{ height: 7, background: '#b85d35' }}
                          />
                          <div className="sf-layer sf-layer-base" style={{ height: 8 }} />
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="cart-item-body">
                    <strong style={{ fontSize: '0.98rem' }}>
                      {item.product_name_snapshot}
                    </strong>
                    <div className="cart-item-meta">
                      <span>Qty: {item.quantity}</span>
                      <BuildSheet snapshot={snap}/>
                      {snap.selected_size && (
                        <span className="cart-size-pill">{snap.selected_size}</span>
                      )}
                    </div>
                  </div>
                  <div className="cart-item-right">
                    <span className="cart-line-price">
                      {formatINR(item.final_amount_minor, order.currency)}
                    </span>
                    {item.discount_minor > 0 && (
                      <span className="cart-line-save">
                        Saved {formatINR(item.discount_minor, order.currency)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </section>

          {/* Status Timeline */}
          <section className="co-section">
            <h2 className="co-step-title">Order Timeline</h2>
            <div className="order-timeline">
              {(order.status_history || []).map((ev) => (
                <div key={ev.id} className="order-timeline-item">
                  <div className="order-timeline-title">
                    {formatStatus(ev.new_status)}
                  </div>
                  {ev.note && (
                    <div className="order-timeline-meta">{ev.note}</div>
                  )}
                  <div className="order-timeline-meta">
                    {formatDateTime(ev.created_at)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Summary + Address + Delivery Partner */}
        <aside className="cart-summary">
          <h2 className="cart-summary-title">Order Summary</h2>
          <div className="cart-summary-row">
            <span>Total MRP</span>
            <span>{formatINR(order.subtotal_minor, order.currency)}</span>
          </div>
          {order.discount_minor > 0 && (
            <div className="cart-summary-row">
              <span>Discount</span>
              <span className="cart-summary-discount">
                − {formatINR(order.discount_minor, order.currency)}
              </span>
            </div>
          )}
          <div className="cart-summary-row">
            <span>Delivery</span>
            <span className="cart-summary-free">Free</span>
          </div>
          <div className="cart-summary-total">
            <span>Total Amount</span>
            <span>{formatINR(order.total_minor, order.currency)}</span>
          </div>

          <div
            style={{
              borderTop: '1px solid #eee8de',
              paddingTop: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              fontSize: '0.88rem',
            }}
          >
            <span className="cart-summary-title" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              Payment
            </span>
            <div className="cart-summary-row">
              <span>Method</span>
              <strong style={{ textTransform: 'uppercase' }}>{order.payment_method}</strong>
            </div>
            <div className="cart-summary-row">
              <span>Status</span>
              <strong style={{ textTransform: 'capitalize' }}>{order.payment_status}</strong>
            </div>
          </div>

          <div
            style={{
              borderTop: '1px solid #eee8de',
              paddingTop: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: '0.86rem',
              color: 'var(--muted)',
            }}
          >
            <span className="cart-summary-title" style={{ borderBottom: 'none', paddingBottom: 2 }}>
              Delivery Address
            </span>
            <strong style={{ color: 'var(--ink)' }}>
              {addr.recipient_name} {addr.label ? `(${addr.label})` : ''}
            </strong>
            <span>
              {addr.house_no}
              {addr.floor ? `, Floor ${addr.floor}` : ''}
              {addr.landmark ? `, Near ${addr.landmark}` : ''}
            </span>
            <span>
              {addr.area_locality ? `${addr.area_locality}, ` : ''}
              {addr.city}, {addr.state} — {addr.pincode}
            </span>
            <span>Phone: {addr.recipient_phone}</span>
          </div>

          {order.assigned_delivery_partner && (
            <div
              style={{
                borderTop: '1px solid #eee8de',
                paddingTop: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                fontSize: '0.86rem',
              }}
            >
              <span className="cart-summary-title" style={{ borderBottom: 'none', paddingBottom: 2 }}>
                Delivery Partner
              </span>
              <strong>{order.assigned_delivery_partner.full_name}</strong>
              {order.assigned_delivery_partner.phone && (
                <span style={{ color: 'var(--muted)' }}>
                  {order.assigned_delivery_partner.phone}
                </span>
              )}
            </div>
          )}

          <Link to="/order-history" className="btn btn-google" style={{ textAlign: 'center' }}>
            All Orders
          </Link>
        </aside>
      </div>
    </section>
  );
}
