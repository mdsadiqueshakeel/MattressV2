import ProductDetailClient from "./ProductDetailClient";

export function generateStaticParams() {
  return [{ id: "view" }];
}

export default function ProductDetailPage() {
  return <ProductDetailClient />;
}
