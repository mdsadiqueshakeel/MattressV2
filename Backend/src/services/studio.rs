use crate::{error::AppError, state::AppState};
use axum::{extract::State, Json};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::PgConnection;
use uuid::Uuid;

#[derive(Deserialize, Serialize)]
pub struct Catalog {
    foams: Vec<Foam>,
    fabrics: Vec<Fabric>,
    sizes: Vec<Value>,
    policy: Option<Policy>,
    #[serde(default)]
    purchasing: bool,
}

#[derive(Deserialize, Serialize)]
struct Foam {
    id: Uuid,
    name: String,
    category: String,
    description: Option<String>,
    texture: Option<String>,
    #[serde(skip_serializing)]
    length_um: i64,
    #[serde(skip_serializing)]
    width_um: i64,
    options: Vec<Variant>,
    #[serde(skip_serializing)]
    available: Vec<u32>,
}

#[derive(Deserialize, Serialize)]
struct Variant {
    id: Uuid,
    label: String,
    thicknesses: Vec<u32>,
    density: Option<u64>,
    #[serde(skip_serializing)]
    rate: i64,
    #[serde(skip_serializing)]
    fixed: bool,
}

#[derive(Deserialize, Serialize)]
struct Fabric {
    id: Uuid,
    fabric_id: Uuid,
    name: String,
    color: String,
    hex: String,
    brand: Option<String>,
    currency: String,
    texture: Option<String>,
    #[serde(skip_serializing)]
    width_um: i64,
    #[serde(skip_serializing)]
    rate: i64,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Policy {
    version: String,
    length_mm: [u32; 2],
    width_mm: [u32; 2],
    height_mm: [u32; 2],
    currency: String,
    max_layers: usize,
    sizes: Vec<Size>,
    foams: std::collections::HashMap<Uuid, FoamRule>,
    fabrics: std::collections::HashMap<Uuid, FabricRule>,
    stacks: Vec<Vec<Uuid>>,
    covers: Vec<[Uuid; 3]>,
    finishes: Vec<Finish>,
    #[serde(skip_serializing)]
    pricing: Pricing,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Finish {
    name: String,
    quilt: Quilt,
    piping: bool,
    #[serde(skip_serializing)]
    charge_minor: u32,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Quilt {
    Plain,
    Diamond,
    Tufted,
    Channel,
    Wave,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Sheets {
    ProportionalArea,
    WholeGrid,
    Volume,
    Weight,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Size {
    label: String,
    length_mm: u32,
    width_mm: u32,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct FoamRule {
    sku: String,
    firmness: String,
    thickness_mm: [u32; 2],
    #[serde(skip_serializing)]
    billing: FoamBilling,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct FoamBilling {
    method: Sheets,
    rate_minor: Option<u32>,
    density_x100: Option<u32>,
    waste_bps: u16,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct FabricRule {
    sku: String,
    #[serde(skip_serializing)]
    billing: FabricBilling,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct FabricBilling {
    square_metre_rate_minor: Option<u32>,
    orientation: Cutting,
    seam_mm: u16,
    quilt_mm: u16,
    repeat_mm: u16,
    round_mm: u16,
    waste_bps: u16,
}
#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Basis {
    Fixed,
    MaterialBps,
    Layer,
    SquareMetre,
    PerimeterMetre,
    CubicMetre,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Charge {
    basis: Basis,
    amount: u32,
}

impl Charge {
    fn line(&self, d: &Design, h: u32, materials: i128) -> i128 {
        let n = i128::from(self.amount);
        let (l, w) = (i128::from(d.length_mm), i128::from(d.width_mm));
        match self.basis {
            Basis::Fixed => n,
            Basis::MaterialBps => charge(n * materials, 10000),
            Basis::Layer => n * d.layers.len() as i128,
            Basis::SquareMetre => charge(n * l * w, 1_000_000),
            Basis::PerimeterMetre => charge(n * (l + w) * 2, 1000),
            Basis::CubicMetre => charge(n * l * w * i128::from(h), 1_000_000_000),
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Cutting {
    Lengthwise,
    Crosswise,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Pricing {
    labour: Charge,
    stitching: Charge,
    quilting: Charge,
    packaging: Charge,
    finishing: Charge,
    markup_bps: u16,
    tax_bps: u16,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Design {
    length_mm: u32,
    width_mm: u32,
    layers: Vec<Layer>,
    covers: [Uuid; 3],
    finish: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Layer {
    foam: Uuid,
    option: Uuid,
    mm: u32,
}

fn purchasing() -> bool {
    std::env::var("STUDIO_PURCHASES_ENABLED").as_deref() == Ok("true")
}

impl Policy {
    fn validate(&self) -> Result<(), AppError> {
        let valid = |[a, b]: [u32; 2]| a > 0 && b >= a;
        if !valid(self.length_mm)
            || !valid(self.width_mm)
            || !valid(self.height_mm)
            || self.length_mm[1] > 100000
            || self.width_mm[1] > 100000
            || !(1..=10).contains(&self.max_layers)
            || self.currency.len() != 3
            || !self.currency.bytes().all(|b| b.is_ascii_uppercase())
            || self.sizes.iter().any(|s| {
                s.label.trim().is_empty()
                    || !within(s.width_mm, self.width_mm)
                    || !within(s.length_mm, self.length_mm)
            })
            || self
                .stacks
                .iter()
                .any(|s| s.is_empty() || s.len() > self.max_layers)
            || self.foams.values().any(|f| {
                !valid(f.thickness_mm)
                    || (matches!(f.billing.method, Sheets::Volume | Sheets::Weight)
                        && f.billing.rate_minor.is_none())
            })
            || self.foams.values().any(|f| f.sku.trim().is_empty())
            || self.fabrics.values().any(|f| f.sku.trim().is_empty())
            || self.finishes.is_empty()
            || self.finishes.iter().enumerate().any(|(i, f)| {
                f.name.trim().is_empty() || self.finishes[..i].iter().any(|x| x.name == f.name)
            })
        {
            return Err(invalid("Check dimensions, sizes, layer limits, unit rates, currency and unique finish names."));
        }
        Ok(())
    }
}

pub async fn settings(State(state): State<AppState>) -> Result<Json<Value>, AppError> {
    let saved: Option<Value> =
        sqlx::query_scalar("SELECT to_jsonb(p) - 'singleton' FROM studio_policy p")
            .fetch_optional(&state.db)
            .await?;
    Ok(Json(json!({"saved":saved,"purchasing":purchasing()})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Update {
    version: Option<String>,
    enabled: bool,
    rules: Value,
}
pub async fn save(
    State(state): State<AppState>,
    Json(update): Json<Update>,
) -> Result<Json<Value>, AppError> {
    let version = Uuid::new_v4().to_string();
    let mut data = update.rules.clone();
    let object = data
        .as_object_mut()
        .ok_or_else(|| invalid("Expected studio settings."))?;
    object.insert("version".into(), json!(version));
    let policy: Policy = serde_json::from_value(data).map_err(|e| invalid(&e.to_string()))?;
    policy.validate()?;
    if update.enabled && (policy.foams.is_empty() || policy.fabrics.is_empty()) {
        return Err(invalid(
            "Configure foam and fabric billing before publishing.",
        ));
    }
    let result=sqlx::query("INSERT INTO studio_policy(version,rules,enabled) VALUES ($1,$2,$3)
          ON CONFLICT(singleton) DO UPDATE SET version=$1,rules=$2,enabled=$3 WHERE studio_policy.version=$4")
        .bind(&version).bind(update.rules).bind(update.enabled).bind(update.version).execute(&state.db).await?;
    if result.rows_affected() != 1 {
        return Err(AppError::Conflict(
            "Settings changed. Reload before editing.".into(),
        ));
    }
    Ok(Json(json!({"version":version})))
}

pub async fn load(conn: &mut PgConnection) -> Result<Catalog, AppError> {
    let data: Value = sqlx::query_scalar(include_str!("studio_catalog.sql"))
        .fetch_one(conn)
        .await?;
    let mut catalog: Catalog = serde_json::from_value(data)
        .map_err(|e| AppError::Internal(format!("Invalid studio catalog or policy: {e}")))?;
    for f in &mut catalog.foams {
        f.options.retain(|v| !v.thicknesses.is_empty());
        if f.options.is_empty() && !f.available.is_empty() {
            // Allow volume or weight pricing even when a sheet tariff was never entered.
            f.options.push(Variant {
                id: f.id,
                label: "Standard".into(),
                thicknesses: f.available.clone(),
                rate: -1,
                density: None,
                fixed: false,
            });
        }
    }
    catalog.foams.retain(|f| !f.options.is_empty());
    catalog.purchasing = catalog.policy.is_some() && purchasing();
    if let Some(p) = &catalog.policy {
        p.validate()?;
        catalog.sizes.extend(p.sizes.iter().map(|s| json!(s)));
    }
    Ok(catalog)
}

pub async fn materials(State(state): State<AppState>) -> Result<Json<Catalog>, AppError> {
    Ok(Json(load(&mut *state.db.acquire().await?).await?))
}

pub async fn quote(
    State(state): State<AppState>,
    Json(design): Json<Design>,
) -> Result<Json<Value>, AppError> {
    Ok(Json(
        load(&mut *state.db.acquire().await?)
            .await?
            .calculate(&design)?,
    ))
}

fn invalid(message: &str) -> AppError {
    AppError::BadRequest(message.into())
}

fn within(n: u32, [min, max]: [u32; 2]) -> bool {
    n > 0 && (min..=max).contains(&n)
}

// All consumption is rounded up. Currency rounds half-up at each line and surcharge.
fn up(n: i128, d: i128) -> i128 {
    (n + d - 1) / d
}
fn charge(n: i128, d: i128) -> i128 {
    (n + d / 2) / d
}
fn waste(bps: u16) -> i128 {
    10_000 + i128::from(bps)
}

impl Catalog {
    pub fn calculate(&self, d: &Design) -> Result<Value, AppError> {
        let p = self.policy.as_ref().ok_or_else(|| {
            AppError::Conflict(
                "Preview only. Manufacturing and pricing rules are awaiting approval.".into(),
            )
        })?;
        let r = &p.pricing;
        if !within(d.length_mm, p.length_mm) || !within(d.width_mm, p.width_mm) {
            return Err(invalid("Dimensions outside the approved range."));
        }
        if d.layers.is_empty()
            || d.layers.len() > p.max_layers
            || (!p.stacks.is_empty()
                && !p
                    .stacks
                    .iter()
                    .any(|stack| stack.iter().copied().eq(d.layers.iter().map(|l| l.foam))))
        {
            return Err(invalid("Choose an approved layer order."));
        }
        let height = d
            .layers
            .iter()
            .try_fold(0u32, |h, l| h.checked_add(l.mm))
            .ok_or_else(|| invalid("Invalid thickness."))?;
        if !within(height, p.height_mm) {
            return Err(invalid("Adjust the total foam thickness."));
        }
        if !p.covers.is_empty() && !p.covers.contains(&d.covers) {
            return Err(invalid("Choose an approved fabric combination."));
        }
        let finish = p
            .finishes
            .iter()
            .find(|f| f.name == d.finish)
            .ok_or_else(|| invalid("Choose an available finish."))?;
        let (length, width) = (i128::from(d.length_mm), i128::from(d.width_mm));
        let mut cost = 0i128;
        let mut layers = Vec::new();
        let mut layer_totals = Vec::new();
        for (i, layer) in d.layers.iter().enumerate() {
            let f = self
                .foams
                .iter()
                .find(|f| f.id == layer.foam)
                .ok_or_else(|| invalid("A foam is no longer available."))?;
            let v = f
                .options
                .iter()
                .find(|v| v.id == layer.option && v.thicknesses.contains(&layer.mm))
                .ok_or_else(|| invalid("Foam grade or thickness unavailable."))?;
            let (sl, sw) = (i128::from(f.length_um), i128::from(f.width_um));
            let rule = p
                .foams
                .get(&f.id)
                .ok_or_else(|| invalid("Foam billing not configured."))?;
            if !within(layer.mm, rule.thickness_mm) {
                return Err(invalid("Layer outside thickness limits."));
            }
            let b = &rule.billing;
            let volume = length * width * i128::from(layer.mm);
            let density = v.density.or(b.density_x100.map(u64::from));
            let (unit, micro_units, rate) = match b.method {
                Sheets::ProportionalArea | Sheets::WholeGrid => {
                    if v.rate < 0 {
                        return Err(invalid("Missing sheet tariff."));
                    }
                    let sheets = match b.method {
                        Sheets::WholeGrid => {
                            up(
                                up(length * 1000, sl) * up(width * 1000, sw) * waste(b.waste_bps),
                                10000,
                            ) * 1000000
                        }
                        _ => up(
                            length * width * 1_000_000 * 1000000 * waste(b.waste_bps),
                            sl * sw * 10000,
                        ),
                    };
                    (
                        "sheet",
                        sheets,
                        i128::from(v.rate) * if v.fixed { 1 } else { i128::from(layer.mm) },
                    )
                }
                Sheets::Weight | Sheets::Volume => {
                    let rate =
                        i128::from(b.rate_minor.ok_or_else(|| invalid("Unit rate missing."))?);
                    if matches!(b.method, Sheets::Weight) {
                        let rho = density
                            .filter(|v| *v > 0)
                            .ok_or_else(|| invalid("An exact density is required."))?;
                        (
                            "kg",
                            up(volume * i128::from(rho) * waste(b.waste_bps), 1_000_000_000),
                            rate,
                        )
                    } else {
                        ("m³", up(volume * waste(b.waste_bps), 10_000_000), rate)
                    }
                }
            };
            let line = rate
                .checked_mul(micro_units)
                .ok_or_else(|| invalid("Invalid amount."))?;
            cost += charge(line, 1000000);
            layer_totals.push(cost);
            layers.push(json!({"position":i+1,"foam":f.id,"name":f.name,"category":f.category,
                "option":v.id,"grade":v.label,"mm":layer.mm,"sheet_length_um":f.length_um,"sheet_width_um":f.width_um,
                "sku":rule.sku,"firmness":rule.firmness,"density_x100":density,"unit":unit,
                "micro_units":i64::try_from(micro_units).map_err(|_|invalid("Invalid quantity."))?}));
        }
        let foam_cost = cost;
        let mut panels = Vec::new();
        for (surface, id) in ["Top", "Border", "Bottom"].iter().zip(d.covers) {
            let f = self
                .fabrics
                .iter()
                .find(|f| f.id == id)
                .ok_or_else(|| invalid("Fabric color no longer available."))?;
            if f.currency != p.currency {
                return Err(invalid("Fabric currency does not match policy."));
            }
            let rule = p
                .fabrics
                .get(&f.fabric_id)
                .ok_or_else(|| invalid("Fabric billing not configured."))?;
            let b = &rule.billing;
            let seam = 2 * i128::from(b.seam_mm)
                + if *surface == "Top" && !matches!(finish.quilt, Quilt::Plain) {
                    i128::from(b.quilt_mm)
                } else {
                    0
                };
            let (run, across) = if *surface == "Border" {
                (2 * (length + width), i128::from(height))
            } else {
                match b.orientation {
                    Cutting::Lengthwise => (length, width),
                    Cutting::Crosswise => (width, length),
                }
            };
            if (across + seam) * 1000 > i128::from(f.width_um) {
                return Err(invalid("Panel exceeds the fabric roll width."));
            }
            let pattern = i128::from(b.repeat_mm.max(1));
            let cut = up(run + seam, pattern) * pattern;
            let increment = i128::from(b.round_mm.max(1));
            let billed = up(cut * waste(b.waste_bps), 10000 * increment) * increment;
            cost += match b.square_metre_rate_minor {
                Some(rate) => charge(i128::from(rate) * billed * (across + seam), 1_000_000),
                None => charge(i128::from(f.rate) * billed, 1000),
            };
            panels.push(json!({"surface":surface,"fabric":f.fabric_id,"variant":id,"name":f.name,"brand":f.brand,
                "color":f.color,"hex":f.hex,"roll_width_um":f.width_um,"sku":rule.sku,"cut_length_mm":cut as i64,
                "cut_width_mm":(across+seam) as i64,"consumption_mm":billed as i64}));
        }
        let materials = cost;
        cost += [&r.labour, &r.stitching, &r.packaging, &r.finishing]
            .iter()
            .map(|c| c.line(d, height, materials))
            .sum::<i128>()
            + i128::from(finish.charge_minor);
        if !matches!(finish.quilt, Quilt::Plain) {
            cost += r.quilting.line(d, height, materials);
        }
        if !(1..=1_000_000_000_000).contains(&cost) {
            return Err(invalid("This design cannot currently be priced."));
        }
        let retail = charge(cost * waste(r.markup_bps), 10000);
        let price = charge(retail * waste(r.tax_bps), 10000) as i64;
        let mut previous = 0;
        let layer_prices: Vec<i64> = layer_totals
            .into_iter()
            .map(|sum| {
                let allocated = charge(sum * i128::from(price), cost) as i64;
                let portion = allocated - previous;
                previous = allocated;
                portion
            })
            .collect();
        Ok(
            json!({"layer_prices":layer_prices,"schema":1,"version":p.version,"design":d,"height_mm":height,
            "selected_size":format!("{} × {} × {} mm",d.length_mm,d.width_mm,height),
            "price_minor":price,"currency":p.currency,
            "foam_minor":charge(foam_cost*i128::from(price),cost) as i64,
            "materials_minor":charge(materials*i128::from(price),cost) as i64,"bom":{"layers":layers,"panels":panels,"finish":finish}}),
        )
    }

    pub fn verify(&self, snapshot: &Value) -> Result<i64, AppError> {
        if !purchasing() {
            return Err(AppError::Conflict(
                "Custom purchases are not open yet.".into(),
            ));
        }
        let design: Design = serde_json::from_value(snapshot["design"].clone())
            .map_err(|_| invalid("Invalid design."))?;
        let current = self.calculate(&design)?;
        if current != *snapshot {
            return Err(AppError::Conflict(
                "Design or price changed. Review it in the studio and add it again.".into(),
            ));
        }
        current["price_minor"]
            .as_i64()
            .ok_or_else(|| invalid("Missing price."))
    }
}
