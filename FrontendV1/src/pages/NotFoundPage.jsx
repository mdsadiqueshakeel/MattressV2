import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <section className="nf-wrap">
      <div className="nf-media">
        <img
          src="/images/materials-shadow.jpg"
          alt="Soft botanical shadows on warm plaster"
        />
      </div>
      <div className="nf-copy">
        <span className="ed-eyebrow">Error 404 · Page Not Found</span>
        <h1 className="nf-title">
          This page drifted
          <br />
          <em>off to sleep</em>
        </h1>
        <p className="subtitle">
          The link you followed may have moved or no longer exists. Head back to
          our storefront to explore handcrafted mattresses or build your own in
          3D.
        </p>
        <div className="action-row">
          <Link to="/" className="btn btn-primary">
            <span>Back to home</span>
            <ArrowRight size={16} strokeWidth={1.6} aria-hidden="true" />
          </Link>
          <Link to="/products" className="btn btn-google">
            Shop mattresses
          </Link>
          <Link to="/customizer" className="btn btn-google">
            3D Studio
          </Link>
        </div>
      </div>
    </section>
  );
}
