# DIY Mattress — New Frontend Experience

A standalone, mobile-first Next.js frontend concept built independently of the existing frontend.

## Included experiences
- Responsive home and editorial brand system
- Shop with search, category/feel filters, sorting and product cards
- Product details, size selection and cart interactions
- Wishlist and side-by-side comparison (up to three products)
- Guided Mattress Finder
- Interactive 3D Studio using the original mattress GLB parts and fabric/foam texture assets, with rotate, zoom, finish, size and layer cutaway controls
- Customer account sign-in / registration UI
- Orders entry point
- Cart and checkout preview
- Separate Admin and Delivery workspace entry points
- English (default), Hindi and Hinglish UI dictionary
- Persistent light/dark theme, language, wishlist and cart preferences

## Run
Requires Node.js 20.9+.

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000.

## Important integration notes
This is a frontend starter with sample catalogue content and local preview interactions. It does not create real accounts, submit real orders, charge payments, or update delivery records. Google sign-in is presented in the UI; set `NEXT_PUBLIC_GOOGLE_AUTH_URL` to your backend OAuth start endpoint to begin the real Google OAuth flow.

Before production:
1. Set `NEXT_PUBLIC_API_BASE_URL` to the Rust backend API.
2. Implement the API adapter and connect authentication, products, cart, checkout, orders, addresses, saved configurations and delivery status.
3. Enforce customer/admin/delivery authorisation on the backend. Hiding a page in the frontend is not access control.
4. Replace sample products, prices, ratings, descriptions and Unsplash imagery with verified business catalogue data and approved assets.
5. Configure payment gateway, serviceability checks, email/SMS and order confirmation flows.
6. Test keyboard access, screen readers, mobile Safari/Chrome, real devices and production build.

## 3D Studio note
The included Studio is a functional visual prototype using the mattress GLB parts and texture maps carried over from the previous Studio experience, with additional controls layered on top. Connect its selected options to the actual product configuration and pricing rules before treating it as a purchasable custom product.

## Refinement v3

This pass adds:
- 4-second automatic homepage hero rotation, pauses while the visitor hovers/focuses the hero, and keeps manual progress/arrow controls.
- A more complete six-step Mattress Finder (sleep position, feel, temperature preference, users, size and budget) with a recommendation shortlist and answer recap.
- A more capable 3D Studio workbench: perspective/top/front/side camera presets, optional auto-rotation, a full-screen/expanded canvas mode, exploded layer spacing control, reset and responsive controls for tablets/phones.
- Hindi and Hinglish content for the hero, Mattress Finder and Studio controls, in addition to the existing translated navigation and shared labels. Language selection closes its preferences popover immediately.

Run with `npm install` and `npm run dev`. The product catalogue is still sample data; connect the production catalogue, pricing and saved configuration endpoints before launch.
