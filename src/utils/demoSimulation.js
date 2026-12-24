import { mapInstagramToYouTube } from "./metadata.js";
import { dateInTimeZone, isValidTimeZone, nextTimeInZone, zonedDateTimeToIso } from "./timeZone.js";

export const DEMO_TIMING = {
  pollMs: 5_000,
  publishMs: 20_000,
  scheduledWaitMs: 12_000,
  batchWaitMs: 15_000,
  uploadMs: 4_000,
};

export function demoPollMs(intervalMinutes) {
  return ({ 15: 2_000, 30: 3_000, 60: 5_000, 360: 10_000 })[intervalMinutes] || DEMO_TIMING.pollMs;
}

export function createDemoClock(videos) {
  return {
    publishedCount: 0,
    seenVideoIds: videos.map((video) => video.id),
    nextPublishAt: null,
    nextPollAt: null,
  };
}

export function configureDemoClock(clock, enabled, now, intervalMinutes = 60) {
  return {
    ...clock,
    nextPublishAt: enabled ? now + DEMO_TIMING.publishMs : null,
    nextPollAt: enabled ? now + demoPollMs(intervalMinutes) : null,
  };
}

export function firstBulkReadyAt(startDate, uploadTime, now, timeZone) {
  const today = isValidTimeZone(timeZone) ? dateInTimeZone(now, timeZone) : getLocalDateInputValueFromTimestamp(now);
  if (startDate > today) {
    const scheduled = new Date(zonedDateTimeToIso(startDate, uploadTime, timeZone)).getTime();
    if (Number.isFinite(scheduled)) return scheduled;
  }
  return now + 3_000;
}

function getLocalDateInputValueFromTimestamp(now) {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addActivity(autoSync, message, status, now) {
  return {
    ...autoSync,
    activity: [{ id: `act-${now}-${autoSync.activity.length}`, message, status, timestamp: new Date(now).toISOString() }, ...autoSync.activity].slice(0, 12),
  };
}

const demoTopics = ["City lights walk", "Coffee brewing notes", "Coastal trail views", "Studio setup tour", "Weekend market visit"];

// Publishing is independent of detection, so a Reel can be published while sync is off.
export function publishDemoReel(state, now) {
  const count = state.demoClock.publishedCount + 1;
  const title = demoTopics[(count - 1) % demoTopics.length];
  const id = `demo-reel-${count}`;
  const video = {
    id, igMediaId: id, title,
    caption: `${title} from the demo studio. #reels #creatorlife #shorts`,
    date: getLocalDateInputValueFromTimestamp(now), duration: "00:42", type: "Reel",
    views: 0, likes: 0, aspectRatio: "9:16", thumbLabel: `Demo Reel ${count}`,
    migrated: false, demoPublished: true,
  };
  return {
    ...state,
    videos: [video, ...state.videos],
    accounts: { ...state.accounts, instagram: { ...state.accounts.instagram, eligibleMediaCount: state.videos.length + 1 } },
    demoClock: { ...state.demoClock, publishedCount: count },
  };
}

export function checkDemoAutoSync(state, now) {
  if (!state.autoSync.enabled || !state.accounts.instagram.connected || !state.accounts.youtube.connected) return state;
  const seen = new Set(state.demoClock.seenVideoIds);
  const fresh = state.videos.filter((video) => !seen.has(video.id));
  const used = new Set(state.history.map((item) => item.videoId));
  const items = [];
  for (const video of fresh) {
    seen.add(video.id);
    if (used.has(video.id)) continue;
    used.add(video.id);
    const mapped = mapInstagramToYouTube(video, {
      titleOverride: state.videoTitleOverrides[video.id] || "",
      ...state.settings,
    });
    const scheduled = state.autoSync.mode === "scheduled";
    items.push({
      id: `auto-${video.id}`, videoId: video.id, title: mapped.title,
      caption: mapped.description, tags: mapped.tags, source: "Auto Sync",
      privacy: state.autoSync.defaultPrivacy, status: "pending", progress: 0,
      timestamp: new Date(now).toISOString(), youtubeId: null, error: null,
      duration: video.duration, type: video.type, attempts: 0,
      demoShouldFail: video.demoPublished && Number(String(video.id).split("-").at(-1)) % 3 === 0,
      scheduledAt: scheduled ? nextTimeInZone(now, state.autoSync.scheduleTime, state.settings.timezone) : null,
      demoReadyAt: now + (scheduled ? DEMO_TIMING.scheduledWaitMs : 0),
    });
  }
  const nextPollAt = now + demoPollMs(state.autoSync.intervalMinutes);
  let autoSync = { ...state.autoSync, lastSyncAt: new Date(now).toISOString(), nextSyncAt: new Date(nextPollAt).toISOString(), detectedCount: state.autoSync.detectedCount + fresh.length };
  if (fresh.length) {
    autoSync = addActivity(autoSync, `Detected ${fresh.length} demo Reel(s); ${items.length} added to the queue.`, items.length ? "pending" : "idle", now);
  }
  return {
    ...state, autoSync, history: [...items, ...state.history],
    demoClock: { ...state.demoClock, seenVideoIds: [...seen], nextPollAt },
  };
}

function bulkBlocked(item, job, now) {
  if (!item.bulkJobId || item.bulkJobId !== job.jobId) return false;
  return job.status !== "running" || item.batchDay !== job.currentDay || now < (job.nextBatchAt || 0);
}

function uploadBlocked(item, state, now) {
  return bulkBlocked(item, state.bulkMigration, now) ||
    (item.source === "Auto Sync" && !state.autoSync.enabled && !item.manualRetry);
}

// A single queue drives both sources. Time is supplied explicitly for repeatable tests.
export function advanceDemoSimulation(state, now) {
  let next = state;
  if (next.autoSync.enabled && next.accounts.instagram.connected && next.accounts.youtube.connected) {
    if (!next.demoClock.nextPublishAt || now >= next.demoClock.nextPublishAt) {
      next = publishDemoReel(next, now);
      next = { ...next, demoClock: { ...next.demoClock, nextPublishAt: now + DEMO_TIMING.publishMs } };
    }
    if (!next.demoClock.nextPollAt || now >= next.demoClock.nextPollAt) next = checkDemoAutoSync(next, now);
  }

  if (!next.accounts.youtube.connected) return next;

  const job = next.bulkMigration;
  let changed = false;
  let active = next.history.filter((item) => item.status === "processing" && !uploadBlocked(item, next, now)).length;
  const events = [];
  const notices = [];
  let history = next.history.map((item) => {
    if (uploadBlocked(item, next, now)) return item;
    if (item.status === "processing") {
      const elapsed = Math.max(0, Math.min(1_000, now - (item.demoUpdatedAt ?? now - 1_000)));
      const progress = Math.min(100, (item.progress || 0) + elapsed * 90 / DEMO_TIMING.uploadMs);
      changed = true;
      if (progress >= 100) {
        active -= 1;
        const failed = item.demoShouldFail && (item.attempts || 1) === 1;
        if (item.source === "Auto Sync") events.push({ title: item.title, failed });
        if (failed) {
          if (next.settings.notifyOnFailure) notices.push({
            id: `failure-${item.id}-${item.attempts || 1}`, message: `Demo upload failed for "${item.title}".`, timestamp: new Date(now).toISOString(),
          });
          return { ...item, status: "failed", progress: 75, error: "Simulated upload failure. Retry to upload successfully." };
        }
        return { ...item, status: "uploaded", progress: 100, youtubeId: `demo-yt-${item.id}`, error: null };
      }
      return { ...item, progress: Math.round(progress * 100) / 100, demoUpdatedAt: now };
    }
    if (item.status === "pending" && active < 2 && now >= (item.demoReadyAt || 0)) {
      active += 1;
      changed = true;
      return { ...item, status: "processing", progress: 10, attempts: (item.attempts || 0) + 1, demoUpdatedAt: now };
    }
    return item;
  });
  if (!changed) history = next.history;
  let bulkMigration = job;
  if (job.status === "running") {
    const items = history.filter((item) => item.bulkJobId === job.jobId);
    const remaining = items.filter((item) => ["pending", "processing"].includes(item.status));
    const uploadedCount = items.filter((item) => item.status === "uploaded").length;
    const currentRemaining = remaining.some((item) => item.batchDay === job.currentDay);
    if (items.length && !currentRemaining && next.settings.notifyOnBatchComplete) {
      notices.push({
        id: `batch-${job.jobId}-${job.currentDay}`,
        message: `Demo bulk day ${job.currentDay} finished.`, timestamp: new Date(now).toISOString(),
      });
    }
    if (items.length && !remaining.length) {
      bulkMigration = { ...job, uploadedCount, status: "completed" };
    } else if (items.length && !currentRemaining && remaining.length) {
      bulkMigration = { ...job, uploadedCount, currentDay: Math.min(...remaining.map((item) => item.batchDay)), nextBatchAt: now + DEMO_TIMING.batchWaitMs };
    } else if (uploadedCount !== job.uploadedCount) {
      bulkMigration = { ...job, uploadedCount };
    }
  }
  if (!changed && bulkMigration === job) return next;
  const uploadedIds = new Set(history.filter((item) => item.status === "uploaded").map((item) => item.videoId));
  const videos = next.videos.map((video) => uploadedIds.has(video.id) && !video.migrated ? { ...video, migrated: true } : video);
  let autoSync = next.autoSync;
  for (const event of events) {
    autoSync = addActivity(autoSync, `Demo upload ${event.failed ? "failed for" : "completed for"} "${event.title}".`, event.failed ? "failed" : "uploaded", now);
  }
  const notifications = [...notices.filter((notice) => !(next.notifications || []).some((old) => old.id === notice.id)), ...(next.notifications || [])].slice(0, 30);
  return { ...next, history, bulkMigration, videos, autoSync, notifications };
}

export function retryDemoUpload(state, itemId, now) {
  const item = state.history.find((entry) => entry.id === itemId);
  if (!item || item.status !== "failed") return state;
  const job = state.bulkMigration;
  const isCurrentBulk = item.bulkJobId && item.bulkJobId === job.jobId;
  if (isCurrentBulk && job.status === "cancelled") return state;
  return {
    ...state,
    history: state.history.map((entry) => entry.id === itemId ? {
      ...entry, status: "pending", progress: 0, error: null, timestamp: new Date(now).toISOString(),
      attempts: Math.max(1, entry.attempts || 0), demoReadyAt: now, manualRetry: true,
    } : entry),
    bulkMigration: isCurrentBulk && ["completed", "running", "paused"].includes(job.status)
      ? { ...job, status: job.status === "completed" ? "running" : job.status,
          currentDay: Math.min(job.currentDay || item.batchDay, item.batchDay), nextBatchAt: now }
      : job,
  };
}
