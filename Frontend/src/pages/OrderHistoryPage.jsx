import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { formatINR } from '../lib/format.js';
import { apiListMyOrders } from '../services/cartService.js';
import '../styles/storefront.css';

function formatStatusLabel(status) {
  return String(status || '').replace(/_/g, ' ');
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function OrderHistoryPage() {
  const { accessToken } = useAuth();
  const [orders, setOrders] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total_pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadPage(page = 1) {
    setLoading(true);
    setError('');
    try {
      const res = await apiListMyOrders({ page, perPage: 10 }, accessToken);
      setOrders(Array.isArray(res.items) ? res.items : []);
      setMeta({
        page: res.page ?? 1,
        total_pages: res.total_pages ?? 1,
        total: res.total ?? 0,
      });
    } catch (err) {
      setError(err.message || 'Could not load your orders.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!accessToken) return;
    loadPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  return (
    <section className="sf-page">
      <div className="sf-header">
        <div className="sf-header-copy">
          <span className="eyebrow">Account · Orders</span>
          <h1 className="sf-headline" style={{ fontSize: 'clamp(2.2rem, 5vw, 3.6rem)' }}>
            My Orders
          </h1>
        </div>
        <span className="sf-count">
          {loading ? 'Loading...' : `${meta.total} ${meta.total === 1 ? 'order' : 'orders'}`}
        </span>
      </div>

      {error && <p className="form-error">{error}</p>}

      {loading ? (
        <div className="sf-empty">
          <p>Loading order history...</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="sf-empty">
          <Package size={36} color="#5c5850" />
          <h2>No orders yet</h2>
          <p>Once you place an order, you can track its status and details here.</p>
          <div className="action-row">
            <Link to="/products" className="btn btn-primary">
              Start Shopping
            </Link>
            <Link to="/cart" className="btn btn-google">
              View Cart
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="order-list">
            {orders.map((order) => (
              <Link key={order.id} to={`/order/${order.id}`} className="order-card">
                <div className="order-card-top">
                  <span className="order-number">{order.order_number}</span>
                  <span
                    className={`order-status-pill status-${order.delivery_status}`}
                  >
                    {formatStatusLabel(order.delivery_status)}
                  </span>
                </div>

                <div className="order-card-mid">
                  <div>
                    <div className="order-preview-name">
                      {order.preview_item_name || 'Order items'}
                      {order.unique_items > 1 && (
                        <span className="sf-count" style={{ marginLeft: 8 }}>
                          + {order.unique_items - 1} more
                        </span>
                      )}
                    </div>
                    <div className="cart-item-meta" style={{ marginTop: 4 }}>
                      <span>{formatDate(order.created_at)}</span>
                      <span>·</span>
                      <span>
                        {order.item_count} {order.item_count === 1 ? 'unit' : 'units'}
                      </span>
                      {order.preview_size && (
                        <span className="cart-size-pill">{order.preview_size}</span>
                      )}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div className="cart-line-price">
                      {formatINR(order.total_minor, order.currency)}
                    </div>
                    <div className="cart-item-meta" style={{ justifyContent: 'flex-end' }}>
                      <span style={{ textTransform: 'uppercase' }}>
                        {order.payment_method}
                      </span>
                      <span>·</span>
                      <span style={{ textTransform: 'capitalize' }}>
                        {order.payment_status}
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {meta.total_pages > 1 && (
            <div className="sf-pagination">
              <button
                type="button"
                className="btn btn-google btn-sm"
                disabled={meta.page <= 1}
                onClick={() => loadPage(meta.page - 1)}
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
                onClick={() => loadPage(meta.page + 1)}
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
