import axios from "axios";

/**
 * Centralized Axios API client prepared for the
 * Django REST Framework + PostgreSQL + Celery + Redis backend.
 *
 * When VITE_API_BASE_URL is not configured, ReelBridge runs in Demo Mode
 * and service methods return resolved placeholder payloads instead of
 * performing real Instagram/YouTube API calls or unauthorized scraping.
 */

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
export const IS_DEMO_MODE = !import.meta.env.VITE_API_BASE_URL;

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

// Attach JWT bearer token when backend authentication is enabled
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
      !IS_DEMO_MODE &&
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

const demoResponse = (data, delayMs = 200) =>
  new Promise((resolve) => {
    setTimeout(() => resolve({ data, demo: true }), delayMs);
  });

/**
 * Authentication endpoints (djangorestframework-simplejwt).
 * DRF routes: /api/auth/token/, /api/auth/token/refresh/, /api/auth/me/
 */
export const authApi = {
  login: (username, password) =>
    IS_DEMO_MODE
      ? demoResponse({ access: null, refresh: null, demo: true })
      : apiClient.post("/auth/token/", { username, password }),

  refresh: (refresh) =>
    IS_DEMO_MODE
      ? demoResponse({ access: null, demo: true })
      : apiClient.post("/auth/token/refresh/", { refresh }),

  me: () =>
    IS_DEMO_MODE
      ? demoResponse({ username: "demo", email: "admin@reelbridge.app" }, 100)
      : apiClient.get("/auth/me/"),
};

/**
 * Dashboard aggregate counts.
 * DRF route: /api/dashboard/
 */
export const dashboardApi = {
  getSummary: () =>
    IS_DEMO_MODE
      ? demoResponse({ mode: "demo" }, 100)
      : apiClient.get("/dashboard/"),
};

/**
 * Official OAuth account connection endpoints.
 * DRF routes: /api/accounts/*
 */
export const accountsApi = {
  getStatus: () =>
    IS_DEMO_MODE
      ? demoResponse({ mode: "demo" }, 100)
      : apiClient.get("/accounts/status/"),

  getAuthorizationUrl: (platform) =>
    IS_DEMO_MODE
      ? demoResponse({ url: null, platform, message: "Demo mode: official OAuth redirect requires backend." })
      : apiClient.get(`/accounts/${platform}/oauth-url/`),

  disconnect: (platform) =>
    IS_DEMO_MODE
      ? demoResponse({ platform, connected: false })
      : apiClient.post(`/accounts/${platform}/disconnect/`),
};

/**
 * Instagram Graph API media retrieval endpoints.
 * Eligible professional accounts only; never scrapes arbitrary profiles.
 * DRF routes: /api/instagram/*
 */
export const mediaApi = {
  listInstagramMedia: (params = {}) =>
    IS_DEMO_MODE
      ? demoResponse({ results: [], params })
      : apiClient.get("/instagram/media/", { params }),

  syncInstagramMedia: (accountId) =>
    IS_DEMO_MODE
      ? demoResponse({ synced: true, message: "Demo refresh completed." }, 400)
      : apiClient.post("/instagram/media/sync/", accountId ? { account: accountId } : {}),
};

/**
 * Feature A: Automatic Instagram-to-YouTube Sync (Celery Beat + Workers).
 * DRF routes: /api/automation/auto-sync/*
 */
export const autoSyncApi = {
  getConfig: () =>
    IS_DEMO_MODE
      ? demoResponse({ mode: "demo" }, 100)
      : apiClient.get("/automation/auto-sync/"),

  createConfig: (payload) =>
    IS_DEMO_MODE
      ? demoResponse(payload)
      : apiClient.post("/automation/auto-sync/", payload),

  updateConfig: (configId, payload) =>
    IS_DEMO_MODE
      ? demoResponse({ id: configId, ...payload })
      : apiClient.patch(`/automation/auto-sync/${configId}/`, payload),

  setEnabled: (configId, enabled) =>
    IS_DEMO_MODE
      ? demoResponse({ id: configId, enabled })
      : apiClient.post(`/automation/auto-sync/${configId}/toggle/`, { enabled }),

  triggerNow: () =>
    IS_DEMO_MODE
      ? demoResponse({ queued: true, message: "Demo sync queued." }, 350)
      : apiClient.post("/automation/auto-sync/run/"),
};

/**
 * Feature B: Bulk Migration with Daily Upload Limit (Celery scheduled tasks).
 * DRF routes: /api/automation/bulk-migrations/*
 */
export const bulkMigrationApi = {
  getActive: () =>
    IS_DEMO_MODE
      ? demoResponse({ mode: "demo" }, 100)
      : apiClient.get("/automation/bulk-migrations/active/"),

  previewSchedule: (payload) =>
    IS_DEMO_MODE
      ? demoResponse(payload)
      : apiClient.post("/automation/bulk-migrations/preview/", payload),

  createJob: (payload) =>
    IS_DEMO_MODE
      ? demoResponse({ id: `demo-${Date.now()}`, ...payload }, 350)
      : apiClient.post("/automation/bulk-migrations/", payload),

  pauseJob: (jobId) =>
    IS_DEMO_MODE
      ? demoResponse({ id: jobId, status: "paused" })
      : apiClient.post(`/automation/bulk-migrations/${jobId}/pause/`),

  resumeJob: (jobId) =>
    IS_DEMO_MODE
      ? demoResponse({ id: jobId, status: "running" })
      : apiClient.post(`/automation/bulk-migrations/${jobId}/resume/`),

  cancelJob: (jobId) =>
    IS_DEMO_MODE
      ? demoResponse({ id: jobId, status: "cancelled" })
      : apiClient.post(`/automation/bulk-migrations/${jobId}/cancel/`),
};

/**
 * Migration queue & history endpoints.
 * DRF routes: /api/migrations/*
 */
export const historyApi = {
  list: (params = {}) =>
    IS_DEMO_MODE
      ? demoResponse({ results: [], params })
      : apiClient.get("/migrations/history/", { params }),

  retry: (itemId) =>
    IS_DEMO_MODE
      ? demoResponse({ id: itemId, status: "pending" })
      : apiClient.post(`/migrations/${itemId}/retry/`),
};

/**
 * User & default upload preferences (stored locally until a backend endpoint is added).
 */
export const settingsApi = {
  get: () => demoResponse({ mode: "local" }, 50),
  update: (payload) => demoResponse(payload, 50),
};
