import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  Eye,
  IndianRupee,
  Info,
  Layers,
  Package,
  RefreshCw,
  ShoppingBag,
  SwatchBook,
} from 'lucide-react';
import { dashboardService } from '../services/admin/dashboardService.js';
import {
  AdminPageHeader,
  EmptyState,
  ErrorBanner,
  StatusBadge,
  TableSkeleton,
  useAdminApiOpts,
} from '../components/admin/AdminUI.jsx';
import { formatCount, formatDateTime, formatINR } from '../lib/format.js';

export default function AdminDashboardPage() {
  const apiOpts = useAdminApiOpts();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const data = await dashboardService.getStats({ ...apiOpts, signal });
        setStats(data);
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setError(err.message || 'Failed to load dashboard statistics.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [apiOpts]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  const kpis = [
    { label: 'Total Orders', value: stats ? formatCount(stats.total_orders) : null, icon: ShoppingBag },
    { label: 'Total Products', value: stats ? formatCount(stats.total_products) : null, icon: Package },
    { label: 'Total Foam Materials', value: stats ? formatCount(stats.total_foam_materials) : null, icon: Layers },
    { label: 'Total Fabrics', value: stats ? formatCount(stats.total_fabrics) : null, icon: SwatchBook },
    {
      label: 'Total Amount Collected',
      value: stats ? formatINR(stats.total_amount_collected) : null,
      icon: IndianRupee,
    },
    {
      label: 'Total Amount Pending',
      value: stats ? formatINR(stats.total_amount_pending) : null,
      icon: Clock,
    },
  ];

  return (
    <>
      <AdminPageHeader
        title="Dashboard"
        subtitle="Live operational overview aggregated directly from PostgreSQL."
        actions={
          <button
            type="button"
            className="adm-btn adm-btn-secondary"
            disabled={loading}
            onClick={() => loadDashboard()}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => loadDashboard()} />

      <div className="adm-kpi-grid">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="adm-kpi-card">
              <div className="adm-kpi-top">
                <span className="adm-kpi-label">{kpi.label}</span>
                <span className="adm-kpi-icon" aria-hidden="true">
                  <Icon size={17} />
                </span>
              </div>
              {loading && !stats ? (
                <div className="adm-skeleton" style={{ height: 30, width: '58%' }} />
              ) : (
                <div className="adm-kpi-value">{kpi.value ?? '—'}</div>
              )}
            </div>
          );
        })}
      </div>

      {stats?.accounting_note && (
        <div className="adm-note-bar">
          <Info size={16} style={{ flexShrink: 0 }} />
          <span>{stats.accounting_note}</span>
        </div>
      )}

      <div className="adm-panel">
        <div className="adm-panel-header">
          <h2 className="adm-panel-title">Recent Orders</h2>
          <Link to="/admin/orders" className="adm-btn adm-btn-secondary adm-btn-sm">
            View All Orders
          </Link>
        </div>

        {loading && !stats ? (
          <TableSkeleton rows={5} cols={7} />
        ) : !stats?.recent_orders?.length ? (
          <EmptyState
            icon={ShoppingBag}
            title="No orders yet"
            description="Orders placed by customers will appear here automatically."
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
                  <th>Payment</th>
                  <th>Delivery</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {stats.recent_orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <span className="adm-cell-primary">{order.order_number}</span>
                    </td>
                    <td>{order.customer_name}</td>
                    <td className="adm-cell-num">{formatDateTime(order.date)}</td>
                    <td className="adm-cell-num adm-cell-primary">
                      {formatINR(order.total_amount_minor)}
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
                        <Eye size={14} /> View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
