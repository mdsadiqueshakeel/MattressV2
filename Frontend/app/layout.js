import '../src/index.css';
import '../src/styles/home.css';
import '../src/styles/storefront.css';
import '../src/styles/auth.css';
import '../src/styles/studio.css';
import '../src/styles/admin.css';
import '../src/styles/studio-admin.css';
import '../src/styles/cart.css';
import 'leaflet/dist/leaflet.css';
import './redesign.css';

export const metadata = {
  title: 'DIY Mattress | Comfort, crafted around you',
  description: 'Discover thoughtfully made mattresses or customise your own with the DIY Mattress 3D Studio.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/icon-180.png' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#541522',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
