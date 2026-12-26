import { resolveMediaUrl } from '../lib/format.js';

const EDITORIAL_FALLBACKS = [
  '/images/hero-bedroom.jpg',
  '/images/materials-edge.jpg',
  '/images/materials-tuft.jpg',
  '/images/materials-linen.jpg',
];

function pickFallbackImage(product) {
  const key = `${product?.slug || ''}${product?.category || ''}`;
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return EDITORIAL_FALLBACKS[hash % EDITORIAL_FALLBACKS.length];
}

/**
 * Displays a product's uploaded WebP image if available, or a cohesive
 * editorial mattress photograph until custom photos are uploaded.
 */
export default function ProductVisual({ product, image, compact = false }) {
  const src = image?.image_url
    ? resolveMediaUrl(image.image_url)
    : pickFallbackImage(product);

  return (
    <img
      src={src}
      alt={product?.name || 'DIY Mattress'}
      className="sf-media-img"
      loading={compact ? 'lazy' : 'eager'}
    />
  );
}
