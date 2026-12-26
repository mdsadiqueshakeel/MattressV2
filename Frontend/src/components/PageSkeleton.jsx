/**
 * Shared warm-plaster editorial skeleton loaders used across routes and pages.
 * Variants: 'route' | 'cart' | 'checkout' | 'orders' | 'orderDetail' | 'addresses' | 'studio' | 'profile'
 */
function Block({ width = '100%', height = 14, radius = 8, style }) {
  return (
    <div
      className="sk-block"
      aria-hidden="true"
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

export default function PageSkeleton({ variant = 'route' }) {
  if (variant === 'studio') {
    return (
      <div className="sk-studio" aria-busy="true" aria-label="Loading 3D studio">
        <div className="sk-studio-bar">
          <Block width={140} height={18} />
          <div className="sk-row">
            <Block width={72} height={26} radius={999} />
            <Block width={72} height={26} radius={999} />
            <Block width={72} height={26} radius={999} />
            <Block width={72} height={26} radius={999} />
          </div>
          <Block width={96} height={32} radius={999} />
        </div>
        <div className="sk-studio-body">
          <div className="sk-studio-side">
            <Block width="62%" height={34} />
            <Block width="90%" height={14} />
            <div className="sk-grid-2" style={{ marginTop: 14 }}>
              <Block height={44} radius={10} />
              <Block height={44} radius={10} />
              <Block height={44} radius={10} />
              <Block height={44} radius={10} />
            </div>
            <Block height={76} radius={12} style={{ marginTop: 16 }} />
          </div>
          <div className="sk-studio-canvas">
            <Block width={240} height={36} radius={999} />
            <Block width="58%" height="44%" radius={20} />
            <Block width={200} height={30} radius={999} />
          </div>
        </div>
        <div className="sk-studio-bar">
          <Block width={110} height={34} radius={999} />
          <Block width={150} height={30} />
          <Block width={200} height={42} radius={999} />
        </div>
      </div>
    );
  }

  if (variant === 'cart' || variant === 'checkout') {
    return (
      <section className="sf-page sk-wrap" aria-busy="true" aria-label="Loading">
        <div className="sk-col" style={{ gap: 10 }}>
          <Block width={110} height={12} />
          <Block width={240} height={44} />
        </div>
        <div className="sk-two-col">
          <div className="sk-col" style={{ gap: 14 }}>
            {Array.from({ length: variant === 'cart' ? 3 : 2 }).map((_, i) => (
              <div key={i} className="sk-card sk-row" style={{ gap: 18, alignItems: 'center' }}>
                <Block width={112} height={84} radius={12} style={{ flexShrink: 0 }} />
                <div className="sk-col" style={{ flex: 1, gap: 10 }}>
                  <Block width="32%" height={11} />
                  <Block width="72%" height={22} />
                  <Block width="48%" height={14} />
                  <Block width={110} height={30} radius={999} />
                </div>
                <Block width={72} height={22} style={{ flexShrink: 0 }} />
              </div>
            ))}
          </div>
          <div className="sk-card sk-col" style={{ gap: 14 }}>
            <Block width="55%" height={12} />
            <Block width="100%" height={16} />
            <Block width="100%" height={16} />
            <Block width="100%" height={16} />
            <Block width="100%" height={28} style={{ marginTop: 8 }} />
            <Block width="100%" height={44} radius={999} style={{ marginTop: 6 }} />
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'orders') {
    return (
      <section className="sf-page sk-wrap" aria-busy="true" aria-label="Loading orders">
        <div className="sk-col" style={{ gap: 10 }}>
          <Block width={120} height={12} />
          <Block width={220} height={44} />
        </div>
        <div className="sk-col" style={{ gap: 14 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="sk-card sk-col" style={{ gap: 14 }}>
              <div className="sk-between">
                <Block width={160} height={16} />
                <Block width={90} height={24} radius={999} />
              </div>
              <div className="sk-between">
                <div className="sk-col" style={{ gap: 8, flex: 1 }}>
                  <Block width="48%" height={22} />
                  <Block width="30%" height={12} />
                </div>
                <Block width={96} height={24} />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (variant === 'orderDetail') {
    return (
      <section className="sf-page sk-wrap" aria-busy="true" aria-label="Loading order details">
        <Block width={190} height={12} />
        <div className="sk-between">
          <Block width={260} height={42} />
          <Block width={104} height={28} radius={999} />
        </div>
        <div className="sk-two-col">
          <div className="sk-col" style={{ gap: 16 }}>
            <div className="sk-card sk-col" style={{ gap: 16 }}>
              <Block width={120} height={22} />
              <div className="sk-row" style={{ gap: 14, alignItems: 'center' }}>
                <Block width={84} height={64} radius={10} style={{ flexShrink: 0 }} />
                <div className="sk-col" style={{ flex: 1, gap: 8 }}>
                  <Block width="60%" height={18} />
                  <Block width="34%" height={12} />
                </div>
                <Block width={72} height={18} />
              </div>
            </div>
            <div className="sk-card sk-col" style={{ gap: 14 }}>
              <Block width={140} height={22} />
              <Block width="70%" height={14} />
              <Block width="58%" height={14} />
              <Block width="64%" height={14} />
            </div>
          </div>
          <div className="sk-card sk-col" style={{ gap: 14 }}>
            <Block width="50%" height={12} />
            <Block width="100%" height={16} />
            <Block width="100%" height={16} />
            <Block width="100%" height={26} />
            <Block width="100%" height={70} radius={12} style={{ marginTop: 8 }} />
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'addresses') {
    return (
      <div className="sk-grid-auto" aria-busy="true" aria-label="Loading saved addresses">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="sk-card sk-col" style={{ gap: 10 }}>
            <Block width={68} height={22} radius={999} />
            <Block width="78%" height={18} />
            <Block width="92%" height={13} />
            <Block width="56%" height={13} />
            <div className="sk-row" style={{ gap: 12, marginTop: 6 }}>
              <Block width={70} height={14} />
              <Block width={54} height={14} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Default 'route' skeleton
  return (
    <section className="sk-wrap sk-page-pad" aria-busy="true" aria-label="Loading page">
      <div className="sk-col" style={{ gap: 14 }}>
        <Block width={120} height={12} />
        <Block width="min(420px, 78%)" height={52} />
        <Block width="min(560px, 92%)" height={16} />
        <Block width="min(460px, 75%)" height={16} />
      </div>
      <div className="sk-grid-auto" style={{ marginTop: 18 }}>
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="sk-card sk-col" style={{ gap: 12 }}>
            <Block height={150} radius={12} />
            <Block width="38%" height={11} />
            <Block width="78%" height={22} />
            <Block width="52%" height={14} />
          </div>
        ))}
      </div>
    </section>
  );
}
