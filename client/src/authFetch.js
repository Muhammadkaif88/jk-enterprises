// Every request to the API must carry the signed session token issued at login.
// The server decides who you are and what you may do from this token alone.
export const API_URL =
  import.meta.env.VITE_API_URL ||
  (typeof window !== "undefined" &&
  window.location.hostname !== "localhost" &&
  window.location.hostname !== "127.0.0.1"
    ? "/api"
    : "http://localhost:4000/api");

export function authHeaders(extra = {}) {
  const token = localStorage.getItem("token");
  return { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra };
}

export function authFetch(url, options = {}) {
  return fetch(url, { ...options, headers: authHeaders(options.headers) });
}
