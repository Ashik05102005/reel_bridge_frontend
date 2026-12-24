import { mapInstagramToYouTube } from "./metadata.js";
import { isValidTimeZone, zonedDateTimeToIso } from "./timeZone.js";

// Create one history entry per scheduled video, including future days.
export function createBulkQueueItems(schedule, { jobId, settings, titleOverrides = {}, timestamp }) {
  let index = 0;
  return schedule.days.flatMap((day) => day.videos.map((video) => {
    const itemIndex = index++;
    const mapped = mapInstagramToYouTube(video, {
      titleOverride: titleOverrides[video.id] || "",
      preserveCaption: settings.preserveCaption,
      autoExtractHashtags: settings.autoExtractHashtags,
      appendShortsTag: settings.appendShortsTag,
    });
    return {
      id: `${jobId}-${itemIndex}`,
      bulkJobId: jobId,
      batchDay: day.dayNumber,
      scheduledAt: isValidTimeZone(settings.timezone)
        ? zonedDateTimeToIso(day.dateIso, day.uploadTime, settings.timezone)
        : `${day.dateIso}T${day.uploadTime}:00`,
      videoId: video.id,
      title: mapped.title,
      caption: mapped.description,
      tags: mapped.tags,
      source: "Bulk Migration",
      privacy: schedule.privacy,
      status: "pending",
      progress: 0,
      attempts: 0,
      demoShouldFail: (itemIndex + 1) % 5 === 0,
      timestamp,
      youtubeId: null,
      error: null,
      duration: video.duration || "00:45",
      type: video.type || "Reel",
    };
  }));
}

export function completeBulkQueueDay(history, jobId, dayNumber) {
  return history.map((item) =>
    item.bulkJobId === jobId && item.batchDay === dayNumber && ["pending", "processing"].includes(item.status)
      ? { ...item, status: "uploaded", progress: 100, youtubeId: `demo-yt-${item.id}` }
      : item
  );
}

export function cancelBulkQueue(history, jobId) {
  return history.map((item) =>
    item.bulkJobId === jobId && ["pending", "processing", "failed"].includes(item.status)
      ? { ...item, status: "cancelled", progress: 0 }
      : item
  );
}

// Restore the remaining batches for active jobs saved by the earlier demo.
export function restoreLegacyBulkQueue(state) {
  const job = state.bulkMigration;
  if (!["running", "paused"].includes(job.status) || !job.jobId || !job.startedAt ||
      !Array.isArray(job.schedule?.days) || state.history.some((item) => item.bulkJobId === job.jobId)) {
    return state;
  }
  const previous = new Map(state.history
    .filter((item) => item.source === "Bulk Migration" && item.timestamp === job.startedAt)
    .map((item) => [item.videoId, item]));
  const queue = createBulkQueueItems(job.schedule, {
    jobId: job.jobId,
    settings: state.settings,
    titleOverrides: state.videoTitleOverrides,
    timestamp: job.startedAt,
  }).map((item) => {
    const old = previous.get(item.videoId);
    return old ? { ...item, ...old, bulkJobId: job.jobId, batchDay: item.batchDay, scheduledAt: item.scheduledAt } : item;
  });
  const uploadedCount = queue.filter((item) => item.status === "uploaded").length;
  const nextDay = queue.find((item) => item.status !== "uploaded")?.batchDay;
  const oldIds = new Set([...previous.values()].map((item) => item.id));
  return {
    ...state,
    history: [...queue, ...state.history.filter((item) => !oldIds.has(item.id))],
    bulkMigration: {
      ...job,
      uploadedCount,
      currentDay: nextDay || job.schedule.totalDays,
      status: nextDay ? job.status : "completed",
    },
  };
}
