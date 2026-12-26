import { adminRequest, buildQueryString } from './apiClient.js';

export const productService = {
  list(params = {}, opts) {
    return adminRequest(`/api/v1/admin/products${buildQueryString(params)}`, { method: 'GET' }, opts);
  },
  get(id, opts) {
    return adminRequest(`/api/v1/admin/products/${id}`, { method: 'GET' }, opts);
  },
  create(payload, opts) {
    return adminRequest(
      '/api/v1/admin/products',
      { method: 'POST', body: JSON.stringify(payload) },
      opts
    );
  },
  update(id, payload, opts) {
    return adminRequest(
      `/api/v1/admin/products/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      opts
    );
  },
  toggleFeatured(id, isFeatured, opts) {
    return adminRequest(
      `/api/v1/admin/products/${id}/featured`,
      { method: 'PATCH', body: JSON.stringify({ is_featured: Boolean(isFeatured) }) },
      opts
    );
  },
  remove(id, opts) {
    return adminRequest(`/api/v1/admin/products/${id}`, { method: 'DELETE' }, opts);
  },
  uploadImage(productId, file, query = {}, opts) {
    const formData = new FormData();
    formData.append('image', file);
    return adminRequest(
      `/api/v1/admin/products/${productId}/images${buildQueryString(query)}`,
      { method: 'POST', body: formData },
      opts
    );
  },
  updateImage(productId, imageId, payload, opts) {
    return adminRequest(
      `/api/v1/admin/products/${productId}/images/${imageId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      opts
    );
  },
  deleteImage(productId, imageId, opts) {
    return adminRequest(
      `/api/v1/admin/products/${productId}/images/${imageId}`,
      { method: 'DELETE' },
      opts
    );
  },
};
