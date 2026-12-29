# DIY Mattress Frontend (React 19 + Vite 8 + React Router 7)

Single-page web app (and installable PWA) for the DIY Mattress storefront, interactive delivery address pinning, account/OAuth/recovery flows, and the **complete integrated Admin Panel** wired to the Rust backend (`../Backend`).

## Implementation Status

### Fully Implemented (Wired to Backend)

- **Admin Panel (`AdminLayout` + dedicated sidebar)** — Persistent collapsible sidebar + top bar with breadcrumbs, Lucide icons, active state, mobile navigation drawer, admin profile mini-card, and logout. Strictly preserves the DIY Mattress warm off-white / charcoal / terracotta design system (`--bg`, `--surface`, `--ink`, `--muted`, `--border`, `--accent`, `--accent-soft`).
  - **Dashboard (`/admin`)** — Live SQL-aggregated KPIs (`Total Orders`, `Total Products`, `Total Foam Materials`, `Total Fabrics`, `Total Amount Collected`, `Total Amount Pending` in INR with Indian number formatting), accounting rule note, loading skeletons, error + retry, and Recent Orders table.
  - **Products (`/admin/products`)** — Paginated table with search, category & status filters, Add/Edit modal (MRP & selling price in ₹ → paise, stock, descriptions, dynamic key/value specs), soft-delete confirm dialog, and complete **4-image manager** (drag-and-drop upload, preview, replace in-place, delete, set primary).
  - **Foam Materials (`/admin/foam`)** — Paginated table with search, pricing strategy & status filters, Add/Edit modal supporting all 3 backend strategies (`density_range` with overlap validation, `per_density`, `fixed_thickness`), dynamic thickness chips, `6 × 3 ft` default sheet size, soft-delete, and 4-image texture/photo manager.
  - **Fabrics (`/admin/fabric`, alias `/admin/fabrics`)** — Paginated table with search & status filters, Add/Edit modal (`name`, `brand`, `description`, price/meter in ₹, roll width ft), 4 general images manager, and dedicated **Colors & Textures manager** (color picker + manual `#RRGGBB` input, swatches, display order, edit/delete, independent WebP texture upload/replace per color).
  - **Orders (`/admin/orders`, `/admin/orders/:id`)** — Paginated listing with search (`order_number`), payment/delivery status, mode, and date range filters; full Order Details view with customer & address snapshot, ordered items & config snapshot, visual delivery status timeline, valid transition buttons with note, Delivery Partner assign/reassign + assignment history, Cash Collection form (cash orders only, prevents over-collection; online orders strictly read-only), delivery attempts log, and status audit history.
  - **Delivery Partners (`/admin/delivery-partners`)** — Paginated listing with search & status filter, Create Partner (with password confirmation & optional WebP avatar), Edit Partner & replace avatar, Activate/Deactivate confirm dialog, Reset Password modal, and Partner Details modal showing active assigned orders.
- **Auth, OAuth, Recovery, Profile & Addresses** — Unified Login/Sign Up (`/login`, `/auth`, `/signup`), Google OAuth 2.0 + phone onboarding, `user`-only password reset flow, profile editing + two-step password change, and Leaflet map-pinned delivery address CRUD.
- **Delivery Partner RBAC Hub** — `/delivery` verifies `GET /api/v1/delivery/me`.
- **PWA support** — Web manifest + production-only service worker bypassing `/api/`, `/health`, and auth/OAuth/reset routes.

### Scaffolded UI Shells (Not Wired Yet)

- Storefront `ProductPage` (`/products`), `ProductDetailPage` (`/product/:id`), `CustomizerPage` (`/customizer`), `CheckoutPage` (`/checkout`), `OrderDetailPage` (`/order/:id`), and Delivery management list/status workflows under `/delivery/manage*`.

### Notes

- Stack uses **JavaScript / JSX** and plain CSS tokens (`src/index.css` + `src/styles/admin.css`), NOT TypeScript or Tailwind.
- Icons use `lucide-react`. No automated test runner or ESLint script is configured in `package.json` yet.

## Tech Stack

- `react` 19.3, `react-dom` 19.3, `react-router-dom` 7.18
- `lucide-react` (admin icons)
- `leaflet` 1.9.4 (address map picker)
- `vite` 8.4, `@vitejs/plugin-react` 6.4

## Admin Architecture

```text
Frontend/src/
├── styles/admin.css                         # Admin layout, tables, modals, timeline, swatches (reuses root CSS vars)
├── lib/
│   ├── auth.js                              # JWT decode, session storage, authFetch
│   └── format.js                            # formatINR, rupeesToPaise, formatDateTime, resolveMediaUrl, order transitions
├── services/admin/
│   ├── apiClient.js                         # Centralized adminRequest wrapper (JWT, errors, 401 handler, AbortSignal)
│   ├── dashboardService.js
│   ├── productService.js
│   ├── foamService.js
│   ├── fabricService.js
│   ├── orderService.js
│   └── deliveryPartnerService.js
├── components/
│   ├── AdminLayout.jsx                      # Collapsible sidebar + top bar + mobile drawer + toast provider
│   └── admin/
│       ├── AdminToast.jsx                   # Toast notification context
│       └── AdminUI.jsx                      # AdminPageHeader, StatusBadge, Pagination, Modal, ConfirmDialog, ImageUploader, etc.
└── pages/
    ├── AdminDashboardPage.jsx
    ├── AdminProductsPage.jsx
    ├── AdminFoamPage.jsx
    ├── AdminFabricPage.jsx
    ├── AdminOrdersPage.jsx
    └── AdminDeliveryPartnersPage.jsx
```

## Running Locally

Start the Rust backend on `http://localhost:8080`, then:

```powershell
cd E:\MattressV2\Frontend
npm install
npm run dev
```

Leave `VITE_API_BASE_URL=` empty in `Frontend/.env` during local dev so Vite proxies `/api`, `/health`, and `/media` to `http://127.0.0.1:8080`.

Build production bundle:

```powershell
cd E:\MattressV2\Frontend
npm run build
```
