import { getInitData, getWebSessionToken } from "./telegram";

function buildAuthHeaders(isFormData = false): Headers {
  const headers = new Headers();
  if (!isFormData) {
    headers.set("Content-Type", "application/json");
  }
  const initData = getInitData();
  if (initData) {
    headers.set("X-Telegram-Init-Data", initData);
  }
  const webToken = getWebSessionToken();
  if (webToken) {
    headers.set("Authorization", `WebToken ${webToken}`);
  }
  return headers;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = buildAuthHeaders(options.body instanceof FormData);
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({ ok: false, error: "خطای سرور" }));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: "GET" }),
  post: <T>(path: string, body: unknown = {}) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  upload: <T>(path: string, formData: FormData) =>
    request<T>(path, { method: "POST", body: formData }),
  uploadBlob: async (path: string, formData: FormData): Promise<Blob> => {
    const res = await fetch(path, { method: "POST", headers: buildAuthHeaders(true), body: formData });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    return res.blob();
  },
  downloadBlob: async (path: string): Promise<Blob> => {
    const res = await fetch(path, { method: "GET", headers: buildAuthHeaders(true) });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    return res.blob();
  },
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};
