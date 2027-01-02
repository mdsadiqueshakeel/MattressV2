"use client";

import Link from "next/link";
import { AlertTriangle, BedDouble, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useAuth, useCart } from "@/components/providers";
import BuildSheet from "@/components/BuildSheet";
import { formatMoney } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";

export default function CartPage() {
  const { isAuthenticated } = useAuth();
  const { cart, cartLoading, cartError, updateCartItemQty, removeCartItem, clearCart } = useCart();

  return (
    <div className="diy-page">
      <div className="diy-page-head">
        <div>
          <div className="eyebrow">YOUR BAG</div>
          <h1>
            Ready when <em>you are.</em>
          </h1>
          <p>
            {cart.item_count} item{cart.item_count === 1 ? "" : "s"} in your bag
            {!isAuthenticated ? " (saved locally until you sign in)." : "."}
          </p>
        </div>
        {cart.items.length > 0 && (
          <button
            type="button"
            className="diy-btn diy-btn-danger diy-btn-sm"
            onClick={() => {
              if (window.confirm("Remove all items from your bag?")) {
                void clearCart();
              }
            }}
          >
            <Trash2 size={14} /> Clear bag
          </button>
        )}
      </div>

      {cartError && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{cartError}</span>
        </div>
      )}
      {cart.warnings.map((w, i) => (
        <div key={i} className="diy-alert diy-alert-warn" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{w}</span>
        </div>
      ))}

      {cartLoading && cart.items.length === 0 ? (
        <div className="diy-skeleton" style={{ height: 280 }} />
      ) : cart.items.length === 0 ? (
        <div className="diy-state-card">
          <ShoppingBag size={36} aria-hidden="true" />
          <h2>Your bag is empty.</h2>
          <p>Explore our live catalog or build a custom mattress in the 3D Studio.</p>
          <div className="diy-btn-row">
            <Link href="/shop" className="diy-btn diy-btn-primary">
              Browse mattresses
            </Link>
            <Link href="/studio" className="diy-btn">
              Open 3D Studio
            </Link>
          </div>
        </div>
      ) : (
        <div className="diy-cart-grid">
          <div className="diy-card">
            {cart.items.map((item) => {
              const imgUrl = resolveMediaUrl(item.image_url);
              const isCustom = !item.product_id || Boolean(item.studio_snapshot);
              const maxQty = Math.max(1, Math.min(20, item.stock_quantity || 20));
              return (
                <div key={item.id} className="diy-cart-item">
                  {imgUrl ? (
                    <img src={imgUrl} alt={item.name} className="diy-cart-thumb" />
                  ) : (
                    <div className="diy-cart-thumb" aria-hidden="true">
                      <BedDouble size={26} />
                    </div>
                  )}

                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      {isCustom ? (
                        <strong>{item.name}</strong>
                      ) : (
                        <Link
                          href={`/product?slug=${encodeURIComponent(item.slug || item.product_id || "")}`}
                          className="diy-link"
                          style={{ textDecoration: "none", color: "var(--ink)", fontWeight: 700 }}
                        >
                          {item.name}
                        </Link>
                      )}
                      {isCustom && <span className="diy-badge diy-badge-wine">Custom 3D</span>}
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                      {item.category}
                      {item.selected_size ? ` · ${item.selected_size}` : ""}
                    </div>

                    {item.stock_issue && (
                      <div className="diy-alert diy-alert-error" style={{ marginTop: 8, marginBottom: 0 }}>
                        <AlertTriangle size={14} aria-hidden="true" />
                        <span>{item.stock_issue}</span>
                      </div>
                    )}

                    {item.studio_snapshot && <BuildSheet snapshot={item.studio_snapshot} quantity={item.quantity} />}

                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
                      <div className="diy-qty">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${item.name}`}
                          onClick={() => void updateCartItemQty(item.id, item.quantity - 1)}
                        >
                          <Minus size={14} />
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${item.name}`}
                          disabled={item.quantity >= maxQty}
                          onClick={() => void updateCartItemQty(item.id, item.quantity + 1)}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      <button
                        type="button"
                        className="diy-btn diy-btn-sm"
                        aria-label={`Remove ${item.name}`}
                        onClick={() => void removeCartItem(item.id)}
                      >
                        <Trash2 size={13} /> Remove
                      </button>
                    </div>
                  </div>

                  <div className="diy-cart-price" style={{ textAlign: "right" }}>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>
                      {formatMoney(item.line_selling_minor, item.currency)}
                    </div>
                    {item.line_discount_minor > 0 && (
                      <del style={{ fontSize: 12.5, color: "var(--muted)" }}>
                        {formatMoney(item.line_actual_minor, item.currency)}
                      </del>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <aside className="diy-card">
            <h2 style={{ margin: "0 0 12px", fontFamily: "var(--serif)", fontSize: 22 }}>
              Order summary
            </h2>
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
            <div className="diy-summary-row">
              <span>Delivery</span>
              <span>Free</span>
            </div>
            <div className="diy-summary-row total">
              <span>Total</span>
              <span>{formatMoney(cart.total_minor, cart.currency)}</span>
            </div>

            {cart.has_issues && (
              <div className="diy-alert diy-alert-warn" style={{ marginTop: 12 }}>
                <AlertTriangle size={15} aria-hidden="true" />
                <span>Resolve unavailable or outdated items above before checking out.</span>
              </div>
            )}

            <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
              {isAuthenticated ? (
                <Link
                  href="/checkout"
                  aria-disabled={cart.has_issues}
                  className="diy-btn diy-btn-primary"
                  style={{
                    width: "100%",
                    pointerEvents: cart.has_issues ? "none" : "auto",
                    opacity: cart.has_issues ? 0.5 : 1,
                  }}
                >
                  Continue to checkout
                </Link>
              ) : (
                <Link href="/account?next=/checkout" className="diy-btn diy-btn-primary" style={{ width: "100%" }}>
                  Sign in &amp; checkout
                </Link>
              )}
              <Link href="/shop" className="diy-btn" style={{ width: "100%" }}>
                Continue shopping
              </Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
