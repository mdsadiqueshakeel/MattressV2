"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, MapPin } from "lucide-react";
import ProtectedRoute from "@/components/ProtectedRoute";
import BuildSheet from "@/components/BuildSheet";
import { useApp, useAuth, useCart } from "@/components/providers";
import { addressesApi, ordersApi } from "@/lib/services";
import { formatMoney } from "@/lib/format";
import type { Address } from "@/lib/types";

function CheckoutInner() {
  const { accessToken, logout } = useAuth();
  const { cart, refreshCart } = useCart();
  const { notify } = useApp();
  const router = useRouter();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [note, setNote] = useState("");
  const [loadingAddr, setLoadingAddr] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    setLoadingAddr(true);
    addressesApi
      .list({ token: accessToken, signal: ctrl.signal, onUnauthorized: logout })
      .then((list) => {
        setAddresses(list);
        const def = list.find((a) => a.is_default) || list[0];
        if (def) setSelectedAddressId(def.id);
      })
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : "Could not load addresses.");
        }
      })
      .finally(() => setLoadingAddr(false));
    return () => ctrl.abort();
  }, [accessToken, logout]);

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (cart.items.length === 0) {
      setError("Your bag is empty.");
      return;
    }
    if (cart.has_issues) {
      setError("Please resolve unavailable items in your bag before checking out.");
      return;
    }
    if (!selectedAddressId) {
      setError("Please select or add a delivery address.");
      return;
    }

    setSubmitting(true);
    try {
      const order = await ordersApi.place(
        {
          address_id: selectedAddressId,
          payment_method: "cash",
          note: note.trim() || undefined,
        },
        { token: accessToken, onUnauthorized: logout },
      );
      await refreshCart();
      notify(`Order ${order.order_number} placed!`, "success");
      router.replace(`/orders/detail?id=${encodeURIComponent(order.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not place your order.");
    } finally {
      setSubmitting(false);
    }
  }

  if (cart.items.length === 0) {
    return (
      <section className="diy-state-card">
        <h1>Your bag is empty.</h1>
        <p>Add a mattress or custom 3D build before proceeding to checkout.</p>
        <div className="diy-btn-row">
          <Link href="/shop" className="diy-btn diy-btn-primary">
            Browse mattresses
          </Link>
          <Link href="/studio" className="diy-btn">
            Open 3D Studio
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="diy-page">
      <div className="diy-page-head">
        <div>
          <div className="eyebrow">SECURE CHECKOUT</div>
          <h1>Confirm your order</h1>
          <p>Server-verified totals and live stock reservation.</p>
        </div>
        <Link href="/cart" className="diy-btn">
          Edit bag
        </Link>
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}
      {cart.warnings.map((w, i) => (
        <div key={i} className="diy-alert diy-alert-warn" role="status">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{w}</span>
        </div>
      ))}

      <form onSubmit={handlePlaceOrder} className="diy-cart-grid">
        <div style={{ display: "grid", gap: 20 }}>
          <div className="diy-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontFamily: "var(--serif)", fontSize: 22 }}>
                1. Delivery address
              </h2>
              <Link href="/addresses?next=/checkout" className="diy-btn diy-btn-sm">
                <MapPin size={14} /> Manage addresses
              </Link>
            </div>

            {loadingAddr ? (
              <div className="diy-skeleton" style={{ height: 120 }} />
            ) : addresses.length === 0 ? (
              <div className="diy-alert diy-alert-info">
                <span>
                  No saved address yet.{" "}
                  <Link href="/addresses?next=/checkout" className="diy-link">
                    Add a delivery address
                  </Link>{" "}
                  to complete checkout.
                </span>
              </div>
            ) : (
              addresses.map((addr) => (
                <button
                  type="button"
                  key={addr.id}
                  className={`diy-choice-card ${selectedAddressId === addr.id ? "selected" : ""}`}
                  onClick={() => setSelectedAddressId(addr.id)}
                  aria-pressed={selectedAddressId === addr.id}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <strong>{addr.label}</strong>
                    {addr.is_default && <span className="diy-badge diy-badge-ok">Default</span>}
                    {selectedAddressId === addr.id && <CheckCircle2 size={15} style={{ marginLeft: "auto" }} />}
                  </div>
                  <div style={{ fontSize: 13.5, marginTop: 4 }}>
                    {addr.recipient_name} · {addr.recipient_phone}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                    {addr.house_no}, {addr.formatted_address}
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="diy-card">
            <h2 style={{ margin: "0 0 14px", fontFamily: "var(--serif)", fontSize: 22 }}>
              2. Payment method
            </h2>
            <button type="button" className="diy-choice-card selected" aria-pressed="true">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>Cash on Delivery (COD)</strong>
                <span className="diy-badge diy-badge-ok">Available</span>
              </div>
              <small style={{ color: "var(--muted)" }}>Pay upon delivery to our partner.</small>
            </button>

            <button type="button" className="diy-choice-card" disabled>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>Online Payment (UPI / Card)</strong>
                <span className="diy-badge diy-badge-warn">Coming soon</span>
              </div>
              <small style={{ color: "var(--muted)" }}>
                Disabled until a backend payment gateway webhook is connected.
              </small>
            </button>

            <div className="diy-field" style={{ marginTop: 14, marginBottom: 0 }}>
              <label htmlFor="co-note">Delivery note (optional)</label>
              <textarea
                id="co-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Gate code, preferred delivery window, elevator instructions…"
              />
            </div>
          </div>
        </div>

        <aside className="diy-card">
          <h2 style={{ margin: "0 0 14px", fontFamily: "var(--serif)", fontSize: 22 }}>
            Order summary
          </h2>
          {cart.items.map((item) => (
            <div key={item.id} style={{ paddingBottom: 10, marginBottom: 10, borderBottom: "1px solid var(--line)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13.5 }}>
                <span>
                  <strong>{item.name}</strong> × {item.quantity}
                  {item.selected_size ? ` (${item.selected_size})` : ""}
                </span>
                <strong>{formatMoney(item.line_selling_minor, item.currency)}</strong>
              </div>
              {item.studio_snapshot && <BuildSheet snapshot={item.studio_snapshot} quantity={item.quantity} />}
            </div>
          ))}

          <div className="diy-summary-row">
            <span>Subtotal</span>
            <span>{formatMoney(cart.subtotal_minor, cart.currency)}</span>
          </div>
          {cart.discount_minor > 0 && (
            <div className="diy-summary-row" style={{ color: "var(--ok-ink)" }}>
              <span>Discount</span>
              <span>−{formatMoney(cart.discount_minor, cart.currency)}</span>
            </div>
          )}
          <div className="diy-summary-row total">
            <span>Total</span>
            <span>{formatMoney(cart.total_minor, cart.currency)}</span>
          </div>

          <button
            type="submit"
            className="diy-btn diy-btn-primary"
            style={{ width: "100%", marginTop: 16 }}
            disabled={submitting || !selectedAddressId || cart.has_issues}
          >
            {submitting ? "Placing order…" : `Place order · ${formatMoney(cart.total_minor, cart.currency)}`}
          </button>
        </aside>
      </form>
    </section>
  );
}

export default function CheckoutPage() {
  return (
    <ProtectedRoute>
      <CheckoutInner />
    </ProtectedRoute>
  );
}
