export function isValidTimeZone(timeZone) {
  try {
    if (!timeZone?.trim()) return false;
    new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

function wallParts(timestamp, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(timestamp);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
}

export function dateInTimeZone(timestamp, timeZone) {
  const p = wallParts(timestamp, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

// Resolve a local date and time in the selected zone to an instant.
export function zonedDateTimeToIso(date, time, timeZone) {
  const wall = new Date(`${date}T${time || "09:00"}:00Z`).getTime();
  if (!Number.isFinite(wall)) return null;
  if (!isValidTimeZone(timeZone)) return new Date(`${date}T${time || "09:00"}:00`).toISOString();
  let candidate = wall;
  for (let i = 0; i < 4; i++) {
    const p = wallParts(candidate, timeZone);
    const represented = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const difference = wall - represented;
    if (!difference) break;
    candidate += difference;
  }
  return new Date(candidate).toISOString();
}

export function nextTimeInZone(now, time, timeZone) {
  const zone = isValidTimeZone(timeZone) ? timeZone : Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = dateInTimeZone(now, zone);
  let result = zonedDateTimeToIso(today, time, zone);
  if (result && new Date(result).getTime() <= now) {
    const tomorrow = new Date(`${today}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    result = zonedDateTimeToIso(tomorrow.toISOString().slice(0, 10), time, zone);
  }
  return result;
}
