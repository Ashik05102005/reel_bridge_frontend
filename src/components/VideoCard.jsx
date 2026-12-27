import { useState } from "react";
import { Check, Clock, ExternalLink, Eye, Hash, Play, Sparkles } from "lucide-react";
import { deriveTitleFromCaption, extractHashtags } from "../utils/metadata";

function VideoCard({ video, selected, onSelect }) {
  const [imageError, setImageError] = useState(false);
  const hasOriginalTitle = Boolean(video.title && video.title.trim());
  const displayTitle = hasOriginalTitle
    ? video.title
    : deriveTitleFromCaption(video.caption, `Instagram ${video.type}`);
  const hashtags = extractHashtags(video.caption);
  const showThumbnail = Boolean(video.thumbnailUrl) && !imageError;

  return (
    <div
      onClick={() => onSelect(video.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(video.id);
        }
      }}
      className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 ${
        selected
          ? "border-[#111111] ring-1 ring-[#111111]"
          : "border-neutral-200 hover:border-neutral-300"
      }`}
    >
      {/* Thumbnail preview */}
      <div className="relative flex h-48 items-center justify-center overflow-hidden border-b border-neutral-100 bg-[#F4F4F5]">
        {showThumbnail ? (
          <>
            <img
              src={video.thumbnailUrl}
              alt={displayTitle}
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
            <div className="pointer-events-none absolute inset-0 bg-black/15" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-xs">
                <Play size={15} className="ml-0.5" fill="currentColor" />
              </div>
            </div>
          </>
        ) : (
          <>
            <div
              className="pointer-events-none absolute inset-0 opacity-40"
              style={{
                backgroundImage:
                  "radial-gradient(#d4d4d8 1px, transparent 1px)",
                backgroundSize: "16px 16px",
              }}
            />
            <div
              className={`relative z-10 flex items-center justify-center rounded-xl border border-neutral-200 bg-white/95 shadow-xs transition-transform duration-200 group-hover:scale-[1.03] ${
                video.type === "Reel" ? "h-36 w-22" : "h-24 w-40"
              }`}
            >
              <div className="flex flex-col items-center gap-1.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#111111] text-white">
                  <Play size={14} className="ml-0.5" fill="currentColor" />
                </div>
                <span className="text-[10px] font-medium tracking-wide text-[#737373]">
                  {video.aspectRatio || (video.type === "Reel" ? "9:16" : "16:9")}
                </span>
              </div>
            </div>
          </>
        )}

        {/* Media Type Pill */}
        <span className="absolute left-3 top-3 z-20 rounded-full border border-neutral-200 bg-white/95 px-2.5 py-0.5 text-[11px] font-medium text-[#111111]">
          {video.type}
        </span>

        {/* Selection Checkbox */}
        <button
          type="button"
          aria-label={`Select ${displayTitle}`}
          aria-pressed={selected}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(video.id);
          }}
          className={`absolute right-3 top-3 z-20 flex h-6 w-6 items-center justify-center rounded-full border transition ${
            selected
              ? "border-[#111111] bg-[#111111] text-white"
              : "border-neutral-300 bg-white text-transparent hover:border-[#111111]"
          }`}
        >
          <Check size={13} strokeWidth={2.5} />
        </button>

        {/* Duration Badge (only when Meta/backend supplies duration) */}
        {video.duration && (
          <span className="absolute bottom-3 right-3 z-20 rounded-md bg-[#111111] px-2 py-0.5 text-[11px] font-medium text-white">
            {video.duration}
          </span>
        )}

        {video.migrated && (
          <span className="absolute bottom-3 left-3 z-20 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
            Migrated
          </span>
        )}
      </div>

      {/* Metadata Details */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 text-sm font-semibold text-[#111111]">
            {displayTitle}
          </h3>
          {!hasOriginalTitle && (
            <span
              title="No separate Instagram title — auto-derived from caption"
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-200 bg-[#FAFAFA] px-1.5 py-0.5 text-[10px] font-medium text-[#737373]"
            >
              <Sparkles size={10} />
              Auto
            </span>
          )}
        </div>

        <p className="mt-1.5 line-clamp-2 min-h-10 text-xs leading-5 text-[#737373]">
          {video.caption}
        </p>

        {/* Extracted hashtag preview */}
        {hashtags.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {hashtags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-0.5 rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600"
              >
                <Hash size={10} className="text-neutral-400" />
                {tag}
              </span>
            ))}
            {hashtags.length > 3 && (
              <span className="text-[11px] text-[#737373]">
                +{hashtags.length - 3}
              </span>
            )}
          </div>
        )}

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between border-t border-neutral-100 pt-3 text-xs text-[#737373]">
            <span className="flex items-center gap-1.5">
              <Clock size={13} />
              {video.date}
            </span>

            {video.views !== null && video.views !== undefined ? (
              <span className="flex items-center gap-1.5">
                <Eye size={13} />
                {video.views.toLocaleString()}
              </span>
            ) : video.permalink ? (
              <a
                href={video.permalink}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 font-medium text-[#111111] hover:underline"
              >
                View
                <ExternalLink size={12} />
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default VideoCard;
