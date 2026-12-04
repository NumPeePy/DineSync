const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';

export const API_BASE_URL = RAW_API_BASE.trim().replace(/\/+$/, '');

export function apiUrl(pathname: string): string {
  if (/^https?:\/\//i.test(pathname)) return pathname;
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export function apiFetch(pathname: string, init?: RequestInit): Promise<Response> {
  return fetch(apiUrl(pathname), init);
}

export function getSocketEndpoint(): string | undefined {
  return API_BASE_URL || undefined;
}
