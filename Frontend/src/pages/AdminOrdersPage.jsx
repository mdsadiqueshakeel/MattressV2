import { Link, useParams } from 'react-router-dom';

export default function AdminOrdersPage() {
  const { id } = useParams();

  return (
    <section className="page-hero">
      <span className="eyebrow">Admin RBAC · Orders</span>
      <h1 className="big-headline">Admin Orders</h1>
      <p className="subtitle">
        {id
          ? `Viewing admin order details for: ${id}.`
          : 'Orders table and delivery assignment panel will live here.'}
      </p>
      <div className="action-row">
        {!id ? (
          <Link to="/admin/orders/sample-order-1" className="btn btn-primary">
            Sample Order Details
          </Link>
        ) : (
          <Link to="/admin/orders" className="btn btn-primary">
            All Orders
          </Link>
        )}
        <Link to="/admin/catalog" className="btn btn-google">
          Manage Catalog
        </Link>
        <Link to="/admin" className="btn btn-google">
          Back to Dashboard
        </Link>
      </div>
      <span className="route-badge">Routes: /admin/orders · /admin/orders/:id</span>
    </section>
  );
}
