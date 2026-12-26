use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

use axum::body::Bytes;
use sha2::{Digest, Sha256};
use tokio::sync::RwLock;

const DEFAULT_TTL: Duration = Duration::from_secs(60);
const MAX_ENTRIES: usize = 256;

#[derive(Clone)]
pub struct CachedPayload {
    pub body: Bytes,
    pub etag: String,
    expires_at: Instant,
}

struct CacheInner {
    generation: u64,
    entries: HashMap<String, CachedPayload>,
}

/// Lightweight bounded in-memory TTL cache for public storefront catalog responses.
/// Stores pre-serialized JSON `Bytes` and a short SHA-256 `ETag` so cache hits avoid
/// both database round-trips and repeated JSON serialization.
pub struct CatalogCache {
    inner: RwLock<CacheInner>,
    ttl: Duration,
    max_entries: usize,
}

impl CatalogCache {
    pub fn new(ttl: Duration, max_entries: usize) -> Self {
        Self {
            inner: RwLock::new(CacheInner {
                generation: 0,
                entries: HashMap::new(),
            }),
            ttl,
            max_entries,
        }
    }

    /// Returns `(current_generation, optional_fresh_entry)`.
    /// Passing `current_generation` back to `insert_if_current` prevents a slow
    /// pre-invalidation DB read from re-populating stale data after an admin write.
    pub async fn get(&self, key: &str) -> (u64, Option<CachedPayload>) {
        let now = Instant::now();
        let guard = self.inner.read().await;
        let gen = guard.generation;
        let hit = guard
            .entries
            .get(key)
            .filter(|entry| entry.expires_at > now)
            .cloned();
        (gen, hit)
    }

    /// Inserts a serialized payload only if no invalidation happened since `expected_gen`.
    pub async fn insert_if_current(&self, key: String, expected_gen: u64, body: Bytes) -> String {
        let etag = compute_etag(&body);
        let expires_at = Instant::now() + self.ttl;

        let mut guard = self.inner.write().await;
        if guard.generation != expected_gen {
            return etag;
        }

        if guard.entries.len() >= self.max_entries {
            let now = Instant::now();
            guard.entries.retain(|_, entry| entry.expires_at > now);
            if guard.entries.len() >= self.max_entries {
                guard.entries.clear();
            }
        }

        guard.entries.insert(
            key,
            CachedPayload {
                body,
                etag: etag.clone(),
                expires_at,
            },
        );
        etag
    }

    /// Clears all cached catalog entries and advances the generation counter.
    pub async fn invalidate_all(&self) {
        let mut guard = self.inner.write().await;
        guard.generation = guard.generation.wrapping_add(1);
        guard.entries.clear();
    }
}

impl Default for CatalogCache {
    fn default() -> Self {
        Self::new(DEFAULT_TTL, MAX_ENTRIES)
    }
}

pub fn compute_etag(body: &[u8]) -> String {
    let digest = Sha256::digest(body);
    let mut hex = String::with_capacity(18);
    hex.push('"');
    for byte in &digest[..8] {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex.push('"');
    hex
}
