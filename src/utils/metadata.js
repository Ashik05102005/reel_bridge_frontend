/**
 * Utilities for mapping official Instagram metadata to YouTube Shorts fields
 * and computing daily-limit bulk migration schedules.
 */

const HASHTAG_REGEX = /#([\p{L}\p{N}_]+)/gu;

/**
 * Extract unique hashtags (without the leading '#') from an Instagram caption.
 */
export function extractHashtags(caption = "") {
  if (!caption) return [];
  const matches = [...caption.matchAll(HASHTAG_REGEX)];
  const seen = new Set();
  const tags = [];

  for (const match of matches) {
    const tag = match[1].trim();
    const key = tag.toLowerCase();
    if (tag && !seen.has(key)) {
      seen.add(key);
      tags.push(tag);
    }
  }

  return tags;
}

/**
 * Derive a clean YouTube title (max 100 chars) from an Instagram caption
 * when no separate title exists.
 */
export function deriveTitleFromCaption(caption = "", fallback = "Untitled Reel") {
  if (!caption || typeof caption !== "string") {
    return fallback.slice(0, 100);
  }

  // Remove hashtags and collapse whitespace for a readable title
  const withoutTags = caption
    .replace(HASHTAG_REGEX, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!withoutTags) {
    const tags = extractHashtags(caption);
    if (tags.length > 0) {
      return tags.slice(0, 3).map((t) => `#${t}`).join(" ").slice(0, 100);
    }
    return fallback.slice(0, 100);
  }

  // Prefer the first sentence or clause if it fits nicely
  const firstSentence = withoutTags.split(/[.!?\n]/)[0]?.trim() || withoutTags;
  const candidate = firstSentence.length >= 6 ? firstSentence : withoutTags;

  if (candidate.length <= 72) {
    return candidate;
  }

  // Trim cleanly on word boundary
  const trimmed = candidate.slice(0, 69);
  const lastSpace = trimmed.lastIndexOf(" ");
  return `${lastSpace > 24 ? trimmed.slice(0, lastSpace) : trimmed}...`;
}

/**
 * Map an Instagram media item into YouTube upload metadata, preserving
 * the original caption and hashtags as much as possible.
 */
export function mapInstagramToYouTube(
  video,
  {
    titleOverride = "",
    preserveCaption = true,
    autoExtractHashtags = true,
    appendShortsTag = true,
  } = {}
) {
  const originalCaption = video.caption || "";
  const hasOriginalTitle = Boolean(video.title && video.title.trim());
  const derivedTitle = deriveTitleFromCaption(originalCaption, `Instagram ${video.type || "Reel"}`);

  const finalTitle = (titleOverride || (hasOriginalTitle ? video.title : derivedTitle)).slice(0, 100);

  let description = preserveCaption ? originalCaption : originalCaption.replace(HASHTAG_REGEX, "").trim();
  if (appendShortsTag && video.type === "Reel" && !description.toLowerCase().includes("#shorts")) {
    description = description ? `${description}\n\n#Shorts` : "#Shorts";
  }

  const tags = autoExtractHashtags ? extractHashtags(originalCaption) : [];
  if (appendShortsTag && video.type === "Reel" && !tags.some((t) => t.toLowerCase() === "shorts")) {
    tags.push("Shorts");
  }

  return {
    title: finalTitle,
    description,
    tags,
    hasOriginalTitle,
    sourceTitleDerived: !hasOriginalTitle && !titleOverride,
    originalCaption,
    originalHashtags: extractHashtags(originalCaption),
  };
}

/**
 * Generate a day-by-day bulk migration schedule based on a daily upload limit.
 */
export function generateMigrationSchedule(
  videos,
  { dailyLimit = 10, startDate, uploadTime = "09:00", privacy = "unlisted" } = {}
) {
  const safeLimit = Math.max(1, Math.min(100, Number(dailyLimit) || 1));
  const totalVideos = Array.isArray(videos) ? videos.length : 0;

  if (totalVideos === 0) {
    return {
      days: [],
      totalVideos: 0,
      dailyLimit: safeLimit,
      totalDays: 0,
      uploadTime,
      privacy,
    };
  }

  const baseDate = startDate ? new Date(`${startDate}T00:00:00`) : new Date();
  const safeBaseDate = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;

  const days = [];
  let index = 0;
  let dayNumber = 1;

  while (index < totalVideos) {
    const batch = videos.slice(index, index + safeLimit);
    const runDate = new Date(safeBaseDate);
    runDate.setDate(safeBaseDate.getDate() + (dayNumber - 1));

    const startNumber = index + 1;
    const endNumber = index + batch.length;

    days.push({
      dayNumber,
      dateIso: `${runDate.getFullYear()}-${String(runDate.getMonth() + 1).padStart(2, "0")}-${String(runDate.getDate()).padStart(2, "0")}`,
      dateLabel: runDate.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      uploadTime,
      privacy,
      startNumber,
      endNumber,
      rangeLabel: startNumber === endNumber ? `Video ${startNumber}` : `Videos ${startNumber}–${endNumber}`,
      count: batch.length,
      videos: batch,
    });

    index += safeLimit;
    dayNumber += 1;
  }

  return {
    days,
    totalVideos,
    dailyLimit: safeLimit,
    totalDays: days.length,
    uploadTime,
    privacy,
  };
}

/**
 * Format an ISO timestamp into a concise human-readable date/time string.
 */
export function formatDateTime(isoString, timeZone) {
  if (!isoString) return "Not scheduled";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  const options = {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  try {
    return date.toLocaleString("en-US", { ...options, ...(timeZone ? { timeZone } : {}) });
  } catch {
    return date.toLocaleString("en-US", options);
  }
}

/**
 * Return today's date as YYYY-MM-DD in local time.
 */
export function getLocalDateInputValue(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Return current local time (plus optional offset in minutes) as HH:MM.
 */
export function getLocalTimeInputValue(offsetMinutes = 0) {
  const date = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/**
 * Compute next ISO date/time string from a date/time input.
 */
export function computeNextSyncIso(mode, { intervalMinutes = 60, scheduleTime = "09:00" } = {}) {
  const now = new Date();
  if (mode === "scheduled") {
    const [hours, minutes] = (scheduleTime || "09:00").split(":").map(Number);
    const next = new Date(now);
    next.setHours(Number.isFinite(hours) ? hours : 9, Number.isFinite(minutes) ? minutes : 0, 0, 0);
    if (next <= now) {
      next.setDate(next.getDate() + 1);
    }
    return next.toISOString();
  }

  const next = new Date(now.getTime() + Math.max(5, Number(intervalMinutes) || 60) * 60 * 1000);
  return next.toISOString();
}
