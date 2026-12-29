import { adminRequest } from './apiClient.js';

export const dashboardService = {
  getStats(opts) {
    return adminRequest('/api/v1/admin/dashboard', { method: 'GET' }, opts);
  },
};
