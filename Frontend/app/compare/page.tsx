"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Scale, Trash2 } from "lucide-react";
import { useApp, useCart } from "@/components/providers";
import { productsApi } from "@/lib/services";
import { extractProductSizes, formatMoney, getSpecString } from "@/lib/format";
import type { ProductDetail } from "@/lib/types";

export default function Compare() {
  const { compare, toggleCompare, clearCompare } = useApp();
  const { addProductToCart } = useCart();
  const [catalog, setCatalog] = useState<ProductDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (compare.length === 0) {
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    productsApi
      .list({ per_page: 50 }, { signal: ctrl.signal })
      .then((res) => setCatalog(res.items))
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : "Could not load products.");
        }
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [compare.length]);

  const list = catalog.filter((p) => compare.includes(p.id));

  return (
    <div className="page-wrap compare-page">
      <div className="diy-page-head">
        <div>
          <div className="eyebrow">MAKE AN INFORMED CHOICE</div>
          <h1>
            Side by side, <em>clearly.</em>
          </h1>
          <p>Compare live prices, specifications, and stock availability.</p>
        </div>
        {list.length > 0 && (
          <button type="button" className="diy-btn diy-btn-sm" onClick={clearCompare}>
            Clear all
          </button>
        )}
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="diy-skeleton" style={{ height: 320 }} />
      ) : list.length > 0 ? (
        <div className="compare-table-wrap">
          <table className="compare-table">
            <thead>
              <tr>
                <th>THE DETAILS</th>
                {list.map((p) => (
                  <th key={p.id}>
                    <Link href={`/product?slug=${encodeURIComponent(p.slug)}`} className="diy-link">
                      <b>{p.name}</b>
                    </Link>
                    <button type="button" onClick={() => toggleCompare(p.id)}>
                      <Trash2 size={13} /> Remove
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Price</th>
                {list.map((p) => (
                  <td key={p.id}>{formatMoney(p.selling_price_minor, p.currency)}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Category</th>
                {list.map((p) => (
                  <td key={p.id}>{p.category}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Comfort Feel</th>
                {list.map((p) => (
                  <td key={p.id}>{getSpecString(p, "firmness") || "—"}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Height</th>
                {list.map((p) => (
                  <td key={p.id}>{getSpecString(p, "thickness") || getSpecString(p, "height") || "—"}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Sizes</th>
                {list.map((p) => (
                  <td key={p.id}>{extractProductSizes(p).join(", ") || "Standard"}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Stock</th>
                {list.map((p) => (
                  <td key={p.id}>{p.stock_quantity > 0 ? `${p.stock_quantity} available` : "Out of stock"}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Description</th>
                {list.map((p) => (
                  <td key={p.id}>{p.short_description || p.description || "—"}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Action</th>
                {list.map((p) => (
                  <td key={p.id}>
                    <button
                      type="button"
                      className="diy-btn diy-btn-primary diy-btn-sm"
                      disabled={p.stock_quantity <= 0}
                      onClick={() => void addProductToCart(p, extractProductSizes(p)[0] || "", 1)}
                    >
                      {p.stock_quantity <= 0 ? "Out of stock" : "Add to bag"}
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <Scale size={32} />
          <h3>No mattresses selected yet.</h3>
          <p>Choose up to three mattresses from the shop to compare them here.</p>
          <Link className="button button-dark" href="/shop">
            Explore the collection
          </Link>
        </div>
      )}
    </div>
  );
}
