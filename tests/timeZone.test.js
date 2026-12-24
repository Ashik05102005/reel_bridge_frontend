import test from "node:test";
import assert from "node:assert/strict";
import { dateInTimeZone, isValidTimeZone, nextTimeInZone, zonedDateTimeToIso } from "../src/utils/timeZone.js";
import { firstBulkReadyAt } from "../src/utils/demoSimulation.js";

test("scheduled times use the selected zone and roll to the next day", () => {
  assert.equal(isValidTimeZone("Asia/Kolkata"), true);
  assert.equal(isValidTimeZone("Not/AZone"), false);
  assert.equal(zonedDateTimeToIso("2026-12-24", "09:00", "Asia/Kolkata"), "2026-12-24T03:30:00.000Z");
  const now = Date.parse("2026-12-24T04:00:00Z");
  assert.equal(dateInTimeZone(now, "Asia/Kolkata"), "2026-12-24");
  assert.equal(nextTimeInZone(now, "09:00", "Asia/Kolkata"), "2026-12-25T03:30:00.000Z");
  assert.equal(firstBulkReadyAt("2026-12-25", "09:00", now, "Asia/Kolkata"), Date.parse("2026-12-25T03:30:00Z"));
});

test("zone conversion accounts for daylight saving changes", () => {
  assert.equal(zonedDateTimeToIso("2026-03-07", "09:00", "America/New_York"), "2026-03-07T14:00:00.000Z");
  assert.equal(zonedDateTimeToIso("2026-03-08", "09:00", "America/New_York"), "2026-03-08T13:00:00.000Z");
});
