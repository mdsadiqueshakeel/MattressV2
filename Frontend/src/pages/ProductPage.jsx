export default function ProductPage() {
  return (
    <section className="page-hero">
      <span className="eyebrow">Page 02 · Catalog &amp; 3D Customizer</span>
      <h1 className="big-headline">Product</h1>
      <p className="subtitle">
        Mattress listings, size selector, and interactive 3D layer builder will
        connect to <code>/api/v1/mattresses</code> and{' '}
        <code>/api/v1/customizer/options</code>.
      </p>
      <span className="route-badge">Route: /products</span>
    </section>
  );
}
