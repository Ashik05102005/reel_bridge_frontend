import axios from "axios";

/**
 * Centralized Axios API client prepared for the future
 * Django REST Framework + PostgreSQL + Celery + Redis backend.
 *
 * When VITE_API_BASE_URL is not configured, ReelBridge runs in Demo Mode
 * and service methods return resolved placeholder payloads instead of
 * performing real Instagram/YouTube API calls or unauthorized scraping.
 */

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";
export const IS_DEMO_MODE = !import.meta.env.VITE_API_BASE_URL;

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
    const token = localStorage.getItem("reelbridge_access_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Normalize API errors for consistent UI messaging
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error?.response?.data?.detail ||
      error?.response?.data?.message ||
      error?.message ||
      "An unexpected API error occurred.";
    return Promise.reject(new Error(message));
  }
);

const demoResponse = (data, delayMs = 200) =>
  new Promise((resolve) => {
    setTimeout(() => resolve({ data, demo: true }), delayMs);
  });

/**
 * Official OAuth account connection endpoints.
 * Future DRF routes: /api/accounts/*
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
 * Future DRF routes: /api/instagram/*
 */
export const mediaApi = {
  listInstagramMedia: (params = {}) =>
    IS_DEMO_MODE
      ? demoResponse({ results: [], params })
      : apiClient.get("/instagram/media/", { params }),

  syncInstagramMedia: () =>
    IS_DEMO_MODE
      ? demoResponse({ synced: true, message: "Demo refresh completed." }, 400)
      : apiClient.post("/instagram/media/sync/"),
};

/**
 * Feature A: Automatic Instagram-to-YouTube Sync (Celery Beat + Workers).
 * Future DRF routes: /api/automation/auto-sync/*
 */
export const autoSyncApi = {
  getConfig: () =>
    IS_DEMO_MODE
      ? demoResponse({ mode: "demo" }, 100)
      : apiClient.get("/automation/auto-sync/"),

  updateConfig: (payload) =>
    IS_DEMO_MODE
      ? demoResponse(payload)
      : apiClient.patch("/automation/auto-sync/", payload),

  setEnabled: (enabled) =>
    IS_DEMO_MODE
      ? demoResponse({ enabled })
      : apiClient.post("/automation/auto-sync/toggle/", { enabled }),

  triggerNow: () =>
    IS_DEMO_MODE
      ? demoResponse({ queued: true, message: "Demo sync queued." }, 350)
      : apiClient.post("/automation/auto-sync/run/"),
};

/**
 * Feature B: Bulk Migration with Daily Upload Limit (Celery scheduled tasks).
 * Future DRF routes: /api/automation/bulk-migrations/*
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
 * Future DRF routes: /api/migrations/*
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
 * User & default upload preferences.
 * Future DRF routes: /api/settings/
 */
export const settingsApi = {
  get: () =>
    IS_DEMO_MODE
      ? demoResponse({ mode: "demo" }, 100)
      : apiClient.get("/settings/"),

  update: (payload) =>
    IS_DEMO_MODE
      ? demoResponse(payload)
      : apiClient.patch("/settings/", payload),
};
