import { Link } from 'react-router-dom';

const quickLinks = [
  {
    index: '01 · Optional Future Work',
    to: '/auth',
    title: 'Sign Up / Login',
    desc: 'Role-based access control for user, admin, and delivery accounts.',
  },
  {
    index: '02',
    to: '/products',
    title: 'Product',
    desc: 'Mattress catalog and upcoming 3D layer customizer.',
  },
  {
    index: '03',
    to: '/admin',
    title: 'Admin Dashboard',
    desc: 'Manage mattresses, customizer layers, inventory, and orders.',
  },
  {
    index: '04',
    to: '/delivery',
    title: 'Delivery Partner',
    desc: 'Assigned deliveries, drop-off status updates, and route details.',
  },
];

export default function HomePage() {
  return (
    <section className="page-hero">
      <span className="eyebrow">Page 01 · Landing</span>
      <h1 className="big-headline">Home</h1>
      <p className="subtitle">
        DIY Mattress — e-commerce mattress storefront with interactive 3D
        customization.
      </p>

      <div className="card-grid">
        {quickLinks.map((item) => (
          <Link key={item.to} to={item.to} className="nav-card">
            <span className="nav-card-index">{item.index}</span>
            <span className="nav-card-title">{item.title}</span>
            <span className="nav-card-desc">{item.desc}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
