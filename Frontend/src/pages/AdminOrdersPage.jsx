import BuildSheet from '../studio/BuildSheet';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Eye,
  IndianRupee,
  RefreshCw,
  Search,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { orderService } from '../services/admin/orderService.js';
import { deliveryPartnerService } from '../services/admin/deliveryPartnerService.js';
import { useToast } from '../components/admin/AdminToast.jsx';
import {
  AdminPageHeader,
  EmptyState,
  ErrorBanner,
  Pagination,
  StatusBadge,
  TableSkeleton,
  useAdminApiOpts,
} from '../components/admin/AdminUI.jsx';
import {
  ADMIN_ALLOWED_TRANSITIONS,
  ORDER_TIMELINE_STEPS,
  formatDateTime,
  formatINR,
  humanizeStatus,
  paiseToRupeesInput,
  rupeesToPaise,
} from '../lib/format.js';

function formatAddressSnapshot(addr) {
  if (!addr || typeof addr !== 'object') return '—';
  if (addr.formatted_address) {
    const parts = [addr.house_no, addr.floor, addr.landmark, addr.formatted_address].filter(Boolean);
    return parts.join(', ');
  }
  const parts = [addr.house_no, addr.area_locality, addr.city, addr.state, addr.pincode].filter(
    Boolean
  );
  return parts.length ? parts.join(', ') : JSON.stringify(addr);
}

function OrderDetailsView({ orderId }) {
  const apiOpts = useAdminApiOpts();
  const toast = useToast();

  const [detail, setDetail] = useState(null);
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusNote, setStatusNote] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [assignNote, setAssignNote] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);

  const [cashAmount, setCashAmount] = useState('');
  const [cashNote, setCashNote] = useState('');
  const [cashBusy, setCashBusy] = useState(false);

  const loadDetail = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const [orderRes, partnerRes] = await Promise.all([
          orderService.get(orderId, { ...apiOpts, signal }),
          deliveryPartnerService.list(
            { page: 1, per_page: 100, is_active: true },
            { ...apiOpts, signal }
          ),
        ]);
        setDetail(orderRes);
        setPartners(partnerRes.items || []);
        setSelectedPartnerId(orderRes.current_assignment?.delivery_partner_id || '');
        setCashAmount(
          orderRes.outstanding_minor > 0 ? paiseToRupeesInput(orderRes.outstanding_minor) : ''
        );
      } catch (err) {
        if (err?.name !== 'AbortError') setError(err.message || 'Failed to load order details.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [apiOpts, orderId]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDetail(controller.signal);
    return () => controller.abort();
  }, [loadDetail]);

  async function handleStatusTransition(nextStatus) {
    setStatusBusy(true);
    try {
      const updated = await orderService.updateStatus(
        orderId,
        { status: nextStatus, note: statusNote.trim() || undefined },
        apiOpts
      );
      setDetail(updated);
      setStatusNote('');
      toast.success(`Order updated to ${humanizeStatus(nextStatus)}.`);
    } catch (err) {
      toast.error(err.message || 'Status transition rejected.');
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleAssignPartner(e) {
    e.preventDefault();
    if (!selectedPartnerId) {
      toast.error('Please select an active delivery partner.');
      return;
    }
    setAssignBusy(true);
    try {
      const updated = await orderService.assignDelivery(
        orderId,
        { delivery_partner_id: selectedPartnerId, note: assignNote.trim() || undefined },
        apiOpts
      );
      setDetail(updated);
      setAssignNote('');
      toast.success('Delivery partner assigned.');
    } catch (err) {
      toast.error(err.message || 'Could not assign delivery partner.');
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleCollectCash(e) {
    e.preventDefault();
    const minor = rupeesToPaise(cashAmount);
    if (minor === null || Number.isNaN(minor) || minor <= 0) {
      toast.error('Enter a valid positive cash amount.');
      return;
    }
    if (detail && minor > detail.outstanding_minor) {
      toast.error(
        `Amount cannot exceed outstanding balance (${formatINR(detail.outstanding_minor, detail.currency)}).`
      );
      return;
    }

    setCashBusy(true);
    try {
      const updated = await orderService.collectCash(
        orderId,
        { amount_minor: minor, note: cashNote.trim() || undefined },
        apiOpts
      );
      setDetail(updated);
      setCashNote('');
      setCashAmount(
        updated.outstanding_minor > 0 ? paiseToRupeesInput(updated.outstanding_minor) : ''
      );
      toast.success(
        updated.payment_status === 'completed'
          ? 'Full cash collected. Payment marked completed.'
          : 'Partial cash payment recorded.'
      );
    } catch (err) {
      toast.error(err.message || 'Could not record cash collection.');
    } finally {
      setCashBusy(false);
    }
  }

  if (loading && !detail) {
    return (
      <>
        <AdminPageHeader title="Order Details" subtitle="Loading order..." />
        <div className="adm-panel">
          <TableSkeleton rows={5} cols={4} />
        </div>
      </>
    );
  }

  if (error || !detail) {
    return (
      <>
        <AdminPageHeader
          title="Order Details"
          actions={
            <Link to="/admin/orders" className="adm-btn adm-btn-secondary">
              <ArrowLeft size={15} /> Back to Orders
            </Link>
          }
        />
        <ErrorBanner message={error || 'Order not found.'} onRetry={() => loadDetail()} />
      </>
    );
  }

  const allowedNext = ADMIN_ALLOWED_TRANSITIONS[detail.delivery_status] || [];
  const currentStepIdx = ORDER_TIMELINE_STEPS.indexOf(detail.delivery_status);
  const canAssign = !['delivered', 'cancelled'].includes(detail.delivery_status);
  const canCollectCash =
    detail.payment_method === 'cash' &&
    detail.delivery_status !== 'cancelled' &&
    detail.payment_status !== 'completed' &&
    detail.payment_status !== 'refunded' &&
    detail.outstanding_minor > 0;

  return (
    <>
      <AdminPageHeader
        title={`Order ${detail.order_number}`}
        subtitle={`Placed on ${formatDateTime(detail.created_at)}`}
        actions={
          <>
            <Link to="/admin/orders" className="adm-btn adm-btn-secondary">
              <ArrowLeft size={15} /> Back to Orders
            </Link>
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              onClick={() => loadDetail()}
            >
              <RefreshCw size={15} /> Refresh
            </button>
          </>
        }
      />

      {/* Visual Delivery Timeline */}
      <div className="adm-panel adm-panel-pad">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: '0.94rem' }}>Delivery Status</strong>
            <StatusBadge status={detail.delivery_status} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <StatusBadge status={detail.payment_method} />
            <StatusBadge status={detail.payment_status} />
          </div>
        </div>

        <div className="adm-timeline">
          {ORDER_TIMELINE_STEPS.map((step, idx) => {
            const isDone = currentStepIdx > idx || detail.delivery_status === 'delivered';
            const isCurrent = detail.delivery_status === step;
            return (
              <div
                key={step}
                className={`adm-step ${isCurrent ? 'current' : isDone ? 'done' : ''}`}
              >
                <span className="adm-step-dot">{isDone && !isCurrent ? <Check size={13} /> : idx + 1}</span>
                <span>{humanizeStatus(step)}</span>
              </div>
            );
          })}
        </div>

        {allowedNext.length > 0 && (
          <div
            style={{
              marginTop: 18,
              paddingTop: 16,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <input
              type="text"
              className="adm-input"
              placeholder="Optional status transition note..."
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {allowedNext.map((next) => (
                <button
                  key={next}
                  type="button"
                  disabled={statusBusy}
                  className={`adm-btn adm-btn-sm ${
                    next === 'cancelled'
                      ? 'adm-btn-danger'
                      : next === 'delivered'
                      ? 'adm-btn-accent'
                      : 'adm-btn-primary'
                  }`}
                  onClick={() => handleStatusTransition(next)}
                >
                  Mark as {humanizeStatus(next)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="adm-detail-grid">
        {/* Left column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Ordered Items */}
          <div className="adm-panel">
            <div className="adm-panel-header">
              <h2 className="adm-panel-title">Items Ordered ({detail.items?.length || 0})</h2>
            </div>
            {!detail.items?.length ? (
              <div className="adm-panel-pad adm-field-hint">No line items recorded.</div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Type</th>
                      <th>Qty</th>
                      <th>Unit Price</th>
                      <th>Discount</th>
                      <th>Final</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <span className="adm-cell-primary">{item.product_name_snapshot}</span>
                          {item.configuration_snapshot?.bom ? <BuildSheet snapshot={item.configuration_snapshot} quantity={item.quantity} admin/> : item.configuration_snapshot &&
                            Object.keys(item.configuration_snapshot).length > 0 && (
                              <span className="adm-cell-sub">
                                {Object.entries(item.configuration_snapshot)
                                  .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
                                  .join(' · ')}
                              </span>
                            )}
                        </td>
                        <td>
                          <StatusBadge status={item.item_type} tone="neutral" />
                        </td>
                        <td className="adm-cell-num">{item.quantity}</td>
                        <td className="adm-cell-num">{formatINR(item.unit_price_minor, detail.currency)}</td>
                        <td className="adm-cell-num">{formatINR(item.discount_minor, detail.currency)}</td>
                        <td className="adm-cell-num adm-cell-primary">
                          {formatINR(item.final_amount_minor, detail.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div
              className="adm-panel-pad"
              style={{
                borderTop: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: 4,
                fontSize: '0.88rem',
              }}
            >
              <div>
                Subtotal: <strong className="adm-cell-num">{formatINR(detail.subtotal_minor, detail.currency)}</strong>
              </div>
              <div>
                Discount: <strong className="adm-cell-num">{formatINR(detail.discount_minor, detail.currency)}</strong>
              </div>
              <div style={{ fontSize: '1.05rem', marginTop: 4 }}>
                Total: <strong className="adm-cell-num">{formatINR(detail.total_minor, detail.currency)}</strong>
              </div>
            </div>
          </div>

          {/* Status History */}
          <div className="adm-panel">
            <div className="adm-panel-header">
              <h2 className="adm-panel-title">Status History</h2>
            </div>
            {!detail.status_history?.length ? (
              <div className="adm-panel-pad adm-field-hint">No status transitions recorded yet.</div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Transition</th>
                      <th>Note</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.status_history.map((h) => (
                      <tr key={h.id}>
                        <td>
                          {h.previous_status ? `${humanizeStatus(h.previous_status)} → ` : ''}
                          <StatusBadge status={h.new_status} />
                        </td>
                        <td>{h.note || '—'}</td>
                        <td className="adm-cell-num">{formatDateTime(h.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Delivery Attempts */}
          <div className="adm-panel">
            <div className="adm-panel-header">
              <h2 className="adm-panel-title">Delivery Attempts</h2>
            </div>
            {!detail.delivery_attempts?.length ? (
              <div className="adm-panel-pad adm-field-hint">No delivery attempts logged yet.</div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Status</th>
                      <th>Note</th>
                      <th>Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.delivery_attempts.map((a) => (
                      <tr key={a.id}>
                        <td className="adm-cell-num">#{a.attempt_number}</td>
                        <td>
                          <StatusBadge status={a.status} />
                        </td>
                        <td>{a.note || '—'}</td>
                        <td className="adm-cell-num">{formatDateTime(a.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Customer Info */}
          <div className="adm-panel adm-panel-pad">
            <h2 className="adm-panel-title" style={{ marginBottom: 12 }}>
              Customer &amp; Delivery Address
            </h2>
            <dl className="adm-kv">
              <dt>Name</dt>
              <dd>{detail.customer_name}</dd>
              <dt>Email</dt>
              <dd>{detail.customer_email}</dd>
              <dt>Phone</dt>
              <dd>{detail.customer_phone || '—'}</dd>
              <dt>Address</dt>
              <dd>{formatAddressSnapshot(detail.delivery_address_snapshot)}</dd>
            </dl>
          </div>

          {/* Payment & Cash Collection */}
          <div className="adm-panel adm-panel-pad">
            <h2 className="adm-panel-title" style={{ marginBottom: 12 }}>
              Payment Summary
            </h2>
            <dl className="adm-kv" style={{ marginBottom: 14 }}>
              <dt>Method</dt>
              <dd>
                <StatusBadge status={detail.payment_method} />
              </dd>
              <dt>Status</dt>
              <dd>
                <StatusBadge status={detail.payment_status} />
              </dd>
              <dt>Total</dt>
              <dd className="adm-cell-num">{formatINR(detail.total_minor, detail.currency)}</dd>
              <dt>Collected</dt>
              <dd className="adm-cell-num">{formatINR(detail.total_collected_minor, detail.currency)}</dd>
              <dt>Pending</dt>
              <dd className="adm-cell-num">{formatINR(detail.outstanding_minor, detail.currency)}</dd>
            </dl>

            {canCollectCash ? (
              <form className="adm-section-box" onSubmit={handleCollectCash}>
                <div className="adm-section-head">
                  <h4>Record Cash Collection</h4>
                </div>
                <label className="adm-field">
                  <span className="adm-field-label">Amount Collected (₹)</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={(detail.outstanding_minor / 100).toFixed(2)}
                    className="adm-input"
                    value={cashAmount}
                    onChange={(e) => setCashAmount(e.target.value)}
                  />
                </label>
                <label className="adm-field">
                  <span className="adm-field-label">Note (optional)</span>
                  <input
                    type="text"
                    className="adm-input"
                    placeholder="Cash handover note..."
                    value={cashNote}
                    onChange={(e) => setCashNote(e.target.value)}
                  />
                </label>
                <button type="submit" className="adm-btn adm-btn-accent" disabled={cashBusy}>
                  <IndianRupee size={15} /> {cashBusy ? 'Recording...' : 'Record Cash Payment'}
                </button>
              </form>
            ) : detail.payment_method === 'online' ? (
              <div className="adm-note-bar">
                Online payments are strictly read-only and require verified gateway confirmation.
              </div>
            ) : null}

            {detail.payments?.length > 0 && (
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="adm-field-hint" style={{ fontWeight: 700 }}>
                  Payment Records
                </span>
                {detail.payments.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.82rem',
                      padding: '6px 0',
                      borderBottom: '1px solid #ede8de',
                    }}
                  >
                    <span>
                      {humanizeStatus(p.payment_method)} · {formatDateTime(p.collected_at || p.created_at)}
                    </span>
                    <strong className="adm-cell-num">{formatINR(p.amount_minor, detail.currency)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Delivery Partner Assignment */}
          <div className="adm-panel adm-panel-pad">
            <h2 className="adm-panel-title" style={{ marginBottom: 12 }}>
              Delivery Partner
            </h2>
            {detail.current_assignment ? (
              <div
                style={{
                  marginBottom: 12,
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: '#faf8f4',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Truck size={15} />
                  <strong>{detail.current_assignment.partner_name}</strong>
                </div>
                <div className="adm-field-hint" style={{ marginTop: 4 }}>
                  {detail.current_assignment.partner_phone || detail.current_assignment.partner_email}
                </div>
              </div>
            ) : (
              <p className="adm-field-hint" style={{ marginTop: 0 }}>
                No active delivery partner assigned.
              </p>
            )}

            {canAssign && (
              <form className="adm-form" onSubmit={handleAssignPartner}>
                <label className="adm-field">
                  <span className="adm-field-label">
                    {detail.current_assignment ? 'Reassign Partner' : 'Assign Partner'}
                  </span>
                  <select
                    className="adm-select"
                    value={selectedPartnerId}
                    onChange={(e) => setSelectedPartnerId(e.target.value)}
                  >
                    <option value="">Select active delivery partner...</option>
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name} ({p.phone || p.email})
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  type="text"
                  className="adm-input"
                  placeholder="Optional assignment note..."
                  value={assignNote}
                  onChange={(e) => setAssignNote(e.target.value)}
                />
                <button type="submit" className="adm-btn adm-btn-primary" disabled={assignBusy}>
                  <Truck size={15} />
                  {assignBusy
                    ? 'Saving...'
                    : detail.current_assignment
                    ? 'Reassign Partner'
                    : 'Assign Partner'}
                </button>
              </form>
            )}

            {detail.assignment_history?.length > 0 && (
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="adm-field-hint" style={{ fontWeight: 700 }}>
                  Assignment History
                </span>
                {detail.assignment_history.map((a) => (
                  <div
                    key={a.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.8rem',
                      padding: '5px 0',
                      borderBottom: '1px solid #ede8de',
                      gap: 8,
                    }}
                  >
                    <span>{a.partner_name}</span>
                    <StatusBadge status={a.assignment_status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export default function AdminOrdersPage() {
  const { id } = useParams();
  const apiOpts = useAdminApiOpts();

  const [data, setData] = useState({ items: [], page: 1, per_page: 15, total: 0, total_pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [deliveryStatus, setDeliveryStatus] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === search) return undefined;
    const t = setTimeout(() => {
      setPage(1);
      setSearch(trimmed);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  const loadOrders = useCallback(
    async (signal) => {
      if (id) return;
      setLoading(true);
      setError('');
      try {
        const res = await orderService.list(
          {
            page,
            per_page: 15,
            search: search || undefined,
            payment_status: paymentStatus || undefined,
            delivery_status: deliveryStatus || undefined,
            payment_method: paymentMethod || undefined,
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
          },
          { ...apiOpts, signal }
        );
        setData(res);
      } catch (err) {
        if (err?.name !== 'AbortError') setError(err.message || 'Failed to load orders.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [apiOpts, id, page, search, paymentStatus, deliveryStatus, paymentMethod, fromDate, toDate]
  );

  useEffect(() => {
    if (id) return undefined;
    const controller = new AbortController();
    loadOrders(controller.signal);
    return () => controller.abort();
  }, [id, loadOrders]);

  if (id) {
    return <OrderDetailsView orderId={id} />;
  }

  return (
    <>
      <AdminPageHeader
        title="Orders"
        subtitle="Track customer orders, manage delivery transitions, assign partners, and collect cash."
      />

      <ErrorBanner message={error} onRetry={() => loadOrders()} />

      <div className="adm-panel">
        <div className="adm-toolbar">
          <div className="adm-search-wrap">
            <Search size={15} className="adm-search-icon" />
            <input
              type="text"
              className="adm-input"
              placeholder="Search order number..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <select
            className="adm-select"
            value={paymentStatus}
            onChange={(e) => {
              setPage(1);
              setPaymentStatus(e.target.value);
            }}
          >
            <option value="">All Payments</option>
            <option value="pending">Pending</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </select>

          <select
            className="adm-select"
            value={deliveryStatus}
            onChange={(e) => {
              setPage(1);
              setDeliveryStatus(e.target.value);
            }}
          >
            <option value="">All Delivery</option>
            <option value="ordered">Ordered</option>
            <option value="confirmed">Confirmed</option>
            <option value="processing">Processing</option>
            <option value="ready_for_dispatch">Ready for Dispatch</option>
            <option value="out_for_delivery">Out for Delivery</option>
            <option value="delivered">Delivered</option>
            <option value="failed_delivery">Failed Delivery</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            className="adm-select"
            value={paymentMethod}
            onChange={(e) => {
              setPage(1);
              setPaymentMethod(e.target.value);
            }}
          >
            <option value="">All Modes</option>
            <option value="cash">Cash</option>
            <option value="online">Online</option>
          </select>

          <input
            type="date"
            className="adm-input"
            style={{ width: 150 }}
            aria-label="From date"
            value={fromDate}
            onChange={(e) => {
              setPage(1);
              setFromDate(e.target.value);
            }}
          />
          <input
            type="date"
            className="adm-input"
            style={{ width: 150 }}
            aria-label="To date"
            value={toDate}
            onChange={(e) => {
              setPage(1);
              setToDate(e.target.value);
            }}
          />

          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            onClick={() => loadOrders()}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={8} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title="No orders found"
            description="Orders will appear here once placed or when filters match."
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Total</th>
                  <th>Mode</th>
                  <th>Payment</th>
                  <th>Delivery</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <span className="adm-cell-primary">{order.order_number}</span>
                    </td>
                    <td>
                      <div className="adm-cell-primary">{order.customer_name}</div>
                      <span className="adm-cell-sub">{order.customer_phone || order.customer_email}</span>
                    </td>
                    <td className="adm-cell-num">{formatDateTime(order.created_at)}</td>
                    <td className="adm-cell-num adm-cell-primary">
                      {formatINR(order.total_minor, order.currency)}
                    </td>
                    <td>
                      <StatusBadge status={order.payment_method} />
                    </td>
                    <td>
                      <StatusBadge status={order.payment_status} />
                    </td>
                    <td>
                      <StatusBadge status={order.delivery_status} />
                    </td>
                    <td>
                      <Link
                        to={`/admin/orders/${order.id}`}
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                      >
                        <Eye size={14} /> Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          page={data.page}
          perPage={data.per_page}
          total={data.total}
          totalPages={data.total_pages}
          onPageChange={setPage}
        />
      </div>
    </>
  );
}
