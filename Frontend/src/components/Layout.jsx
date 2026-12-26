import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { ROLES, getRoleLabel } from '../lib/auth.js';

export default function Layout() {
  const navigate = useNavigate();
  const { isAuthenticated, user, role, hasRole, logout } = useAuth();
  const { itemCount } = useCart();

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="navbar">
        <div className="navbar-inner">
          <NavLink to="/" className="brand">
            <span className="brand-dot" aria-hidden="true" />
            <span>DIY Mattress</span>
          </NavLink>

          <nav className="nav-links" aria-label="Primary navigation">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                isActive ? 'nav-link active' : 'nav-link'
              }
            >
              Home
            </NavLink>

            <NavLink
              to="/products"
              className={({ isActive }) =>
                isActive ? 'nav-link active' : 'nav-link'
              }
            >
              Products
            </NavLink>

            <NavLink
              to="/customizer"
              className={({ isActive }) =>
                isActive ? 'nav-link active' : 'nav-link'
              }
            >
              Customizer
            </NavLink>

            <NavLink
              to="/cart"
              className={({ isActive }) =>
                isActive ? 'nav-link nav-cart-link active' : 'nav-link nav-cart-link'
              }
            >
              <ShoppingBag size={16} aria-hidden="true" />
              <span>Cart</span>
              {itemCount > 0 && (
                <span className="nav-cart-badge" aria-label={`${itemCount} items in cart`}>
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </NavLink>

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
                <NavLink
                  to="/profile"
                  className={({ isActive }) =>
                    isActive ? 'nav-link active' : 'nav-link'
                  }
                >
                  Profile
                </NavLink>
              </>
            )}

            {isAuthenticated ? (
              <div className="nav-user">
                <span className={`role-badge role-${role}`}>
                  {getRoleLabel(role)}
                </span>
                <span className="nav-user-name">
                  {user?.full_name || user?.email}
                </span>
                <button
                  type="button"
                  className="nav-link cta nav-logout"
                  onClick={handleLogout}
                >
                  Logout
                </button>
              </div>
            ) : (
              <NavLink
                to="/login"
                className={({ isActive }) =>
                  isActive ? 'nav-link cta active' : 'nav-link cta'
                }
              >
                Login
              </NavLink>
            )}
          </nav>
        </div>
      </header>

      <main className="main-content">
        <Outlet />
      </main>

      <footer className="footer">
        DIY Mattress · React + Vite with lazy-loaded routes &amp; JWT RBAC
      </footer>
    </div>
  );
}
