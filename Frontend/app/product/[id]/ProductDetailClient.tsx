"use client";

import { useParams } from "next/navigation";
import ProductDetailView from "@/components/ProductDetailView";

export default function ProductDetailClient() {
  const params = useParams<{ id: string }>();
  return <ProductDetailView idOrSlug={params?.id || null} />;
}
