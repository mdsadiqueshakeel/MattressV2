"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Truck } from "lucide-react";
import ProtectedRoute from "@/components/ProtectedRoute";
import BuildSheet from "@/components/BuildSheet";
import { useApp, useAuth } from "@/components/providers";
import { ordersApi } from "@/lib/services";
import { formatDateTime, formatMoney, humanizeStatus, ORDER_TIMELINE_STEPS } from "@/lib/format";
import type { CustomerOrderDetail, CustomerOrderTracking } from "@/lib/types";

const CANCELLABLE_STATUSES = new Set(["ordered", "confirmed"]);

function OrderDetailInner() {
  const { accessToken, logout } = useAuth();
  const { notify } = useApp();
  const searchParams = useSearchParams();
  const id = searchParams.get("id");

  const [order, setOrder] = useState<CustomerOrderDetail | null>(null);
  const [tracking, setTracking] = useState<CustomerOrderTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    if (!id) {
      setError("Missing order ID.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [detail, track] = await Promise.all([
        ordersApi.get(id, { token: accessToken, onUnauthorized: logout }),
        ordersApi.tracking(id, { token: accessToken, onUnauthorized: logout }).catch(() => null),
      ]);
      setOrder(detail);
      setTracking(track);
    } catch (err) {
      setOrder(null);
      setError(err instanceof Error ? err.message : "Could not load order.");
    } finally {
      setLoading(false);
    }
  }, [id, accessToken, logout]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCancel() {
    if (!order) return;
    if (!window.confirm(`Cancel order ${order.order_number}?`)) return;
    setCancelling(true);
    setActionError("");
    try {
      const updated = await ordersApi.cancel(order.id, cancelReason.trim() || undefined, {
        token: accessToken,
        onUnauthorized: logout,
      });
      setOrder(updated);
      setCancelReason("");
      notify("Order cancelled.", "info");
      const refreshedTrack = await ordersApi
        .tracking(order.id, { token: accessToken, onUnauthorized: logout })
        .catch(() => null);
      setTracking(refreshedTrack);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not cancel order.");
    } finally {
      setCancelling(false);
    }
  }

  if (loading) {
    return (
      <section className="diy-page">
        <div className="diy-skeleton" style={{ height: 340 }} />
      </section>
    );
  }

  if (error || !order) {
    return (
      <section className="diy-state-card">
        <h1>Order not found</h1>
        <p>{error || "We couldn't find that order."}</p>
        <Link href="/orders" className="diy-btn diy-btn-primary">
          Back to orders
        </Link>
      </section>
    );
  }

  const liveStatus = tracking?.delivery_status || order.delivery_status;
  const currentStepIdx = ORDER_TIMELINE_STEPS.indexOf(liveStatus as (typeof ORDER_TIMELINE_STEPS)[number]);
  const addr = order.delivery_address_snapshot || {};
  const partner = tracking?.assigned_delivery_partner || order.assigned_delivery_partner;
  const history = tracking?.status_history || order.status_history || [];
  const canCancel = CANCELLABLE_STATUSES.has(liveStatus);

  return (
    <section className="diy-page">
      <Link href="/orders" className="back-link">
        <ArrowLeft size={15} /> Back to orders
      </Link>

      <div className="diy-page-head" style={{ marginTop: 12 }}>
        <div>
          <div className="eyebrow">ORDER {order.order_number}</div>
          <h1>{humanizeStatus(liveStatus)}</h1>
          <p>
            Placed {formatDateTime(order.created_at)} · Payment: {humanizeStatus(order.payment_status)} (
            {humanizeStatus(order.payment_method)})
          </p>
        </div>
        <strong style={{ fontSize: 24 }}>{formatMoney(order.total_minor, order.currency)}</strong>
      </div>

      {actionError && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{actionError}</span>
        </div>
      )}

      <div className="diy-card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Truck size={18} />
          <h2 style={{ margin: 0, fontFamily: "var(--serif)", fontSize: 20 }}>Live tracking</h2>
        </div>

        {liveStatus === "cancelled" || liveStatus === "failed_delivery" ? (
          <div className="diy-alert diy-alert-error" style={{ marginTop: 14, marginBottom: 0 }}>
            <span>This order is currently marked as {humanizeStatus(liveStatus)}.</span>
          </div>
        ) : (
          <div className="diy-timeline">
            {ORDER_TIMELINE_STEPS.map((step, i) => (
              <div
                key={step}
                className={`diy-step ${i < currentStepIdx ? "done" : i === currentStepIdx ? "current" : ""}`}
              >
                {humanizeStatus(step)}
              </div>
            ))}
          </div>
        )}

        {partner && (
          <div style={{ marginTop: 12, fontSize: 13.5, color: "var(--muted)" }}>
            Assigned delivery partner: <strong style={{ color: "var(--ink)" }}>{partner.full_name}</strong>
            {partner.phone ? ` · ${partner.phone}` : ""}
          </div>
        )}
      </div>

      <div className="diy-cart-grid">
        <div style={{ display: "grid", gap: 20 }}>
          <div className="diy-card">
            <h2 style={{ margin: "0 0 12px", fontFamily: "var(--serif)", fontSize: 20 }}>Items</h2>
            {order.items.map((item) => (
              <div key={item.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                  <div>
                    <strong>{item.product_name_snapshot}</strong> × {item.quantity}
                    <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                      {item.item_type !== "product" ? "Custom 3D Mattress" : "Catalog Product"}
                      {typeof item.configuration_snapshot?.selected_size === "string" &&
                      item.configuration_snapshot.selected_size
                        ? ` · ${item.configuration_snapshot.selected_size}`
                        : ""}
                    </div>
                  </div>
                  <strong>{formatMoney(item.final_amount_minor, order.currency)}</strong>
                </div>
                {item.item_type !== "product" && (
                  <BuildSheet
                    snapshot={item.configuration_snapshot}
                    quantity={item.quantity}
                    orderNumber={order.order_number}
                  />
                )}
              </div>
            ))}
          </div>

          <div className="diy-card">
            <h2 style={{ margin: "0 0 12px", fontFamily: "var(--serif)", fontSize: 20 }}>Status history</h2>
            {history.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No status history recorded yet.</p>
            ) : (
              history.map((h) => (
                <div key={h.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)", fontSize: 13.5 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong>{humanizeStatus(h.new_status)}</strong>
                    <span style={{ color: "var(--muted)", fontSize: 12 }}>{formatDateTime(h.created_at)}</span>
                  </div>
                  {h.note && <div style={{ color: "var(--muted)", marginTop: 2 }}>{h.note}</div>}
                </div>
              ))
            )}
          </div>
        </div>

        <aside style={{ display: "grid", gap: 20 }}>
          <div className="diy-card">
            <h2 style={{ margin: "0 0 12px", fontFamily: "var(--serif)", fontSize: 20 }}>Delivery address</h2>
            <div style={{ fontSize: 13.5 }}>
              <strong>{String(addr.recipient_name || order.customer_name)}</strong>
              <div>{String(addr.recipient_phone || order.customer_phone || "")}</div>
              <div style={{ color: "var(--muted)", marginTop: 4 }}>
                {String(addr.house_no || "")}
                {addr.floor ? `, ${String(addr.floor)}` : ""}
                <br />
                {String(addr.formatted_address || "")}
              </div>
            </div>
          </div>

          <div className="diy-card">
            <h2 style={{ margin: "0 0 10px", fontFamily: "var(--serif)", fontSize: 20 }}>Summary</h2>
            <div className="diy-summary-row">
              <span>Subtotal</span>
              <span>{formatMoney(order.subtotal_minor, order.currency)}</span>
            </div>
            {order.discount_minor > 0 && (
              <div className="diy-summary-row" style={{ color: "var(--ok-ink)" }}>
                <span>Discount</span>
                <span>−{formatMoney(order.discount_minor, order.currency)}</span>
              </div>
            )}
            <div className="diy-summary-row total">
              <span>Total</span>
              <span>{formatMoney(order.total_minor, order.currency)}</span>
            </div>
            <div className="diy-summary-row">
              <span>Collected</span>
              <span>{formatMoney(order.total_collected_minor, order.currency)}</span>
            </div>
            <div className="diy-summary-row">
              <span>Outstanding</span>
              <span>{formatMoney(order.outstanding_minor, order.currency)}</span>
            </div>

            {canCancel && (
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
                <div className="diy-field" style={{ marginBottom: 8 }}>
                  <label htmlFor="cancel-reason">Cancellation reason (optional)</label>
                  <input
                    id="cancel-reason"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Changed mind / wrong size…"
                  />
                </div>
                <button
                  type="button"
                  className="diy-btn diy-btn-danger"
                  style={{ width: "100%" }}
                  disabled={cancelling}
                  onClick={() => void handleCancel()}
                >
                  {cancelling ? "Cancelling…" : "Cancel order"}
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

export default function OrderDetailPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <section className="diy-state-card">
            <div className="diy-spinner" aria-hidden="true" />
          </section>
        }
      >
        <OrderDetailInner />
      </Suspense>
    </ProtectedRoute>
  );
}
