"use client";

import Link from "next/link";
import { ArrowUpRight, BedDouble, Heart, Scale } from "lucide-react";
import type { ProductDetail } from "@/lib/types";
import { extractProductSizes, formatMoney, getPrimaryImageUrl, getSpecString } from "@/lib/format";
import { useApp, useCart } from "./providers";

export default function ProductCard({ p }: { p: ProductDetail }) {
  const { t, wishlist, toggleWish, compare, toggleCompare } = useApp();
  const { addProductToCart } = useCart();

  const imgUrl = getPrimaryImageUrl(p);
  const href = `/product?slug=${encodeURIComponent(p.slug || p.id)}`;
  const firmness = getSpecString(p, "firmness") || getSpecString(p, "feel");
  const thickness =
    getSpecString(p, "thickness") ||
    getSpecString(p, "height") ||
    (getSpecString(p, "height_in") ? `${getSpecString(p, "height_in")} in` : "");
  const sizes = extractProductSizes(p);
  const defaultSize = sizes[0] || "";
  const isWished = wishlist.includes(p.id);
  const isCompared = compare.includes(p.id);
  const outOfStock = p.stock_quantity <= 0;
  const hasDiscount =
    typeof p.discounted_price_minor === "number" &&
    p.discounted_price_minor < p.actual_price_minor;

  return (
    <article className="product-card">
      <div className="product-visual">
        <Link href={href} className="diy-product-img-box">
          {imgUrl ? (
            <img src={imgUrl} alt={p.name} loading="lazy" />
          ) : (
            <div className="diy-img-fallback" aria-label="No product photo">
              <BedDouble size={34} aria-hidden="true" />
              <span>{p.category}</span>
            </div>
          )}
        </Link>
        {outOfStock ? (
          <span className="product-tag">Out of stock</span>
        ) : p.is_featured ? (
          <span className="product-tag">Featured</span>
        ) : hasDiscount ? (
          <span className="product-tag">
            Save {Math.round(((p.actual_price_minor - (p.discounted_price_minor || 0)) / p.actual_price_minor) * 100)}%
          </span>
        ) : null}
        <button
          type="button"
          className={`floating-action ${isWished ? "is-active" : ""}`}
          onClick={() => toggleWish(p.id)}
          aria-label={isWished ? "Remove from wishlist" : "Save to wishlist"}
          aria-pressed={isWished}
        >
          <Heart size={17} fill={isWished ? "currentColor" : "none"} />
        </button>
        <button
          type="button"
          className={`compare-chip ${isCompared ? "selected" : ""}`}
          onClick={() => toggleCompare(p.id)}
          aria-pressed={isCompared}
        >
          <Scale size={13} />
          {isCompared ? "Selected" : "Compare"}
        </button>
      </div>

      <div className="product-info">
        <div className="product-kicker">
          {p.category}
          {thickness ? (
            <>
              {" "}
              <span>·</span> {thickness}
            </>
          ) : null}
        </div>
        <Link href={href} className="product-name">
          {p.name}
          <ArrowUpRight size={15} />
        </Link>
        <p>{p.short_description || p.description || "Thoughtfully constructed for everyday comfort."}</p>
        <div className="product-meta">
          <span>{outOfStock ? "Restocking soon" : `${p.stock_quantity} in stock`}</span>
          {firmness ? <b>{firmness}</b> : null}
        </div>
        <div className="product-buy">
          <div>
            <strong>{formatMoney(p.selling_price_minor, p.currency)}</strong>
            {hasDiscount ? <del>{formatMoney(p.actual_price_minor, p.currency)}</del> : null}
          </div>
          <button
            type="button"
            disabled={outOfStock}
            onClick={() => void addProductToCart(p, defaultSize, 1)}
          >
            {outOfStock ? "Sold out" : t("add")} <span>+</span>
          </button>
        </div>
      </div>
    </article>
  );
}
