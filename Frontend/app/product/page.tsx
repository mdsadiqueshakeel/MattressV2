"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import ProductDetailView from "@/components/ProductDetailView";

function ProductByQueryInner() {
  const searchParams = useSearchParams();
  const idOrSlug = searchParams.get("slug") || searchParams.get("id");
  return <ProductDetailView idOrSlug={idOrSlug} />;
}

export default function ProductPage() {
  return (
    <Suspense
      fallback={
        <section className="diy-state-card">
          <div className="diy-spinner" aria-hidden="true" />
          <p>Loading product…</p>
        </section>
      }
    >
      <ProductByQueryInner />
    </Suspense>
  );
}
