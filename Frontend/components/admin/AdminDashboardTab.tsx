"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { adminApi } from "@/lib/services";
import { useAuth } from "@/components/providers";
import { formatCount, formatDate, formatMoney, humanizeStatus } from "@/lib/format";
import type { DashboardStats } from "@/lib/types";

export default function AdminDashboardTab({
  onOpenOrder,
}: {
  onOpenOrder: (orderId: string) => void;
}) {
  const { accessToken, logout } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    adminApi
      .dashboard({ token: accessToken, signal: ctrl.signal, onUnauthorized: logout })
      .then((res) => setStats(res))
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : "Could not load dashboard.");
        }
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [accessToken, logout, tick]);

  if (loading && !stats) return <div className="diy-skeleton" style={{ height: 320 }} />;

  return (
    <div>
      <div className="diy-page-head" style={{ marginBottom: 18 }}>
        <div>
          <div className="eyebrow">OVERVIEW</div>
          <h1 style={{ fontSize: 30 }}>Dashboard</h1>
        </div>
        <button type="button" className="diy-btn diy-btn-sm" onClick={() => setTick((t) => t + 1)}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {stats && (
        <>
          <div className="diy-kpi-grid">
            <div className="diy-kpi">
              <small>Total Orders</small>
              <strong>{formatCount(stats.total_orders)}</strong>
            </div>
            <div className="diy-kpi">
              <small>Products</small>
              <strong>{formatCount(stats.total_products)}</strong>
            </div>
            <div className="diy-kpi">
              <small>Foam Materials</small>
              <strong>{formatCount(stats.total_foam_materials)}</strong>
            </div>
            <div className="diy-kpi">
              <small>Fabrics</small>
              <strong>{formatCount(stats.total_fabrics)}</strong>
            </div>
            <div className="diy-kpi">
              <small>Collected</small>
              <strong>{formatMoney(stats.total_amount_collected, stats.currency)}</strong>
            </div>
            <div className="diy-kpi">
              <small>Pending</small>
              <strong>{formatMoney(stats.total_amount_pending, stats.currency)}</strong>
            </div>
          </div>

          {stats.accounting_note && (
            <div className="diy-alert diy-alert-info">
              <span>{stats.accounting_note}</span>
            </div>
          )}

          <div className="diy-card">
            <h2 style={{ margin: "0 0 14px", fontFamily: "var(--serif)", fontSize: 22 }}>
              Recent orders
            </h2>
            {stats.recent_orders.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No orders yet.</p>
            ) : (
              <div className="diy-table-wrap">
                <table className="diy-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Date</th>
                      <th>Total</th>
                      <th>Payment</th>
                      <th>Delivery</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recent_orders.map((o) => (
                      <tr key={o.id}>
                        <td>
                          <strong>{o.order_number}</strong>
                        </td>
                        <td>{o.customer_name}</td>
                        <td>{formatDate(o.date)}</td>
                        <td>{formatMoney(o.total_amount_minor, o.currency || stats.currency)}</td>
                        <td>
                          <span className="diy-badge">{humanizeStatus(o.payment_status)}</span>
                        </td>
                        <td>
                          <span className="diy-badge diy-badge-info">
                            {humanizeStatus(o.delivery_status)}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="diy-btn diy-btn-sm"
                            onClick={() => onOpenOrder(o.id)}
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
