import { NavLink, Outlet } from 'react-router-dom';

const navItems = [
  { to: '/', label: 'Home', end: true },
  { to: '/products', label: 'Product' },
  { to: '/admin', label: 'Admin Dashboard' },
  { to: '/delivery', label: 'Delivery Partner' },
];

export default function Layout() {
  return (
    <div className="app-shell">
      <header className="navbar">
        <div className="navbar-inner">
          <NavLink to="/" className="brand">
            <span className="brand-dot" aria-hidden="true" />
            <span>DIY Mattress</span>
          </NavLink>

          <nav className="nav-links" aria-label="Primary navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  isActive ? 'nav-link active' : 'nav-link'
                }
              >
                {item.label}
              </NavLink>
            ))}
            <NavLink
              to="/auth"
              className={({ isActive }) =>
                isActive ? 'nav-link cta active' : 'nav-link cta'
              }
            >
              Sign Up / Login
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="main-content">
        <Outlet />
      </main>

      <footer className="footer">
        DIY Mattress · React + Vite frontend scaffold
      </footer>
    </div>
  );
}
