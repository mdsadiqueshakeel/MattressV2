import { authFetch } from '../../lib/auth.js';

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code || 'REQUEST_FAILED';
  }
}

export function buildQueryString(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    qs.set(key, String(value));
  });
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

/**
 * Centralized authenticated API request helper using the existing AuthContext JWT.
 * Handles JSON decoding, unified `{ error, code }` backend errors, and 401 expiry callback.
 */
export async function adminRequest(path, options = {}, { token, onUnauthorized, signal } = {}) {
  const headers = { ...(options.headers || {}) };
  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  let response;
  try {
    response = await authFetch(
      path,
      {
        ...options,
        headers,
        signal,
      },
      token
    );
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(
      'Unable to reach the backend server. Please verify the backend is running.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (response.status === 401 && typeof onUnauthorized === 'function') {
    onUnauthorized();
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : null;

  if (!response.ok) {
    const message =
      data?.error ||
      (response.status === 413
        ? 'Uploaded file exceeds the maximum allowed size.'
        : response.status === 403
        ? 'You do not have permission to perform this action.'
        : `Request failed with status ${response.status}`);
    throw new ApiError(message, response.status, data?.code);
  }

  return data;
}
