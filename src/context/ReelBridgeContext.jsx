import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ReelBridgeContext } from "./reelBridgeContextDef";
import {
  accountsApi,
  authApi,
  autoSyncApi,
  bulkMigrationApi,
  clearAuthTokens,
  getStoredTokens,
  historyApi,
  mediaApi,
  saveAuthTokens,
  setAuthExpiredHandler,
  settingsApi,
} from "../services/api";
import {
  mapAccountsFromApi,
  mapAutoSyncFromApi,
  mapBulkJobFromApi,
  mapHistoryItemFromApi,
  mapSettingsFromApi,
  mapSettingsToApi,
  mapVideoFromApi,
} from "../utils/apiMappers";
import { getLocalDateInputValue } from "../utils/metadata";
import { zonedDateTimeToIso } from "../utils/timeZone";

const PREFERENCES_KEY = "reelbridge_preferences_v1";

function buildDefaultSettings() {
  return {
    defaultPrivacy: "unlisted",
    preserveCaption: true,
    autoExtractHashtags: true,
    appendShortsTag: true,
    requireRightsConfirmation: true,
    syncIntervalMinutes: 60,
    defaultSyncMode: "scheduled",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    notifyOnFailure: true,
    notifyOnBatchComplete: true,
    displayName: "",
    email: "",
  };
}

function loadPreferences() {
  const defaults = buildDefaultSettings();
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

function buildEmptyState(settings) {
  return {
    accounts: {
      instagram: {
        id: null,
        connected: false,
        username: "",
        accountType: "Creator / Professional",
        eligibleMediaCount: 0,
        connectedAt: null,
        scopes: ["instagram_basic", "pages_show_list", "instagram_manage_insights"],
      },
      youtube: {
        id: null,
        connected: false,
        channelName: "",
        channelHandle: "",
        connectedAt: null,
        scopes: ["youtube.upload", "youtube.readonly"],
      },
    },
    videos: [],
    selectedVideoIds: [],
    videoTitleOverrides: {},
    autoSync: {
      id: null,
      instagramAccountId: null,
      youtubeAccountId: null,
      enabled: false,
      mode: settings.defaultSyncMode || "scheduled",
      intervalMinutes: settings.syncIntervalMinutes || 60,
      scheduleTime: "09:00",
      defaultPrivacy: settings.defaultPrivacy || "unlisted",
      lastSyncAt: null,
      nextSyncAt: null,
      activity: [],
    },
    bulkMigration: {
      jobId: null,
      instagramAccountId: null,
      youtubeAccountId: null,
      status: "idle",
      dailyLimit: 10,
      startDate: getLocalDateInputValue(0),
      uploadTime: "10:00",
      privacy: settings.defaultPrivacy || "unlisted",
      activeVideoIds: [],
      schedule: null,
      currentDay: 0,
      uploadedCount: 0,
      startedAt: null,
    },
    history: [],
    notifications: [],
    settings,
  };
}

export function ReelBridgeProvider({ children }) {
  const [state, setState] = useState(() => buildEmptyState(loadPreferences()));
  const [toast, setToast] = useState(null);
  const [isRefreshingMedia, setIsRefreshingMedia] = useState(false);
  const [isRunningSync, setIsRunningSync] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(() =>
    Boolean(getStoredTokens().access)
  );
  const [isLoadingData, setIsLoadingData] = useState(false);
  const latestState = useRef(state);

  useEffect(() => {
    latestState.current = state;
  }, [state]);

  // Persist local UI preferences only (no mock media or history)
  useEffect(() => {
    try {
      const { displayName: _dn, email: _em, ...prefs } = state.settings;
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota issues
    }
  }, [state.settings]);

  const showToast = useCallback((message, tone = "neutral") => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  const syncFromBackend = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setIsLoadingData(true);
    try {
      const [meRes, accountsRes, mediaRes, autoRes, bulkRes, historyRes, settingsRes] = await Promise.all([
        authApi.me(),
        accountsApi.getStatus(),
        mediaApi.listInstagramMedia(),
        autoSyncApi.getConfig(),
        bulkMigrationApi.getActive(),
        historyApi.list(),
        settingsApi.get(),
      ]);

      const rawHistory = historyRes.data?.results || [];
      const migratedIds = new Set(
        rawHistory.filter((item) => item.status === "uploaded").map((item) => item.video)
      );
      const rawVideos = mediaRes.data?.results || [];
      const mappedVideos = rawVideos.map((v) => mapVideoFromApi(v, migratedIds));
      const videoMap = new Map(mappedVideos.map((v) => [v.id, v]));
      const mappedHistory = rawHistory.map((item) => mapHistoryItemFromApi(item, videoMap));
      const autoConfigs = Array.isArray(autoRes.data) ? autoRes.data : [];
      const activeJobs = Array.isArray(bulkRes.data) ? bulkRes.data : [];
      const me = meRes.data;

      setState((prev) => ({
        ...prev,
        accounts: mapAccountsFromApi(accountsRes.data?.accounts || [], prev.accounts),
        videos: mappedVideos,
        history: mappedHistory,
        autoSync: mapAutoSyncFromApi(autoConfigs[0], prev.autoSync),
        bulkMigration: mapBulkJobFromApi(activeJobs[0], prev.bulkMigration),
        settings: {
          ...mapSettingsFromApi(settingsRes.data, prev.settings),
          displayName: [me?.first_name, me?.last_name].filter(Boolean).join(" ") || me?.username || "",
          email: me?.email || "",
        },
      }));
    } catch (error) {
      if (!silent) showToast(error.message || "Failed to load data from backend.", "warning");
    } finally {
      if (!silent) setIsLoadingData(false);
    }
  }, [showToast]);

  useEffect(() => {
    setAuthExpiredHandler(() => {
      setIsAuthenticated(false);
      showToast("Session expired. Please sign in again.", "warning");
    });
    return () => setAuthExpiredHandler(null);
  }, [showToast]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const timer = setTimeout(() => {
      syncFromBackend();
    }, 0);
    return () => clearTimeout(timer);
  }, [isAuthenticated, syncFromBackend]);

  // Lightweight polling while uploads or bulk jobs are active
  const hasActiveQueue = useMemo(
    () =>
      state.history.some((item) => item.status === "pending" || item.status === "processing") ||
      state.bulkMigration.status === "running",
    [state.history, state.bulkMigration.status]
  );

  useEffect(() => {
    if (!isAuthenticated || !hasActiveQueue) return undefined;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        syncFromBackend({ silent: true });
      }
    }, 10000);
    return () => clearInterval(interval);
  }, [isAuthenticated, hasActiveQueue, syncFromBackend]);

  const login = useCallback(
    async (username, password) => {
      const response = await authApi.login(username, password);
      saveAuthTokens(response.data);
      setIsAuthenticated(true);
      showToast("Signed in successfully.", "success");
    },
    [showToast]
  );

  const logout = useCallback(() => {
    clearAuthTokens();
    setIsAuthenticated(false);
    setState(buildEmptyState(loadPreferences()));
    showToast("Signed out.");
  }, [showToast]);

  // Accounts
  const connectAccount = useCallback(
    async (platform) => {
      const label = platform === "instagram" ? "Instagram" : "YouTube";
      try {
        const response = await accountsApi.getAuthorizationUrl(platform);
        if (response.data?.url) {
          window.location.href = response.data.url;
        } else {
          showToast(
            response.data?.detail || `${label} authorization is not configured yet.`,
            "warning"
          );
        }
      } catch (error) {
        showToast(error.message || `${label} authorization failed.`, "warning");
      }
    },
    [showToast]
  );

  const disconnectAccount = useCallback(
    async (platform) => {
      const label = platform === "instagram" ? "Instagram" : "YouTube";
      try {
        await accountsApi.disconnect(platform);
        await syncFromBackend();
        showToast(`${label} disconnected.`);
      } catch (error) {
        showToast(error.message || `Failed to disconnect ${label}.`, "warning");
      }
    },
    [showToast, syncFromBackend]
  );

  // Media
  const refreshMedia = useCallback(async () => {
    setIsRefreshingMedia(true);
    try {
      await mediaApi.syncInstagramMedia(latestState.current.accounts.instagram.id);
      await syncFromBackend();
      showToast("Media sync queued on backend.", "success");
    } catch (error) {
      showToast(error.message || "Unable to refresh Instagram media.", "warning");
    } finally {
      setIsRefreshingMedia(false);
    }
  }, [showToast, syncFromBackend]);

  const toggleVideoSelection = useCallback((videoId) => {
    setState((prev) => {
      const exists = prev.selectedVideoIds.includes(videoId);
      return {
        ...prev,
        selectedVideoIds: exists
          ? prev.selectedVideoIds.filter((id) => id !== videoId)
          : [...prev.selectedVideoIds, videoId],
      };
    });
  }, []);

  const setSelectedVideos = useCallback((ids) => {
    setState((prev) => ({
      ...prev,
      selectedVideoIds: [...new Set(ids)],
    }));
  }, []);

  const clearSelectedVideos = useCallback(() => {
    setState((prev) => ({ ...prev, selectedVideoIds: [] }));
  }, []);

  const updateVideoTitleOverride = useCallback((videoId, title) => {
    setState((prev) => ({
      ...prev,
      videoTitleOverrides: {
        ...prev.videoTitleOverrides,
        [videoId]: title,
      },
    }));
  }, []);

  // Feature A: Auto Sync
  const updateAutoSync = useCallback(
    async (patch) => {
      const current = latestState.current;
      const payload = {};
      if (patch.mode !== undefined) payload.scheduled = patch.mode === "scheduled";
      if (patch.intervalMinutes !== undefined) payload.interval_minutes = patch.intervalMinutes;
      if (patch.scheduleTime !== undefined) payload.schedule_time = `${patch.scheduleTime}:00`;
      if (patch.defaultPrivacy !== undefined) payload.privacy = patch.defaultPrivacy;

      try {
        if (current.autoSync.id) {
          await autoSyncApi.updateConfig(current.autoSync.id, payload);
        } else if (current.accounts.instagram.id && current.accounts.youtube.id) {
          await autoSyncApi.createConfig({
            instagram_account: current.accounts.instagram.id,
            youtube_account: current.accounts.youtube.id,
            timezone: current.settings.timezone,
            ...payload,
          });
        } else {
          showToast("Connect both accounts before configuring Auto Sync.", "warning");
          return;
        }
        await syncFromBackend();
      } catch (error) {
        showToast(error.message || "Failed to update Auto Sync settings.", "warning");
      }
    },
    [showToast, syncFromBackend]
  );

  const toggleAutoSync = useCallback(
    async (nextEnabled) => {
      const current = latestState.current;
      if (nextEnabled && (!current.accounts.instagram.connected || !current.accounts.youtube.connected)) {
        showToast("Connect both Instagram and YouTube before enabling Auto Sync.", "warning");
        return false;
      }
      try {
        if (current.autoSync.id) {
          await autoSyncApi.setEnabled(current.autoSync.id, nextEnabled);
        } else {
          await autoSyncApi.createConfig({
            instagram_account: current.accounts.instagram.id,
            youtube_account: current.accounts.youtube.id,
            enabled: nextEnabled,
            scheduled: current.autoSync.mode === "scheduled",
            interval_minutes: current.autoSync.intervalMinutes,
            schedule_time: `${current.autoSync.scheduleTime}:00`,
            timezone: current.settings.timezone,
            privacy: current.autoSync.defaultPrivacy,
          });
        }
        await syncFromBackend();
        showToast(nextEnabled ? "Auto Sync enabled." : "Auto Sync turned off.", nextEnabled ? "success" : "neutral");
        return true;
      } catch (error) {
        showToast(error.message || "Failed to toggle Auto Sync.", "warning");
        return false;
      }
    },
    [showToast, syncFromBackend]
  );

  const runAutoSyncNow = useCallback(async () => {
    if (!latestState.current.autoSync.enabled) {
      showToast("Enable Auto Sync before checking for new Reels.", "warning");
      return;
    }
    setIsRunningSync(true);
    try {
      await autoSyncApi.triggerNow();
      await syncFromBackend();
      showToast("Auto Sync check queued on backend.", "success");
    } catch (error) {
      showToast(error.message || "Failed to queue Auto Sync check.", "warning");
    } finally {
      setIsRunningSync(false);
    }
  }, [showToast, syncFromBackend]);

  // Feature B: Bulk Migration
  const updateBulkConfig = useCallback((patch) => {
    setState((prev) => ({
      ...prev,
      bulkMigration: {
        ...prev.bulkMigration,
        ...patch,
      },
    }));
  }, []);

  const startBulkMigration = useCallback(
    async ({ videosToMigrate, dailyLimit, startDate, uploadTime, privacy, startMode = "now", timezone }) => {
      const current = latestState.current;
      if (!videosToMigrate.length) return false;
      if (!current.accounts.instagram.connected || !current.accounts.youtube.connected) {
        showToast("Connect both accounts before starting a bulk migration.", "warning");
        return false;
      }
      const effectiveZone =
        timezone ||
        (current.settings.timezone && current.settings.timezone !== "UTC"
          ? current.settings.timezone
          : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
      try {
        const startsAt =
          startMode === "now"
            ? new Date().toISOString()
            : zonedDateTimeToIso(startDate, uploadTime, effectiveZone) || new Date().toISOString();
        await bulkMigrationApi.createJob({
          instagram_account: current.accounts.instagram.id,
          youtube_account: current.accounts.youtube.id,
          video_ids: videosToMigrate.map((v) => v.id),
          daily_limit: dailyLimit,
          starts_at: startsAt,
          timezone: effectiveZone,
          privacy,
        });
        await syncFromBackend();
        showToast(
          startMode === "now"
            ? "Bulk migration started — processing begins within ~15 seconds."
            : "Bulk migration job scheduled.",
          "success"
        );
        return true;
      } catch (error) {
        showToast(error.message || "Failed to create bulk migration job.", "warning");
        return false;
      }
    },
    [showToast, syncFromBackend]
  );

  const pauseBulkMigration = useCallback(async () => {
    try {
      await bulkMigrationApi.pauseJob(latestState.current.bulkMigration.jobId);
      await syncFromBackend();
      showToast("Bulk migration paused.");
    } catch (error) {
      showToast(error.message || "Failed to pause job.", "warning");
    }
  }, [showToast, syncFromBackend]);

  const resumeBulkMigration = useCallback(async () => {
    try {
      await bulkMigrationApi.resumeJob(latestState.current.bulkMigration.jobId);
      await syncFromBackend();
      showToast("Bulk migration resumed.", "success");
    } catch (error) {
      showToast(error.message || "Failed to resume job.", "warning");
    }
  }, [showToast, syncFromBackend]);

  const cancelBulkMigration = useCallback(async () => {
    try {
      await bulkMigrationApi.cancelJob(latestState.current.bulkMigration.jobId);
      await syncFromBackend();
      showToast("Bulk migration cancelled.", "warning");
    } catch (error) {
      showToast(error.message || "Failed to cancel job.", "warning");
    }
  }, [showToast, syncFromBackend]);

  const resetBulkMigration = useCallback(() => {
    setState((prev) => ({
      ...prev,
      bulkMigration: {
        ...prev.bulkMigration,
        jobId: null,
        status: "idle",
        activeVideoIds: [],
        schedule: null,
        currentDay: 0,
        uploadedCount: 0,
        startedAt: null,
      },
    }));
  }, []);

  // History retry & remove pending
  const retryHistoryItem = useCallback(
    async (itemId) => {
      try {
        await historyApi.retry(itemId);
        await syncFromBackend();
        showToast("Item re-queued for migration.", "success");
      } catch (error) {
        showToast(error.message || "Failed to retry migration item.", "warning");
      }
    },
    [showToast, syncFromBackend]
  );

  const removeHistoryItem = useCallback(
    async (itemId) => {
      try {
        await historyApi.remove(itemId);
        await syncFromBackend();
        showToast("Pending video removed from migration history.", "success");
        return true;
      } catch (error) {
        showToast(error.message || "Failed to remove pending video.", "warning");
        return false;
      }
    },
    [showToast, syncFromBackend]
  );

  const uploadHistoryVideo = useCallback(
    async (itemId, file) => {
      try {
        await historyApi.uploadVideo(itemId, file);
        await syncFromBackend();
        showToast("Video staged — upload will start within ~15 seconds.", "success");
        return true;
      } catch (error) {
        showToast(error.message || "Failed to upload video file.", "warning");
        return false;
      }
    },
    [showToast, syncFromBackend]
  );

  // Settings (persisted to Django backend /api/settings/)
  const updateSettings = useCallback(
    async (patch) => {
      try {
        const response = await settingsApi.update(mapSettingsToApi(patch));
        setState((prev) => ({
          ...prev,
          settings: mapSettingsFromApi(response.data, { ...prev.settings, ...patch }),
        }));
        showToast("Preferences saved.", "success");
      } catch (error) {
        showToast(error.message || "Failed to save preferences.", "warning");
        throw error;
      }
    },
    [showToast]
  );

  // Derived metrics
  const metrics = useMemo(() => {
    const uploaded = state.history.filter((h) => h.status === "uploaded").length;
    const pending = state.history.filter((h) => h.status === "pending" || h.status === "processing").length;
    const failed = state.history.filter((h) => h.status === "failed").length;
    const autoSyncActive = state.autoSync.enabled;
    const bulkActive = state.bulkMigration.status === "running" || state.bulkMigration.status === "paused";
    return { uploaded, pending, failed, autoSyncActive, bulkActive };
  }, [state.history, state.autoSync.enabled, state.bulkMigration.status]);

  const autoSync = useMemo(() => {
    const autoItems = state.history.filter((item) => item.source === "Auto Sync");
    return {
      ...state.autoSync,
      detectedCount: autoItems.length,
      uploadedCount: autoItems.filter((item) => item.status === "uploaded").length,
      waitingCount: autoItems.filter((item) => ["pending", "processing"].includes(item.status)).length,
    };
  }, [state.autoSync, state.history]);

  const value = useMemo(
    () => ({
      ...state,
      autoSync,
      isAuthenticated,
      isLoadingData,
      login,
      logout,
      syncFromBackend,
      metrics,
      toast,
      isRefreshingMedia,
      isRunningSync,
      dismissToast: () => setToast(null),
      connectAccount,
      disconnectAccount,
      refreshMedia,
      toggleVideoSelection,
      setSelectedVideos,
      clearSelectedVideos,
      updateVideoTitleOverride,
      updateAutoSync,
      toggleAutoSync,
      runAutoSyncNow,
      updateBulkConfig,
      startBulkMigration,
      pauseBulkMigration,
      resumeBulkMigration,
      cancelBulkMigration,
      resetBulkMigration,
      retryHistoryItem,
      removeHistoryItem,
      uploadHistoryVideo,
      updateSettings,
    }),
    [
      state,
      autoSync,
      isAuthenticated,
      isLoadingData,
      login,
      logout,
      syncFromBackend,
      metrics,
      toast,
      isRefreshingMedia,
      isRunningSync,
      connectAccount,
      disconnectAccount,
      refreshMedia,
      toggleVideoSelection,
      setSelectedVideos,
      clearSelectedVideos,
      updateVideoTitleOverride,
      updateAutoSync,
      toggleAutoSync,
      runAutoSyncNow,
      updateBulkConfig,
      startBulkMigration,
      pauseBulkMigration,
      resumeBulkMigration,
      cancelBulkMigration,
      resetBulkMigration,
      retryHistoryItem,
      removeHistoryItem,
      uploadHistoryVideo,
      updateSettings,
    ]
  );

  return <ReelBridgeContext.Provider value={value}>{children}</ReelBridgeContext.Provider>;
}
