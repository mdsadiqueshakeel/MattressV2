# Image Processing & Media Storage Pipeline

Implemented in `Backend/src/services/media.rs` as a single reusable component shared by Products, Foam, Fabrics, Fabric Color Textures, and Delivery Partner Avatars.

## Supported Formats

| Input Format | Status | Detection |
| --- | --- | --- |
| JPEG / JPG | Supported | Magic bytes (`image::guess_format`) |
| PNG (with/without alpha) | Supported | Magic bytes (`image::guess_format`) |
| WebP | Supported | Magic bytes (`image::guess_format`) |
| AVIF | Not enabled | Excluded to avoid native NASM build dependency on Windows MSVC |
| All other formats (GIF, BMP, SVG, arbitrary files) | Rejected (`415`) | Magic bytes |

The pipeline never trusts filenames, extensions, or HTTP `Content-Type` headers.

## Conversion & Compression Pipeline

1. **Streaming multipart byte cap** — rejects payloads exceeding `MAX_UPLOAD_BYTES` (default `20 MiB`) with `413 Payload Too Large` before buffering unbounded RAM.
2. **Magic-byte format check** — verifies JPEG, PNG, or WebP signature.
3. **Header dimension inspection (anti decompression bomb)** — checks width/height before full pixel decode against `max_input_dimension` (`12,000 px`) and `max_input_pixels` (`64 MP`).
4. **Decode & EXIF strip** — decodes into an RGBA pixel buffer (inherently dropping EXIF, IPTC, and XMP metadata).
5. **Aspect-ratio-preserving resize** — scales down images exceeding `IMAGE_RESIZE_MAX_DIM` (`2048 px`) using `Lanczos3` (never stretches or upscales).
6. **Progressive lossy WebP encoding (`libwebp` via `webp` crate)**:
   - Starts at `WEBP_INITIAL_QUALITY` (default `82.0`).
   - Targets `TARGET_OUTPUT_IMAGE_BYTES` (`1 MiB`), stepping quality down (`75 → 65 → 55 → 45 → 35 → 25`) if needed.
   - If still `>= 10,000,000` bytes (strict `< 10 MB`), iteratively shrinks max dimension by `0.75×` (down to `256 px`) and re-encodes at `65 → 45 → 30`.
7. **Post-encode verification** — validates WebP signature (`RIFF....WEBP`) and asserts `len < 10_000_000`. Never stores original bytes.
8. **Atomic persistence & cleanup** — writes `<dir>/.tmp-<uuid>-<uuid>.webp`, renames atomically to `<dir>/<uuid>.webp`, removes temp file on any error, and deletes the stored file if the accompanying PostgreSQL transaction fails.

## Storage Layout & Abstraction

```text
uploads/
├── products/
├── foam/
├── fabrics/
├── fabric-colors/
└── delivery-partners/
```

Served via Axum `ServeDir` under `MEDIA_BASE_URL` (default `/media`). All business logic calls `MediaService` backed by the `MediaStorage` trait, so `LocalMediaStorage` can later be replaced with S3 or Supabase Storage without touching controllers.

## Environment Variables

| Variable | Default | Notes |
| --- | --- | --- |
| `MEDIA_UPLOAD_DIR` | `uploads` | Local root folder |
| `MEDIA_BASE_URL` | `/media` | URL prefix returned in API responses |
| `MAX_UPLOAD_BYTES` | `20971520` (20 MiB) | Raw upload request cap |
| `TARGET_OUTPUT_IMAGE_BYTES` | `1048576` (1 MiB) | Preferred WebP output target |
| `WEBP_INITIAL_QUALITY` | `82.0` | Valid range `10..=100` |
| `IMAGE_RESIZE_MAX_DIM` | `2048` | Valid range `256..=8192` |
