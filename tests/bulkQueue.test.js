import test from "node:test";
import assert from "node:assert/strict";
import { generateMigrationSchedule } from "../src/utils/metadata.js";
import {
  cancelBulkQueue,
  completeBulkQueueDay,
  createBulkQueueItems,
  restoreLegacyBulkQueue,
} from "../src/utils/bulkQueue.js";

const settings = { preserveCaption: true, autoExtractHashtags: true, appendShortsTag: true };
const videos = Array.from({ length: 100 }, (_, index) => ({
  id: index + 1, title: `Video ${index + 1}`, caption: "A caption #travel", type: "Reel",
}));
const schedule = generateMigrationSchedule(videos, {
  dailyLimit: 10, startDate: "2026-12-24", uploadTime: "10:30", privacy: "unlisted",
});
const queue = createBulkQueueItems(schedule, {
  jobId: "job-1", settings, titleOverrides: { 1: "Edited title" }, timestamp: "2026-12-24T00:00:00Z",
});

test("queues every video with its own scheduled day and mapped metadata", () => {
  assert.equal(schedule.totalDays, 10);
  assert.equal(queue.length, 100);
  assert.equal(new Set(queue.map((item) => item.id)).size, 100);
  assert.equal(queue[0].title, "Edited title");
  assert.equal(queue[0].caption, "A caption #travel\n\n#Shorts");
  assert.deepEqual(queue[0].tags, ["travel", "Shorts"]);
  assert.equal(queue[10].scheduledAt, "2026-12-25T10:30:00");
  assert.equal(queue[99].batchDay, 10);
  assert.ok(queue.every((item) => item.status === "pending"));
});

test("advancing a day only completes that job and batch", () => {
  const other = { ...queue[0], id: "other", bulkJobId: "job-2" };
  const updated = completeBulkQueueDay([...queue, other], "job-1", 1);
  assert.equal(updated.filter((item) => item.status === "uploaded").length, 10);
  assert.equal(updated[10].status, "pending");
  assert.equal(updated.at(-1).status, "pending");
  assert.deepEqual(completeBulkQueueDay(updated, "job-1", 1), updated);
  const cancelled = cancelBulkQueue(updated, "job-1");
  assert.equal(cancelled.filter((item) => item.status === "cancelled").length, 90);
  assert.equal(cancelled.filter((item) => item.status === "uploaded").length, 10);
  assert.equal(cancelled.at(-1).status, "pending");
});

test("restores a saved active job without duplicating old history", () => {
  const oldItem = { id: "old-1", videoId: 1, source: "Bulk Migration", status: "uploaded", timestamp: "start" };
  const state = {
    settings, videoTitleOverrides: {}, history: [oldItem],
    bulkMigration: { jobId: "job-1", startedAt: "start", status: "paused", schedule },
  };
  const restored = restoreLegacyBulkQueue(state);
  assert.equal(restored.history.length, 100);
  assert.equal(restored.history[0].id, "old-1");
  assert.equal(restored.bulkMigration.uploadedCount, 1);
  assert.equal(restored.bulkMigration.status, "paused");
  assert.equal(restoreLegacyBulkQueue(restored), restored);
});
