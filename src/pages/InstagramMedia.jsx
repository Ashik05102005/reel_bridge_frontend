import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckSquare,
  Filter,
  RefreshCw,
  Search,
  Video,
  X,
} from "lucide-react";
import VideoCard from "../components/VideoCard";
import { useReelBridge } from "../hooks/useReelBridge";

function InstagramMedia() {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    videos,
    selectedVideoIds,
    toggleVideoSelection,
    setSelectedVideos,
    clearSelectedVideos,
    refreshMedia,
    isRefreshingMedia,
  } = useReelBridge();

  const [search, setSearch] = useState(location.state?.initialSearch || "");
  const [prevInitialSearch, setPrevInitialSearch] = useState(
    location.state?.initialSearch
  );
  const [filter, setFilter] = useState("All");

  if (location.state?.initialSearch !== prevInitialSearch) {
    setPrevInitialSearch(location.state?.initialSearch);
    if (typeof location.state?.initialSearch === "string") {
      setSearch(location.state.initialSearch);
    }
  }

  const filteredVideos = useMemo(() => {
    const query = search.trim().toLowerCase();
    return videos.filter((video) => {
      const matchesSearch =
        !query ||
        (video.title || "").toLowerCase().includes(query) ||
        (video.caption || "").toLowerCase().includes(query);

      const matchesFilter =
        filter === "All" ||
        (filter === "Unmigrated" ? !video.migrated : video.type === filter);

      return matchesSearch && matchesFilter;
    });
  }, [videos, search, filter]);

  const allFilteredSelected =
    filteredVideos.length > 0 &&
    filteredVideos.every((v) => selectedVideoIds.includes(v.id));

  const handleSelectAll = () => {
    const filteredIds = filteredVideos.map((v) => v.id);
    if (allFilteredSelected) {
      setSelectedVideos(selectedVideoIds.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedVideos([...selectedVideoIds, ...filteredIds]);
    }
  };

  return (
    <div className="space-y-8 pb-20">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
              Instagram Media
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-[#737373]">
            Select eligible Instagram Reels and videos to migrate. Original
            captions and hashtags are carried over automatically.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshMedia}
          disabled={isRefreshingMedia}
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-medium text-[#111111] transition-colors hover:border-neutral-300 hover:bg-neutral-50 disabled:opacity-50 sm:self-auto"
        >
          <RefreshCw
            size={15}
            className={isRefreshingMedia ? "animate-spin" : ""}
          />
          {isRefreshingMedia ? "Refreshing..." : "Refresh Media"}
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="text-xs font-medium text-[#737373]">Total Eligible</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-[#111111]">
            {videos.length}
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="text-xs font-medium text-[#737373]">Filtered Results</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-[#111111]">
            {filteredVideos.length}
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="text-xs font-medium text-[#737373]">Selected Videos</p>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="text-2xl font-semibold tracking-tight text-[#111111]">
              {selectedVideoIds.length}
            </p>
            {selectedVideoIds.length > 0 && (
              <button
                type="button"
                onClick={clearSelectedVideos}
                className="text-xs font-medium text-[#737373] hover:text-[#111111]"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-neutral-200 bg-[#FAFAFA] px-3.5 py-2.5 focus-within:border-[#111111] focus-within:bg-white sm:max-w-sm">
          <Search size={16} className="text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search captions, titles, or #hashtags..."
            className="w-full bg-transparent text-sm text-[#111111] outline-none placeholder:text-neutral-400"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="text-neutral-400 hover:text-[#111111]"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2">
            <Filter size={15} className="text-neutral-400" />
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filter media type"
              className="bg-transparent text-sm font-medium text-[#111111] outline-none"
            >
              <option value="All">All Media</option>
              <option value="Reel">Reels Only</option>
              <option value="Video">Videos Only</option>
              <option value="Unmigrated">Not Migrated</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleSelectAll}
            disabled={filteredVideos.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-[#111111] transition-colors hover:border-neutral-300 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CheckSquare size={15} />
            {allFilteredSelected ? "Deselect All" : "Select All"}
          </button>
        </div>
      </div>

      {/* Media Grid */}
      {filteredVideos.length > 0 ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredVideos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              selected={selectedVideoIds.includes(video.id)}
              onSelect={toggleVideoSelection}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white py-20 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200 bg-[#FAFAFA] text-neutral-400">
            <Video size={22} />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#111111]">
            {videos.length === 0 ? "No Instagram media imported yet" : "No videos match your filter"}
          </h3>
          <p className="mt-1 text-sm text-[#737373]">
            {videos.length === 0
              ? "Connect your Instagram account and refresh media, or import metadata via the backend CLI."
              : "Try clearing your search term or selecting a different media type."}
          </p>
        </div>
      )}

      {/* Sticky Selection Bar */}
      {selectedVideoIds.length > 0 && (
        <div className="fixed inset-x-4 bottom-5 z-30 mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl sm:flex-row sm:items-center sm:justify-between lg:left-64">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#111111] text-xs font-semibold text-white">
              {selectedVideoIds.length}
            </span>
            <div>
              <p className="text-sm font-semibold text-[#111111]">
                {selectedVideoIds.length}{" "}
                {selectedVideoIds.length === 1 ? "video" : "videos"} selected
              </p>
              <p className="text-xs text-[#737373]">
                Captions, hashtags, and derived titles map automatically.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={clearSelectedVideos}
              className="rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-medium text-[#111111] hover:bg-neutral-50"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => navigate("/automation-setup?tab=bulk")}
              className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
            >
              Continue to Bulk Migration
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default InstagramMedia;
