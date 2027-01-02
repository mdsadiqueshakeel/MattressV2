export type UserRole = "user" | "admin" | "delivery";

export interface UserResponse {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  auth_provider: string;
  avatar_url: string | null;
  email_verified: boolean;
  profile_completed: boolean;
  has_password: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in_seconds: number;
  user: UserResponse;
}

export interface MessageResponse {
  message: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface ProductImage {
  id: string;
  product_id: string;
  image_url: string;
  is_primary: boolean;
  display_order: number;
  width: number | null;
  height: number | null;
  size_bytes: number | null;
  created_at: string;
}

export interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  category: string;
  short_description: string | null;
  description: string | null;
  actual_price_minor: number;
  discounted_price_minor: number | null;
  selling_price_minor: number;
  currency: string;
  specifications: Record<string, unknown>;
  is_active: boolean;
  is_featured: boolean;
  is_deleted: boolean;
  stock_quantity: number;
  created_at: string;
  updated_at: string;
  images: ProductImage[];
}

export interface CategoryCount {
  category: string;
  count: number;
}

export interface Address {
  id: string;
  user_id: string;
  label: string;
  recipient_name: string;
  recipient_phone: string;
  house_no: string;
  floor: string | null;
  landmark: string | null;
  area_locality: string | null;
  city: string;
  state: string;
  pincode: string;
  country: string;
  formatted_address: string;
  latitude: number;
  longitude: number;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface AddressInput {
  label?: string;
  recipient_name: string;
  recipient_phone: string;
  house_no: string;
  floor?: string | null;
  landmark?: string | null;
  area_locality?: string | null;
  city: string;
  state: string;
  pincode: string;
  country?: string;
  formatted_address: string;
  latitude: number;
  longitude: number;
  is_default?: boolean;
}

export interface GeocodedLocation {
  formatted_address: string;
  area_locality: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  latitude: number;
  longitude: number;
}

export interface StudioLayerSpec {
  foam: string;
  option: string;
  mm: number;
}

export interface StudioDesign {
  length_mm: number;
  width_mm: number;
  layers: StudioLayerSpec[];
  covers: [string, string, string];
  finish: string;
}

export interface StudioBomLayer {
  position?: number;
  foam?: string;
  name?: string;
  category?: string;
  option?: string;
  grade?: string;
  mm?: number;
  sheet_length_um?: number;
  sheet_width_um?: number;
  sku?: string;
  firmness?: string;
  density_x100?: number | null;
  unit?: string;
  micro_units?: number;
}

export interface StudioBomPanel {
  surface?: string;
  fabric?: string;
  variant?: string;
  name?: string;
  brand?: string | null;
  color?: string;
  hex?: string;
  roll_width_um?: number;
  sku?: string;
  cut_length_mm?: number;
  cut_width_mm?: number;
  consumption_mm?: number;
}

export interface StudioFinishSpec {
  name: string;
  quilt: "plain" | "diamond" | "tufted" | "channel" | "wave" | string;
  piping: boolean;
  charge_minor?: number;
}

export interface StudioSnapshot {
  schema?: number;
  version: string | number;
  currency: string;
  selected_size: string;
  height_mm?: number;
  design: StudioDesign;
  price_minor: number;
  foam_minor?: number;
  materials_minor?: number;
  layer_prices?: number[];
  bom?: {
    layers?: StudioBomLayer[];
    panels?: StudioBomPanel[];
    finish?: StudioFinishSpec;
  };
  [key: string]: unknown;
}

export interface StudioFoamOption {
  id: string;
  label: string;
  thicknesses: number[];
  density?: number | null;
}

export interface StudioFoam {
  id: string;
  name: string;
  description: string | null;
  category: string;
  texture: string | null;
  options: StudioFoamOption[];
}

export interface StudioFabric {
  id: string;
  fabric_id: string;
  name: string;
  color: string;
  hex: string;
  brand?: string | null;
  texture: string | null;
  currency: string;
}

export interface StudioSizePreset {
  label: string;
  length_mm: number;
  width_mm: number;
}

export interface StudioPolicyRules {
  version: string;
  currency: string;
  length_mm: [number, number];
  width_mm: [number, number];
  height_mm: [number, number];
  max_layers: number;
  sizes: StudioSizePreset[];
  foams: Record<
    string,
    {
      sku: string;
      firmness: string;
      thickness_mm: [number, number];
      billing?: {
        method: "proportional_area" | "whole_grid" | "volume" | "weight" | string;
        rate_minor?: number | null;
        density_x100?: number | null;
        waste_bps: number;
      };
    }
  >;
  fabrics: Record<
    string,
    {
      sku: string;
      billing?: {
        square_metre_rate_minor?: number | null;
        orientation: "lengthwise" | "crosswise" | string;
        seam_mm: number;
        quilt_mm: number;
        repeat_mm: number;
        round_mm: number;
        waste_bps: number;
      };
    }
  >;
  stacks: string[][];
  covers: [string, string, string][];
  finishes: StudioFinishSpec[];
  pricing?: {
    labour: { basis: string; amount: number };
    stitching: { basis: string; amount: number };
    quilting: { basis: string; amount: number };
    packaging: { basis: string; amount: number };
    finishing: { basis: string; amount: number };
    markup_bps: number;
    tax_bps: number;
  };
}

export interface StudioCatalogResponse {
  foams: StudioFoam[];
  fabrics: StudioFabric[];
  sizes: StudioSizePreset[];
  policy: StudioPolicyRules | null;
  purchasing: boolean;
}

export interface AdminStudioResponse {
  saved: {
    enabled: boolean;
    version: number;
    rules: StudioPolicyRules;
  } | null;
  purchasing: boolean;
}

export interface CartItemView {
  id: string;
  product_id: string | null;
  studio_snapshot?: StudioSnapshot;
  name: string;
  slug: string;
  category: string;
  image_url: string | null;
  selected_size: string;
  quantity: number;
  unit_actual_price_minor: number;
  unit_discounted_price_minor: number | null;
  unit_selling_price_minor: number;
  line_actual_minor: number;
  line_discount_minor: number;
  line_selling_minor: number;
  currency: string;
  stock_quantity: number;
  is_active: boolean;
  is_available: boolean;
  stock_issue: string | null;
  created_at: string;
  updated_at: string;
}

export interface CartResponse {
  items: CartItemView[];
  item_count: number;
  unique_items: number;
  subtotal_minor: number;
  discount_minor: number;
  total_minor: number;
  currency: string;
  has_issues: boolean;
  warnings: string[];
}

export interface GuestCartItem {
  product_id: string;
  selected_size: string;
  quantity: number;
  name: string;
  slug: string;
  category: string;
  image_url: string | null;
  unit_actual_price_minor: number;
  unit_discounted_price_minor: number | null;
  unit_selling_price_minor: number;
  currency: string;
  stock_quantity: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  item_type: string;
  product_name_snapshot: string;
  quantity: number;
  unit_price_minor: number;
  discount_minor: number;
  final_amount_minor: number;
  configuration_snapshot: Record<string, unknown>;
  created_at: string;
}

export interface OrderStatusHistory {
  id: string;
  order_id: string;
  previous_status: string | null;
  new_status: string;
  changed_by: string | null;
  note: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  order_id: string;
  payment_method: string;
  amount_minor: number;
  currency: string;
  status: string;
  provider_reference: string | null;
  collected_by: string | null;
  collected_at: string | null;
  note: string | null;
  created_at: string;
}

export interface DeliveryAssignment {
  id: string;
  order_id: string;
  delivery_partner_id: string;
  partner_name: string;
  partner_email: string;
  partner_phone: string | null;
  partner_avatar_url: string | null;
  assigned_by: string | null;
  assigned_at: string;
  assignment_status: string;
  unassigned_at: string | null;
}

export interface DeliveryAttempt {
  id: string;
  order_id: string;
  delivery_partner_id: string;
  attempt_number: number;
  status: string;
  note: string | null;
  created_at: string;
}

export interface PublicDeliveryPartnerInfo {
  id: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  delivery_address_snapshot: Partial<Address> & Record<string, unknown>;
  subtotal_minor: number;
  discount_minor: number;
  total_minor: number;
  currency: string;
  payment_status: string;
  payment_method: string;
  delivery_status: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerOrderSummary {
  id: string;
  order_number: string;
  subtotal_minor: number;
  discount_minor: number;
  total_minor: number;
  currency: string;
  payment_status: string;
  payment_method: string;
  delivery_status: string;
  item_count: number;
  unique_items: number;
  preview_item_name: string | null;
  preview_image_url: string | null;
  preview_size: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerOrderDetail extends Order {
  items: OrderItem[];
  payments: PaymentRecord[];
  total_collected_minor: number;
  outstanding_minor: number;
  assigned_delivery_partner: PublicDeliveryPartnerInfo | null;
  status_history: OrderStatusHistory[];
}

export interface CustomerOrderTracking {
  order_id: string;
  order_number: string;
  delivery_status: string;
  payment_status: string;
  payment_method: string;
  total_minor: number;
  currency: string;
  assigned_delivery_partner: PublicDeliveryPartnerInfo | null;
  status_history: OrderStatusHistory[];
  updated_at: string;
}

export interface OrderDetail extends Order {
  items: OrderItem[];
  payments: PaymentRecord[];
  total_collected_minor: number;
  outstanding_minor: number;
  current_assignment: DeliveryAssignment | null;
  assignment_history: DeliveryAssignment[];
  status_history: OrderStatusHistory[];
  delivery_attempts: DeliveryAttempt[];
}

export interface RecentOrderSummary {
  id: string;
  order_number: string;
  customer_name: string;
  date: string;
  total_amount_minor: number;
  currency: string;
  payment_status: string;
  delivery_status: string;
}

export interface DashboardStats {
  total_orders: number;
  total_products: number;
  total_foam_materials: number;
  total_fabrics: number;
  total_amount_collected: number;
  total_amount_pending: number;
  currency: string;
  accounting_note: string;
  recent_orders: RecentOrderSummary[];
}

export interface FoamImage {
  id: string;
  foam_id: string;
  image_url: string;
  is_primary: boolean;
  display_order: number;
  width: number | null;
  height: number | null;
  size_bytes: number | null;
  created_at: string;
}

export interface FoamDensityRange {
  id?: string;
  foam_id?: string;
  range_name: string;
  min_density: number;
  max_density: number;
  price_per_mm_minor: number;
  display_order?: number;
  created_at?: string;
}

export interface FoamDensityPrice {
  id?: string;
  foam_id?: string;
  density: number;
  price_per_mm_minor: number;
  created_at?: string;
}

export interface FoamThicknessPrice {
  id?: string;
  foam_id?: string;
  thickness_mm: number;
  fixed_price_minor: number;
  created_at?: string;
}

export interface FoamDetail {
  id: string;
  name: string;
  category: string;
  description: string | null;
  base_sheet_length_ft: number;
  base_sheet_width_ft: number;
  pricing_strategy: "density_range" | "per_density" | "fixed_thickness" | string;
  texture_image_url: string | null;
  is_active: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  available_thickness_mm: number[];
  density_ranges: FoamDensityRange[];
  density_prices: FoamDensityPrice[];
  thickness_prices: FoamThicknessPrice[];
  images: FoamImage[];
}

export interface FabricImage {
  id: string;
  fabric_id: string;
  image_url: string;
  is_primary: boolean;
  display_order: number;
  width: number | null;
  height: number | null;
  size_bytes: number | null;
  created_at: string;
}

export interface FabricColor {
  id: string;
  fabric_id: string;
  color_name: string;
  hex_color: string;
  texture_image_url: string | null;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface FabricDetail {
  id: string;
  name: string;
  brand: string | null;
  description: string | null;
  price_per_meter_minor: number;
  roll_width_ft: number;
  currency: string;
  is_active: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  images: FabricImage[];
  colors: FabricColor[];
}

export interface DeliveryPartnerDetail extends UserResponse {
  assigned_orders: Order[];
}
