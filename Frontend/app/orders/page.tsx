"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Package } from "lucide-react";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from "@/components/providers";
import { ordersApi } from "@/lib/services";
import { formatDate, formatMoney, humanizeStatus } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import type { CustomerOrderSummary, PaginatedResponse } from "@/lib/types";

function statusTone(status: string): string {
  if (status === "delivered" || status === "completed") return "diy-badge-ok";
  if (status === "cancelled" || status === "failed_delivery" || status === "failed") return "diy-badge-err";
  if (status === "out_for_delivery" || status === "ready_for_dispatch") return "diy-badge-info";
  return "diy-badge-warn";
}

function OrdersInner() {
  const { accessToken, logout } = useAuth();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedResponse<CustomerOrderSummary>>({
    items: [],
    page: 1,
    per_page: 10,
    total: 0,
    total_pages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    ordersApi
      .list({ page, per_page: 10 }, { token: accessToken, signal: ctrl.signal, onUnauthorized: logout })
      .then((res) => setData(res))
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : "Could not load orders.");
        }
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [page, accessToken, logout]);

  return (
    <section className="diy-page">
      <div className="diy-page-head">
        <div>
          <div className="eyebrow">ORDER HISTORY</div>
          <h1>Your orders</h1>
          <p>Follow every step from confirmation to doorstep delivery.</p>
        </div>
        <Link href="/shop" className="diy-btn">
          Continue shopping
        </Link>
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="diy-skeleton" style={{ height: 260 }} />
      ) : data.items.length === 0 ? (
        <div className="diy-state-card">
          <Package size={36} aria-hidden="true" />
          <h2>No orders yet.</h2>
          <p>Once you place an order, you can track delivery updates right here.</p>
          <Link href="/shop" className="diy-btn diy-btn-primary">
            Explore mattresses
          </Link>
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gap: 12 }}>
            {data.items.map((o) => {
              const imgUrl = resolveMediaUrl(o.preview_image_url);
              return (
                <Link
                  key={o.id}
                  href={`/orders/detail?id=${encodeURIComponent(o.id)}`}
                  className="diy-card"
                  style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}
                >
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt=""
                      style={{ width: 64, height: 64, borderRadius: 10, objectFit: "cover" }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 64,
                        height: 64,
                        borderRadius: 10,
                        background: "var(--surface-2)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--muted)",
                      }}
                    >
                      <Package size={24} />
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong>{o.order_number}</strong>
                      <span className={`diy-badge ${statusTone(o.delivery_status)}`}>
                        {humanizeStatus(o.delivery_status)}
                      </span>
                      <span className={`diy-badge ${statusTone(o.payment_status)}`}>
                        Payment: {humanizeStatus(o.payment_status)}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>
                      {o.preview_item_name || "Order item"}
                      {o.preview_size ? ` (${o.preview_size})` : ""}
                      {o.unique_items > 1 ? ` + ${o.unique_items - 1} more` : ""} · {o.item_count} unit(s) ·{" "}
                      {formatDate(o.created_at)}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <strong style={{ fontSize: 17 }}>{formatMoney(o.total_minor, o.currency)}</strong>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>
                      {humanizeStatus(o.payment_method)}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          {data.total_pages > 1 && (
            <div className="diy-pagination">
              <button
                type="button"
                className="diy-btn diy-btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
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
        </>
      )}
    </section>
  );
}

export default function OrdersPage() {
  return (
    <ProtectedRoute>
      <OrdersInner />
    </ProtectedRoute>
  );
}
