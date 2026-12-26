import { resolveMediaUrl } from '../lib/format.js';

/**
 * Displays a product's uploaded WebP image if available, or a clean
 * architectural stacked-mattress illustration tailored to the product's category.
 */
export default function ProductVisual({ product, image, compact = false }) {
  const src = image?.image_url ? resolveMediaUrl(image.image_url) : '';

  if (src) {
    return (
      <img
        src={src}
        alt={product.name}
        className="sf-media-img"
        loading={compact ? 'lazy' : 'eager'}
      />
    );
  }

  const height = product?.specifications?.height_in;
  const catLower = (product?.category || '').toLowerCase();
  const accent = catLower.includes('latex')
    ? '#4e6f5b'
    : catLower.includes('coir')
    ? '#8b6342'
    : catLower.includes('ortho')
    ? '#334e68'
    : catLower.includes('memory')
    ? '#b85d35'
    : '#5b534a';

  return (
    <div
      className={compact ? 'sf-fallback sf-fallback-compact' : 'sf-fallback'}
      aria-hidden="true"
    >
      <div className="sf-mattress-art">
        <div className="sf-layer sf-layer-top" />
        <div className="sf-layer sf-layer-mid" style={{ background: accent }} />
        <div className="sf-layer sf-layer-base" />
      </div>
      <div className="sf-fallback-meta">
        <span>{product?.category || 'Mattress'}</span>
        {height ? <span>{height}&Prime; Profile</span> : null}
      </div>
    </div>
  );
}
