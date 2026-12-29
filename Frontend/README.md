# DIY Mattress — FrontendV2 refinement

This is a standalone **Next.js App Router** frontend refinement of the supplied project. It keeps the existing burgundy / warm-neutral design direction and its page structure, while improving the header/navigation and homepage campaign experience.

## Refinements in this pass
- Two-level header: utility strip plus primary navigation.
- Shop mega-menu with category, sleep-need and mattress-finder entry points.
- Styled English / हिन्दी / Hinglish language selector that closes immediately after selection.
- Responsive mobile drawer with language and theme controls, account entry and backdrop.
- Five-slide hero campaign with manual controls and 3.5-second automatic rotation.
- Responsive header and hero behavior, keyboard focus visibility and reduced-motion support.
- Existing light/dark theme, shop, product, cart, wishlist, compare, finder and 3D Studio routes retained.

## Run locally
Requires Node.js 20.9+.

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000.

## Important
- The supplied project uses Next.js App Router; this refinement keeps that framework and does not replace the Rust backend.
- Product catalogue and some interactions are still demo/local data. Connect the real API, authentication, payment gateway, inventory, order and delivery services before production.
- English, Hindi and Hinglish are represented in the existing translation dictionary and shared UI. Some editorial copy and page-specific labels remain English and should be fully audited/translated before public launch.
- The hero uses remote Unsplash image URLs. Replace these with approved brand photography before production.
- `npm install` is required before running. No dependency install or production build was run in this environment because dependencies are not included in the uploaded archive.


## Navbar refinement (29 Dec)
- The desktop Shop menu is now a compact, anchored three-panel dropdown matching the supplied reference: category list, shop-by-need list, and a small editorial feature tile. It no longer stretches across the whole page.
- The dropdown opens from the Shop control and can be dismissed from outside the menu.
- The mobile navigation has been rebuilt as a compact full-height drawer with a branded header, concise icon-led links, language chips, a clear theme toggle, and a full-width login action. The language controls no longer overflow horizontally.
