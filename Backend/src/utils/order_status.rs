use crate::error::AppError;

pub const ALL_DELIVERY_STATUSES: &[&str] = &[
    "ordered",
    "confirmed",
    "processing",
    "ready_for_dispatch",
    "out_for_delivery",
    "delivered",
    "cancelled",
    "failed_delivery",
];

pub const ALL_PAYMENT_STATUSES: &[&str] = &["pending", "completed", "failed", "refunded"];
pub const ALL_PAYMENT_METHODS: &[&str] = &["cash", "online"];

pub fn is_valid_delivery_status(status: &str) -> bool {
    ALL_DELIVERY_STATUSES.contains(&status)
}

pub fn is_valid_payment_status(status: &str) -> bool {
    ALL_PAYMENT_STATUSES.contains(&status)
}

pub fn is_valid_payment_method(method: &str) -> bool {
    ALL_PAYMENT_METHODS.contains(&method)
}

/// Validates admin delivery status transitions.
pub fn can_admin_transition(from: &str, to: &str) -> bool {
    matches!(
        (from, to),
        ("ordered", "confirmed")
            | ("ordered", "cancelled")
            | ("confirmed", "processing")
            | ("confirmed", "ready_for_dispatch")
            | ("confirmed", "cancelled")
            | ("processing", "ready_for_dispatch")
            | ("processing", "cancelled")
            | ("ready_for_dispatch", "out_for_delivery")
            | ("ready_for_dispatch", "cancelled")
            | ("out_for_delivery", "delivered")
            | ("out_for_delivery", "failed_delivery")
            | ("failed_delivery", "ready_for_dispatch")
            | ("failed_delivery", "out_for_delivery")
            | ("failed_delivery", "cancelled")
    )
}

/// Validates the narrower set of transitions permitted for delivery partners.
pub fn can_delivery_partner_transition(from: &str, to: &str) -> bool {
    matches!(
        (from, to),
        ("ready_for_dispatch", "out_for_delivery")
            | ("out_for_delivery", "delivered")
            | ("out_for_delivery", "failed_delivery")
            | ("failed_delivery", "out_for_delivery")
    )
}

/// Validates hex color code (`#RRGGBB`) and normalizes to uppercase.
pub fn normalize_hex_color(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.len() != 7
        || !trimmed.starts_with('#')
        || !trimmed[1..].chars().all(|c| c.is_ascii_hexdigit())
    {
        return Err(AppError::BadRequest(
            "hex_color must be a valid 6-digit hex code (e.g. #990022)".to_string(),
        ));
    }
    Ok(trimmed.to_ascii_uppercase())
}

/// Generates a URL-safe lowercase slug from a name or validates a custom slug.
pub fn normalize_slug(raw: &str) -> Result<String, AppError> {
    let mut out = String::with_capacity(raw.len());
    let mut prev_dash = false;
    for ch in raw.trim().to_ascii_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_dash = false;
        } else if (ch == '-' || ch == '_' || ch.is_whitespace()) && !out.is_empty() && !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    let slug = out.trim_end_matches('-').to_string();
    if slug.len() < 2 || slug.len() > 120 {
        return Err(AppError::BadRequest(
            "slug must be between 2 and 120 alphanumeric/hyphen characters".to_string(),
        ));
    }
    Ok(slug)
}

/// Checks for overlapping density ranges `[min, max)`.
/// Adjacent ranges such as `60..80` and `80..100` are ALLOWED (`a.min < b.max && b.min < a.max`).
pub fn validate_non_overlapping_ranges(ranges: &[(String, f64, f64, i64)]) -> Result<(), AppError> {
    for (name, min_d, max_d, price) in ranges {
        if name.trim().is_empty() {
            return Err(AppError::BadRequest(
                "density range_name is required".to_string(),
            ));
        }
        if !min_d.is_finite() || !max_d.is_finite() || *min_d < 0.0 || *max_d <= *min_d {
            return Err(AppError::BadRequest(format!(
                "Invalid density bounds for range '{name}': require 0 <= min_density < max_density"
            )));
        }
        if *price < 0 {
            return Err(AppError::BadRequest(format!(
                "price_per_mm_minor for range '{name}' cannot be negative"
            )));
        }
    }

    let mut sorted: Vec<(f64, f64, &str)> = ranges
        .iter()
        .map(|(name, min_d, max_d, _)| (*min_d, *max_d, name.as_str()))
        .collect();
    sorted.sort_by(|a, b| a.0.total_cmp(&b.0));

    for pair in sorted.windows(2) {
        let (_, prev_max, prev_name) = pair[0];
        let (curr_min, _, curr_name) = pair[1];
        if curr_min < prev_max {
            return Err(AppError::BadRequest(format!(
                "Density range '{curr_name}' overlaps with '{prev_name}'"
            )));
        }
    }

    Ok(())
}
