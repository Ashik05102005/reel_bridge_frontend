import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Hash,
  Layers,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  UploadCloud,
  Video,
} from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import ToggleSwitch from "../components/ToggleSwitch";
import { useReelBridge } from "../hooks/useReelBridge";
import {
  formatDateTime,
  generateMigrationSchedule,
  getLocalDateInputValue,
  getLocalTimeInputValue,
  mapInstagramToYouTube,
} from "../utils/metadata";

function StartMigration() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    accounts,
    videos,
    selectedVideoIds,
    setSelectedVideos,
    videoTitleOverrides,
    updateVideoTitleOverride,
    autoSync,
    toggleAutoSync,
    updateAutoSync,
    runAutoSyncNow,
    isRunningSync,
    bulkMigration,
    startBulkMigration,
    pauseBulkMigration,
    resumeBulkMigration,
    cancelBulkMigration,
    resetBulkMigration,
    settings,
  } = useReelBridge();

  const activeTab = searchParams.get("tab") === "bulk" ? "bulk" : "autosync";

  const handleTabChange = (tab) => {
    setSearchParams({ tab });
  };

  // Use the user's configured non-UTC timezone, or default to browser local timezone
  const browserTimeZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const effectiveTimeZone =
    settings.timezone && settings.timezone !== "UTC"
      ? settings.timezone
      : browserTimeZone;

  // Bulk migration local form controls
  const [startMode, setStartMode] = useState("now"); // "now" | "scheduled"
  const [dailyLimit, setDailyLimit] = useState(bulkMigration.dailyLimit || 10);
  const [startDate, setStartDate] = useState(() => getLocalDateInputValue(0));
  const [uploadTime, setUploadTime] = useState(() => getLocalTimeInputValue(5));
  const [privacy, setPrivacy] = useState(
    bulkMigration.privacy || settings.defaultPrivacy || "unlisted"
  );
  const [confirmedRights, setConfirmedRights] = useState(false);
  const [showAllDays, setShowAllDays] = useState(false);
  const [expandedDay, setExpandedDay] = useState(1);

  const bothConnected =
    accounts.instagram.connected && accounts.youtube.connected;

  const selectedVideos = useMemo(
    () => videos.filter((v) => selectedVideoIds.includes(v.id)),
    [videos, selectedVideoIds]
  );

  const effectiveStartDate =
    startMode === "now" ? getLocalDateInputValue(0) : startDate;
  const effectiveUploadTime =
    startMode === "now" ? getLocalTimeInputValue(0) : uploadTime;

  const schedulePreview = useMemo(
    () =>
      generateMigrationSchedule(selectedVideos, {
        dailyLimit,
        startDate: effectiveStartDate,
        uploadTime: effectiveUploadTime,
        privacy,
      }),
    [selectedVideos, dailyLimit, effectiveStartDate, effectiveUploadTime, privacy]
  );

  const activeJobSchedule = bulkMigration.schedule;
  const isJobActive =
    bulkMigration.status === "running" || bulkMigration.status === "paused";

  const displayedDays = showAllDays
    ? schedulePreview.days
    : schedulePreview.days.slice(0, 6);

  const handleStartBulk = async (e) => {
    e.preventDefault();
    if (!confirmedRights || selectedVideos.length === 0) return;

    const started = await startBulkMigration({
      videosToMigrate: selectedVideos,
      dailyLimit: Math.max(1, Number(dailyLimit) || 1),
      startDate: effectiveStartDate,
      uploadTime: effectiveUploadTime,
      privacy,
      startMode,
      timezone: effectiveTimeZone,
    });
    if (started) setConfirmedRights(false);
  };

  const bulkProgressPct =
    activeJobSchedule && activeJobSchedule.totalVideos > 0
      ? Math.round(
          (bulkMigration.uploadedCount / activeJobSchedule.totalVideos) * 100
        )
      : 0;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
              Automation Setup
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-[#737373]">
            Configure Auto Sync for new Reels and Bulk Migration for existing
            videos. Both features run independently.
          </p>
        </div>

        {/* Live dual status pills */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleTabChange("autosync")}
            className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-[#111111]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                autoSync.enabled ? "bg-emerald-500" : "bg-neutral-300"
              }`}
            />
            Auto Sync: {autoSync.enabled ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("bulk")}
            className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-[#111111]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                bulkMigration.status === "running"
                  ? "bg-emerald-500"
                  : bulkMigration.status === "paused"
                    ? "bg-amber-500"
                    : "bg-neutral-300"
              }`}
            />
            Bulk: <span className="capitalize">{bulkMigration.status}</span>
          </button>
        </div>
      </div>

      {/* Account connection reminder */}
      {!bothConnected && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle
              size={18}
              className="mt-0.5 shrink-0 text-amber-700"
            />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Connect both accounts to enable live Auto Sync
              </p>
              <p className="mt-0.5 text-xs text-amber-800/80">
                Instagram: {accounts.instagram.connected ? "Connected" : "Not connected"} · YouTube:{" "}
                {accounts.youtube.connected ? "Connected" : "Not connected"}
              </p>
            </div>
          </div>
          <Link
            to="/connect-accounts"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
          >
            Connect Accounts
            <ArrowRight size={13} />
          </Link>
        </div>
      )}

      {/* Segmented Feature Switcher */}
      <div className="inline-flex w-full rounded-2xl border border-neutral-200 bg-white p-1.5 sm:w-auto">
        <button
          type="button"
          onClick={() => handleTabChange("autosync")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium transition-colors sm:flex-initial ${
            activeTab === "autosync"
              ? "bg-[#111111] text-white"
              : "text-[#737373] hover:text-[#111111]"
          }`}
        >
          <RefreshCw size={15} />
          Auto Sync
        </button>

        <button
          type="button"
          onClick={() => handleTabChange("bulk")}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium transition-colors sm:flex-initial ${
            activeTab === "bulk"
              ? "bg-[#111111] text-white"
              : "text-[#737373] hover:text-[#111111]"
          }`}
        >
          <Layers size={15} />
          Bulk Migration
        </button>
      </div>

      {/* ================= FEATURE A: AUTO SYNC ================= */}
      {activeTab === "autosync" && (
        <div className="space-y-6">
          {/* Master Toggle Card */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-neutral-200 bg-[#FAFAFA] text-[#111111]">
                  <RefreshCw size={20} strokeWidth={1.75} />
                </div>
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-lg font-semibold text-[#111111]">
                      Automatic Instagram-to-YouTube Sync
                    </h2>
                    <StatusBadge
                      status={autoSync.enabled ? "active" : "idle"}
                      label={autoSync.enabled ? "ON" : "OFF"}
                    />
                  </div>
                  <p className="mt-1 text-sm text-[#737373]">
                    Monitors your connected Instagram account via official APIs
                    every {autoSync.intervalMinutes} minutes and queues eligible
                    new Reels automatically.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 self-start sm:self-center">
                <span className="text-xs font-medium text-[#737373]">
                  {autoSync.enabled ? "Enabled" : "Disabled"}
                </span>
                <ToggleSwitch
                  checked={autoSync.enabled}
                  onChange={toggleAutoSync}
                  label="Enable Auto Sync"
                />
              </div>
            </div>

            {/* Live sync metrics */}
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-4">
                <p className="text-[11px] font-medium text-[#737373]">
                  Last Sync
                </p>
                <p className="mt-1.5 text-sm font-semibold text-[#111111]">
                  {formatDateTime(autoSync.lastSyncAt)}
                </p>
              </div>
              <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-4">
                <p className="text-[11px] font-medium text-[#737373]">
                  Next Sync
                </p>
                <p className="mt-1.5 text-sm font-semibold text-[#111111]">
                  {autoSync.enabled
                    ? formatDateTime(autoSync.nextSyncAt)
                    : "Not active"}
                </p>
              </div>
              <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-4">
                <p className="text-[11px] font-medium text-[#737373]">
                  Detected
                </p>
                <p className="mt-1.5 text-xl font-semibold text-[#111111]">
                  {autoSync.detectedCount}
                </p>
              </div>
              <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-4">
                <p className="text-[11px] font-medium text-[#737373]">
                  Uploaded
                </p>
                <p className="mt-1.5 text-xl font-semibold text-[#111111]">
                  {autoSync.uploadedCount}
                </p>
              </div>
              <div className="col-span-2 rounded-xl border border-neutral-100 bg-[#FAFAFA] p-4 sm:col-span-1">
                <p className="text-[11px] font-medium text-[#737373]">
                  Waiting
                </p>
                <p className="mt-1.5 text-xl font-semibold text-[#111111]">
                  {autoSync.waitingCount}
                </p>
              </div>
            </div>
          </section>

          {/* Auto Sync Configuration & Activity */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Configuration */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-6 lg:col-span-7">
              <h3 className="text-base font-semibold text-[#111111]">
                Synchronization Rules
              </h3>
              <p className="mt-1 text-xs text-[#737373]">
                Choose whether newly detected Reels upload immediately or wait
                for a scheduled window.
              </p>

              <div className="mt-6 space-y-5">
                {/* Upload mode */}
                <div>
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#737373]">
                    Upload Mode
                  </label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      {
                        value: "immediate",
                        title: "Upload Immediately",
                        desc: "Queue and upload as soon as a new Reel is detected.",
                      },
                      {
                        value: "scheduled",
                        title: "Scheduled Time",
                        desc: "Hold detected Reels and upload at your preferred time.",
                      },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateAutoSync({ mode: opt.value })}
                        className={`rounded-xl border p-4 text-left transition-colors ${
                          autoSync.mode === opt.value
                            ? "border-[#111111] bg-[#FAFAFA]"
                            : "border-neutral-200 bg-white hover:border-neutral-300"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-[#111111]">
                            {opt.title}
                          </span>
                          <span
                            className={`h-3.5 w-3.5 rounded-full border ${
                              autoSync.mode === opt.value
                                ? "border-[4px] border-[#111111] bg-white"
                                : "border-neutral-300"
                            }`}
                          />
                        </div>
                        <p className="mt-1.5 text-xs leading-5 text-[#737373]">
                          {opt.desc}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Interval / Time / Privacy */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="sync-interval"
                      className="mb-1.5 block text-xs font-medium text-[#737373]"
                    >
                      Check Interval
                    </label>
                    <select
                      id="sync-interval"
                      value={autoSync.intervalMinutes}
                      onChange={(e) =>
                        updateAutoSync({
                          intervalMinutes: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111]"
                    >
                      <option value={15}>Every 15 min</option>
                      <option value={30}>Every 30 min</option>
                      <option value={60}>Every 1 hour</option>
                      <option value={360}>Every 6 hours</option>
                    </select>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor="sync-time"
                        className="block text-xs font-medium text-[#737373]"
                      >
                        Preferred Time
                      </label>
                      {autoSync.mode === "scheduled" && (
                        <button
                          type="button"
                          onClick={() =>
                            updateAutoSync({ scheduleTime: getLocalTimeInputValue(0) })
                          }
                          className="text-[11px] font-medium text-[#111111] hover:underline"
                        >
                          Right now
                        </button>
                      )}
                    </div>
                    <input
                      id="sync-time"
                      type="time"
                      value={autoSync.scheduleTime}
                      disabled={autoSync.mode !== "scheduled"}
                      onChange={(e) =>
                        updateAutoSync({ scheduleTime: e.target.value })
                      }
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111] disabled:bg-neutral-50 disabled:text-neutral-400"
                    />
                    <p className="mt-1 text-[11px] text-[#737373]">
                      Time zone: {effectiveTimeZone}
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="sync-privacy"
                      className="mb-1.5 block text-xs font-medium text-[#737373]"
                    >
                      YouTube Privacy
                    </label>
                    <select
                      id="sync-privacy"
                      value={autoSync.defaultPrivacy}
                      onChange={(e) =>
                        updateAutoSync({ defaultPrivacy: e.target.value })
                      }
                      className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111]"
                    >
                      <option value="public">Public</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="private">Private</option>
                    </select>
                  </div>
                </div>

                {/* Metadata preservation notice */}
                <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-4 text-xs leading-5 text-[#737373]">
                  <strong className="font-semibold text-[#111111]">
                    Automatic Metadata Mapping:
                  </strong>{" "}
                  Original Instagram caption becomes the YouTube description,
                  hashtags are extracted as YouTube tags, and titles are derived
                  automatically when no separate title exists.
                  Preferred times use {settings.timezone}.
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={runAutoSyncNow}
                    disabled={isRunningSync || !autoSync.enabled}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50"
                  >
                    <RefreshCw
                      size={15}
                      className={isRunningSync ? "animate-spin" : ""}
                    />
                    {isRunningSync
                      ? "Checking..."
                      : "Run Sync Check Now"}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/migration-history")}
                    className="rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-medium text-[#111111] hover:bg-neutral-50"
                  >
                    View Queue
                  </button>
                </div>
              </div>
            </section>

            {/* Recent Synchronization Activity */}
            <section className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-6 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#111111]">
                  Recent Sync Activity
                </h3>
                <span className="text-xs text-[#737373]">
                  {autoSync.activity.length} events
                </span>
              </div>

              <div className="mt-5 flex-1 divide-y divide-neutral-100">
                {autoSync.activity.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#737373]">
                    No synchronization events yet.
                  </p>
                ) : (
                  autoSync.activity.slice(0, 6).map((item) => (
                    <div key={item.id} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs leading-5 text-[#111111]">
                          {item.message}
                        </p>
                        <StatusBadge status={item.status} showDot={false} />
                      </div>
                      <p className="mt-1 text-[11px] text-[#737373]">
                        {formatDateTime(item.timestamp)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ================= FEATURE B: BULK MIGRATION ================= */}
      {activeTab === "bulk" && (
        <div className="space-y-6">
          {/* Active Bulk Job Control Banner */}
          {activeJobSchedule && (
            <section className="rounded-2xl border border-neutral-200 bg-white p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#111111] text-white">
                    <CalendarClock size={19} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[#111111]">
                        Current Bulk Migration Job
                      </h2>
                      <StatusBadge status={bulkMigration.status} />
                    </div>
                    <p className="mt-1 text-xs text-[#737373]">
                      {activeJobSchedule.totalVideos} videos ·{" "}
                      {activeJobSchedule.dailyLimit}/day limit · Day{" "}
                      {bulkMigration.currentDay} of{" "}
                      {activeJobSchedule.totalDays} · Starts{" "}
                      {activeJobSchedule.days[0]?.dateIso} at{" "}
                      {activeJobSchedule.uploadTime}
                    </p>
                    <p className="mt-1 text-xs text-[#737373]">
                      Scheduled batches run via Celery workers according to your
                      daily limit. Times use {settings.timezone}. Failed uploads
                      can be retried in Migration History.
                    </p>
                  </div>
                </div>

                {/* Pause / Resume / Cancel controls */}
                <div className="flex flex-wrap items-center gap-2">
                  {bulkMigration.status === "running" && (
                    <button
                      type="button"
                      onClick={pauseBulkMigration}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-[#111111] hover:bg-neutral-50"
                    >
                      <Pause size={14} />
                      Pause
                    </button>
                  )}
                  {bulkMigration.status === "paused" && (
                    <button
                      type="button"
                      onClick={resumeBulkMigration}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-3.5 py-2 text-xs font-medium text-white hover:bg-neutral-800"
                    >
                      <Play size={14} />
                      Resume
                    </button>
                  )}
                  {isJobActive && (
                    <button
                      type="button"
                      onClick={cancelBulkMigration}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
                    >
                      <Square size={13} />
                      Cancel
                    </button>
                  )}
                  {(bulkMigration.status === "completed" ||
                    bulkMigration.status === "cancelled") && (
                    <button
                      type="button"
                      onClick={resetBulkMigration}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-[#111111] hover:bg-neutral-50"
                    >
                      <RotateCcw size={14} />
                      Clear Job
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="text-[#737373]">Progress</span>
                  <span className="font-semibold text-[#111111]">
                    {bulkMigration.uploadedCount} /{" "}
                    {activeJobSchedule.totalVideos} uploaded ({bulkProgressPct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                  <div
                    className="h-full rounded-full bg-[#111111] transition-all duration-300"
                    style={{ width: `${bulkProgressPct}%` }}
                  />
                </div>
              </div>
            </section>
          )}

          {/* Setup Form */}
          <form onSubmit={handleStartBulk} className="space-y-6">
            {/* Step 1: Select / Review Videos & Auto-Mapped Metadata */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-[#111111]">
                    1. Selected Videos & Metadata Preview
                  </h3>
                  <p className="mt-1 text-xs text-[#737373]">
                    Original Instagram captions, hashtags, and titles map
                    automatically. Edit derived titles only if needed.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedVideos.length === 0 && videos.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedVideos(videos.map((v) => v.id))
                      }
                      className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-[#111111] hover:bg-neutral-50"
                    >
                      Select All ({videos.length})
                    </button>
                  )}

                  <Link
                    to="/instagram-media"
                    className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-[#111111] hover:bg-neutral-50"
                  >
                    Choose in Media
                  </Link>
                </div>
              </div>

              {selectedVideos.length === 0 ? (
                <div className="mt-6 rounded-xl border border-dashed border-neutral-300 bg-[#FAFAFA] p-10 text-center">
                  <Video size={26} className="mx-auto text-neutral-400" />
                  <h4 className="mt-3 text-sm font-semibold text-[#111111]">
                    No Instagram videos selected yet
                  </h4>
                  <p className="mt-1 text-xs text-[#737373]">
                    Select Reels from Instagram Media to generate your daily
                    migration schedule.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                    <Link
                      to="/instagram-media"
                      className="rounded-xl bg-[#111111] px-4 py-2.5 text-xs font-medium text-white hover:bg-neutral-800"
                    >
                      Browse Instagram Media
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="mt-5 max-h-[380px] space-y-3 overflow-y-auto pr-1">
                  {selectedVideos.map((video) => {
                    const mapped = mapInstagramToYouTube(video, {
                      titleOverride: videoTitleOverrides[video.id] || "",
                      preserveCaption: settings.preserveCaption,
                      autoExtractHashtags: settings.autoExtractHashtags,
                      appendShortsTag: settings.appendShortsTag,
                    });

                    return (
                      <div
                        key={video.id}
                        className="rounded-xl border border-neutral-200 bg-[#FAFAFA] p-4"
                      >
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                          <div className="lg:col-span-5">
                            <div className="mb-1.5 flex items-center justify-between gap-2">
                              <label
                                htmlFor={`title-${video.id}`}
                                className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]"
                              >
                                YouTube Title
                              </label>
                              {mapped.sourceTitleDerived ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#737373]">
                                  <Sparkles size={10} />
                                  Derived from caption
                                </span>
                              ) : (
                                <span className="text-[10px] text-[#737373]">
                                  Original / Edited
                                </span>
                              )}
                            </div>
                            <input
                              id={`title-${video.id}`}
                              type="text"
                              maxLength={100}
                              value={
                                videoTitleOverrides[video.id] ?? mapped.title
                              }
                              onChange={(e) =>
                                updateVideoTitleOverride(
                                  video.id,
                                  e.target.value
                                )
                              }
                              className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-[#111111] outline-none focus:border-[#111111]"
                            />
                            <p className="mt-1.5 text-[11px] text-[#737373]">
                              {video.type} · {video.duration} · {video.date}
                            </p>
                          </div>

                          <div className="lg:col-span-7">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                              Preserved Caption → Description
                            </p>
                            <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#111111]">
                              {mapped.description}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {mapped.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="inline-flex items-center gap-0.5 rounded-md border border-neutral-200 bg-white px-2 py-0.5 text-[11px] text-neutral-700"
                                >
                                  <Hash size={10} className="text-neutral-400" />
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Step 2: Daily Limit & Schedule Configuration */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-6">
              <h3 className="text-base font-semibold text-[#111111]">
                2. Daily Upload Limit & Schedule
              </h3>
              <p className="mt-1 text-xs text-[#737373]">
                Control how many videos upload each day to stay within YouTube
                API quota limits and build a steady posting cadence.
              </p>

              {/* When to start */}
              <div className="mt-6">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#737373]">
                  Start Timing
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    {
                      value: "now",
                      title: "Migrate Now",
                      desc: "Start uploading immediately (Celery picks up Day 1 within ~15 seconds).",
                    },
                    {
                      value: "scheduled",
                      title: "Migrate at Selected Time",
                      desc: `Choose your exact start date and upload time (${effectiveTimeZone}).`,
                    },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setStartMode(opt.value);
                        if (opt.value === "scheduled") {
                          setStartDate(getLocalDateInputValue(0));
                          setUploadTime(getLocalTimeInputValue(5));
                        }
                      }}
                      className={`rounded-xl border p-4 text-left transition-colors ${
                        startMode === opt.value
                          ? "border-[#111111] bg-[#FAFAFA]"
                          : "border-neutral-200 bg-white hover:border-neutral-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[#111111]">
                          {opt.title}
                        </span>
                        <span
                          className={`h-3.5 w-3.5 rounded-full border ${
                            startMode === opt.value
                              ? "border-[4px] border-[#111111] bg-white"
                              : "border-neutral-300"
                          }`}
                        />
                      </div>
                      <p className="mt-1.5 text-xs leading-5 text-[#737373]">
                        {opt.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="daily-limit"
                    className="mb-1.5 block text-xs font-medium text-[#737373]"
                  >
                    Videos per Day
                  </label>
                  <input
                    id="daily-limit"
                    type="number"
                    min={1}
                    max={100}
                    value={dailyLimit}
                    onChange={(e) =>
                      setDailyLimit(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#111111] outline-none focus:border-[#111111]"
                  />
                  <div className="mt-2 flex gap-1.5">
                    {[5, 10, 15, 25].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDailyLimit(preset)}
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                          Number(dailyLimit) === preset
                            ? "border-[#111111] bg-[#111111] text-white"
                            : "border-neutral-200 bg-[#FAFAFA] text-[#737373] hover:text-[#111111]"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="start-date"
                    className="mb-1.5 block text-xs font-medium text-[#737373]"
                  >
                    Starting Date
                  </label>
                  <input
                    id="start-date"
                    type="date"
                    disabled={startMode === "now"}
                    value={effectiveStartDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111] disabled:bg-neutral-50 disabled:text-neutral-400"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="upload-time"
                      className="block text-xs font-medium text-[#737373]"
                    >
                      Preferred Upload Time
                    </label>
                    {startMode === "scheduled" && (
                      <button
                        type="button"
                        onClick={() => {
                          setStartDate(getLocalDateInputValue(0));
                          setUploadTime(getLocalTimeInputValue(0));
                        }}
                        className="text-[11px] font-medium text-[#111111] hover:underline"
                      >
                        Right now
                      </button>
                    )}
                  </div>
                  <input
                    id="upload-time"
                    type="time"
                    disabled={startMode === "now"}
                    value={effectiveUploadTime}
                    onChange={(e) => setUploadTime(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111] disabled:bg-neutral-50 disabled:text-neutral-400"
                  />
                  <p className="mt-1 text-[11px] text-[#737373]">
                    {startMode === "now"
                      ? `Starts right now (${effectiveTimeZone})`
                      : `Time zone: ${effectiveTimeZone}`}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="bulk-privacy"
                    className="mb-1.5 block text-xs font-medium text-[#737373]"
                  >
                    YouTube Privacy
                  </label>
                  <select
                    id="bulk-privacy"
                    value={privacy}
                    onChange={(e) => setPrivacy(e.target.value)}
                    className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111]"
                  >
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </select>
                </div>
              </div>

              {/* Computed summary */}
              <div className="mt-6 grid grid-cols-1 gap-3 rounded-xl border border-neutral-200 bg-[#FAFAFA] p-4 sm:grid-cols-3">
                <div>
                  <p className="text-[11px] font-medium text-[#737373]">
                    Total Selected Videos
                  </p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight text-[#111111]">
                    {schedulePreview.totalVideos}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#737373]">
                    Daily Upload Limit
                  </p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight text-[#111111]">
                    {schedulePreview.dailyLimit}
                    <span className="ml-1 text-xs font-normal text-[#737373]">
                      / day
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#737373]">
                    Estimated Duration
                  </p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight text-[#111111]">
                    {schedulePreview.totalDays}{" "}
                    <span className="text-xs font-normal text-[#737373]">
                      {schedulePreview.totalDays === 1 ? "day" : "days"}
                    </span>
                  </p>
                </div>
              </div>
            </section>

            {/* Step 3: Schedule Preview */}
            {schedulePreview.days.length > 0 && (
              <section className="rounded-2xl border border-neutral-200 bg-white p-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#111111]">
                      3. Generated Schedule Preview
                    </h3>
                    <p className="mt-1 text-xs text-[#737373]">
                      Automatically distributed from Day 1 through Day{" "}
                      {schedulePreview.totalDays} at {uploadTime}.
                    </p>
                  </div>
                  <span className="rounded-full border border-neutral-200 bg-[#FAFAFA] px-3 py-1 text-xs font-medium capitalize text-[#111111]">
                    {privacy}
                  </span>
                </div>

                <div className="mt-5 divide-y divide-neutral-100 rounded-xl border border-neutral-200">
                  {displayedDays.map((day) => {
                    const isOpen = expandedDay === day.dayNumber;
                    return (
                      <div key={day.dayNumber} className="bg-white first:rounded-t-xl last:rounded-b-xl">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDay(isOpen ? null : day.dayNumber)
                          }
                          className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-[#FAFAFA]"
                        >
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="inline-flex h-7 items-center rounded-lg bg-[#111111] px-2.5 text-xs font-semibold text-white">
                              Day {day.dayNumber}
                            </span>
                            <span className="text-sm font-medium text-[#111111]">
                              {day.rangeLabel}
                            </span>
                            <span className="text-xs text-[#737373]">
                              {day.dateLabel} · {day.uploadTime}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-700">
                              {day.count} {day.count === 1 ? "video" : "videos"}
                            </span>
                            {isOpen ? (
                              <ChevronUp size={16} className="text-neutral-400" />
                            ) : (
                              <ChevronDown size={16} className="text-neutral-400" />
                            )}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="border-t border-neutral-100 bg-[#FAFAFA] px-4 py-3">
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {day.videos.slice(0, 10).map((video, idx) => (
                                <div
                                  key={video.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs"
                                >
                                  <span className="truncate font-medium text-[#111111]">
                                    {day.startNumber + idx}.{" "}
                                    {video.title || video.caption.slice(0, 38)}
                                  </span>
                                  <span className="shrink-0 text-[11px] text-[#737373]">
                                    {video.duration}
                                  </span>
                                </div>
                              ))}
                              {day.videos.length > 10 && (
                                <div className="flex items-center px-3 py-2 text-xs text-[#737373]">
                                  +{day.videos.length - 10} more videos in this batch
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {schedulePreview.days.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllDays((prev) => !prev)}
                    className="mt-4 text-xs font-medium text-[#111111] hover:underline"
                  >
                    {showAllDays
                      ? "Show fewer days"
                      : `Show all ${schedulePreview.days.length} scheduled days`}
                  </button>
                )}
              </section>
            )}

            {/* Confirmation & Submit */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-6">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={confirmedRights}
                  onChange={(e) => setConfirmedRights(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-[#111111]"
                />
                <span className="text-sm text-[#737373]">
                  I confirm that I own or have permission to upload these
                  Instagram videos to YouTube.
                </span>
              </label>

              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="inline-flex items-center gap-1.5 text-xs text-[#737373]">
                  <CheckCircle2 size={14} className="text-neutral-400" />
                  Pause, resume, and cancel are available immediately after starting.
                </p>

                <button
                  type="submit"
                  disabled={!confirmedRights || selectedVideos.length === 0 || isJobActive || !bothConnected}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#111111] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <UploadCloud size={17} />
                  Start Bulk Migration
                </button>
              </div>
            </section>
          </form>
        </div>
      )}
    </div>
  );
}

export default StartMigration;
