use serde::{Deserialize, Serialize};

pub const MAX_PAGE: i64 = 10_000;

#[derive(Debug, Clone, Deserialize)]
pub struct PaginationParams {
    pub page: Option<i64>,
    pub per_page: Option<i64>,
}

impl PaginationParams {
    pub fn normalized(&self) -> (i64, i64, i64) {
        let page = self.page.unwrap_or(1).clamp(1, MAX_PAGE);
        let per_page = self.per_page.unwrap_or(20).clamp(1, 100);
        let offset = page.saturating_sub(1).saturating_mul(per_page);
        (page, per_page, offset)
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct PaginatedResponse<T> {
    pub items: Vec<T>,
    pub page: i64,
    pub per_page: i64,
    pub total: i64,
    pub total_pages: i64,
}

impl<T> PaginatedResponse<T> {
    pub fn new(items: Vec<T>, page: i64, per_page: i64, total: i64) -> Self {
        let safe_per_page = per_page.max(1);
        let total_pages = if total <= 0 {
            0
        } else {
            total
                .saturating_add(safe_per_page.saturating_sub(1))
                / safe_per_page
        };
        Self {
            items,
            page,
            per_page: safe_per_page,
            total: total.max(0),
            total_pages,
        }
    }
}
