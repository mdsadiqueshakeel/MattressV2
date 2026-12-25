import { Link, useParams } from 'react-router-dom';

export default function OrderDetailPage() {
  const { id } = useParams();

  return (
    <section className="page-hero">
      <span className="eyebrow">Account · Order Tracking</span>
      <h1 className="big-headline">Order Details</h1>
      <p className="subtitle">
        Viewing order: <code>{id}</code>. Status timeline, delivery address,
        and invoice summary will appear here.
      </p>
      <div className="action-row">
        <Link to="/profile" className="btn btn-primary">
          Back to Profile
        </Link>
        <Link to="/products" className="btn btn-google">
          Browse Products
        </Link>
      </div>
      <span className="route-badge">Route: /order/:id</span>
    </section>
  );
}
