import Link from "next/link";

export default function NotFound() {
  return (
    <section className="diy-state-card">
      <div className="eyebrow">404 / NOT FOUND</div>
      <h1>We couldn&apos;t find that page.</h1>
      <p>The link may be outdated or the product may no longer be available.</p>
      <div className="diy-btn-row">
        <Link href="/shop" className="button button-dark">
          Browse mattresses
        </Link>
        <Link href="/" className="button button-outline">
          Return home
        </Link>
      </div>
    </section>
  );
}
