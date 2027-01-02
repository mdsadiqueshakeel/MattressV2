"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownUp, Scale, Search, SlidersHorizontal, X } from "lucide-react";
import ProductCard from "@/components/ProductCard";
import { useApp } from "@/components/providers";
import { productsApi } from "@/lib/services";
import type { CategoryCount, PaginatedResponse, ProductDetail } from "@/lib/types";

function ShopContent() {
  const { t, compare } = useApp();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlSearch = searchParams.get("search") || "";
  const urlCategory = searchParams.get("category") || "";
  const urlSort = searchParams.get("sort") || "newest";
  const urlInStock = searchParams.get("in_stock") === "true";
  const parsedPage = parseInt(searchParams.get("page") || "1", 10);
  const urlPage = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  const [data, setData] = useState<PaginatedResponse<ProductDetail>>({
    items: [],
    page: 1,
    per_page: 12,
    total: 0,
    total_pages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  function updateQuery(patch: Record<string, string | null>) {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `/shop?${qs}` : "/shop", { scroll: false });
  }

  // Debounced search using latest window.location.search to avoid stale closures.
  useEffect(() => {
    if (searchInput === urlSearch) return;
    const timer = window.setTimeout(() => {
      updateQuery({ search: searchInput.trim() || null, page: null });
    }, 280);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  useEffect(() => {
    const ctrl = new AbortController();
    productsApi
      .categories({ signal: ctrl.signal })
      .then((res) => setCategories(res))
      .catch(() => {});
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    productsApi
      .list(
        {
          page: urlPage,
          per_page: 12,
          search: urlSearch || undefined,
          category: urlCategory || undefined,
          sort: urlSort || "newest",
          in_stock: urlInStock || undefined,
        },
        { signal: ctrl.signal },
      )
      .then((res) => setData(res))
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : "Could not load products.");
        }
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [urlPage, urlSearch, urlCategory, urlSort, urlInStock]);

  const resetAll = () => {
    setSearchInput("");
    router.replace("/shop", { scroll: false });
  };

  return (
    <div className="page-wrap shop-page">
      <div className="page-intro">
        <div>
          <div className="eyebrow">THE COLLECTION</div>
          <h1>{t("shopTitle")}</h1>
          <p>{t("shopSub")}</p>
        </div>
        <span className="result-count">{String(data.total).padStart(2, "0")} PIECES</span>
      </div>

      <div className="shop-toolbar">
        <label className="search-box">
          <Search size={17} aria-hidden="true" />
          <input
            id="shop-search-input"
            name="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
          />
          {searchInput && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearchInput("");
                updateQuery({ search: null, page: null });
              }}
            >
              <X size={15} />
            </button>
          )}
        </label>

        <button type="button" className="filter-mobile" onClick={() => setFiltersOpen((v) => !v)}>
          <SlidersHorizontal size={16} />
          {t("filters")}
        </button>

        <label className="sort-select">
          <ArrowDownUp size={15} aria-hidden="true" />
          <span className="sr-only">{t("sort")}</span>
          <select
            id="shop-sort-select"
            name="sort"
            aria-label={t("sort")}
            value={urlSort}
            onChange={(e) => updateQuery({ sort: e.target.value, page: null })}
          >
            <option value="newest">Newest</option>
            <option value="price_asc">{t("priceLow")}</option>
            <option value="price_desc">{t("priceHigh")}</option>
            <option value="name_asc">Name: A to Z</option>
          </select>
        </label>
      </div>

      <div className={`shop-layout ${filtersOpen ? "filters-open" : ""}`}>
        <aside className="filter-panel">
          <div className="filter-head">
            <b>{t("filters")}</b>
            <button type="button" onClick={resetAll}>
              {t("reset")}
            </button>
            <button
              type="button"
              className="filter-close"
              aria-label="Close filters"
              onClick={() => setFiltersOpen(false)}
            >
              <X />
            </button>
          </div>

          <div className="filter-group">
            <b>Category</b>
            <button
              type="button"
              className={!urlCategory ? "filter-option active" : "filter-option"}
              onClick={() => updateQuery({ category: null, page: null })}
            >
              All <span>{categories.reduce((acc, c) => acc + c.count, 0)}</span>
            </button>
            {categories.map((cat) => (
              <button
                type="button"
                key={cat.category}
                className={urlCategory === cat.category ? "filter-option active" : "filter-option"}
                onClick={() => updateQuery({ category: cat.category, page: null })}
              >
                {cat.category} <span>{cat.count}</span>
              </button>
            ))}
          </div>

          <div className="filter-group">
            <b>Availability</b>
            <label className="diy-inline-check">
              <input
                type="checkbox"
                checked={urlInStock}
                onChange={(e) => updateQuery({ in_stock: e.target.checked ? "true" : null, page: null })}
              />
              In stock only
            </label>
          </div>

          <div className="filter-note">
            Want custom dimensions or exact foam stacks? Visit the{" "}
            <Link href="/studio" className="diy-link">
              3D Studio
            </Link>
            .
          </div>
        </aside>

        <div className="shop-results">
          <div className="results-top">
            <span>{data.total} products</span>
            <span>{urlCategory || "All categories"}</span>
          </div>

          {error && (
            <div className="diy-alert diy-alert-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="product-grid">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="diy-skeleton" style={{ height: 390 }} />
              ))}
            </div>
          ) : data.items.length > 0 ? (
            <>
              <div className="product-grid">
                {data.items.map((p) => (
                  <ProductCard key={p.id} p={p} />
                ))}
              </div>
              {data.total_pages > 1 && (
                <div className="diy-pagination">
                  <button
                    type="button"
                    className="diy-btn diy-btn-sm"
                    disabled={urlPage <= 1}
                    onClick={() => updateQuery({ page: String(urlPage - 1) })}
                  >
                    Previous
                  </button>
                  <span>
                    Page {data.page} of {data.total_pages}
                  </span>
                  <button
                    type="button"
                    className="diy-btn diy-btn-sm"
                    disabled={urlPage >= data.total_pages}
                    onClick={() => updateQuery({ page: String(urlPage + 1) })}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state">
              <h3>{t("noResults")}</h3>
              <button type="button" className="button button-dark" onClick={resetAll}>
                {t("reset")}
              </button>
            </div>
          )}
        </div>
      </div>

      {compare.length > 0 && (
        <div className="compare-dock">
          <span>
            <Scale size={17} />
            {compare.length} / 3 selected
          </span>
          <Link href="/compare">Compare mattresses →</Link>
        </div>
      )}
    </div>
  );
}

export default function Shop() {
  return (
    <Suspense
      fallback={
        <section className="diy-state-card">
          <div className="diy-spinner" aria-hidden="true" />
          <p>Loading catalog…</p>
        </section>
      }
    >
      <ShopContent />
    </Suspense>
  );
}
