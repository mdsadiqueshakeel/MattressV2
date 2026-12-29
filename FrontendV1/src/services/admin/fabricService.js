import { adminRequest, buildQueryString } from './apiClient.js';

export const fabricService = {
  list(params = {}, opts) {
    return adminRequest(`/api/v1/admin/fabrics${buildQueryString(params)}`, { method: 'GET' }, opts);
  },
  get(id, opts) {
    return adminRequest(`/api/v1/admin/fabrics/${id}`, { method: 'GET' }, opts);
  },
  create(payload, opts) {
    return adminRequest(
      '/api/v1/admin/fabrics',
      { method: 'POST', body: JSON.stringify(payload) },
      opts
    );
  },
  update(id, payload, opts) {
    return adminRequest(
      `/api/v1/admin/fabrics/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      opts
    );
  },
  remove(id, opts) {
    return adminRequest(`/api/v1/admin/fabrics/${id}`, { method: 'DELETE' }, opts);
  },
  uploadImage(fabricId, file, query = {}, opts) {
    const formData = new FormData();
    formData.append('image', file);
    return adminRequest(
      `/api/v1/admin/fabrics/${fabricId}/images${buildQueryString(query)}`,
      { method: 'POST', body: formData },
      opts
    );
  },
  deleteImage(fabricId, imageId, opts) {
    return adminRequest(
      `/api/v1/admin/fabrics/${fabricId}/images/${imageId}`,
      { method: 'DELETE' },
      opts
    );
  },
  createColor(fabricId, payload, opts) {
    return adminRequest(
      `/api/v1/admin/fabrics/${fabricId}/colors`,
      { method: 'POST', body: JSON.stringify(payload) },
      opts
    );
  },
  updateColor(fabricId, colorId, payload, opts) {
    return adminRequest(
      `/api/v1/admin/fabrics/${fabricId}/colors/${colorId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      opts
    );
  },
  deleteColor(fabricId, colorId, opts) {
    return adminRequest(
      `/api/v1/admin/fabrics/${fabricId}/colors/${colorId}`,
      { method: 'DELETE' },
      opts
    );
  },
  uploadColorTexture(fabricId, colorId, file, opts) {
    const formData = new FormData();
    formData.append('texture', file);
    return adminRequest(
      `/api/v1/admin/fabrics/${fabricId}/colors/${colorId}/texture`,
      { method: 'POST', body: formData },
      opts
    );
  },
};
