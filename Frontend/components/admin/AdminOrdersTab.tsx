"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { adminApi } from "@/lib/services";
import { useApp, useAuth } from "@/components/providers";
import BuildSheet from "@/components/BuildSheet";
import {
  ADMIN_ALLOWED_TRANSITIONS,
  formatDate,
  formatDateTime,
  formatMoney,
  humanizeStatus,
  rupeesToPaise,
} from "@/lib/format";
import type { Order, OrderDetail, OrderStatusHistory, PaginatedResponse, UserResponse } from "@/lib/types";

export default function AdminOrdersTab({
  initialOrderId,
  onClearInitialOrder,
}: {
  initialOrderId: string | null;
  onClearInitialOrder: () => void;
}) {
  const { accessToken, logout } = useAuth();
  const { notify } = useApp();

  const [data, setData] = useState<PaginatedResponse<Order>>({
    items: [],
    page: 1,
    per_page: 12,
    total: 0,
    total_pages: 0,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [deliveryStatus, setDeliveryStatus] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [history, setHistory] = useState<OrderStatusHistory[]>([]);
  const [partners, setPartners] = useState<UserResponse[]>([]);
  const [partnerWarning, setPartnerWarning] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [cashRupees, setCashRupees] = useState("");
  const [cashNote, setCashNote] = useState("");
  const [busy, setBusy] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminApi.listOrders(
        {
          page,
          per_page: 12,
          search: search.trim() || undefined,
          delivery_status: deliveryStatus || undefined,
          payment_status: paymentStatus || undefined,
        },
        { token: accessToken, onUnauthorized: logout },
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load orders.");
    } finally {
      setLoading(false);
    }
  }, [page, search, deliveryStatus, paymentStatus, accessToken, logout]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const openOrder = useCallback(
    async (id: string) => {
      setPartnerWarning("");
      setStatusNote("");
      setCashNote("");
      setCashRupees("");
      try {
        const order = await adminApi.getOrder(id, { token: accessToken, onUnauthorized: logout });
        setDetail(order);
        const allowed = ADMIN_ALLOWED_TRANSITIONS[order.delivery_status] || [];
        setNextStatus(allowed[0] || "");
        setPartnerId(order.current_assignment?.delivery_partner_id || "");

        const [histRes, partnersRes] = await Promise.allSettled([
          adminApi.getOrderHistory(id, { token: accessToken, onUnauthorized: logout }),
          (async () => {
            const all: UserResponse[] = [];
            let p = 1;
            let totalPages = 1;
            do {
              const pageRes = await adminApi.listPartners(
                { page: p, per_page: 100, is_active: true },
                { token: accessToken, onUnauthorized: logout },
              );
              all.push(...pageRes.items);
              totalPages = pageRes.total_pages || 1;
              p += 1;
            } while (p <= totalPages && p <= 10);
            return all;
          })(),
        ]);

        if (histRes.status === "fulfilled") setHistory(histRes.value);
        else setHistory(order.status_history || []);

        if (partnersRes.status === "fulfilled") setPartners(partnersRes.value);
        else {
          setPartners([]);
          setPartnerWarning("Could not load active delivery partners list right now.");
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not load order.", "error");
      }
    },
    [accessToken, logout, notify],
  );

  useEffect(() => {
    if (initialOrderId) {
      void openOrder(initialOrderId);
      onClearInitialOrder();
    }
  }, [initialOrderId, openOrder, onClearInitialOrder]);

  const allowedTransitions = detail ? ADMIN_ALLOWED_TRANSITIONS[detail.delivery_status] || [] : [];

  return (
    <div>
      <div className="diy-page-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="eyebrow">FULFILLMENT</div>
          <h1 style={{ fontSize: 30 }}>Orders ({data.total})</h1>
        </div>
      </div>

      <div className="diy-toolbar">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search order #, customer…"
        />
        <select
          value={deliveryStatus}
          onChange={(e) => {
            setDeliveryStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All delivery statuses</option>
          {[
            "ordered",
            "confirmed",
            "processing",
            "ready_for_dispatch",
            "out_for_delivery",
            "delivered",
            "failed_delivery",
            "cancelled",
          ].map((s) => (
            <option key={s} value={s}>
              {humanizeStatus(s)}
            </option>
          ))}
        </select>
        <select
          value={paymentStatus}
          onChange={(e) => {
            setPaymentStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All payments</option>
          {["pending", "completed", "failed", "refunded"].map((s) => (
            <option key={s} value={s}>
              {humanizeStatus(s)}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="diy-skeleton" style={{ height: 280 }} />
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
              {data.items.map((o) => (
                <tr key={o.id}>
                  <td>
                    <strong>{o.order_number}</strong>
                  </td>
                  <td>
                    {o.customer_name}
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>{o.customer_email}</div>
                  </td>
                  <td>{formatDate(o.created_at)}</td>
                  <td>{formatMoney(o.total_minor, o.currency)}</td>
                  <td>
                    <span className="diy-badge">{humanizeStatus(o.payment_status)}</span>
                  </td>
                  <td>
                    <span className="diy-badge diy-badge-info">{humanizeStatus(o.delivery_status)}</span>
                  </td>
                  <td>
                    <button type="button" className="diy-btn diy-btn-sm" onClick={() => void openOrder(o.id)}>
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data.total_pages > 1 && (
        <div className="diy-pagination">
          <button type="button" className="diy-btn diy-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span>
            Page {data.page} of {data.total_pages}
          </span>
          <button
            type="button"
            className="diy-btn diy-btn-sm"
            disabled={page >= data.total_pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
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

            <div style={{ display: "grid", gap: 16 }}>
              <div style={{ fontSize: 13.5, color: "var(--muted)" }}>
                <strong style={{ color: "var(--ink)" }}>{detail.customer_name}</strong> · {detail.customer_email}
                {detail.customer_phone ? ` · ${detail.customer_phone}` : ""}
                <br />
                Total: <strong style={{ color: "var(--ink)" }}>{formatMoney(detail.total_minor, detail.currency)}</strong>{" "}
                · Collected: {formatMoney(detail.total_collected_minor, detail.currency)} · Outstanding:{" "}
                {formatMoney(detail.outstanding_minor, detail.currency)}
              </div>

              <div>
                <h3 style={{ margin: "0 0 8px", fontFamily: "var(--serif)" }}>Items</h3>
                {detail.items.map((item) => (
                  <div key={item.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                      <span>
                        <strong>{item.product_name_snapshot}</strong> × {item.quantity} ({item.item_type})
                      </span>
                      <strong>{formatMoney(item.final_amount_minor, detail.currency)}</strong>
                    </div>
                    {item.item_type !== "product" && (
                      <BuildSheet
                        snapshot={item.configuration_snapshot}
                        admin
                        quantity={item.quantity}
                        orderNumber={detail.order_number}
                      />
                    )}
                  </div>
                ))}
              </div>

              {allowedTransitions.length > 0 && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!nextStatus) return;
                    setBusy(true);
                    try {
                      await adminApi.updateOrderStatus(
                        detail.id,
                        { status: nextStatus, note: statusNote.trim() || undefined },
                        { token: accessToken, onUnauthorized: logout },
                      );
                      notify(`Status updated to ${humanizeStatus(nextStatus)}.`, "success");
                      await openOrder(detail.id);
                      await loadOrders();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : "Status update failed.", "error");
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="diy-card"
                  style={{ padding: 14 }}
                >
                  <strong style={{ display: "block", marginBottom: 8 }}>Update status</strong>
                  <div className="diy-form-grid">
                    <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                      {allowedTransitions.map((st) => (
                        <option key={st} value={st}>
                          {humanizeStatus(st)}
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

              <div className="diy-card" style={{ padding: 14 }}>
                <strong style={{ display: "block", marginBottom: 8 }}>Assign delivery partner</strong>
                {partnerWarning && (
                  <div className="diy-alert diy-alert-warn">
                    <span>{partnerWarning}</span>
                  </div>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <select
                    value={partnerId}
                    onChange={(e) => setPartnerId(e.target.value)}
                    style={{ flex: 1, minWidth: 200 }}
                  >
                    <option value="">Select active partner…</option>
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name} ({p.phone || p.email})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="diy-btn diy-btn-sm"
                    disabled={busy || !partnerId}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await adminApi.assignDelivery(
                          detail.id,
                          { delivery_partner_id: partnerId },
                          { token: accessToken, onUnauthorized: logout },
                        );
                        notify("Partner assigned.", "success");
                        await openOrder(detail.id);
                      } catch (err) {
                        notify(err instanceof Error ? err.message : "Assignment failed.", "error");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Assign
                  </button>
                </div>
              </div>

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
                      await adminApi.collectCash(
                        detail.id,
                        { amount_minor: paise, note: cashNote.trim() || undefined },
                        { token: accessToken, onUnauthorized: logout },
                      );
                      notify("Cash payment recorded.", "success");
                      await openOrder(detail.id);
                      await loadOrders();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : "Cash record failed.", "error");
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="diy-card"
                  style={{ padding: 14 }}
                >
                  <strong style={{ display: "block", marginBottom: 8 }}>Record cash collection</strong>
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
                      placeholder="Optional note"
                      value={cashNote}
                      onChange={(e) => setCashNote(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="diy-btn diy-btn-primary diy-btn-sm" style={{ marginTop: 10 }} disabled={busy}>
                    Record cash
                  </button>
                </form>
              )}

              <div>
                <h3 style={{ margin: "0 0 8px", fontFamily: "var(--serif)" }}>Audit history</h3>
                {history.length === 0 ? (
                  <p style={{ color: "var(--muted)" }}>No history yet.</p>
                ) : (
                  history.map((h) => (
                    <div key={h.id} style={{ fontSize: 13, padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                      <strong>{humanizeStatus(h.new_status)}</strong> · {formatDateTime(h.created_at)}
                      {h.note ? <div style={{ color: "var(--muted)" }}>{h.note}</div> : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
