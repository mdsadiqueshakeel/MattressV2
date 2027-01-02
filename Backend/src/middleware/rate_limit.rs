use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use axum::{
    extract::{ConnectInfo, Request, State},
    http::StatusCode,
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use serde::Serialize;

const MAX_TRACKED_KEYS: usize = 8192;

#[derive(Clone)]
pub struct RateLimiter {
    max_requests: u32,
    window: Duration,
    buckets: Arc<Mutex<HashMap<String, (u32, Instant)>>>,
}

#[derive(Serialize)]
struct RateLimitBody {
    error: &'static str,
    code: &'static str,
}

impl RateLimiter {
    pub fn new(max_requests: u32, window: Duration) -> Self {
        Self {
            max_requests,
            window,
            buckets: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    fn check(&self, key: String) -> bool {
        let now = Instant::now();
        let mut map = match self.buckets.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };

        if map.len() >= MAX_TRACKED_KEYS {
            map.retain(|_, (_, start)| now.duration_since(*start) < self.window);
            if map.len() >= MAX_TRACKED_KEYS {
                map.clear();
            }
        }

        let entry = map.entry(key).or_insert((0, now));
        if now.duration_since(entry.1) >= self.window {
            *entry = (1, now);
            return true;
        }
        if entry.0 >= self.max_requests {
            return false;
        }
        entry.0 += 1;
        true
    }
}

fn client_key(req: &Request) -> String {
    // Only read ConnectInfo (socket peer IP) so attackers cannot spoof X-Forwarded-For directly.
    if let Some(ConnectInfo(addr)) = req.extensions().get::<ConnectInfo<SocketAddr>>() {
        return addr.ip().to_string();
    }
    "local".to_string()
}

pub async fn rate_limit(
    State(limiter): State<RateLimiter>,
    req: Request,
    next: Next,
) -> Response {
    let key = format!("{}:{}", client_key(&req), req.uri().path());
    if !limiter.check(key) {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            Json(RateLimitBody {
                error: "Too many requests. Please slow down and try again shortly.",
                code: "RATE_LIMITED",
            }),
        )
            .into_response();
    }
    next.run(req).await
}
