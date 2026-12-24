import test from "node:test";
import assert from "node:assert/strict";
import {
  advanceDemoSimulation, checkDemoAutoSync, configureDemoClock, createDemoClock,
  DEMO_TIMING, firstBulkReadyAt, publishDemoReel, retryDemoUpload,
} from "../src/utils/demoSimulation.js";
import { cancelBulkQueue, createBulkQueueItems } from "../src/utils/bulkQueue.js";
import { generateMigrationSchedule } from "../src/utils/metadata.js";

const start = new Date(2026, 11, 24, 10, 0).getTime();
const settings = { preserveCaption: true, autoExtractHashtags: true, appendShortsTag: true };
function fixture() {
  const videos = [{ id: 1, title: "Original", caption: "Original #reels", type: "Reel" }];
  return {
    videos, settings, videoTitleOverrides: {}, history: [],
    accounts: { instagram: { connected: true }, youtube: { connected: true } },
    autoSync: { enabled: false, mode: "immediate", scheduleTime: "09:00", defaultPrivacy: "unlisted", detectedCount: 0, activity: [] },
    bulkMigration: { status: "idle", jobId: null },
    demoClock: createDemoClock(videos),
  };
}
function enable(state) {
  return { ...state, autoSync: { ...state.autoSync, enabled: true }, demoClock: configureDemoClock(state.demoClock, true, start) };
}
function tick(state, from, to) {
  for (let now = from; now <= to; now += 1000) state = advanceDemoSimulation(state, now);
  return state;
}

test("publishing while disabled waits for enabled detection and never queues twice", () => {
  let state = publishDemoReel(fixture(), start);
  assert.equal(advanceDemoSimulation(state, start + 30_000), state);
  assert.equal(checkDemoAutoSync(state, start).history.length, 0);
  state = checkDemoAutoSync(enable(state), start);
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0].status, "pending");
  assert.ok(state.history[0].tags.includes("reels"));
  state = checkDemoAutoSync(state, start + 1000);
  assert.equal(state.history.length, 1);
  assert.equal(state.autoSync.detectedCount, 1);
});

test("automatic publishing, polling and uploading survive a storage round trip", () => {
  let state = enable(fixture());
  state = tick(state, start, start + DEMO_TIMING.publishMs);
  assert.equal(state.videos.length, 2);
  assert.equal(state.history.length, 1);
  state = JSON.parse(JSON.stringify(state));
  state = tick(state, start + 21_000, start + 26_000);
  assert.equal(state.history[0].status, "uploaded");
  assert.equal(state.videos[0].migrated, true);
});

test("scheduled uploads wait, disabled sync freezes them, and retries succeed after failure", () => {
  let state = enable(fixture());
  state = { ...state, autoSync: { ...state.autoSync, mode: "scheduled" } };
  for (let i = 0; i < 3; i++) state = publishDemoReel(state, start);
  state = checkDemoAutoSync(state, start);
  const failingId = state.history.find((item) => item.demoShouldFail).id;
  state = advanceDemoSimulation(state, start + 1000);
  assert.ok(state.history.every((item) => item.status === "pending"));
  state = { ...state, autoSync: { ...state.autoSync, enabled: false } };
  state = advanceDemoSimulation(state, start + 15_000);
  assert.ok(state.history.every((item) => item.status === "pending"));
  state = { ...state, autoSync: { ...state.autoSync, enabled: true } };
  state = tick(state, start + 16_000, start + 30_000);
  assert.equal(state.history.find((item) => item.id === failingId).status, "failed");
  state = retryDemoUpload(state, failingId, start + 31_000);
  state = tick(state, start + 31_000, start + 37_000);
  assert.equal(state.history.find((item) => item.id === failingId).status, "uploaded");
  assert.equal(state.history.find((item) => item.id === failingId).attempts, 2);
});

test("bulk batches respect pause and cancellation while Auto Sync continues", () => {
  let state = enable(fixture());
  const videos = Array.from({ length: 4 }, (_, i) => ({ id: i + 10, title: `Bulk ${i}`, caption: "#test", type: "Reel" }));
  const schedule = generateMigrationSchedule(videos, { dailyLimit: 2, startDate: "2026-12-24", uploadTime: "10:00" });
  const queue = createBulkQueueItems(schedule, { jobId: "bulk-1", settings, timestamp: new Date(start).toISOString() });
  state = { ...state, history: queue, bulkMigration: { jobId: "bulk-1", status: "running", currentDay: 1, nextBatchAt: start, uploadedCount: 0, schedule } };
  state = advanceDemoSimulation(state, start);
  state = { ...state, bulkMigration: { ...state.bulkMigration, status: "paused" } };
  const pausedHistory = state.history;
  state = advanceDemoSimulation(state, start + 1000);
  assert.deepEqual(state.history, pausedHistory);
  state = publishDemoReel(state, start + 2000);
  state = checkDemoAutoSync(state, start + 2000);
  state = tick(state, start + 2000, start + 7000);
  assert.equal(state.history.find((item) => item.source === "Auto Sync").status, "uploaded");
  assert.equal(state.bulkMigration.uploadedCount, 0);
  state = { ...state, bulkMigration: { ...state.bulkMigration, status: "running" } };
  state = tick(state, start + 8000, start + 13_000);
  assert.equal(state.bulkMigration.uploadedCount, 2);
  assert.equal(state.bulkMigration.currentDay, 2);
  assert.equal(state.history.filter((item) => item.bulkJobId === "bulk-1" && item.status === "pending").length, 2);
  state = { ...state, bulkMigration: { ...state.bulkMigration, status: "cancelled" }, history: cancelBulkQueue(state.history, "bulk-1") };
  state = tick(state, start + 14_000, start + 50_000);
  assert.equal(state.history.filter((item) => item.bulkJobId === "bulk-1" && item.status === "cancelled").length, 2);
});

test("future bulk starts wait for the selected date and time", () => {
  assert.equal(firstBulkReadyAt("2026-12-25", "10:30", start), new Date(2026, 11, 25, 10, 30).getTime());
  assert.equal(firstBulkReadyAt("2026-12-24", "10:30", start), start + 3000);
});

test("detection skips a video already in the shared bulk queue", () => {
  let state = publishDemoReel(enable(fixture()), start);
  state = { ...state, history: [{ id: "bulk", videoId: state.videos[0].id, source: "Bulk Migration", status: "pending" }] };
  state = checkDemoAutoSync(state, start);
  assert.equal(state.history.length, 1);
  assert.equal(checkDemoAutoSync(state, start + 1000).history.length, 1);
});

test("failures and completed batches respect notification preferences", () => {
  let state = fixture();
  state = { ...state, settings: { ...settings, notifyOnFailure: true, notifyOnBatchComplete: true } };
  const schedule = generateMigrationSchedule([{ id: 20, title: "Bulk", type: "Reel" }], { dailyLimit: 1, startDate: "2026-12-24" });
  const [item] = createBulkQueueItems(schedule, { jobId: "bulk-1", settings, timestamp: new Date(start).toISOString() });
  state = {
    ...state, history: [{ ...item, demoShouldFail: true }],
    bulkMigration: { jobId: "bulk-1", status: "running", currentDay: 1, nextBatchAt: start, uploadedCount: 0, schedule },
  };
  state = tick(state, start, start + 6000);
  assert.equal(state.history[0].status, "failed");
  assert.equal(state.bulkMigration.status, "completed");
  assert.equal(state.notifications.length, 2);
  state = retryDemoUpload(state, item.id, start + 7000);
  assert.equal(state.bulkMigration.status, "running");
  state = tick(state, start + 7000, start + 13000);
  assert.equal(state.history[0].status, "uploaded");
  assert.equal(state.bulkMigration.uploadedCount, 1);
  assert.equal(state.notifications.length, 2);
});
