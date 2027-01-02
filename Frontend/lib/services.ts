import { apiRequest } from "./api";
import type {
  Address,
  AddressInput,
  AdminStudioResponse,
  AuthResponse,
  CartResponse,
  CategoryCount,
  CustomerOrderDetail,
  CustomerOrderSummary,
  CustomerOrderTracking,
  DashboardStats,
  DeliveryAttempt,
  DeliveryPartnerDetail,
  FabricDetail,
  FoamDetail,
  GeocodedLocation,
  MessageResponse,
  Order,
  OrderDetail,
  OrderStatusHistory,
  PaginatedResponse,
  ProductDetail,
  StudioCatalogResponse,
  StudioDesign,
  StudioPolicyRules,
  StudioSnapshot,
  UserResponse,
} from "./types";

type Opts = { signal?: AbortSignal; onUnauthorized?: () => void; token?: string | null };

// ---------- Auth & Profile ----------
export const authApi = {
  signup: (body: { full_name: string; email: string; phone: string; password: string }) =>
    apiRequest<AuthResponse>("/api/v1/auth/signup", { method: "POST", body, auth: false }),
  login: (body: { email: string; password: string }) =>
    apiRequest<AuthResponse>("/api/v1/auth/login", { method: "POST", body, auth: false }),
  forgotPassword: (email: string) =>
    apiRequest<MessageResponse>("/api/v1/auth/forgot-password", { method: "POST", body: { email }, auth: false }),
  resetPassword: (token: string, new_password: string) =>
    apiRequest<MessageResponse>("/api/v1/auth/reset-password", {
      method: "POST",
      body: { token, new_password },
      auth: false,
    }),
  completeOAuthProfile: (onboardingToken: string, body: { phone: string; full_name?: string }) =>
    apiRequest<AuthResponse>("/api/v1/auth/oauth/complete-profile", {
      method: "POST",
      body,
      token: onboardingToken,
      auth: false,
    }),
  me: (opts?: Opts) => apiRequest<UserResponse>("/api/v1/auth/me", opts),
  updateProfile: (body: { full_name?: string; phone?: string; avatar_url?: string }, opts?: Opts) =>
    apiRequest<UserResponse>("/api/v1/auth/profile", { method: "PATCH", body, ...opts }),
  verifyPassword: (current_password: string, opts?: Opts) =>
    apiRequest<MessageResponse>("/api/v1/auth/verify-password", {
      method: "POST",
      body: { current_password },
      ...opts,
    }),
  changePassword: (body: { current_password?: string; new_password: string }, opts?: Opts) =>
    apiRequest<MessageResponse>("/api/v1/auth/change-password", { method: "POST", body, ...opts }),
};

// ---------- Addresses & Geocoding ----------
export const addressesApi = {
  list: (opts?: Opts) => apiRequest<Address[]>("/api/v1/addresses", opts),
  get: (id: string, opts?: Opts) => apiRequest<Address>(`/api/v1/addresses/${encodeURIComponent(id)}`, opts),
  create: (body: AddressInput, opts?: Opts) =>
    apiRequest<Address>("/api/v1/addresses", { method: "POST", body, ...opts }),
  update: (id: string, body: Partial<AddressInput>, opts?: Opts) =>
    apiRequest<Address>(`/api/v1/addresses/${encodeURIComponent(id)}`, { method: "PATCH", body, ...opts }),
  remove: (id: string, opts?: Opts) =>
    apiRequest<MessageResponse>(`/api/v1/addresses/${encodeURIComponent(id)}`, { method: "DELETE", ...opts }),
  setDefault: (id: string, opts?: Opts) =>
    apiRequest<Address>(`/api/v1/addresses/${encodeURIComponent(id)}/default`, { method: "PATCH", ...opts }),
  reverseGeocode: (lat: number, lng: number, opts?: Opts) =>
    apiRequest<GeocodedLocation>("/api/v1/addresses/reverse-geocode", { query: { lat, lng }, ...opts }),
  search: (q: string, lat?: number | null, lng?: number | null, opts?: Opts) =>
    apiRequest<GeocodedLocation[]>("/api/v1/addresses/search", {
      query: { q, lat: lat ?? undefined, lng: lng ?? undefined },
      ...opts,
    }),
};

// ---------- Public Products ----------
export const productsApi = {
  list: (
    query?: {
      page?: number;
      per_page?: number;
      search?: string;
      category?: string;
      sort?: "newest" | "price_asc" | "price_desc" | "name_asc" | string;
      in_stock?: boolean;
      featured?: boolean;
    },
    opts?: Opts,
  ) => apiRequest<PaginatedResponse<ProductDetail>>("/api/v1/products", { query, auth: false, ...opts }),
  categories: (opts?: Opts) =>
    apiRequest<CategoryCount[]>("/api/v1/products/categories", { auth: false, ...opts }),
  get: (idOrSlug: string, opts?: Opts) =>
    apiRequest<ProductDetail>(`/api/v1/products/${encodeURIComponent(idOrSlug)}`, { auth: false, ...opts }),
};

// ---------- Customizer / 3D Studio ----------
export const studioApi = {
  materials: (opts?: Opts) =>
    apiRequest<StudioCatalogResponse>("/api/v1/customizer/materials", { auth: false, ...opts }),
  quote: (design: StudioDesign, opts?: Opts) =>
    apiRequest<StudioSnapshot>("/api/v1/customizer/quote", {
      method: "POST",
      body: design,
      auth: false,
      ...opts,
    }),
};

// ---------- Cart ----------
export const cartApi = {
  get: (opts?: Opts) => apiRequest<CartResponse>("/api/v1/cart", opts),
  addItem: (body: { product_id: string; selected_size?: string; quantity?: number }, opts?: Opts) =>
    apiRequest<CartResponse>("/api/v1/cart/items", { method: "POST", body, ...opts }),
  addStudio: (snapshot: StudioSnapshot, opts?: Opts) =>
    apiRequest<CartResponse>("/api/v1/cart/studio", { method: "POST", body: snapshot, ...opts }),
  updateItem: (itemId: string, quantity: number, opts?: Opts) =>
    apiRequest<CartResponse>(`/api/v1/cart/items/${encodeURIComponent(itemId)}`, {
      method: "PATCH",
      body: { quantity },
      ...opts,
    }),
  removeItem: (itemId: string, opts?: Opts) =>
    apiRequest<CartResponse>(`/api/v1/cart/items/${encodeURIComponent(itemId)}`, { method: "DELETE", ...opts }),
  clear: (opts?: Opts) => apiRequest<CartResponse>("/api/v1/cart", { method: "DELETE", ...opts }),
  merge: (items: Array<{ product_id: string; selected_size?: string; quantity: number }>, opts?: Opts) =>
    apiRequest<CartResponse>("/api/v1/cart/merge", { method: "POST", body: { items }, ...opts }),
};

// ---------- Customer Orders ----------
export const ordersApi = {
  list: (query?: { page?: number; per_page?: number }, opts?: Opts) =>
    apiRequest<PaginatedResponse<CustomerOrderSummary>>("/api/v1/orders", { query, ...opts }),
  place: (body: { address_id: string; payment_method: "cash" | "online"; note?: string }, opts?: Opts) =>
    apiRequest<CustomerOrderDetail>("/api/v1/orders", { method: "POST", body, ...opts }),
  get: (id: string, opts?: Opts) =>
    apiRequest<CustomerOrderDetail>(`/api/v1/orders/${encodeURIComponent(id)}`, opts),
  cancel: (id: string, note?: string, opts?: Opts) =>
    apiRequest<CustomerOrderDetail>(`/api/v1/orders/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
      body: { note: note || undefined },
      ...opts,
    }),
  tracking: (id: string, opts?: Opts) =>
    apiRequest<CustomerOrderTracking>(`/api/v1/orders/${encodeURIComponent(id)}/tracking`, opts),
};

// ---------- Delivery Partner Portal (all 6 endpoints) ----------
export const deliveryApi = {
  me: (opts?: Opts) => apiRequest<{ status: string; role: string; email: string }>("/api/v1/delivery/me", opts),
  listOrders: (opts?: Opts) => apiRequest<Order[]>("/api/v1/delivery/orders", opts),
  getOrder: (id: string, opts?: Opts) =>
    apiRequest<OrderDetail>(`/api/v1/delivery/orders/${encodeURIComponent(id)}`, opts),
  updateStatus: (id: string, body: { status: string; note?: string }, opts?: Opts) =>
    apiRequest<OrderDetail>(`/api/v1/delivery/orders/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body,
      ...opts,
    }),
  recordAttempt: (id: string, body: { status: string; note?: string }, opts?: Opts) =>
    apiRequest<DeliveryAttempt>(`/api/v1/delivery/orders/${encodeURIComponent(id)}/delivery-attempt`, {
      method: "POST",
      body,
      ...opts,
    }),
  collectCash: (id: string, body: { amount_minor: number; note?: string }, opts?: Opts) =>
    apiRequest<OrderDetail>(`/api/v1/delivery/orders/${encodeURIComponent(id)}/collect-cash`, {
      method: "POST",
      body,
      ...opts,
    }),
};

// ---------- Admin API (all 44 endpoints) ----------
export const adminApi = {
  me: (opts?: Opts) => apiRequest<{ status: string; role: string; email: string }>("/api/v1/admin/me", opts),
  dashboard: (opts?: Opts) => apiRequest<DashboardStats>("/api/v1/admin/dashboard", opts),

  // Studio policy
  getStudio: (opts?: Opts) => apiRequest<AdminStudioResponse>("/api/v1/admin/studio", opts),
  saveStudio: (body: { version?: number | null; enabled: boolean; rules: StudioPolicyRules }, opts?: Opts) =>
    apiRequest<{ version: number }>("/api/v1/admin/studio", { method: "POST", body, ...opts }),

  // Products
  listProducts: (
    query?: {
      page?: number;
      per_page?: number;
      search?: string;
      category?: string;
      is_active?: boolean;
      is_featured?: boolean;
      include_deleted?: boolean;
    },
    opts?: Opts,
  ) => apiRequest<PaginatedResponse<ProductDetail>>("/api/v1/admin/products", { query, ...opts }),
  getProduct: (id: string, opts?: Opts) =>
    apiRequest<ProductDetail>(`/api/v1/admin/products/${encodeURIComponent(id)}`, opts),
  createProduct: (body: Record<string, unknown>, opts?: Opts) =>
    apiRequest<ProductDetail>("/api/v1/admin/products", { method: "POST", body, ...opts }),
  updateProduct: (id: string, body: Record<string, unknown>, opts?: Opts) =>
    apiRequest<ProductDetail>(`/api/v1/admin/products/${encodeURIComponent(id)}`, { method: "PATCH", body, ...opts }),
  deleteProduct: (id: string, opts?: Opts) =>
    apiRequest<MessageResponse>(`/api/v1/admin/products/${encodeURIComponent(id)}`, { method: "DELETE", ...opts }),
  toggleFeatured: (id: string, is_featured: boolean, opts?: Opts) =>
    apiRequest<ProductDetail>(`/api/v1/admin/products/${encodeURIComponent(id)}/featured`, {
      method: "PATCH",
      body: { is_featured },
      ...opts,
    }),
  uploadProductImage: (
    id: string,
    file: File,
    query?: { is_primary?: boolean; display_order?: number; replace_image_id?: string },
    opts?: Opts,
  ) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiRequest(`/api/v1/admin/products/${encodeURIComponent(id)}/images`, {
      method: "POST",
      formData: fd,
      query,
      ...opts,
    });
  },
  updateProductImage: (
    id: string,
    imageId: string,
    body: { is_primary?: boolean; display_order?: number },
    opts?: Opts,
  ) =>
    apiRequest(`/api/v1/admin/products/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`, {
      method: "PATCH",
      body,
      ...opts,
    }),
  deleteProductImage: (id: string, imageId: string, opts?: Opts) =>
    apiRequest<MessageResponse>(
      `/api/v1/admin/products/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`,
      { method: "DELETE", ...opts },
    ),

  // Foam
  listFoam: (
    query?: {
      page?: number;
      per_page?: number;
      search?: string;
      category?: string;
      pricing_strategy?: string;
      is_active?: boolean;
      include_deleted?: boolean;
    },
    opts?: Opts,
  ) => apiRequest<PaginatedResponse<FoamDetail>>("/api/v1/admin/foam", { query, ...opts }),
  getFoam: (id: string, opts?: Opts) => apiRequest<FoamDetail>(`/api/v1/admin/foam/${encodeURIComponent(id)}`, opts),
  createFoam: (body: Record<string, unknown>, opts?: Opts) =>
    apiRequest<FoamDetail>("/api/v1/admin/foam", { method: "POST", body, ...opts }),
  updateFoam: (id: string, body: Record<string, unknown>, opts?: Opts) =>
    apiRequest<FoamDetail>(`/api/v1/admin/foam/${encodeURIComponent(id)}`, { method: "PATCH", body, ...opts }),
  deleteFoam: (id: string, opts?: Opts) =>
    apiRequest<MessageResponse>(`/api/v1/admin/foam/${encodeURIComponent(id)}`, { method: "DELETE", ...opts }),
  uploadFoamImage: (
    id: string,
    file: File,
    query?: { is_primary?: boolean; display_order?: number; replace_image_id?: string },
    opts?: Opts,
  ) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiRequest(`/api/v1/admin/foam/${encodeURIComponent(id)}/images`, {
      method: "POST",
      formData: fd,
      query,
      ...opts,
    });
  },
  deleteFoamImage: (id: string, imageId: string, opts?: Opts) =>
    apiRequest<MessageResponse>(`/api/v1/admin/foam/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`, {
      method: "DELETE",
      ...opts,
    }),

  // Fabrics
  listFabrics: (
    query?: { page?: number; per_page?: number; search?: string; is_active?: boolean; include_deleted?: boolean },
    opts?: Opts,
  ) => apiRequest<PaginatedResponse<FabricDetail>>("/api/v1/admin/fabrics", { query, ...opts }),
  getFabric: (id: string, opts?: Opts) =>
    apiRequest<FabricDetail>(`/api/v1/admin/fabrics/${encodeURIComponent(id)}`, opts),
  createFabric: (body: Record<string, unknown>, opts?: Opts) =>
    apiRequest<FabricDetail>("/api/v1/admin/fabrics", { method: "POST", body, ...opts }),
  updateFabric: (id: string, body: Record<string, unknown>, opts?: Opts) =>
    apiRequest<FabricDetail>(`/api/v1/admin/fabrics/${encodeURIComponent(id)}`, { method: "PATCH", body, ...opts }),
  deleteFabric: (id: string, opts?: Opts) =>
    apiRequest<MessageResponse>(`/api/v1/admin/fabrics/${encodeURIComponent(id)}`, { method: "DELETE", ...opts }),
  uploadFabricImage: (
    id: string,
    file: File,
    query?: { is_primary?: boolean; display_order?: number; replace_image_id?: string },
    opts?: Opts,
  ) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiRequest(`/api/v1/admin/fabrics/${encodeURIComponent(id)}/images`, {
      method: "POST",
      formData: fd,
      query,
      ...opts,
    });
  },
  deleteFabricImage: (id: string, imageId: string, opts?: Opts) =>
    apiRequest<MessageResponse>(
      `/api/v1/admin/fabrics/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`,
      { method: "DELETE", ...opts },
    ),
  createFabricColor: (
    id: string,
    body: { color_name: string; hex_color: string; display_order?: number },
    opts?: Opts,
  ) =>
    apiRequest(`/api/v1/admin/fabrics/${encodeURIComponent(id)}/colors`, { method: "POST", body, ...opts }),
  updateFabricColor: (
    id: string,
    colorId: string,
    body: { color_name?: string; hex_color?: string; display_order?: number },
    opts?: Opts,
  ) =>
    apiRequest(`/api/v1/admin/fabrics/${encodeURIComponent(id)}/colors/${encodeURIComponent(colorId)}`, {
      method: "PATCH",
      body,
      ...opts,
    }),
  deleteFabricColor: (id: string, colorId: string, opts?: Opts) =>
    apiRequest<MessageResponse>(
      `/api/v1/admin/fabrics/${encodeURIComponent(id)}/colors/${encodeURIComponent(colorId)}`,
      { method: "DELETE", ...opts },
    ),
  uploadFabricColorTexture: (id: string, colorId: string, file: File, opts?: Opts) => {
    const fd = new FormData();
    fd.append("texture", file);
    return apiRequest(
      `/api/v1/admin/fabrics/${encodeURIComponent(id)}/colors/${encodeURIComponent(colorId)}/texture`,
      { method: "POST", formData: fd, ...opts },
    );
  },

  // Delivery partners
  listPartners: (query?: { page?: number; per_page?: number; search?: string; is_active?: boolean }, opts?: Opts) =>
    apiRequest<PaginatedResponse<UserResponse>>("/api/v1/admin/delivery-partners", { query, ...opts }),
  getPartner: (id: string, opts?: Opts) =>
    apiRequest<DeliveryPartnerDetail>(`/api/v1/admin/delivery-partners/${encodeURIComponent(id)}`, opts),
  createPartner: (body: { full_name: string; email: string; phone: string; password: string }, opts?: Opts) =>
    apiRequest<UserResponse>("/api/v1/admin/delivery-partners", { method: "POST", body, ...opts }),
  updatePartner: (id: string, body: { full_name?: string; email?: string; phone?: string }, opts?: Opts) =>
    apiRequest<UserResponse>(`/api/v1/admin/delivery-partners/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body,
      ...opts,
    }),
  updatePartnerStatus: (id: string, is_active: boolean, opts?: Opts) =>
    apiRequest<UserResponse>(`/api/v1/admin/delivery-partners/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: { is_active },
      ...opts,
    }),
  resetPartnerPassword: (id: string, new_password: string, opts?: Opts) =>
    apiRequest<MessageResponse>(`/api/v1/admin/delivery-partners/${encodeURIComponent(id)}/reset-password`, {
      method: "POST",
      body: { new_password },
      ...opts,
    }),
  uploadPartnerAvatar: (id: string, file: File, opts?: Opts) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiRequest<UserResponse>(`/api/v1/admin/delivery-partners/${encodeURIComponent(id)}/avatar`, {
      method: "POST",
      formData: fd,
      ...opts,
    });
  },

  // Orders
  listOrders: (
    query?: {
      page?: number;
      per_page?: number;
      search?: string;
      payment_status?: string;
      delivery_status?: string;
      payment_method?: string;
      from_date?: string;
      to_date?: string;
    },
    opts?: Opts,
  ) => apiRequest<PaginatedResponse<Order>>("/api/v1/admin/orders", { query, ...opts }),
  getOrder: (id: string, opts?: Opts) =>
    apiRequest<OrderDetail>(`/api/v1/admin/orders/${encodeURIComponent(id)}`, opts),
  getOrderHistory: (id: string, opts?: Opts) =>
    apiRequest<OrderStatusHistory[]>(`/api/v1/admin/orders/${encodeURIComponent(id)}/history`, opts),
  updateOrderStatus: (id: string, body: { status: string; note?: string }, opts?: Opts) =>
    apiRequest<OrderDetail>(`/api/v1/admin/orders/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body,
      ...opts,
    }),
  assignDelivery: (id: string, body: { delivery_partner_id: string; note?: string }, opts?: Opts) =>
    apiRequest<OrderDetail>(`/api/v1/admin/orders/${encodeURIComponent(id)}/assign-delivery`, {
      method: "POST",
      body,
      ...opts,
    }),
  collectCash: (id: string, body: { amount_minor: number; note?: string }, opts?: Opts) =>
    apiRequest<OrderDetail>(`/api/v1/admin/orders/${encodeURIComponent(id)}/collect-cash`, {
      method: "POST",
      body,
      ...opts,
    }),
};
