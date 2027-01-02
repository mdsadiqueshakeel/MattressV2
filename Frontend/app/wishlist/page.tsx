"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import { useApp } from "@/components/providers";
import { productsApi } from "@/lib/services";
import type { ProductDetail } from "@/lib/types";

export default function Wishlist() {
  const { wishlist } = useApp();
  const [catalog, setCatalog] = useState<ProductDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (wishlist.length === 0) {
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
          setError(err instanceof Error ? err.message : "Could not load wishlist.");
        }
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [wishlist.length]);

  const list = catalog.filter((p) => wishlist.includes(p.id));

  return (
    <div className="page-wrap">
      <div className="eyebrow">YOUR SHORTLIST</div>
      <h1>
        Worth keeping <em>close.</em>
      </h1>
      <p>Your saved comfort options, all in one place.</p>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="product-grid wishlist-grid">
          {[0, 1, 2].map((i) => (
            <div key={i} className="diy-skeleton" style={{ height: 390 }} />
          ))}
        </div>
      ) : list.length > 0 ? (
        <div className="product-grid wishlist-grid">
          {list.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <h3>Your wishlist is waiting.</h3>
          <p>Save mattresses you&apos;d like to come back to.</p>
          <Link className="button button-dark" href="/shop">
            Explore mattresses
          </Link>
        </div>
      )}
    </div>
  );
}
