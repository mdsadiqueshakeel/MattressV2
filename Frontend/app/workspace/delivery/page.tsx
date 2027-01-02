"use client";

import { useCallback, useEffect, useState } from "react";
import { MapPin, RefreshCw, Truck, X } from "lucide-react";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useApp, useAuth } from "@/components/providers";
import { deliveryApi } from "@/lib/services";
import {
  DELIVERY_ALLOWED_TRANSITIONS,
  formatDate,
  formatDateTime,
  formatMoney,
  humanizeStatus,
  rupeesToPaise,
} from "@/lib/format";
import type { Order, OrderDetail } from "@/lib/types";

function DeliveryInner() {
  const { accessToken, logout } = useAuth();
  const { notify } = useApp();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [nextStatus, setNextStatus] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [attemptStatus, setAttemptStatus] = useState("failed");
  const [attemptNote, setAttemptNote] = useState("");
  const [cashRupees, setCashRupees] = useState("");
  const [cashNote, setCashNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await deliveryApi.me({ token: accessToken, onUnauthorized: logout });
      const list = await deliveryApi.listOrders({ token: accessToken, onUnauthorized: logout });
      setOrders(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load assigned orders.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, logout]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openOrder(id: string) {
    try {
      const d = await deliveryApi.getOrder(id, { token: accessToken, onUnauthorized: logout });
      setDetail(d);
      const allowed = DELIVERY_ALLOWED_TRANSITIONS[d.delivery_status] || [];
      setNextStatus(allowed[0] || "");
      setStatusNote("");
      setAttemptNote("");
      setCashRupees("");
      setCashNote("");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not open order.", "error");
    }
  }

  const allowedTransitions = detail ? DELIVERY_ALLOWED_TRANSITIONS[detail.delivery_status] || [] : [];

  return (
    <section className="diy-page">
      <div className="diy-page-head">
        <div>
          <div className="eyebrow">DELIVERY PARTNER PORTAL</div>
          <h1>Assigned deliveries</h1>
          <p>Update delivery status, log attempts, and record cash collections.</p>
        </div>
        <button type="button" className="diy-btn diy-btn-sm" onClick={() => void load()}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="diy-skeleton" style={{ height: 240 }} />
      ) : orders.length === 0 ? (
        <div className="diy-state-card">
          <Truck size={36} aria-hidden="true" />
          <h2>No deliveries assigned right now.</h2>
          <p>New orders assigned to you by an admin will appear here.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {orders.map((o) => {
            const addr = o.delivery_address_snapshot || {};
            return (
              <div
                key={o.id}
                className="diy-card"
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}
              >
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong>{o.order_number}</strong>
                    <span className="diy-badge diy-badge-info">{humanizeStatus(o.delivery_status)}</span>
                    <span className="diy-badge">{humanizeStatus(o.payment_status)}</span>
                  </div>
                  <div style={{ fontSize: 13.5, marginTop: 4 }}>
                    {o.customer_name} {o.customer_phone ? `· ${o.customer_phone}` : ""}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                    <MapPin size={12} style={{ verticalAlign: "middle" }} />{" "}
                    {String(addr.house_no || "")} {String(addr.formatted_address || "")} · {formatDate(o.created_at)}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <strong style={{ display: "block", fontSize: 17 }}>
                    {formatMoney(o.total_minor, o.currency)}
                  </strong>
                  <button
                    type="button"
                    className="diy-btn diy-btn-primary diy-btn-sm"
                    style={{ marginTop: 6 }}
                    onClick={() => void openOrder(o.id)}
                  >
                    Manage delivery
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {detail && (
        <div className="diy-modal-backdrop" role="dialog" aria-modal="true">
          <div className="diy-modal">
            <div className="diy-modal-head">
              <h2>
                {detail.order_number} · {humanizeStatus(detail.delivery_status)}
              </h2>
              <button type="button" className="diy-btn diy-btn-sm" onClick={() => setDetail(null)}>
                <X size={15} />
              </button>
            </div>

            <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 14 }}>
              <strong style={{ color: "var(--ink)" }}>{detail.customer_name}</strong>
              {detail.customer_phone ? ` · ${detail.customer_phone}` : ""}
              <br />
              Total: {formatMoney(detail.total_minor, detail.currency)} · Outstanding:{" "}
              <strong style={{ color: "var(--ink)" }}>
                {formatMoney(detail.outstanding_minor, detail.currency)}
              </strong>
              <br />
              Address: {String(detail.delivery_address_snapshot?.house_no || "")}{" "}
              {String(detail.delivery_address_snapshot?.formatted_address || "")}
            </div>

            <div style={{ display: "grid", gap: 14 }}>
              {allowedTransitions.length > 0 && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await deliveryApi.updateStatus(
                        detail.id,
                        { status: nextStatus, note: statusNote.trim() || undefined },
                        { token: accessToken, onUnauthorized: logout },
                      );
                      notify("Delivery status updated.", "success");
                      await openOrder(detail.id);
                      await load();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : "Status update failed.", "error");
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="diy-card"
                  style={{ padding: 14 }}
                >
                  <strong style={{ display: "block", marginBottom: 8 }}>Update delivery status</strong>
                  <div className="diy-form-grid">
                    <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                      {allowedTransitions.map((s) => (
                        <option key={s} value={s}>
                          {humanizeStatus(s)}
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="Optional note"
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="diy-btn diy-btn-primary diy-btn-sm" style={{ marginTop: 10 }} disabled={busy}>
                    Save status
                  </button>
                </form>
              )}

              {detail.delivery_status !== "delivered" && detail.delivery_status !== "cancelled" && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await deliveryApi.recordAttempt(
                        detail.id,
                        { status: attemptStatus, note: attemptNote.trim() || undefined },
                        { token: accessToken, onUnauthorized: logout },
                      );
                      notify("Delivery attempt logged.", "success");
                      await openOrder(detail.id);
                    } catch (err) {
                      notify(err instanceof Error ? err.message : "Could not log attempt.", "error");
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="diy-card"
                  style={{ padding: 14 }}
                >
                  <strong style={{ display: "block", marginBottom: 8 }}>Log delivery attempt</strong>
                  <div className="diy-form-grid">
                    <select value={attemptStatus} onChange={(e) => setAttemptStatus(e.target.value)}>
                      <option value="attempted">Attempted</option>
                      <option value="failed">Failed</option>
                      <option value="customer_unavailable">Customer unavailable</option>
                      <option value="rescheduled">Rescheduled</option>
                      <option value="delivered">Delivered</option>
                    </select>
                    <input
                      placeholder="Note (e.g. door locked)"
                      value={attemptNote}
                      onChange={(e) => setAttemptNote(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="diy-btn diy-btn-sm" style={{ marginTop: 10 }} disabled={busy}>
                    Record attempt
                  </button>
                </form>
              )}

              {detail.outstanding_minor > 0 && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const paise = rupeesToPaise(cashRupees);
                    if (paise === null || Number.isNaN(paise) || paise <= 0) {
                      notify("Enter a valid cash amount.", "error");
                      return;
                    }
                    setBusy(true);
                    try {
                      await deliveryApi.collectCash(
                        detail.id,
                        { amount_minor: paise, note: cashNote.trim() || undefined },
                        { token: accessToken, onUnauthorized: logout },
                      );
                      notify("Cash collection recorded.", "success");
                      await openOrder(detail.id);
                      await load();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : "Could not record cash.", "error");
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="diy-card"
                  style={{ padding: 14 }}
                >
                  <strong style={{ display: "block", marginBottom: 8 }}>Collect cash (COD)</strong>
                  <div className="diy-form-grid">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      placeholder={`Amount (${detail.currency})`}
                      value={cashRupees}
                      onChange={(e) => setCashRupees(e.target.value)}
                    />
                    <input
                      placeholder="Optional receipt note"
                      value={cashNote}
                      onChange={(e) => setCashNote(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="diy-btn diy-btn-primary diy-btn-sm" style={{ marginTop: 10 }} disabled={busy}>
                    Record cash
                  </button>
                </form>
              )}

              {detail.delivery_attempts.length > 0 && (
                <div>
                  <h3 style={{ margin: "0 0 8px", fontFamily: "var(--serif)" }}>Previous attempts</h3>
                  {detail.delivery_attempts.map((a) => (
                    <div key={a.id} style={{ fontSize: 13, padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                      <strong>Attempt #{a.attempt_number}:</strong> {humanizeStatus(a.status)} ·{" "}
                      {formatDateTime(a.created_at)}
                      {a.note ? ` — ${a.note}` : ""}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default function DeliveryWorkspacePage() {
  return (
    <ProtectedRoute roles={["delivery", "admin"]}>
      <DeliveryInner />
    </ProtectedRoute>
  );
}
