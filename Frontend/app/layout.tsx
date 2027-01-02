import type { Metadata } from "next";
import "./globals.css";
import "./wired.css";
import { Providers } from "@/components/providers";
import Header from "@/components/Header";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "DIY Mattress — Rest, reimagined",
  description: "Discover your comfort. Shop live mattresses, customize layers in 3D, and track every order.",
  openGraph: {
    title: "DIY Mattress — Rest, reimagined",
    description: "Explore mattresses and build your own in the interactive 3D Studio.",
    type: "website",
  },
};

const themeBootScript = `
try {
  if (localStorage.getItem('diy-dark') === 'true') {
    document.documentElement.dataset.theme = 'dark';
  }
  var lang = localStorage.getItem('diy-lang');
  if (lang === 'hi') document.documentElement.lang = 'hi';
} catch (e) {}
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>
        <Providers>
          <Header />
          <main>{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
