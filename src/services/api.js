import axios from "axios";

/**
 * Centralized Axios API client for the
 * Django REST Framework + PostgreSQL + Celery + Redis backend.
 */

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api";

export const ACCESS_TOKEN_KEY = "reelbridge_access_token";
export const REFRESH_TOKEN_KEY = "reelbridge_refresh_token";

export function getStoredTokens() {
  return {
    access: localStorage.getItem(ACCESS_TOKEN_KEY),
    refresh: localStorage.getItem(REFRESH_TOKEN_KEY),
  };
}

export function saveAuthTokens({ access, refresh }) {
  if (access) localStorage.setItem(ACCESS_TOKEN_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
}

export function clearAuthTokens() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

let authExpiredHandler = null;
export function setAuthExpiredHandler(handler) {
  authExpiredHandler = handler;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach JWT bearer token to outgoing requests
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let refreshPromise = null;

// Automatically refresh an expired JWT once; otherwise normalize error message
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const isAuthRoute = originalRequest?.url?.includes("/auth/token/");

    if (
      error?.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthRoute
    ) {
      const { refresh } = getStoredTokens();
      if (refresh) {
        originalRequest._retry = true;
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${API_BASE_URL}/auth/token/refresh/`, { refresh })
              .then((res) => {
                saveAuthTokens({ access: res.data.access });
                return res.data.access;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }
          const newAccess = await refreshPromise;
          originalRequest.headers.Authorization = `Bearer ${newAccess}`;
          return apiClient(originalRequest);
        } catch {
          clearAuthTokens();
          if (authExpiredHandler) authExpiredHandler();
        }
      } else {
        clearAuthTokens();
        if (authExpiredHandler) authExpiredHandler();
      }
    }

    const message =
      error?.response?.data?.detail ||
      error?.response?.data?.message ||
      (typeof error?.response?.data === "object" && error?.response?.data
        ? Object.values(error.response.data).flat()[0]
        : null) ||
      error?.message ||
      "An unexpected API error occurred.";
    return Promise.reject(new Error(String(message)));
  }
);

/**
 * Authentication endpoints (djangorestframework-simplejwt).
 * DRF routes: /api/auth/token/, /api/auth/token/refresh/, /api/auth/me/
 */
export const authApi = {
  login: (username, password) =>
    apiClient.post("/auth/token/", { username, password }),

  refresh: (refresh) =>
    apiClient.post("/auth/token/refresh/", { refresh }),

  me: () => apiClient.get("/auth/me/"),
};

/**
 * Dashboard aggregate counts.
 * DRF route: /api/dashboard/
 */
export const dashboardApi = {
  getSummary: () => apiClient.get("/dashboard/"),
};

/**
 * Official OAuth account connection endpoints.
 * DRF routes: /api/accounts/*
 */
export const accountsApi = {
  getStatus: () => apiClient.get("/accounts/status/"),

  getAuthorizationUrl: (platform) =>
    apiClient.get(`/accounts/${platform}/oauth-url/`),

  disconnect: (platform) =>
    apiClient.post(`/accounts/${platform}/disconnect/`),
};

/**
 * Instagram Graph API media retrieval endpoints.
 * Eligible professional accounts only; never scrapes arbitrary profiles.
 * DRF routes: /api/instagram/*
 */
export const mediaApi = {
  listInstagramMedia: (params = {}) =>
    apiClient.get("/instagram/media/", { params }),

  syncInstagramMedia: (accountId) =>
    apiClient.post("/instagram/media/sync/", accountId ? { account: accountId } : {}),
};

/**
 * Feature A: Automatic Instagram-to-YouTube Sync (Celery Beat + Workers).
 * DRF routes: /api/automation/auto-sync/*
 */
export const autoSyncApi = {
  getConfig: () => apiClient.get("/automation/auto-sync/"),

  createConfig: (payload) =>
    apiClient.post("/automation/auto-sync/", payload),

  updateConfig: (configId, payload) =>
    apiClient.patch(`/automation/auto-sync/${configId}/`, payload),

  setEnabled: (configId, enabled) =>
    apiClient.post(`/automation/auto-sync/${configId}/toggle/`, { enabled }),

  triggerNow: () => apiClient.post("/automation/auto-sync/run/"),
};

/**
 * Feature B: Bulk Migration with Daily Upload Limit (Celery scheduled tasks).
 * DRF routes: /api/automation/bulk-migrations/*
 */
export const bulkMigrationApi = {
  getActive: () => apiClient.get("/automation/bulk-migrations/active/"),

  previewSchedule: (payload) =>
    apiClient.post("/automation/bulk-migrations/preview/", payload),

  createJob: (payload) =>
    apiClient.post("/automation/bulk-migrations/", payload),

  pauseJob: (jobId) =>
    apiClient.post(`/automation/bulk-migrations/${jobId}/pause/`),

  resumeJob: (jobId) =>
    apiClient.post(`/automation/bulk-migrations/${jobId}/resume/`),

  cancelJob: (jobId) =>
    apiClient.post(`/automation/bulk-migrations/${jobId}/cancel/`),
};

/**
 * Migration queue & history endpoints.
 * DRF routes: /api/migrations/*
 */
export const historyApi = {
  list: (params = {}) => apiClient.get("/migrations/history/", { params }),

  retry: (itemId) => apiClient.post(`/migrations/${itemId}/retry/`),

  remove: (itemId) => apiClient.delete(`/migrations/${itemId}/`),

  uploadVideo: (itemId, file) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiClient.post(`/migrations/${itemId}/upload-video/`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 120000,
    });
  },
};

/**
 * User upload & automation preferences.
 * DRF route: /api/settings/
 */
export const settingsApi = {
  get: () => apiClient.get("/settings/"),

  update: (payload) => apiClient.patch("/settings/", payload),
};
