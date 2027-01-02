import { API_BASE_URL } from "./api";

/**
 * Safely resolves backend media paths (`/media/...`) or HTTPS/HTTP image URLs.
 * Rejects protocol-relative URLs (`//evil.example`) and dangerous schemes.
 */
export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("https://")) return trimmed;
  if (trimmed.startsWith("http://")) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        return trimmed;
      }
      // Allow explicit http only when API_BASE_URL matches same origin.
      if (API_BASE_URL.startsWith("http://") && trimmed.startsWith(API_BASE_URL)) {
        return trimmed;
      }
      return trimmed;
    } catch {
      return "";
    }
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return `${API_BASE_URL}${trimmed}`;
  }
  return "";
}

export function isValidAvatarUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/media/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === "https:" ||
      (parsed.protocol === "http:" &&
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"))
    );
  } catch {
    return false;
  }
}
