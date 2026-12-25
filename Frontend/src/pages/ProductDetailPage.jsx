import { Link, useParams } from 'react-router-dom';

export default function ProductDetailPage() {
  const { id } = useParams();

  return (
    <section className="page-hero">
      <span className="eyebrow">Storefront · Product Detail</span>
      <h1 className="big-headline">Product Details</h1>
      <p className="subtitle">
        Viewing product: <code>{id}</code>. Specs, sizes, pricing, and 3D
        customization entry will live here.
      </p>
      <div className="action-row">
        <Link to="/customizer" className="btn btn-primary">
          Customize This Mattress
        </Link>
        <Link to="/checkout" className="btn btn-google">
          Go to Checkout
        </Link>
        <Link to="/products" className="btn btn-google">
          Back to Products
        </Link>
      </div>
      <span className="route-badge">Route: /product/:id</span>
    </section>
  );
}
