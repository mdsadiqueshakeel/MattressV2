import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-main">
        <div>
          <Link href="/" className="brand footer-brand">
            <span className="brand-mark">D</span>
            <span>
              <b>DIY MATTRESS</b>
              <small>COMFORT, CRAFTED AROUND YOU</small>
            </span>
          </Link>
          <p>Better rest begins with a more thoughtful choice.</p>
        </div>
        <div>
          <b>EXPLORE</b>
          <Link href="/shop">Shop mattresses</Link>
          <Link href="/studio">3D Studio</Link>
          <Link href="/finder">Mattress finder</Link>
          <Link href="/compare">Compare</Link>
        </div>
        <div>
          <b>YOUR ACCOUNT</b>
          <Link href="/account">Sign in / Register</Link>
          <Link href="/orders">Track an order</Link>
          <Link href="/addresses">Saved addresses</Link>
          <Link href="/wishlist">Wishlist</Link>
        </div>
        <div>
          <b>SUPPORT</b>
          <a href="mailto:diymattress1@gmail.com">
            Email support <ArrowUpRight size={14} />
          </a>
          <Link href="/workspace">
            Staff workspaces <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} DIY Mattress. Rest easy.</span>
        <span>MADE FOR BETTER EVERYDAYS</span>
      </div>
    </footer>
  );
}
