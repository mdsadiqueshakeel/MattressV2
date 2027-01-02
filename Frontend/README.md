# DIY Mattress — Frontend (Next.js 15 / TypeScript)

Production storefront, interactive 3D Mattress Studio, Admin Workspace, and Delivery Partner Portal wired to the Rust backend API (`Backend/`).

## Quick Start

1. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_API_BASE_URL` to the backend **origin** (no trailing `/api`):

   ```env
   NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
   NEXT_PUBLIC_STUDIO_FIXTURE=false
   ```

2. Install and run:

   ```bash
   npm install
   npm run dev
   ```

3. Typecheck and static export build (produces `out/` for AWS Amplify via `amplify.yml`):

   ```bash
   npm run typecheck
   npm run build
   ```

## Wired Routes

- `/` — Storefront home (live featured products, accessible hero carousel)
- `/shop` — Live catalog search, category & stock filtering, sort & pagination
- `/product?slug=...` — Product detail, size selector, image gallery, live stock & specs
- `/finder` — 6-step comfort quiz scored against the live catalog
- `/compare` & `/wishlist` — Side-by-side comparison & saved shortlist
- `/studio` — Real 3D Mattress Studio (`GET /api/v1/customizer/materials`, debounced `POST /api/v1/customizer/quote`, `POST /api/v1/cart/studio`, cutaway & exploded views)
- `/account`, `/auth/callback`, `/auth/complete-profile`, `/auth/forgot-password`, `/auth/reset-password`, `/profile`
- `/cart`, `/addresses` (OpenStreetMap pin picker + GPS + backend geocoding), `/checkout` (Cash on Delivery; Online Payment disabled until backend gateway is implemented)
- `/orders`, `/orders/detail?id=...` (tracking timeline, cancel eligible orders)
- `/workspace`, `/workspace/admin` (Dashboard, Products, Foam, Fabrics & Colors, Delivery Partners, Orders + BOM JSON export, Studio Policy), `/workspace/delivery` (Assigned orders, status updates, attempts, COD cash collection)

## Notes

- Static export (`output: 'export'`) uses query-param routes for live DB entities (`/product?slug=...`, `/orders/detail?id=...`) so newly created records work without rebuilding Amplify.
- On the backend, make sure `ALLOWED_ORIGINS` and `OAUTH_FRONTEND_URL` include your frontend origin (`http://localhost:3000` locally, your production domain in deployment).
