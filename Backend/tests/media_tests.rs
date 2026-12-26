use std::io::Cursor;
use std::sync::Arc;

use image::{DynamicImage, ImageFormat, Rgb, RgbImage, Rgba, RgbaImage};
use mattress_backend::config::MediaConfig;
use mattress_backend::error::AppError;
use mattress_backend::services::media::{
    is_webp_signature, process_to_webp, LocalMediaStorage, MediaFolder, MediaService, MediaStorage,
};
use uuid::Uuid;

fn make_gradient_rgb(width: u32, height: u32) -> DynamicImage {
    let mut img = RgbImage::new(width, height);
    for y in 0..height {
        for x in 0..width {
            let r = ((x * 255) / width.max(1)) as u8;
            let g = ((y * 255) / height.max(1)) as u8;
            let b = (((x + y) * 255) / (width + height).max(1)) as u8;
            img.put_pixel(x, y, Rgb([r, g, b]));
        }
    }
    DynamicImage::ImageRgb8(img)
}

fn make_alpha_rgba(width: u32, height: u32) -> DynamicImage {
    let mut img = RgbaImage::new(width, height);
    for y in 0..height {
        for x in 0..width {
            let a = if (x + y) % 2 == 0 { 255 } else { 128 };
            img.put_pixel(x, y, Rgba([180, 90, 50, a]));
        }
    }
    DynamicImage::ImageRgba8(img)
}

fn encode_image(img: &DynamicImage, format: ImageFormat) -> Vec<u8> {
    let mut buf = Vec::new();
    img.write_to(&mut Cursor::new(&mut buf), format)
        .expect("encoding test image should succeed");
    buf
}

fn temp_upload_dir() -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("mattress-media-test-{}", Uuid::new_v4()));
    std::fs::create_dir_all(&dir).expect("create temp upload dir");
    dir
}

#[test]
fn jpeg_converts_to_valid_webp_under_10mb() {
    let src = encode_image(&make_gradient_rgb(800, 600), ImageFormat::Jpeg);
    let cfg = MediaConfig::default();

    let out = process_to_webp(&src, &cfg).expect("JPEG conversion should succeed");
    assert!(is_webp_signature(&out.bytes));
    assert_eq!(out.original_format, "jpeg");
    assert_eq!(out.width, 800);
    assert_eq!(out.height, 600);
    assert!(out.bytes.len() < 10_000_000);
}

#[test]
fn png_with_alpha_converts_to_valid_webp() {
    let src = encode_image(&make_alpha_rgba(640, 480), ImageFormat::Png);
    let cfg = MediaConfig::default();

    let out = process_to_webp(&src, &cfg).expect("PNG conversion should succeed");
    assert!(is_webp_signature(&out.bytes));
    assert_eq!(out.original_format, "png");
    assert_eq!(out.width, 640);
    assert_eq!(out.height, 480);
    assert!(out.bytes.len() < 10_000_000);
}

#[test]
fn webp_is_reoptimized_and_valid() {
    let src = encode_image(&make_gradient_rgb(500, 500), ImageFormat::WebP);
    let cfg = MediaConfig::default();

    let out = process_to_webp(&src, &cfg).expect("WebP optimization should succeed");
    assert!(is_webp_signature(&out.bytes));
    assert_eq!(out.original_format, "webp");
    assert!(out.bytes.len() < 10_000_000);
}

#[test]
fn large_image_is_resized_preserving_aspect_ratio() {
    let src = encode_image(&make_gradient_rgb(3200, 1600), ImageFormat::Jpeg);
    let cfg = MediaConfig::default(); // max_output_dimension = 2048

    let out = process_to_webp(&src, &cfg).expect("large image should compress cleanly");
    assert!(is_webp_signature(&out.bytes));
    assert!(out.width <= 2048 && out.height <= 2048);
    // Original aspect ratio is 2.0 (3200 / 1600).
    let ratio = out.width as f64 / out.height as f64;
    assert!((ratio - 2.0).abs() < 0.02, "aspect ratio drifted: {ratio}");
    assert!(out.bytes.len() < 10_000_000);
}

#[test]
fn rejects_empty_corrupt_and_unsupported_inputs() {
    let cfg = MediaConfig::default();

    assert!(matches!(
        process_to_webp(&[], &cfg),
        Err(AppError::BadRequest(_))
    ));

    let fake_jpeg = b"this is not actually an image file, even if named .jpg".to_vec();
    assert!(matches!(
        process_to_webp(&fake_jpeg, &cfg),
        Err(AppError::UnsupportedMediaType(_))
    ));

    // Genuine minimal GIF89a header is intentionally unsupported.
    let gif_bytes = b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;".to_vec();
    assert!(matches!(
        process_to_webp(&gif_bytes, &cfg),
        Err(AppError::UnsupportedMediaType(_))
    ));
}

#[test]
fn rejects_inputs_exceeding_max_upload_limit() {
    let src = encode_image(&make_gradient_rgb(400, 300), ImageFormat::Jpeg);
    let cfg = MediaConfig {
        max_upload_bytes: src.len().saturating_sub(1),
        ..MediaConfig::default()
    };

    assert!(matches!(
        process_to_webp(&src, &cfg),
        Err(AppError::PayloadTooLarge(_))
    ));
}

#[test]
fn rejects_decompression_bomb_dimensions() {
    let src = encode_image(&make_gradient_rgb(200, 200), ImageFormat::Png);
    let cfg = MediaConfig {
        max_input_dimension: 100,
        ..MediaConfig::default()
    };

    assert!(matches!(
        process_to_webp(&src, &cfg),
        Err(AppError::UnprocessableEntity(_))
    ));
}

#[tokio::test]
async fn local_storage_generates_unique_files_blocks_traversal_and_cleans_up() {
    let dir = temp_upload_dir();
    let cfg = MediaConfig {
        upload_dir: dir.clone(),
        base_url: "/media".to_string(),
        ..MediaConfig::default()
    };
    let storage = Arc::new(LocalMediaStorage::new(dir.clone(), "/media".to_string()));
    storage.ensure_directories().await.unwrap();

    // Path traversal attempts must fail.
    assert!(storage
        .save(MediaFolder::Products, "../escape.webp", b"bad")
        .await
        .is_err());
    assert!(storage
        .save(MediaFolder::Products, "sub/file.webp", b"bad")
        .await
        .is_err());

    let service = MediaService::new(cfg, storage.clone());
    let src = encode_image(&make_gradient_rgb(300, 200), ImageFormat::Png);

    let first = service
        .process_and_store(MediaFolder::Products, src.clone())
        .await
        .expect("first upload");
    let second = service
        .process_and_store(MediaFolder::Products, src)
        .await
        .expect("second upload");

    assert_ne!(first.filename, second.filename);
    assert!(first.filename.ends_with(".webp"));
    assert!(first.url.starts_with("/media/products/"));

    let disk_path = dir.join("products").join(&first.filename);
    assert!(disk_path.exists());

    // Ensure no leftover `.tmp-*` files exist.
    let mut rd = tokio::fs::read_dir(dir.join("products")).await.unwrap();
    while let Some(entry) = rd.next_entry().await.unwrap() {
        let name = entry.file_name().to_string_lossy().to_string();
        assert!(
            !name.starts_with(".tmp-"),
            "leftover temp file found: {name}"
        );
    }

    // Verify stored file has genuine WebP signature.
    let saved_bytes = tokio::fs::read(&disk_path).await.unwrap();
    assert!(is_webp_signature(&saved_bytes));

    // Deleting removes file cleanly.
    service.delete_url(&first.url).await;
    assert!(!disk_path.exists());

    let _ = std::fs::remove_dir_all(&dir);
}
