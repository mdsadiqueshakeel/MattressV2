import { Link } from 'react-router-dom';

export default function ProductPage() {
  return (
    <section className="page-hero">
      <span className="eyebrow">Storefront · Catalog</span>
      <h1 className="big-headline">Products</h1>
      <p className="subtitle">
        Mattress catalog and size listings (connected to{' '}
        <code>/api/v1/mattresses</code>).
      </p>
      <div className="action-row">
        <Link to="/product/cloud-ortho" className="btn btn-primary">
          Sample Product Details
        </Link>
        <Link to="/customizer" className="btn btn-google">
          Open Customizer
        </Link>
      </div>
      <span className="route-badge">Routes: /products · /product</span>
    </section>
  );
}
