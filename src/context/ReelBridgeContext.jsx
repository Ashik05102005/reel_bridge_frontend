import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ReelBridgeContext } from "./reelBridgeContextDef";
import { cancelBulkQueue, createBulkQueueItems, restoreLegacyBulkQueue } from "../utils/bulkQueue";
import {
  advanceDemoSimulation, checkDemoAutoSync, configureDemoClock, createDemoClock, demoPollMs,
  firstBulkReadyAt, publishDemoReel, retryDemoUpload,
} from "../utils/demoSimulation";
import {
  initialAutoSyncActivity,
  initialHistory,
  mockVideos,
} from "../data/mockVideos";
import {
  accountsApi,
  autoSyncApi,
  bulkMigrationApi,
  historyApi,
  IS_DEMO_MODE,
  mediaApi,
  settingsApi,
} from "../services/api";
import {
  computeNextSyncIso,
  generateMigrationSchedule,
  getLocalDateInputValue,
} from "../utils/metadata";

const STORAGE_KEY = "reelbridge_state_v2";

function buildDefaultState() {
  const defaultAutoSync = {
    enabled: false,
    mode: "scheduled", // "immediate" | "scheduled"
    intervalMinutes: 60,
    scheduleTime: "09:00",
    defaultPrivacy: "unlisted",
    lastSyncAt: "2026-12-24T06:40:00.000Z",
    nextSyncAt: computeNextSyncIso("scheduled", { scheduleTime: "09:00" }),
    detectedCount: 4,
    uploadedCount: 2,
    waitingCount: 1,
    activity: initialAutoSyncActivity,
  };

  return {
    accounts: {
      instagram: {
        connected: false,
        username: "@reelbridge.studio",
        accountType: "Creator / Professional",
        eligibleMediaCount: mockVideos.length,
        connectedAt: null,
        scopes: ["instagram_basic", "pages_show_list", "instagram_manage_insights"],
      },
      youtube: {
        connected: false,
        channelName: "ReelBridge Shorts",
        channelHandle: "@reelbridgeshorts",
        connectedAt: null,
        scopes: ["youtube.upload", "youtube.readonly"],
      },
    },
    videos: mockVideos,
    demoClock: createDemoClock(mockVideos),
    selectedVideoIds: [],
    videoTitleOverrides: {},
    autoSync: defaultAutoSync,
    bulkMigration: {
      jobId: null,
      status: "idle", // "idle" | "scheduled" | "running" | "paused" | "cancelled" | "completed"
      dailyLimit: 10,
      startDate: getLocalDateInputValue(0),
      uploadTime: "10:00",
      privacy: "unlisted",
      activeVideoIds: [],
      schedule: null,
      currentDay: 0,
      uploadedCount: 0,
      startedAt: null,
      demoScaleMode: false,
      demoScaleCount: 100,
    },
    history: initialHistory,
    notifications: [],
    settings: {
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
      displayName: "Admin User",
      email: "admin@reelbridge.app",
    },
  };
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildDefaultState();
    const parsed = JSON.parse(raw);
    const defaults = buildDefaultState();
    const loaded = restoreLegacyBulkQueue({
      ...defaults,
      ...parsed,
      accounts: {
        instagram: { ...defaults.accounts.instagram, ...parsed.accounts?.instagram },
        youtube: { ...defaults.accounts.youtube, ...parsed.accounts?.youtube },
      },
      autoSync: { ...defaults.autoSync, ...parsed.autoSync },
      bulkMigration: { ...defaults.bulkMigration, ...parsed.bulkMigration },
      settings: { ...defaults.settings, ...parsed.settings },
      videos: Array.isArray(parsed.videos) && parsed.videos.length > 0 ? parsed.videos : defaults.videos,
      demoClock: parsed.demoClock || createDemoClock((parsed.videos || defaults.videos).filter((video) => !video.demoPublished)),
      history: Array.isArray(parsed.history) ? parsed.history : defaults.history,
    });
    if (loaded.autoSync.enabled && !loaded.demoClock.nextPollAt) {
      loaded.demoClock = configureDemoClock(loaded.demoClock, true, Date.now(), loaded.autoSync.intervalMinutes);
    }
    return loaded;
  } catch {
    return buildDefaultState();
  }
}

export function ReelBridgeProvider({ children }) {
  const [state, setState] = useState(loadInitialState);
  const [toast, setToast] = useState(null);
  const [isRefreshingMedia, setIsRefreshingMedia] = useState(false);
  const [isRunningSync, setIsRunningSync] = useState(false);
  const bulkStarting = useRef(false);
  const latestState = useRef(state);
  useEffect(() => {
    latestState.current = state;
  }, [state]);

  // The demo worker runs only while this application is open.
  useEffect(() => {
    if (!IS_DEMO_MODE) return undefined;
    const timer = setInterval(() => {
      const now = Date.now();
      setState((prev) => advanceDemoSimulation(prev, now));
    }, 1_000);
    return () => clearInterval(timer);
  }, []);

  // Persist frontend demo state across refreshes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues
    }
  }, [state]);

  const showToast = useCallback((message, tone = "neutral") => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  // Accounts
  const connectAccount = useCallback(
    async (platform) => {
      await accountsApi.getAuthorizationUrl(platform);
      setState((prev) => ({
        ...prev,
        accounts: {
          ...prev.accounts,
          [platform]: {
            ...prev.accounts[platform],
            connected: true,
            connectedAt: new Date().toISOString(),
          },
        },
      }));
      const label = platform === "instagram" ? "Instagram" : "YouTube";
      showToast(`${label} connected (Demo Mode — no real OAuth token stored).`, "success");
    },
    [showToast]
  );

  const disconnectAccount = useCallback(
    async (platform) => {
      await accountsApi.disconnect(platform);
      setState((prev) => ({
        ...prev,
        accounts: {
          ...prev.accounts,
          [platform]: {
            ...prev.accounts[platform],
            connected: false,
            connectedAt: null,
          },
        },
        autoSync:
          platform === "instagram" || platform === "youtube"
            ? { ...prev.autoSync, enabled: false, nextSyncAt: null }
            : prev.autoSync,
        demoClock: configureDemoClock(prev.demoClock, false, Date.now()),
      }));
      const label = platform === "instagram" ? "Instagram" : "YouTube";
      showToast(`${label} disconnected (Demo Mode).`);
    },
    [showToast]
  );

  // Media
  const refreshMedia = useCallback(async () => {
    setIsRefreshingMedia(true);
    try {
      await mediaApi.syncInstagramMedia();
      showToast("Media list refreshed (Demo data — official API requires backend).", "success");
    } finally {
      setIsRefreshingMedia(false);
    }
  }, [showToast]);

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
  const updateAutoSync = useCallback(async (patch) => {
    await autoSyncApi.updateConfig(patch);
    setState((prev) => {
      const merged = { ...prev.autoSync, ...patch };
      const demoClock = merged.enabled && patch.intervalMinutes
        ? { ...prev.demoClock, nextPollAt: Date.now() + demoPollMs(merged.intervalMinutes) }
        : prev.demoClock;
      merged.nextSyncAt = merged.enabled && demoClock.nextPollAt
        ? new Date(demoClock.nextPollAt).toISOString() : null;
      return { ...prev, autoSync: merged, demoClock };
    });
  }, []);

  const toggleAutoSync = useCallback(
    async (nextEnabled) => {
      if (nextEnabled && (!state.accounts.instagram.connected || !state.accounts.youtube.connected)) {
        showToast("Connect both Instagram and YouTube before enabling Auto Sync.", "warning");
        return false;
      }
      await autoSyncApi.setEnabled(nextEnabled);
      setState((prev) => {
        const now = new Date().toISOString();
        const demoClock = configureDemoClock(prev.demoClock, nextEnabled, Date.now(), prev.autoSync.intervalMinutes);
        const nextSyncAt = demoClock.nextPollAt ? new Date(demoClock.nextPollAt).toISOString() : null;
        return {
          ...prev,
          demoClock,
          autoSync: {
            ...prev.autoSync,
            enabled: nextEnabled,
            nextSyncAt,
            activity: [
              {
                id: `act-${Date.now()}`,
                message: nextEnabled
                  ? `Auto Sync enabled (${prev.autoSync.mode === "immediate" ? "Immediate upload" : `Scheduled daily at ${prev.autoSync.scheduleTime}`}) — Demo Mode.`
                  : "Auto Sync paused by user.",
                status: nextEnabled ? "active" : "idle",
                timestamp: now,
              },
              ...prev.autoSync.activity,
            ].slice(0, 12),
          },
        };
      });
      showToast(
        nextEnabled ? "Auto Sync enabled (Demo simulation)." : "Auto Sync turned off.",
        nextEnabled ? "success" : "neutral"
      );
      return true;
    },
    [state.accounts.instagram.connected, state.accounts.youtube.connected, showToast]
  );

  const runAutoSyncNow = useCallback(async () => {
    if (!state.autoSync.enabled) {
      showToast("Enable Auto Sync before checking for new demo Reels.", "warning");
      return;
    }
    setIsRunningSync(true);
    try {
      await autoSyncApi.triggerNow();
      const now = Date.now();
      setState((prev) => checkDemoAutoSync(prev, now));
      showToast("Demo sync check completed. New Reels were added if available.", "success");
    } finally {
      setIsRunningSync(false);
    }
  }, [state.autoSync.enabled, showToast]);

  const simulatePublish = useCallback(() => {
    if (!state.accounts.instagram.connected) {
      showToast("Connect the demo Instagram account to publish a Reel.", "warning");
      return;
    }
    const now = Date.now();
    setState((prev) => publishDemoReel(prev, now));
    showToast("Demo Reel published. Auto Sync will detect it on the next check when enabled.", "success");
  }, [state.accounts.instagram.connected, showToast]);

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
    async ({ videosToMigrate, dailyLimit, startDate, uploadTime, privacy, demoScaleMode }) => {
      if (bulkStarting.current || ["running", "paused"].includes(state.bulkMigration.status) || !videosToMigrate.length) {
        showToast("Finish or cancel the current bulk migration before starting another.", "warning");
        return false;
      }
      if (!latestState.current.accounts.instagram.connected || !latestState.current.accounts.youtube.connected) {
        showToast("Connect both demo accounts before starting a bulk migration.", "warning");
        return false;
      }
      bulkStarting.current = true;
      try {
        const existing = new Set(latestState.current.history
          .filter((item) => item.status !== "cancelled")
          .map((item) => item.videoId));
        const ids = videosToMigrate.map((video) => video.id);
        if (new Set(ids).size !== ids.length || ids.some((id) => existing.has(id))) {
          showToast("Some selected videos are already in migration history. Choose other videos or retry failed uploads there.", "warning");
          return false;
        }
        const schedule = generateMigrationSchedule(videosToMigrate, {
          dailyLimit,
          startDate,
          uploadTime,
          privacy,
        });

        const response = await bulkMigrationApi.createJob({
          videoIds: videosToMigrate.map((v) => v.id),
          dailyLimit,
          startDate,
          uploadTime,
          privacy,
        });

        const current = latestState.current;
        if (["running", "paused"].includes(current.bulkMigration.status) ||
            !current.accounts.instagram.connected || !current.accounts.youtube.connected ||
            current.history.some((item) => item.status !== "cancelled" && ids.includes(item.videoId))) {
          showToast("The queue or account connections changed. Review your selection and try again.", "warning");
          return false;
        }

        const now = new Date().toISOString();

        setState((prev) => {
          const queuedItems = createBulkQueueItems(schedule, {
            jobId: response.data.id,
            settings: prev.settings,
            titleOverrides: prev.videoTitleOverrides,
            timestamp: now,
          });

          return {
            ...prev,
            bulkMigration: {
              ...prev.bulkMigration,
              jobId: response.data.id,
              status: "running",
              dailyLimit,
              startDate,
              uploadTime,
              privacy,
              activeVideoIds: videosToMigrate.map((v) => v.id),
              schedule,
              currentDay: 1,
              nextBatchAt: firstBulkReadyAt(startDate, uploadTime, Date.now(), prev.settings.timezone),
              uploadedCount: 0,
              startedAt: now,
              demoScaleMode: Boolean(demoScaleMode),
            },
            history: [...queuedItems, ...prev.history],
          };
        });

        showToast(
          `Bulk migration scheduled for ${schedule.totalVideos} videos over ${schedule.totalDays} day(s) (Demo Mode).`,
          "success"
        );
        return true;
      } finally {
        bulkStarting.current = false;
      }
    },
    [showToast, state.bulkMigration.status]
  );

  const pauseBulkMigration = useCallback(async () => {
    await bulkMigrationApi.pauseJob(state.bulkMigration.jobId);
    setState((prev) => ({
      ...prev,
      bulkMigration: { ...prev.bulkMigration, status: "paused" },
    }));
    showToast("Bulk migration paused.");
  }, [state.bulkMigration.jobId, showToast]);

  const resumeBulkMigration = useCallback(async () => {
    await bulkMigrationApi.resumeJob(state.bulkMigration.jobId);
    setState((prev) => ({
      ...prev,
      bulkMigration: { ...prev.bulkMigration, status: "running" },
      history: prev.history.map((item) => item.bulkJobId === prev.bulkMigration.jobId && item.status === "processing"
        ? { ...item, demoUpdatedAt: Date.now() } : item),
    }));
    showToast("Bulk migration resumed.", "success");
  }, [state.bulkMigration.jobId, showToast]);

  const cancelBulkMigration = useCallback(async () => {
    await bulkMigrationApi.cancelJob(state.bulkMigration.jobId);
    setState((prev) => ({
      ...prev,
      bulkMigration: {
        ...prev.bulkMigration,
        status: "cancelled",
      },
      history: cancelBulkQueue(prev.history, prev.bulkMigration.jobId),
    }));
    showToast("Bulk migration cancelled.", "warning");
  }, [state.bulkMigration.jobId, showToast]);

  const advanceBulkMigrationDemoDay = useCallback(() => {
    setState((prev) => {
      const bm = prev.bulkMigration;
      if (!bm.schedule || bm.status !== "running") return prev;
      return { ...prev, bulkMigration: { ...bm, nextBatchAt: Date.now() } };
    });
    showToast("Current demo batch released to the upload queue.", "success");
  }, [showToast]);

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

  // History retry
  const retryHistoryItem = useCallback(
    async (itemId) => {
      await historyApi.retry(itemId);
      setState((prev) => retryDemoUpload(prev, itemId, Date.now()));
      showToast("Item re-queued for migration (Demo Mode).", "success");
    },
    [showToast]
  );

  // Settings
  const updateSettings = useCallback(
    async (patch) => {
      await settingsApi.update(patch);
      setState((prev) => {
        const autoSync = { ...prev.autoSync };
        if (patch.defaultSyncMode && patch.defaultSyncMode !== prev.settings.defaultSyncMode) autoSync.mode = patch.defaultSyncMode;
        if (patch.syncIntervalMinutes && patch.syncIntervalMinutes !== prev.settings.syncIntervalMinutes) autoSync.intervalMinutes = patch.syncIntervalMinutes;
        if (patch.defaultPrivacy && patch.defaultPrivacy !== prev.settings.defaultPrivacy) autoSync.defaultPrivacy = patch.defaultPrivacy;
        const intervalChanged = autoSync.intervalMinutes !== prev.autoSync.intervalMinutes;
        const demoClock = autoSync.enabled && intervalChanged
          ? { ...prev.demoClock, nextPollAt: Date.now() + demoPollMs(autoSync.intervalMinutes) }
          : prev.demoClock;
        if (autoSync.enabled && demoClock.nextPollAt) autoSync.nextSyncAt = new Date(demoClock.nextPollAt).toISOString();
        return {
          ...prev, autoSync, demoClock,
          settings: { ...prev.settings, ...patch },
          bulkMigration: patch.defaultPrivacy && patch.defaultPrivacy !== prev.settings.defaultPrivacy && !["running", "paused"].includes(prev.bulkMigration.status)
            ? { ...prev.bulkMigration, privacy: patch.defaultPrivacy } : prev.bulkMigration,
        };
      });
      showToast("Preferences saved.", "success");
    },
    [showToast]
  );

  const resetDemoData = useCallback(() => {
    const defaults = buildDefaultState();
    localStorage.removeItem(STORAGE_KEY);
    setState(defaults);
    showToast("Demo data reset to defaults.");
    return defaults.settings;
  }, [showToast]);

  // Derived metrics
  const metrics = useMemo(() => {
    const uploaded = state.history.filter((h) => h.status === "uploaded").length;
    const pending = state.history.filter((h) => h.status === "pending" || h.status === "processing").length;
    const failed = state.history.filter((h) => h.status === "failed").length;
    const autoSyncActive = state.autoSync.enabled;
    const bulkActive = state.bulkMigration.status === "running" || state.bulkMigration.status === "paused";
    return { uploaded, pending, failed, autoSyncActive, bulkActive };
  }, [state.history, state.autoSync.enabled, state.bulkMigration.status]);

  const autoSync = useMemo(() => ({
    ...state.autoSync,
    uploadedCount: state.history.filter((item) => item.source === "Auto Sync" && item.status === "uploaded").length,
    waitingCount: state.history.filter((item) => item.source === "Auto Sync" && ["pending", "processing"].includes(item.status)).length,
  }), [state.autoSync, state.history]);

  const value = useMemo(
    () => ({
      ...state,
      autoSync,
      demoMode: IS_DEMO_MODE,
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
      simulatePublish,
      updateBulkConfig,
      startBulkMigration,
      pauseBulkMigration,
      resumeBulkMigration,
      cancelBulkMigration,
      advanceBulkMigrationDemoDay,
      resetBulkMigration,
      retryHistoryItem,
      updateSettings,
      resetDemoData,
    }),
    [
      state,
      autoSync,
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
      simulatePublish,
      updateBulkConfig,
      startBulkMigration,
      pauseBulkMigration,
      resumeBulkMigration,
      cancelBulkMigration,
      advanceBulkMigrationDemoDay,
      resetBulkMigration,
      retryHistoryItem,
      updateSettings,
      resetDemoData,
    ]
  );

  return <ReelBridgeContext.Provider value={value}>{children}</ReelBridgeContext.Provider>;
}
