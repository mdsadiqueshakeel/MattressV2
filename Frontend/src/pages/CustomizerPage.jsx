import { Link } from 'react-router-dom';

export default function CustomizerPage() {
  return (
    <section className="page-hero">
      <span className="eyebrow">Lazy-Loaded Studio · 3D Ready</span>
      <h1 className="big-headline">Mattress Customizer</h1>
      <p className="subtitle">
        Dedicated route for interactive layer customization (fabric, comfort
        foam, support core, dimensions). Kept lazy-loaded so the rest of the
        storefront stays light and fast.
      </p>
      <div className="action-row">
        <Link to="/checkout" className="btn btn-primary">
          Proceed to Checkout
        </Link>
        <Link to="/products" className="btn btn-google">
          Browse Products
        </Link>
      </div>
      <span className="route-badge">Route: /customizer</span>
    </section>
  );
}
