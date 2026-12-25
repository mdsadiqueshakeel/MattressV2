import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function CheckoutPage() {
  const { isAuthenticated } = useAuth();

  return (
    <section className="page-hero">
      <span className="eyebrow">Cart &amp; Checkout</span>
      <h1 className="big-headline">Checkout</h1>
      <p className="subtitle">
        Unified cart review, delivery address selection, and payment placement.
      </p>
      <div className="action-row">
        {isAuthenticated ? (
          <Link to="/addresses" className="btn btn-primary">
            Manage Delivery Addresses
          </Link>
        ) : (
          <Link to="/login" className="btn btn-primary">
            Login to Checkout
          </Link>
        )}
        <Link to="/order/sample-order-1" className="btn btn-google">
          Sample Order Details
        </Link>
        <Link to="/products" className="btn btn-google">
          Continue Shopping
        </Link>
      </div>
      <span className="route-badge">Routes: /checkout · /cart</span>
    </section>
  );
}
