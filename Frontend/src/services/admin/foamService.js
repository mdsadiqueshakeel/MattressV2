import { adminRequest, buildQueryString } from './apiClient.js';

export const foamService = {
  list(params = {}, opts) {
    return adminRequest(`/api/v1/admin/foam${buildQueryString(params)}`, { method: 'GET' }, opts);
  },
  get(id, opts) {
    return adminRequest(`/api/v1/admin/foam/${id}`, { method: 'GET' }, opts);
  },
  create(payload, opts) {
    return adminRequest(
      '/api/v1/admin/foam',
      { method: 'POST', body: JSON.stringify(payload) },
      opts
    );
  },
  update(id, payload, opts) {
    return adminRequest(
      `/api/v1/admin/foam/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      opts
    );
  },
  remove(id, opts) {
    return adminRequest(`/api/v1/admin/foam/${id}`, { method: 'DELETE' }, opts);
  },
  uploadImage(foamId, file, query = {}, opts) {
    const formData = new FormData();
    formData.append('image', file);
    return adminRequest(
      `/api/v1/admin/foam/${foamId}/images${buildQueryString(query)}`,
      { method: 'POST', body: formData },
      opts
    );
  },
  deleteImage(foamId, imageId, opts) {
    return adminRequest(
      `/api/v1/admin/foam/${foamId}/images/${imageId}`,
      { method: 'DELETE' },
      opts
    );
  },
};
