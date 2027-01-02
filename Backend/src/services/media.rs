use std::io::Cursor;
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;

use async_trait::async_trait;
use axum::extract::Multipart;
use image::{imageops::FilterType, DynamicImage, ImageFormat, ImageReader};
use serde::Serialize;
use uuid::Uuid;

use crate::{config::MediaConfig, error::AppError};

/// Controlled media categories mapping to subdirectories under `uploads/`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MediaFolder {
    Products,
    Foam,
    Fabrics,
    FabricColors,
    DeliveryPartners,
}

impl MediaFolder {
    pub fn as_str(&self) -> &'static str {
        match self {
            MediaFolder::Products => "products",
            MediaFolder::Foam => "foam",
            MediaFolder::Fabrics => "fabrics",
            MediaFolder::FabricColors => "fabric-colors",
            MediaFolder::DeliveryPartners => "delivery-partners",
        }
    }
}

/// Metadata returned after converting, compressing, and persisting an image.
#[derive(Debug, Clone, Serialize)]
pub struct StoredImage {
    pub url: String,
    pub filename: String,
    pub folder: String,
    pub format: &'static str,
    pub mime_type: &'static str,
    pub width: u32,
    pub height: u32,
    pub size_bytes: usize,
    pub original_format: String,
    pub original_size_bytes: usize,
}

/// Output of the pure in-memory image processing pipeline.
#[derive(Debug, Clone)]
pub struct ProcessedWebp {
    pub bytes: Vec<u8>,
    pub width: u32,
    pub height: u32,
    pub quality_used: f32,
    pub original_format: &'static str,
    pub original_size_bytes: usize,
}

/// Storage abstraction so local disk can later be swapped for S3 or Supabase Storage.
#[async_trait]
pub trait MediaStorage: Send + Sync {
    async fn save(
        &self,
        folder: MediaFolder,
        filename: &str,
        bytes: &[u8],
    ) -> Result<String, AppError>;
    async fn delete_by_url(&self, url: &str) -> Result<(), AppError>;
}

/// Local filesystem storage implementation with atomic temp-file writes and path traversal guards.
pub struct LocalMediaStorage {
    root_dir: PathBuf,
    base_url: String,
}

impl LocalMediaStorage {
    pub fn new(root_dir: PathBuf, base_url: String) -> Self {
        Self {
            root_dir,
            base_url: base_url.trim_end_matches('/').to_string(),
        }
    }

    pub fn root_dir(&self) -> &Path {
        &self.root_dir
    }

    fn validate_safe_filename(filename: &str) -> Result<(), AppError> {
        if filename.is_empty()
            || filename.contains('/')
            || filename.contains('\\')
            || filename.contains("..")
        {
            return Err(AppError::BadRequest("Invalid media filename".to_string()));
        }
        let mut components = Path::new(filename).components();
        match (components.next(), components.next()) {
            (Some(Component::Normal(_)), None) => Ok(()),
            _ => Err(AppError::BadRequest("Invalid media filename".to_string())),
        }
    }

    pub async fn ensure_directories(&self) -> Result<(), AppError> {
        for folder in [
            MediaFolder::Products,
            MediaFolder::Foam,
            MediaFolder::Fabrics,
            MediaFolder::FabricColors,
            MediaFolder::DeliveryPartners,
        ] {
            let dir = self.root_dir.join(folder.as_str());
            tokio::fs::create_dir_all(&dir).await.map_err(|e| {
                AppError::Internal(format!("failed to create media dir {}: {e}", dir.display()))
            })?;
        }
        Ok(())
    }
}

#[async_trait]
impl MediaStorage for LocalMediaStorage {
    async fn save(
        &self,
        folder: MediaFolder,
        filename: &str,
        bytes: &[u8],
    ) -> Result<String, AppError> {
        Self::validate_safe_filename(filename)?;

        let dir = self.root_dir.join(folder.as_str());
        tokio::fs::create_dir_all(&dir).await.map_err(|e| {
            AppError::Internal(format!("failed to create media dir {}: {e}", dir.display()))
        })?;

        let tmp_name = format!(".tmp-{}-{}", Uuid::new_v4(), filename);
        let tmp_path = dir.join(&tmp_name);
        let final_path = dir.join(filename);

        if let Err(err) = tokio::fs::write(&tmp_path, bytes).await {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            return Err(AppError::Internal(format!(
                "failed to write temporary media file: {err}"
            )));
        }

        if let Err(err) = tokio::fs::rename(&tmp_path, &final_path).await {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            return Err(AppError::Internal(format!(
                "failed to finalize media file: {err}"
            )));
        }

        Ok(format!(
            "{}/{}/{}",
            self.base_url,
            folder.as_str(),
            filename
        ))
    }

    async fn delete_by_url(&self, url: &str) -> Result<(), AppError> {
        let prefix = format!("{}/", self.base_url);
        let Some(relative) = url.strip_prefix(&prefix) else {
            return Ok(());
        };
        let parts: Vec<&str> = relative.split('/').collect();
        if parts.len() != 2 {
            return Ok(());
        }
        let folder = parts[0];
        let filename = parts[1];
        if !matches!(
            folder,
            "products" | "foam" | "fabrics" | "fabric-colors" | "delivery-partners"
        ) {
            return Ok(());
        }
        if Self::validate_safe_filename(filename).is_err() {
            return Ok(());
        }

        let path = self.root_dir.join(folder).join(filename);
        match tokio::fs::remove_file(&path).await {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => {
                tracing::warn!(path = %path.display(), error = %e, "failed to delete media file");
                Ok(())
            }
        }
    }
}

/// Shared image-processing + storage service used across all admin modules.
pub struct MediaService {
    config: MediaConfig,
    storage: Arc<dyn MediaStorage>,
    decode_semaphore: Arc<tokio::sync::Semaphore>,
}

impl MediaService {
    pub fn new(config: MediaConfig, storage: Arc<dyn MediaStorage>) -> Self {
        Self {
            config,
            storage,
            // Bound concurrent in-memory image decodes/encodes to prevent OOM DoS.
            decode_semaphore: Arc::new(tokio::sync::Semaphore::new(2)),
        }
    }

    pub fn local(config: MediaConfig) -> Self {
        let storage = Arc::new(LocalMediaStorage::new(
            config.upload_dir.clone(),
            config.base_url.clone(),
        ));
        Self::new(config, storage)
    }

    pub fn config(&self) -> &MediaConfig {
        &self.config
    }

    /// Validates, decodes, optimizes, converts to WebP, checks `< 10 MB`, and stores.
    pub async fn process_and_store(
        &self,
        folder: MediaFolder,
        raw_bytes: Vec<u8>,
    ) -> Result<StoredImage, AppError> {
        let _permit = self
            .decode_semaphore
            .acquire()
            .await
            .map_err(|_| AppError::ServiceUnavailable("Media processor unavailable".to_string()))?;
        let cfg = self.config.clone();
        let processed = tokio::task::spawn_blocking(move || process_to_webp(&raw_bytes, &cfg))
            .await
            .map_err(|e| AppError::Internal(format!("image processing task panicked: {e}")))??;

        let filename = format!("{}.webp", Uuid::new_v4());
        let url = self
            .storage
            .save(folder, &filename, &processed.bytes)
            .await?;

        Ok(StoredImage {
            url,
            filename,
            folder: folder.as_str().to_string(),
            format: "webp",
            mime_type: "image/webp",
            width: processed.width,
            height: processed.height,
            size_bytes: processed.bytes.len(),
            original_format: processed.original_format.to_string(),
            original_size_bytes: processed.original_size_bytes,
        })
    }

    /// Best-effort deletion when replacing an image or rolling back after a DB failure.
    pub async fn delete_url(&self, url: &str) {
        let _ = self.storage.delete_by_url(url).await;
    }
}

/// Checks whether raw bytes carry a valid WebP RIFF signature (`RIFF????WEBP`).
pub fn is_webp_signature(bytes: &[u8]) -> bool {
    bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP"
}

/// Pure image conversion & compression pipeline (CPU-bound; invoke on `spawn_blocking`).
pub fn process_to_webp(raw_bytes: &[u8], config: &MediaConfig) -> Result<ProcessedWebp, AppError> {
    if raw_bytes.is_empty() {
        return Err(AppError::BadRequest("Image file is empty".to_string()));
    }
    if raw_bytes.len() > config.max_upload_bytes {
        return Err(AppError::PayloadTooLarge(format!(
            "Uploaded image exceeds maximum input limit of {} bytes",
            config.max_upload_bytes
        )));
    }

    // Detect format strictly from magic bytes (never trust filename or Content-Type).
    let detected = image::guess_format(raw_bytes).map_err(|_| {
        AppError::UnsupportedMediaType(
            "Unsupported or corrupted image file. Allowed formats: JPEG, PNG, WebP".to_string(),
        )
    })?;

    let original_format = match detected {
        ImageFormat::Jpeg => "jpeg",
        ImageFormat::Png => "png",
        ImageFormat::WebP => "webp",
        _ => {
            return Err(AppError::UnsupportedMediaType(
                "Unsupported image format. Allowed formats: JPEG, PNG, WebP".to_string(),
            ));
        }
    };

    // Inspect header dimensions before decoding pixel buffers (decompression bomb defense).
    let reader = ImageReader::with_format(Cursor::new(raw_bytes), detected);
    let (header_w, header_h) = reader
        .into_dimensions()
        .map_err(|_| AppError::BadRequest("Corrupted or unreadable image header".to_string()))?;

    if header_w == 0 || header_h == 0 {
        return Err(AppError::BadRequest(
            "Image dimensions must be greater than 0".to_string(),
        ));
    }
    let pixel_count = (header_w as u64).saturating_mul(header_h as u64);
    if header_w > config.max_input_dimension
        || header_h > config.max_input_dimension
        || pixel_count > config.max_input_pixels
    {
        return Err(AppError::UnprocessableEntity(format!(
            "Image dimensions ({header_w}x{header_h}) exceed allowed safety limits"
        )));
    }

    // Decode into clean pixel buffer (automatically strips EXIF/IPTC/XMP metadata).
    let decoded = ImageReader::with_format(Cursor::new(raw_bytes), detected)
        .decode()
        .map_err(|_| AppError::BadRequest("Corrupted or invalid image data".to_string()))?;

    let mut current = resize_within_max_dim(decoded, config.max_output_dimension);

    // Progressive lossy WebP compression targeting `target_output_bytes` and strictly `< max_output_bytes`.
    let initial_q = config.webp_initial_quality.clamp(10.0, 100.0);
    let quality_steps = [initial_q, 75.0, 65.0, 55.0, 45.0, 35.0, 25.0];

    let mut best: Option<(Vec<u8>, u32, u32, f32)> = None;

    for &q in &quality_steps {
        if q > initial_q {
            continue;
        }
        let encoded = encode_webp_lossy(&current, q)?;
        let len = encoded.len();
        best = Some((encoded, current.width(), current.height(), q));
        if len <= config.target_output_bytes && len < config.max_output_bytes {
            break;
        }
    }

    // If still >= strict max output limit, progressively shrink dimensions while preserving aspect ratio.
    let mut current_max = current.width().max(current.height());
    while best
        .as_ref()
        .map(|(b, _, _, _)| b.len() >= config.max_output_bytes)
        .unwrap_or(true)
        && current_max > 256
    {
        current_max = ((current_max as f32) * 0.75).round().max(256.0) as u32;
        current = resize_within_max_dim(current, current_max);

        for q in [65.0_f32, 45.0_f32, 30.0_f32] {
            let encoded = encode_webp_lossy(&current, q)?;
            let len = encoded.len();
            best = Some((encoded, current.width(), current.height(), q));
            if len < config.max_output_bytes {
                break;
            }
        }
    }

    let (bytes, width, height, quality_used) = best.ok_or_else(|| {
        AppError::UnprocessableEntity("Failed to encode image as WebP".to_string())
    })?;

    if !is_webp_signature(&bytes) {
        return Err(AppError::Internal(
            "Encoded image failed WebP signature verification".to_string(),
        ));
    }
    if bytes.len() >= config.max_output_bytes {
        return Err(AppError::UnprocessableEntity(format!(
            "Image could not be compressed below {} bytes",
            config.max_output_bytes
        )));
    }

    Ok(ProcessedWebp {
        bytes,
        width,
        height,
        quality_used,
        original_format,
        original_size_bytes: raw_bytes.len(),
    })
}

fn resize_within_max_dim(img: DynamicImage, max_dim: u32) -> DynamicImage {
    let (w, h) = (img.width(), img.height());
    if w <= max_dim && h <= max_dim {
        return img;
    }
    // `resize` preserves aspect ratio strictly and never upscales.
    img.resize(max_dim, max_dim, FilterType::Lanczos3)
}

fn encode_webp_lossy(img: &DynamicImage, quality: f32) -> Result<Vec<u8>, AppError> {
    let rgba = img.to_rgba8();
    let encoder = webp::Encoder::from_rgba(rgba.as_raw(), rgba.width(), rgba.height());
    let webp_mem = encoder.encode(quality);
    Ok(webp_mem.to_vec())
}

/// Extracts a single uploaded image file from a multipart form while enforcing a strict streaming byte cap.
pub async fn read_multipart_image(
    multipart: &mut Multipart,
    accepted_fields: &[&str],
    max_bytes: usize,
) -> Result<Vec<u8>, AppError> {
    while let Some(mut field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(format!("Invalid multipart payload: {e}")))?
    {
        let name = field.name().unwrap_or_default().to_string();
        if !accepted_fields.is_empty() && !accepted_fields.iter().any(|f| *f == name) {
            continue;
        }

        let mut data = Vec::new();
        while let Some(chunk) = field
            .chunk()
            .await
            .map_err(|e| AppError::BadRequest(format!("Failed reading upload stream: {e}")))?
        {
            if data.len().saturating_add(chunk.len()) > max_bytes {
                return Err(AppError::PayloadTooLarge(format!(
                    "Uploaded image exceeds maximum input limit of {max_bytes} bytes"
                )));
            }
            data.extend_from_slice(&chunk);
        }

        if data.is_empty() {
            return Err(AppError::BadRequest("Uploaded file is empty".to_string()));
        }
        return Ok(data);
    }

    Err(AppError::BadRequest(format!(
        "Missing image file field (expected one of: {})",
        accepted_fields.join(", ")
    )))
}
