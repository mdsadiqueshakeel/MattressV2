import { adminRequest, buildQueryString } from './apiClient.js';

export const deliveryPartnerService = {
  list(params = {}, opts) {
    return adminRequest(
      `/api/v1/admin/delivery-partners${buildQueryString(params)}`,
      { method: 'GET' },
      opts
    );
  },
  get(id, opts) {
    return adminRequest(`/api/v1/admin/delivery-partners/${id}`, { method: 'GET' }, opts);
  },
  create(payload, opts) {
    return adminRequest(
      '/api/v1/admin/delivery-partners',
      { method: 'POST', body: JSON.stringify(payload) },
      opts
    );
  },
  update(id, payload, opts) {
    return adminRequest(
      `/api/v1/admin/delivery-partners/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      opts
    );
  },
  updateStatus(id, is_active, opts) {
    return adminRequest(
      `/api/v1/admin/delivery-partners/${id}/status`,
      { method: 'PATCH', body: JSON.stringify({ is_active }) },
      opts
    );
  },
  resetPassword(id, new_password, opts) {
    return adminRequest(
      `/api/v1/admin/delivery-partners/${id}/reset-password`,
      { method: 'POST', body: JSON.stringify({ new_password }) },
      opts
    );
  },
  uploadAvatar(id, file, opts) {
    const formData = new FormData();
    formData.append('image', file);
    return adminRequest(
      `/api/v1/admin/delivery-partners/${id}/avatar`,
      { method: 'POST', body: formData },
      opts
    );
  },
};
