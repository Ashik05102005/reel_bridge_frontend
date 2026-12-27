import { dateInTimeZone, isValidTimeZone } from "./timeZone.js";

/**
 * Pure mappers translating Django REST Framework snake_case payloads
 * into the React frontend state shape.
 */

function timeInTimeZone(isoString, timeZone) {
  const timestamp = new Date(isoString).getTime();
  if (!Number.isFinite(timestamp)) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(timestamp);
    const map = Object.fromEntries(parts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
    return `${map.hour}:${map.minute}`;
  } catch {
    return "";
  }
}

export function formatDurationSeconds(seconds) {
  if (seconds === null || seconds === undefined || seconds === "") return "";
  const numeric = Number(seconds);
  if (!Number.isFinite(numeric) || numeric <= 0) return "";
  const total = Math.round(numeric);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function mapAccountsFromApi(apiAccounts = [], previousAccounts) {
  const igRecord = apiAccounts.find((a) => a.platform === "instagram" && a.connected)
    || apiAccounts.find((a) => a.platform === "instagram");
  const ytRecord = apiAccounts.find((a) => a.platform === "youtube" && a.connected)
    || apiAccounts.find((a) => a.platform === "youtube");

  return {
    instagram: {
      ...previousAccounts.instagram,
      id: igRecord?.id || null,
      connected: Boolean(igRecord?.connected),
      username: igRecord?.display_name || igRecord?.external_id || previousAccounts.instagram.username,
      connectedAt: igRecord?.connected ? igRecord.updated_at || igRecord.created_at : null,
    },
    youtube: {
      ...previousAccounts.youtube,
      id: ytRecord?.id || null,
      connected: Boolean(ytRecord?.connected),
      channelName: ytRecord?.display_name || previousAccounts.youtube.channelName,
      channelHandle: ytRecord?.external_id || previousAccounts.youtube.channelHandle,
      connectedAt: ytRecord?.connected ? ytRecord.updated_at || ytRecord.created_at : null,
    },
  };
}

export function mapVideoFromApi(video, migratedIds = new Set()) {
  const mediaType = (video.media_type || "").toLowerCase();
  const isReel = mediaType.includes("reel");
  const publishedDate = video.published_at || video.created_at || "";

  return {
    id: video.id,
    accountId: video.account,
    igMediaId: video.external_id,
    title: video.title || "",
    caption: video.caption || "",
    date: publishedDate ? publishedDate.split("T")[0] : "",
    duration: formatDurationSeconds(video.duration_seconds),
    type: isReel ? "Reel" : "Video",
    views: typeof video.views === "number" ? video.views : null,
    likes: typeof video.likes === "number" ? video.likes : null,
    aspectRatio: isReel ? "9:16" : "16:9",
    thumbnailUrl: video.thumbnail_url || "",
    permalink: video.permalink || "",
    migrated: migratedIds.has(video.id),
  };
}

export function mapAutoSyncFromApi(config, previousAutoSync) {
  if (!config) {
    return { ...previousAutoSync, id: null, enabled: false };
  }

  return {
    ...previousAutoSync,
    id: config.id,
    instagramAccountId: config.instagram_account,
    youtubeAccountId: config.youtube_account,
    enabled: Boolean(config.enabled),
    mode: config.scheduled ? "scheduled" : "immediate",
    intervalMinutes: config.interval_minutes || previousAutoSync.intervalMinutes,
    scheduleTime: (config.schedule_time || previousAutoSync.scheduleTime || "09:00").slice(0, 5),
    defaultPrivacy: config.privacy || previousAutoSync.defaultPrivacy,
    lastSyncAt: config.last_checked_at || previousAutoSync.lastSyncAt,
    nextSyncAt: config.enabled ? config.last_checked_at || null : null,
  };
}

export function mapBulkJobFromApi(job, previousBulk) {
  if (!job) {
    return { ...previousBulk, jobId: null, status: "idle", schedule: null };
  }

  const startsAt = job.starts_at || "";
  const jobZone = isValidTimeZone(job.timezone)
    ? job.timezone
    : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const startsMs = startsAt ? new Date(startsAt).getTime() : NaN;
  const startDate = Number.isFinite(startsMs)
    ? dateInTimeZone(startsMs, jobZone)
    : previousBulk.startDate;
  const uploadTime = Number.isFinite(startsMs)
    ? timeInTimeZone(startsAt, jobZone) || previousBulk.uploadTime
    : previousBulk.uploadTime;

  const totalVideos = Number(job.total_videos) || 0;
  const uploadedCount = Number(job.uploaded_count) || 0;
  const dailyLimit = Number(job.daily_limit) || previousBulk.dailyLimit || 1;
  const totalDays = totalVideos > 0 ? Math.ceil(totalVideos / dailyLimit) : 0;
  const currentDay = totalDays > 0
    ? Math.min(totalDays, Math.floor(uploadedCount / dailyLimit) + 1)
    : 0;

  return {
    ...previousBulk,
    jobId: job.id,
    instagramAccountId: job.instagram_account,
    youtubeAccountId: job.youtube_account,
    status: job.status === "pending" ? "scheduled" : job.status,
    dailyLimit,
    startDate,
    uploadTime,
    privacy: job.privacy,
    uploadedCount,
    failedCount: Number(job.failed_count) || 0,
    pendingCount: Number(job.pending_count) || 0,
    currentDay,
    schedule: totalVideos > 0
      ? {
          totalVideos,
          dailyLimit,
          totalDays,
          uploadTime,
          privacy: job.privacy,
          days: [{ dateIso: startDate, uploadTime }],
        }
      : previousBulk.schedule,
  };
}

export function mapSettingsFromApi(apiSettings, previousSettings) {
  if (!apiSettings) return previousSettings;
  return {
    ...previousSettings,
    defaultPrivacy: apiSettings.default_privacy ?? previousSettings.defaultPrivacy,
    preserveCaption: apiSettings.preserve_caption ?? previousSettings.preserveCaption,
    autoExtractHashtags: apiSettings.auto_extract_hashtags ?? previousSettings.autoExtractHashtags,
    appendShortsTag: apiSettings.append_shorts_tag ?? previousSettings.appendShortsTag,
    requireRightsConfirmation: apiSettings.require_rights_confirmation ?? previousSettings.requireRightsConfirmation,
    syncIntervalMinutes: apiSettings.sync_interval_minutes ?? previousSettings.syncIntervalMinutes,
    defaultSyncMode: apiSettings.default_sync_mode ?? previousSettings.defaultSyncMode,
    timezone: apiSettings.timezone || previousSettings.timezone,
    notifyOnFailure: apiSettings.notify_on_failure ?? previousSettings.notifyOnFailure,
    notifyOnBatchComplete: apiSettings.notify_on_batch_complete ?? previousSettings.notifyOnBatchComplete,
  };
}

export function mapSettingsToApi(patch = {}) {
  const payload = {};
  if (patch.defaultPrivacy !== undefined) payload.default_privacy = patch.defaultPrivacy;
  if (patch.preserveCaption !== undefined) payload.preserve_caption = patch.preserveCaption;
  if (patch.autoExtractHashtags !== undefined) payload.auto_extract_hashtags = patch.autoExtractHashtags;
  if (patch.appendShortsTag !== undefined) payload.append_shorts_tag = patch.appendShortsTag;
  if (patch.requireRightsConfirmation !== undefined) payload.require_rights_confirmation = patch.requireRightsConfirmation;
  if (patch.syncIntervalMinutes !== undefined) payload.sync_interval_minutes = patch.syncIntervalMinutes;
  if (patch.defaultSyncMode !== undefined) payload.default_sync_mode = patch.defaultSyncMode;
  if (patch.timezone !== undefined) payload.timezone = patch.timezone;
  if (patch.notifyOnFailure !== undefined) payload.notify_on_failure = patch.notifyOnFailure;
  if (patch.notifyOnBatchComplete !== undefined) payload.notify_on_batch_complete = patch.notifyOnBatchComplete;
  return payload;
}

export function mapHistoryItemFromApi(item, videoMap = new Map()) {
  const video = videoMap.get(item.video);
  const sourceLabel = item.source === "auto_sync" ? "Auto Sync" : "Bulk Migration";

  return {
    id: item.id,
    videoId: item.video,
    bulkJobId: item.bulk_job || null,
    title: item.title || video?.title || "Untitled video",
    caption: item.description || video?.caption || "",
    tags: Array.isArray(item.tags) ? item.tags : [],
    source: sourceLabel,
    privacy: item.privacy || "private",
    status: item.status === "review" ? "failed" : item.status,
    progress: Number(item.progress) || 0,
    timestamp: item.uploaded_at || item.scheduled_at || item.created_at,
    youtubeId: item.youtube_video_id || null,
    error: item.error || (item.status === "review" ? "Upload needs manual review on YouTube." : null),
    duration: video?.duration || "",
    type: video?.type || "Video",
    attempts: item.attempts || 0,
    staged: Boolean(item.staged_at),
  };
}
