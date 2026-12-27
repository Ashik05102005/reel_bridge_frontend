import assert from "node:assert/strict";
import test from "node:test";
import {
  formatDurationSeconds,
  mapAccountsFromApi,
  mapAutoSyncFromApi,
  mapBulkJobFromApi,
  mapHistoryItemFromApi,
  mapSettingsFromApi,
  mapSettingsToApi,
  mapVideoFromApi,
} from "../src/utils/apiMappers.js";

test("maps connected accounts by platform preferring active records", () => {
  const prev = {
    instagram: { username: "@fallback", connected: false },
    youtube: { channelName: "Fallback", channelHandle: "@fb", connected: false },
  };
  const mapped = mapAccountsFromApi(
    [
      { id: "ig-old", platform: "instagram", connected: false, display_name: "@old" },
      { id: "ig-live", platform: "instagram", connected: true, display_name: "@studio", updated_at: "2026-12-24T10:00:00Z" },
      { id: "yt-live", platform: "youtube", connected: true, display_name: "Studio Shorts", external_id: "UC123", created_at: "2026-12-23T10:00:00Z" },
    ],
    prev
  );

  assert.equal(mapped.instagram.id, "ig-live");
  assert.equal(mapped.instagram.connected, true);
  assert.equal(mapped.instagram.username, "@studio");
  assert.equal(mapped.youtube.id, "yt-live");
  assert.equal(mapped.youtube.channelName, "Studio Shorts");
  assert.equal(mapped.youtube.channelHandle, "UC123");
});

test("maps video duration, type, and migrated flag", () => {
  assert.equal(formatDurationSeconds(85), "01:25");
  assert.equal(formatDurationSeconds(null), "");
  assert.equal(formatDurationSeconds(0), "");
  const mapped = mapVideoFromApi(
    {
      id: "vid-1",
      account: "ig-1",
      external_id: "179001",
      title: "",
      caption: "Hello #reels",
      published_at: "2026-12-20T09:15:00Z",
      duration_seconds: 42,
      media_type: "REEL",
    },
    new Set(["vid-1"])
  );

  assert.equal(mapped.type, "Reel");
  assert.equal(mapped.duration, "00:42");
  assert.equal(mapped.date, "2026-12-20");
  assert.equal(mapped.aspectRatio, "9:16");
  assert.equal(mapped.views, null);
  assert.equal(mapped.migrated, true);
});

test("maps auto sync, bulk job, and history items accurately", () => {
  const auto = mapAutoSyncFromApi(
    {
      id: "cfg-1",
      instagram_account: "ig-1",
      youtube_account: "yt-1",
      enabled: true,
      scheduled: true,
      interval_minutes: 30,
      schedule_time: "08:30:00",
      privacy: "unlisted",
      last_checked_at: "2026-12-24T08:00:00Z",
    },
    { intervalMinutes: 60, scheduleTime: "09:00", defaultPrivacy: "private" }
  );
  assert.equal(auto.id, "cfg-1");
  assert.equal(auto.mode, "scheduled");
  assert.equal(auto.scheduleTime, "08:30");

  const job = mapBulkJobFromApi(
    {
      id: "job-1",
      instagram_account: "ig-1",
      youtube_account: "yt-1",
      status: "pending",
      daily_limit: 5,
      total_videos: 12,
      uploaded_count: 5,
      failed_count: 1,
      pending_count: 6,
      timezone: "Asia/Kolkata",
      starts_at: "2026-12-25T10:15:00Z",
      privacy: "public",
    },
    { startDate: "2026-12-24", uploadTime: "09:00" }
  );
  assert.equal(job.status, "scheduled");
  assert.equal(job.startDate, "2026-12-25");
  assert.equal(job.uploadTime, "15:45");
  assert.equal(job.uploadedCount, 5);
  assert.equal(job.schedule.totalVideos, 12);
  assert.equal(job.schedule.totalDays, 3);
  assert.equal(job.currentDay, 2);

  const settingsPayload = mapSettingsToApi({ defaultPrivacy: "public", appendShortsTag: false, timezone: "Asia/Kolkata" });
  assert.deepEqual(settingsPayload, { default_privacy: "public", append_shorts_tag: false, timezone: "Asia/Kolkata" });
  const mappedSettings = mapSettingsFromApi(settingsPayload, { defaultPrivacy: "unlisted", appendShortsTag: true, timezone: "UTC" });
  assert.equal(mappedSettings.defaultPrivacy, "public");
  assert.equal(mappedSettings.appendShortsTag, false);
  assert.equal(mappedSettings.timezone, "Asia/Kolkata");

  const history = mapHistoryItemFromApi(
    {
      id: "item-1",
      video: "vid-1",
      source: "auto_sync",
      status: "review",
      title: "Sample",
      description: "Caption",
      tags: ["reels"],
      privacy: "private",
      progress: 80,
      created_at: "2026-12-24T09:00:00Z",
    },
    new Map([["vid-1", { duration: "00:42", type: "Reel" }]])
  );
  assert.equal(history.source, "Auto Sync");
  assert.equal(history.status, "failed");
  assert.match(history.error, /manual review/i);
});
