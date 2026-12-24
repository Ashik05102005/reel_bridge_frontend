/**
 * Pure mappers translating Django REST Framework snake_case payloads
 * into the React frontend state shape.
 */

export function formatDurationSeconds(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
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
    views: 0,
    likes: 0,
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
  const startDate = startsAt ? startsAt.split("T")[0] : previousBulk.startDate;
  const uploadTime = startsAt && startsAt.includes("T")
    ? startsAt.split("T")[1].slice(0, 5)
    : previousBulk.uploadTime;

  return {
    ...previousBulk,
    jobId: job.id,
    instagramAccountId: job.instagram_account,
    youtubeAccountId: job.youtube_account,
    status: job.status === "pending" ? "scheduled" : job.status,
    dailyLimit: job.daily_limit,
    startDate,
    uploadTime,
    privacy: job.privacy,
  };
}

export function mapHistoryItemFromApi(item, videoMap = new Map()) {
  const video = videoMap.get(item.video);
  const sourceLabel = item.source === "auto" ? "Auto Sync" : "Bulk Migration";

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
    duration: video?.duration || "00:00",
    type: video?.type || "Video",
    attempts: item.attempts || 0,
  };
}
