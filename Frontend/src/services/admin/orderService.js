import { adminRequest, buildQueryString } from './apiClient.js';

export const orderService = {
  list(params = {}, opts) {
    return adminRequest(`/api/v1/admin/orders${buildQueryString(params)}`, { method: 'GET' }, opts);
  },
  get(id, opts) {
    return adminRequest(`/api/v1/admin/orders/${id}`, { method: 'GET' }, opts);
  },
  getHistory(id, opts) {
    return adminRequest(`/api/v1/admin/orders/${id}/history`, { method: 'GET' }, opts);
  },
  updateStatus(id, payload, opts) {
    return adminRequest(
      `/api/v1/admin/orders/${id}/status`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      opts
    );
  },
  assignDelivery(id, payload, opts) {
    return adminRequest(
      `/api/v1/admin/orders/${id}/assign-delivery`,
      { method: 'POST', body: JSON.stringify(payload) },
      opts
    );
  },
  collectCash(id, payload, opts) {
    return adminRequest(
      `/api/v1/admin/orders/${id}/collect-cash`,
      { method: 'POST', body: JSON.stringify(payload) },
      opts
    );
  },
};
