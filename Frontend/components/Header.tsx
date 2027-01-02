"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BedDouble,
  ChevronDown,
  CreditCard,
  Globe2,
  Headphones,
  Heart,
  Layers3,
  Mail,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Sun,
  Truck,
  UserRound,
  X,
  Info,
} from "lucide-react";
import { useApp, useAuth, useCart } from "./providers";
import { productsApi } from "@/lib/services";
import type { CategoryCount } from "@/lib/types";
import { getHomeRouteForRole } from "@/lib/auth";

export default function Header() {
  const { lang, setLang, dark, setDark, wishlist } = useApp();
  const { isAuthenticated, user, role } = useAuth();
  const { itemCount } = useCart();

  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState(false);
  const [mega, setMega] = useState(false);
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  const langWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    productsApi
      .categories({ signal: ctrl.signal })
      .then((list) => {
        if (Array.isArray(list)) setCategories(list);
      })
      .catch(() => {
        // Non-blocking: shop menu still works without dynamic categories.
      });
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPrefs(false);
        setMega(false);
        setOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (langWrapRef.current && !langWrapRef.current.contains(e.target as Node)) {
        setPrefs(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const changeLang = (v: "en" | "hi" | "hinglish") => {
    setLang(v);
    setPrefs(false);
    setOpen(false);
  };

  const labels =
    lang === "hi"
      ? {
          shop: "शॉप",
          studio: "3D स्टूडियो",
          find: "अपना मैट्रेस खोजें",
          reviews: "समीक्षाएं",
          about: "हमारे बारे में",
          contact: "संपर्क",
          login: "लॉगिन / साइन अप",
        }
      : lang === "hinglish"
        ? {
            shop: "Shop",
            studio: "3D Studio",
            find: "Apna mattress chunein",
            reviews: "Reviews",
            about: "About",
            contact: "Contact",
            login: "Login / Sign Up",
          }
        : {
            shop: "Shop",
            studio: "3D Studio",
            find: "Find Your Mattress",
            reviews: "Reviews",
            about: "About",
            contact: "Contact",
            login: "Login / Sign Up",
          };

  const navLinks = [
    ["/#reviews", labels.reviews, Star],
    ["/#about", labels.about, Info],
    ["/#contact", labels.contact, Mail],
  ] as const;

  const accountHref = isAuthenticated
    ? role === "admin" || role === "delivery"
      ? getHomeRouteForRole(role)
      : "/account"
    : "/account";

  return (
    <>
      <div className="topline premium-topline">
        <span>
          <Truck /> Free Delivery Across India
        </span>
        <i aria-hidden="true" />
        <span>
          <ShieldCheck /> 10-Year Warranty
        </span>
        <i aria-hidden="true" />
        <span>
          <CreditCard /> Cash on Delivery Available
        </span>
        <div className="topline-contact">
          <Link href="/orders">
            <span>Track Order</span>
          </Link>
          <a href="mailto:diymattress1@gmail.com">
            <Headphones /> Support
          </a>
        </div>
      </div>

      <header className="site-header premium-header">
        <Link href="/" className="brand">
          <span className="brand-mark">
            <BedDouble size={21} />
          </span>
          <span>
            <b>
              DIY MATTRESS<sup>®</sup>
            </b>
            <small>COMFORT, CRAFTED AROUND YOU</small>
          </span>
        </Link>

        <nav className="desktop-nav premium-nav" aria-label="Primary">
          <button
            type="button"
            className={mega ? "nav-shop active" : "nav-shop"}
            onClick={() => setMega((v) => !v)}
            aria-expanded={mega}
          >
            {labels.shop}
            <ChevronDown size={14} />
          </button>
          <Link href="/studio" className="studio-nav-link">
            {labels.studio}
            <span>3D</span>
          </Link>
          <Link href="/finder">{labels.find}</Link>
          {navLinks.map(([href, label]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>

        <div className="header-actions">
          <Link aria-label="Search mattresses" href="/shop" className="icon-button">
            <Search />
          </Link>
          <Link
            aria-label={`Wishlist (${wishlist.length} saved)`}
            href="/wishlist"
            className="icon-button"
          >
            <Heart />
            <i>{wishlist.length}</i>
          </Link>
          <Link
            aria-label={`Cart (${itemCount} ${itemCount === 1 ? "item" : "items"})`}
            href="/cart"
            className="icon-button"
          >
            <ShoppingBag />
            <i>{itemCount}</i>
          </Link>
          {isAuthenticated && user ? (
            <Link href={accountHref} className="diy-user-chip" aria-label="Open account">
              <UserRound size={15} />
              <span>{role === "admin" ? "Admin" : role === "delivery" ? "Delivery" : user.full_name.split(" ")[0]}</span>
            </Link>
          ) : (
            <Link aria-label="Account" href="/account" className="icon-button account-action">
              <UserRound />
            </Link>
          )}
          <button
            type="button"
            className="icon-button theme-toggle"
            onClick={() => setDark(!dark)}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            aria-pressed={dark}
          >
            {dark ? <Sun /> : <Moon />}
          </button>

          <div className="language-wrap" ref={langWrapRef}>
            <button
              type="button"
              className="language-trigger"
              onClick={() => setPrefs((v) => !v)}
              aria-expanded={prefs}
              aria-haspopup="menu"
            >
              <Globe2 size={17} />
              <span>{lang === "hi" ? "हिन्दी" : lang === "hinglish" ? "Hinglish" : "English"}</span>
              <ChevronDown size={13} />
            </button>
            {prefs && (
              <div className="language-pop" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className={lang === "en" ? "selected" : ""}
                  onClick={() => changeLang("en")}
                >
                  <Globe2 />
                  English <small>EN</small>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={lang === "hi" ? "selected" : ""}
                  onClick={() => changeLang("hi")}
                >
                  <Globe2 />
                  हिन्दी <small>HI</small>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={lang === "hinglish" ? "selected" : ""}
                  onClick={() => changeLang("hinglish")}
                >
                  <Globe2 />
                  Hinglish <small>HI-EN</small>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>

        {mega && (
          <>
            <button
              type="button"
              className="mega-dismiss"
              aria-label="Close shop menu"
              onClick={() => setMega(false)}
            />
            <div className="mega-menu">
              <div className="mega-column">
                <b>Shop by Category</b>
                <Link href="/shop" onClick={() => setMega(false)}>
                  <Layers3 />
                  All Mattresses
                  <ArrowRight />
                </Link>
                {categories.slice(0, 6).map((cat) => (
                  <Link
                    key={cat.category}
                    href={`/shop?category=${encodeURIComponent(cat.category)}`}
                    onClick={() => setMega(false)}
                  >
                    <BedDouble />
                    {cat.category} ({cat.count})
                    <ArrowRight />
                  </Link>
                ))}
              </div>
              <div className="mega-column">
                <b>Explore Tools</b>
                <Link href="/studio" onClick={() => setMega(false)}>
                  <Sparkles />
                  3D Mattress Studio
                </Link>
                <Link href="/finder" onClick={() => setMega(false)}>
                  <Moon />
                  Comfort Finder Quiz
                </Link>
                <Link href="/compare" onClick={() => setMega(false)}>
                  <Layers3 />
                  Compare Mattresses
                </Link>
                <Link href="/orders" onClick={() => setMega(false)}>
                  <Truck />
                  Track Your Order
                </Link>
              </div>
              <Link href="/finder" className="mega-feature" onClick={() => setMega(false)}>
                <div className="mega-feature-photo" />
                <div className="mega-feature-copy">
                  <span>GUIDED PICK</span>
                  <strong>
                    Find Your
                    <br />
                    Best Fit
                  </strong>
                  <small>
                    Take the quiz <ArrowRight />
                  </small>
                </div>
              </Link>
            </div>
          </>
        )}
      </header>

      {open && (
        <>
          <button
            type="button"
            className="drawer-backdrop"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <aside className="mobile-drawer premium-drawer" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <div className="mobile-drawer-brand">
              <span className="brand-mark">
                <BedDouble />
              </span>
              <span>
                <b>
                  DIY MATTRESS<sup>®</sup>
                </b>
                <small>COMFORT, CRAFTED AROUND YOU</small>
              </span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu">
                <X />
              </button>
            </div>
            <nav className="mobile-drawer-links">
              <Link href="/shop" onClick={() => setOpen(false)}>
                <Layers3 />
                <span>{labels.shop}</span>
                <ArrowRight className="drawer-end-icon" />
              </Link>
              <Link href="/studio" onClick={() => setOpen(false)}>
                <Sparkles />
                <span>{labels.studio}</span>
                <em>3D</em>
                <ArrowRight className="drawer-end-icon" />
              </Link>
              <Link href="/finder" onClick={() => setOpen(false)}>
                <BedDouble />
                <span>{labels.find}</span>
                <ArrowRight className="drawer-end-icon" />
              </Link>
              <Link href="/orders" onClick={() => setOpen(false)}>
                <Truck />
                <span>My Orders</span>
                <ArrowRight className="drawer-end-icon" />
              </Link>
              {navLinks.map(([href, label, Icon]) => (
                <Link key={href} href={href} onClick={() => setOpen(false)}>
                  <Icon />
                  <span>{label}</span>
                </Link>
              ))}
            </nav>
            <div className="mobile-drawer-controls">
              <div className="drawer-language">
                <Globe2 />
                <div>
                  <button
                    type="button"
                    className={lang === "en" ? "chosen" : ""}
                    onClick={() => changeLang("en")}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    className={lang === "hi" ? "chosen" : ""}
                    onClick={() => changeLang("hi")}
                  >
                    हिन्दी
                  </button>
                  <button
                    type="button"
                    className={lang === "hinglish" ? "chosen" : ""}
                    onClick={() => changeLang("hinglish")}
                  >
                    Hinglish
                  </button>
                </div>
              </div>
              <button type="button" className="drawer-theme" onClick={() => setDark(!dark)}>
                {dark ? <Sun /> : <Moon />}
                <span>{dark ? "Light mode" : "Dark mode"}</span>
                <span className={dark ? "theme-switch on" : "theme-switch"}>
                  <i />
                </span>
              </button>
            </div>
            <Link className="drawer-login" href={accountHref} onClick={() => setOpen(false)}>
              <UserRound />
              {isAuthenticated && user ? user.full_name : labels.login}
            </Link>
          </aside>
        </>
      )}
    </>
  );
}
