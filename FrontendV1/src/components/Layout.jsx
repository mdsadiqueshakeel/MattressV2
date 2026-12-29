import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { ROLES, getRoleLabel } from '../lib/auth.js';

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, user, role, hasRole, logout } = useAuth();
  const { itemCount } = useCart();

  const isHome = location.pathname === '/';
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isHome) {
      setScrolled(false);
      return undefined;
    }
    function onScroll() {
      setScrolled(window.scrollY > 36);
    }
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [isHome]);

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    const q = searchTerm.trim();
    setSearchOpen(false);
    navigate(q ? `/products?search=${encodeURIComponent(q)}` : '/products');
  }

  const headerClass = isHome
    ? `navbar navbar-overlay${scrolled || searchOpen || menuOpen ? ' scrolled' : ''}`
    : 'navbar';

  return (
    <div className="app-shell">
      <header className={headerClass}>
        <div className="navbar-inner">
          <NavLink to="/" className="brand-wordmark">
            DIY Mattress
          </NavLink>

          <nav className="nav-center" aria-label="Primary navigation">
            <NavLink
              to="/products"
              className={({ isActive }) =>
                isActive ? 'nav-link active' : 'nav-link'
              }
            >
              Shop
            </NavLink>
            <NavLink
              to="/customizer"
              className={({ isActive }) =>
                isActive ? 'nav-link active' : 'nav-link'
              }
            >
              3D Studio
            </NavLink>
            {isAuthenticated && (
              <>
                <NavLink
                  to="/order-history"
                  className={({ isActive }) =>
                    isActive ? 'nav-link active' : 'nav-link'
                  }
                >
                  Orders
                </NavLink>
                <NavLink
                  to="/addresses"
                  className={({ isActive }) =>
                    isActive ? 'nav-link active' : 'nav-link'
                  }
                >
                  Addresses
                </NavLink>
              </>
            )}
            {hasRole(ROLES.ADMIN) && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  isActive ? 'nav-link active' : 'nav-link'
                }
              >
                Admin
              </NavLink>
            )}
            {hasRole(ROLES.DELIVERY, ROLES.ADMIN) && (
              <NavLink
                to="/delivery"
                className={({ isActive }) =>
                  isActive ? 'nav-link active' : 'nav-link'
                }
              >
                Delivery
              </NavLink>
            )}
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              className="nav-icon-btn"
              aria-label="Search mattresses"
              onClick={() => setSearchOpen((v) => !v)}
            >
              {searchOpen ? <X size={19} strokeWidth={1.6} /> : <Search size={19} strokeWidth={1.6} />}
            </button>

            <NavLink
              to="/cart"
              className="nav-icon-btn"
              aria-label={`Cart (${itemCount} items)`}
            >
              <ShoppingBag size={19} strokeWidth={1.6} />
              {itemCount > 0 && (
                <span className="nav-bag-count">
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </NavLink>

            {isAuthenticated ? (
              <NavLink
                to="/profile"
                className="nav-icon-btn"
                title={`${user?.full_name || user?.email} (${getRoleLabel(role)})`}
                aria-label="Account profile"
              >
                <User size={19} strokeWidth={1.6} />
              </NavLink>
            ) : (
              <NavLink
                to="/login"
                className="nav-link cta"
                style={{ fontSize: '0.82rem', marginLeft: 4 }}
              >
                Sign in
              </NavLink>
            )}

            <button
              type="button"
              className="nav-icon-btn nav-menu-toggle"
              aria-label="Toggle navigation menu"
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X size={20} strokeWidth={1.6} /> : <Menu size={20} strokeWidth={1.6} />}
            </button>
          </div>
        </div>

        {searchOpen && (
          <form className="nav-search-bar" onSubmit={handleSearchSubmit}>
            <input
              type="search"
              autoFocus
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search memory foam, orthopedic, latex..."
              aria-label="Search products"
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Search
            </button>
          </form>
        )}

        <div className={`nav-mobile-drawer${menuOpen ? ' open' : ''}`}>
          <NavLink to="/" end className="nav-link">
            Home
          </NavLink>
          <NavLink to="/products" className="nav-link">
            Shop Mattresses
          </NavLink>
          <NavLink to="/customizer" className="nav-link">
            3D Studio
          </NavLink>
          <NavLink to="/cart" className="nav-link">
            Cart {itemCount > 0 ? `(${itemCount})` : ''}
          </NavLink>
          {isAuthenticated ? (
            <>
              <NavLink to="/order-history" className="nav-link">
                Orders
              </NavLink>
              <NavLink to="/addresses" className="nav-link">
                Addresses
              </NavLink>
              <NavLink to="/profile" className="nav-link">
                Profile ({getRoleLabel(role)})
              </NavLink>
              {hasRole(ROLES.ADMIN) && (
                <NavLink to="/admin" className="nav-link">
                  Admin Panel
                </NavLink>
              )}
              {hasRole(ROLES.DELIVERY, ROLES.ADMIN) && (
                <NavLink to="/delivery" className="nav-link">
                  Delivery Portal
                </NavLink>
              )}
              <button
                type="button"
                className="nav-link"
                style={{ textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer' }}
                onClick={handleLogout}
              >
                Logout
              </button>
            </>
          ) : (
            <NavLink to="/login" className="nav-link">
              Sign in / Create Account
            </NavLink>
          )}
        </div>
      </header>

      <main className={isHome ? 'main-content main-content-bleed' : 'main-content'}>
        <Outlet />
      </main>

      <footer className="footer">
        DIY Mattress · Thoughtfully crafted sleep &amp; interactive 3D studio
      </footer>
    </div>
  );
}
