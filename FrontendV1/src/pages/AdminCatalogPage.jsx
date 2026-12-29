import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';

const TABS = [
  { id: 'products', label: 'Products', desc: 'List, add, and edit mattress products.' },
  { id: 'fabric', label: 'Fabric', desc: 'Manage mattress cover fabrics, textures, and prices.' },
  { id: 'foam', label: 'Foam', desc: 'Manage comfort, transition, and support core foam layers.' },
];

export default function AdminCatalogPage({ defaultTab }) {
  const { id } = useParams();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabFromPath = location.pathname.includes('/fabric')
    ? 'fabric'
    : location.pathname.includes('/foam')
    ? 'foam'
    : null;
  const activeTab =
    searchParams.get('tab') || tabFromPath || defaultTab || 'products';
  const current = TABS.find((t) => t.id === activeTab) || TABS[0];

  const isAdding = location.pathname.endsWith('/new');

  return (
    <section className="page-hero">
      <span className="eyebrow">Admin RBAC · Catalog</span>
      <h1 className="big-headline">Admin Catalog</h1>
      <p className="subtitle">
        {isAdding
          ? 'Add Product view.'
          : id
          ? `Editing product: ${id}.`
          : current.desc}
      </p>

      <div className="role-pills" role="tablist" aria-label="Catalog sections">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={activeTab === tab.id ? 'role-pill selected' : 'role-pill'}
            onClick={() => setSearchParams({ tab: tab.id })}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="action-row">
        <Link to="/admin/products/new" className="btn btn-primary">
          Add Product
        </Link>
        <Link to="/admin/orders" className="btn btn-google">
          Manage Orders
        </Link>
        <Link to="/admin" className="btn btn-google">
          Back to Dashboard
        </Link>
      </div>
      <span className="route-badge">
        Routes: /admin/catalog · /admin/products · /admin/fabric · /admin/foam
      </span>
    </section>
  );
}
