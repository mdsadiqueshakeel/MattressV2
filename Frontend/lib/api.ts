import { readStoredToken } from "./auth";

function normalizeApiOrigin(raw: string | undefined): string {
  const cleaned = (raw || "").trim().replace(/\/+$/, "");
  if (!cleaned) {
    if (typeof window !== "undefined") {
      const { hostname, protocol } = window.location;
      if (hostname === "localhost" || hostname === "127.0.0.1") {
        return `${protocol}//${hostname}:8080`;
      }
    }
    return "http://localhost:8080";
  }
  // Guard against misconfigured values like http://localhost:8080/api or /api/v1.
  return cleaned.replace(/\/api(\/v\d+)?$/i, "");
}

export const API_BASE_URL = normalizeApiOrigin(process.env.NEXT_PUBLIC_API_BASE_URL);

export function buildApiUrl(path: string, query?: Record<string, string | number | boolean | null | undefined>): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === "") continue;
    params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = "API_ERROR") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  formData?: FormData;
  token?: string | null;
  auth?: boolean;
  signal?: AbortSignal;
  onUnauthorized?: () => void;
}

export async function apiRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers = new Headers();
  headers.set("Accept", "application/json");

  const token = opts.token !== undefined ? opts.token : opts.auth !== false ? readStoredToken() : null;
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let body: BodyInit | undefined;
  if (opts.formData) {
    body = opts.formData;
  } else if (opts.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(opts.body);
  }

  let response: Response;
  try {
    response = await fetch(buildApiUrl(path, opts.query), {
      method: opts.method || (body ? "POST" : "GET"),
      headers,
      body,
      signal: opts.signal,
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(
      "Unable to reach the store API. Check that the backend server is running and CORS allows this origin.",
      0,
      "NETWORK_ERROR",
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  let payload: unknown = null;
  try {
    payload = isJson ? await response.json() : await response.text();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const obj = payload && typeof payload === "object" ? (payload as { error?: string; message?: string; code?: string }) : null;
    const message =
      obj?.error ||
      obj?.message ||
      (typeof payload === "string" && payload.trim().length > 0 && payload.length < 200
        ? payload.trim()
        : `Request failed (${response.status})`);
    const code = obj?.code || `HTTP_${response.status}`;
    if (response.status === 401 && opts.onUnauthorized) {
      opts.onUnauthorized();
    }
    throw new ApiError(message, response.status, code);
  }

  return payload as T;
}
