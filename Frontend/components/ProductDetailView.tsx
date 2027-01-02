"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BedDouble, Check, Heart, Minus, Plus, ShieldCheck, Truck } from "lucide-react";
import { productsApi } from "@/lib/services";
import {
  extractProductSizes,
  formatMoney,
  getSpecString,
} from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import type { ProductDetail } from "@/lib/types";
import { useApp, useCart } from "./providers";
import ProductCard from "./ProductCard";

export default function ProductDetailView({ idOrSlug }: { idOrSlug: string | null }) {
  const { t, wishlist, toggleWish } = useApp();
  const { addProductToCart } = useCart();

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [related, setRelated] = useState<ProductDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedSize, setSelectedSize] = useState("");
  const [qty, setQty] = useState(1);
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [tab, setTab] = useState<"overview" | "specs" | "care">("overview");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!idOrSlug) {
      setProduct(null);
      setLoading(false);
      setError("No product identifier was provided.");
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    setActiveImgIdx(0);
    setQty(1);

    productsApi
      .get(idOrSlug, { signal: ctrl.signal })
      .then((res) => {
        setProduct(res);
        const sizes = extractProductSizes(res);
        setSelectedSize(sizes[0] || "");
        return productsApi.list({ per_page: 4, category: res.category }, { signal: ctrl.signal });
      })
      .then((rel) => {
        if (rel) setRelated(rel.items.filter((x) => x.slug !== idOrSlug && x.id !== idOrSlug).slice(0, 3));
      })
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setProduct(null);
          setError(err instanceof Error ? err.message : "Product not found.");
        }
      })
      .finally(() => setLoading(false));

    return () => ctrl.abort();
  }, [idOrSlug]);

  if (loading) {
    return (
      <div className="page-wrap">
        <div className="diy-skeleton" style={{ height: 480 }} />
      </div>
    );
  }

  if (error || !product) {
    return (
      <section className="diy-state-card">
        <div className="eyebrow">PRODUCT NOT FOUND</div>
        <h1>We couldn&apos;t load that mattress.</h1>
        <p>{error || "This product may have been removed or renamed."}</p>
        <div className="diy-btn-row">
          <Link href="/shop" className="diy-btn diy-btn-primary">
            Browse collection
          </Link>
        </div>
      </section>
    );
  }

  const images = [...(product.images || [])].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return (a.display_order || 0) - (b.display_order || 0);
  });
  const activeUrl = images[activeImgIdx] ? resolveMediaUrl(images[activeImgIdx].image_url) : "";
  const sizes = extractProductSizes(product);
  const firmness = getSpecString(product, "firmness") || getSpecString(product, "feel");
  const thickness =
    getSpecString(product, "thickness") ||
    getSpecString(product, "height") ||
    (getSpecString(product, "height_in") ? `${getSpecString(product, "height_in")} in` : "") ||
    (getSpecString(product, "thickness_in") ? `${getSpecString(product, "thickness_in")} in` : "");
  const outOfStock = product.stock_quantity <= 0;
  const maxQty = Math.max(1, Math.min(20, product.stock_quantity));
  const hasDiscount =
    typeof product.discounted_price_minor === "number" &&
    product.discounted_price_minor < product.actual_price_minor;
  const isWished = wishlist.includes(product.id);
  const specEntries = Object.entries(product.specifications || {});

  async function handleAdd() {
    if (!product || outOfStock) return;
    setAdding(true);
    try {
      await addProductToCart(product, selectedSize, qty);
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="page-wrap detail-page">
      <Link href="/shop" className="back-link">
        <ArrowLeft size={15} /> Back to collection
      </Link>

      <div className="detail-grid">
        <div>
          <div className="detail-photo diy-product-img-box">
            {activeUrl ? (
              <img src={activeUrl} alt={product.name} />
            ) : (
              <div className="diy-img-fallback">
                <BedDouble size={56} aria-hidden="true" />
                <span>{product.category}</span>
              </div>
            )}
            <span className="detail-photo-label">{product.category.toUpperCase()}</span>
          </div>
          {images.length > 1 && (
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              {images.map((img, i) => {
                const url = resolveMediaUrl(img.image_url);
                if (!url) return null;
                return (
                  <button
                    key={img.id}
                    type="button"
                    aria-label={`View image ${i + 1}`}
                    onClick={() => setActiveImgIdx(i)}
                    style={{
                      padding: 2,
                      borderRadius: 10,
                      border: i === activeImgIdx ? "2px solid var(--wine-bg)" : "1px solid var(--line)",
                      background: "var(--surface)",
                      cursor: "pointer",
                    }}
                  >
                    <img
                      src={url}
                      alt=""
                      style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 7, display: "block" }}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="detail-copy">
          <div className="eyebrow">
            {product.category}
            {thickness ? ` · ${thickness}` : ""}
          </div>
          <h1>{product.name}</h1>
          <p className="detail-description">
            {product.short_description || product.description || "Crafted for lasting everyday comfort."}
          </p>
          <div className="detail-price">
            {formatMoney(product.selling_price_minor, product.currency)}{" "}
            {hasDiscount && <del>{formatMoney(product.actual_price_minor, product.currency)}</del>}
          </div>
          <div className="detail-rule" />

          {sizes.length > 0 && (
            <>
              <label htmlFor="pdp-size-select" className="field-label">
                CHOOSE YOUR SIZE
              </label>
              <select
                id="pdp-size-select"
                className="detail-select"
                value={selectedSize}
                onChange={(e) => setSelectedSize(e.target.value)}
              >
                {sizes.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </>
          )}

          <div className="detail-specs">
            <div>
              <small>COMFORT FEEL</small>
              <b>{firmness || "Standard"}</b>
            </div>
            <div>
              <small>HEIGHT</small>
              <b>{thickness || "Standard"}</b>
            </div>
            <div>
              <small>AVAILABILITY</small>
              <b>{outOfStock ? "Out of stock" : `${product.stock_quantity} left`}</b>
            </div>
          </div>

          <div className="detail-buy-row">
            <div className="qty-control">
              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={outOfStock || qty <= 1}
                onClick={() => setQty((v) => Math.max(1, v - 1))}
              >
                <Minus size={14} />
              </button>
              <span>{qty}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={outOfStock || qty >= maxQty}
                onClick={() => setQty((v) => Math.min(maxQty, v + 1))}
              >
                <Plus size={14} />
              </button>
            </div>
            <button
              type="button"
              className="button button-dark add-wide"
              disabled={outOfStock || adding}
              onClick={() => void handleAdd()}
            >
              {outOfStock
                ? "Out of stock"
                : `${adding ? "Adding…" : t("add")} · ${formatMoney(product.selling_price_minor * qty, product.currency)}`}
            </button>
            <button
              type="button"
              className={`wish-large ${isWished ? "is-active" : ""}`}
              aria-label={isWished ? "Remove from wishlist" : "Save to wishlist"}
              aria-pressed={isWished}
              onClick={() => toggleWish(product.id)}
            >
              <Heart fill={isWished ? "currentColor" : "none"} />
            </button>
          </div>

          <div className="detail-assurances">
            <span>
              <Truck /> Delivery &amp; COD options at checkout
            </span>
            <span>
              <ShieldCheck /> Server-verified price &amp; live stock
            </span>
          </div>
        </div>
      </div>

      <div className="detail-tabs">
        <div className="tab-buttons" role="tablist" aria-label="Product information">
          {(["overview", "specs", "care"] as const).map((key) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? "active" : ""}
              onClick={() => setTab(key)}
              key={key}
            >
              {key === "specs" ? "Specifications" : key}
            </button>
          ))}
        </div>
        <div className="tab-content" role="tabpanel">
          {tab === "overview" ? (
            <>
              <h2>
                Made for everyday <em>comfort.</em>
              </h2>
              <p>
                {product.description ||
                  product.short_description ||
                  "Explore the dimensions and specifications to verify this mattress fits your room and sleep preferences."}
              </p>
            </>
          ) : tab === "specs" ? (
            <>
              <h2>
                Product <em>specifications.</em>
              </h2>
              {specEntries.length > 0 ? (
                <ul>
                  {specEntries.map(([k, v]) => {
                    const label = k
                      .replace(/_in$/i, " (in)")
                      .replace(/_mm$/i, " (mm)")
                      .replace(/_kg_m3$/i, " (kg/m³)")
                      .replace(/_/g, " ")
                      .replace(/\b\w/g, (ch) => ch.toUpperCase());
                    return (
                      <li key={k}>
                        <Check size={16} />
                        <strong>{label}:</strong>{" "}
                        {Array.isArray(v) ? v.join(", ") : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v)}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>No additional specifications listed for this product.</p>
              )}
            </>
          ) : (
            <>
              <h2>
                Care for your <em>comfort.</em>
              </h2>
              <p>
                Use a breathable mattress protector, rotate periodically as recommended, and keep the
                mattress on a flat, well-ventilated bed base.
              </p>
            </>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <section className="related-products">
          <div className="eyebrow">MORE TO EXPLORE</div>
          <h2>
            Find your <em>kind of comfort.</em>
          </h2>
          <div className="product-grid">
            {related.map((x) => (
              <ProductCard key={x.id} p={x} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
