import { useMemo, useState } from "react";
import {
  AlertCircle,
  History,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import { useReelBridge } from "../hooks/useReelBridge";
import { formatDateTime } from "../utils/metadata";

const STATUS_TABS = [
  { key: "all", label: "All" },
  { key: "uploaded", label: "Uploaded" },
  { key: "processing", label: "Processing" },
  { key: "pending", label: "Pending" },
  { key: "failed", label: "Failed" },
  { key: "cancelled", label: "Cancelled" },
];

function MobileHistoryCard({ item, onRetry, onRemove, onUpload, uploadingId, confirmingId, setConfirmingId, removingId, timeZone }) {
  const isConfirming = confirmingId === item.id;
  const isRemoving = removingId === item.id;
  const isUploading = uploadingId === item.id;

  return (
    <article className="space-y-3 border-b border-neutral-100 p-4 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold text-[#111111]">{item.title}</h3>
          <p className="mt-1 text-xs text-[#737373]">
            {item.source} · {item.type}{item.duration ? ` · ${item.duration}` : ""}
          </p>
        </div>
        <StatusBadge status={item.status} />
      </div>
      <div>
        <p className="mb-1 text-xs text-[#737373]">Progress · {item.progress}%</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100">
          <div className={`h-full rounded-full ${item.status === "failed" ? "bg-red-500" : item.status === "uploaded" ? "bg-emerald-500" : "bg-[#111111]"}`} style={{ width: `${item.progress}%` }} />
        </div>
      </div>
      {item.scheduledAt && <p className="text-xs text-[#737373]">Scheduled {formatDateTime(item.scheduledAt, timeZone)}</p>}
      {item.status === "pending" && (
        <p className="text-[11px] font-medium text-[#737373]">
          {item.staged ? "Video staged · ready for upload" : "Auto-fetches from Instagram API (or upload .mp4)"}
        </p>
      )}
      {item.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{item.error}</p>}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-[#737373]">{formatDateTime(item.timestamp)}</span>
        {item.status === "failed" ? (
          <button type="button" onClick={() => onRetry(item.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#111111] px-3 py-1.5 text-xs font-medium text-white">
            <RotateCcw size={12} /> Retry
          </button>
        ) : item.status === "pending" ? (
          isConfirming ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmingId(null)}
                className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#111111]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isRemoving}
                onClick={() => onRemove(item.id)}
                className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              >
                {isRemoving ? "Removing..." : "Confirm"}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#111111]">
                <Upload size={12} />
                {isUploading ? "Uploading..." : item.staged ? "Replace .mp4" : "Upload .mp4"}
                <input
                  type="file"
                  accept=".mp4,.mov,.webm,.m4v,video/*"
                  disabled={isUploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    onUpload(item.id, file);
                  }}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setConfirmingId(item.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-[#111111] hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 size={12} /> Remove
              </button>
            </div>
          )
        ) : null}
      </div>
    </article>
  );
}

function MigrationHistory() {
  const { history, retryHistoryItem, removeHistoryItem, uploadHistoryVideo, settings } = useReelBridge();
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [confirmingId, setConfirmingId] = useState(null);
  const [removingId, setRemovingId] = useState(null);
  const [uploadingId, setUploadingId] = useState(null);

  const handleRemove = async (itemId) => {
    setRemovingId(itemId);
    try {
      await removeHistoryItem(itemId);
      setConfirmingId(null);
    } finally {
      setRemovingId(null);
    }
  };

  const handleFileUpload = async (itemId, file) => {
    if (!file) return;
    setUploadingId(itemId);
    try {
      await uploadHistoryVideo(itemId, file);
    } finally {
      setUploadingId(null);
    }
  };

  const counts = useMemo(() => {
    const map = {
      all: history.length,
      uploaded: 0,
      processing: 0,
      pending: 0,
      failed: 0,
      cancelled: 0,
    };
    for (const item of history) {
      if (item.status in map) map[item.status] += 1;
    }
    return map;
  }, [history]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      const matchesStatus =
        statusFilter === "all" || item.status === statusFilter;
      const matchesSource =
        sourceFilter === "all" || item.source === sourceFilter;
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        (item.caption || "").toLowerCase().includes(q) ||
        (item.tags || []).some((t) => t.toLowerCase().includes(q));
      return matchesStatus && matchesSource && matchesSearch;
    });
  }, [history, statusFilter, sourceFilter, search]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
              Migration History
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-[#737373]">
            Track uploaded, processing, pending, and failed migrations across
            Auto Sync and Bulk Migration.
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#111111] bg-[#111111] text-white"
                    : "border-neutral-200 bg-white text-[#737373] hover:border-neutral-300 hover:text-[#111111]"
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-neutral-100 text-neutral-600"
                  }`}
                >
                  {counts[tab.key]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-neutral-200 bg-[#FAFAFA] px-3.5 py-2 focus-within:border-[#111111] focus-within:bg-white sm:max-w-sm">
            <Search size={15} className="text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, caption, or tag..."
              className="w-full bg-transparent text-sm text-[#111111] outline-none placeholder:text-neutral-400"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter by source"
            className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111111] outline-none focus:border-[#111111]"
          >
            <option value="all">All Sources</option>
            <option value="Auto Sync">Auto Sync</option>
            <option value="Bulk Migration">Bulk Migration</option>
          </select>
        </div>
      </div>

      {/* History Table */}
      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        {filtered.length === 0 ? (
          <div className="py-20 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200 bg-[#FAFAFA] text-neutral-400">
              <History size={22} />
            </div>
            <h3 className="mt-4 text-base font-semibold text-[#111111]">
              No migration records found
            </h3>
            <p className="mt-1 text-sm text-[#737373]">
              Try adjusting your status or source filter.
            </p>
          </div>
        ) : (
          <>
          <div className="md:hidden">
            {filtered.map((item) => (
              <MobileHistoryCard
                key={item.id}
                item={item}
                onRetry={retryHistoryItem}
                onRemove={handleRemove}
                onUpload={handleFileUpload}
                uploadingId={uploadingId}
                confirmingId={confirmingId}
                setConfirmingId={setConfirmingId}
                removingId={removingId}
                timeZone={settings.timezone}
              />
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-b border-neutral-100 bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                  <th className="px-6 py-3.5">Video & Metadata</th>
                  <th className="px-4 py-3.5">Source</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Progress</th>
                  <th className="px-4 py-3.5">Timestamp</th>
                  <th className="px-6 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filtered.map((item) => (
                  <tr key={item.id} className="align-top transition-colors hover:bg-[#FAFAFA]/70">
                    <td className="px-6 py-4">
                      <p className="max-w-sm text-sm font-semibold text-[#111111]">
                        {item.title}
                      </p>
                      <p className="mt-1 max-w-sm text-xs text-[#737373]">
                        {item.type}{item.duration ? ` · ${item.duration}` : ""} · Privacy:{" "}
                        <span className="capitalize">{item.privacy}</span>
                      </p>
                      {item.scheduledAt && (
                        <p className="mt-1 text-xs text-[#737373]">
                          Scheduled {formatDateTime(item.scheduledAt, settings.timezone)}
                          {item.batchDay ? ` · Day ${item.batchDay}` : ""}
                        </p>
                      )}
                      {item.status === "pending" && (
                        <p className="mt-1 text-[11px] font-medium text-[#737373]">
                          {item.staged ? "Video staged · ready for upload" : "Auto-fetches from Instagram API (or upload .mp4)"}
                        </p>
                      )}
                      {item.tags && item.tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {item.tags.slice(0, 4).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-600"
                            >
                              #{tag}
                            </span>
                          ))}
                          {item.tags.length > 4 && (
                            <span className="text-[10px] text-[#737373]">
                              +{item.tags.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                      {item.error && (
                        <div className="mt-2.5 flex max-w-sm items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                          <AlertCircle size={14} className="mt-0.5 shrink-0" />
                          <span>{item.error}</span>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <span className="inline-flex rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-[#111111] whitespace-nowrap">
                        {item.source}
                      </span>
                    </td>

                    <td className="px-4 py-4">
                      <StatusBadge status={item.status} />
                    </td>

                    <td className="px-4 py-4">
                      <div className="w-28">
                        <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#737373]">
                          <span>{item.progress}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
                          <div
                            className={`h-full rounded-full transition-all ${
                              item.status === "failed"
                                ? "bg-red-500"
                                : item.status === "uploaded"
                                  ? "bg-emerald-500"
                                  : "bg-[#111111]"
                            }`}
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4 text-xs text-[#737373] whitespace-nowrap">
                      {formatDateTime(item.timestamp)}
                    </td>

                    <td className="px-6 py-4 text-right">
                      {item.status === "failed" ? (
                        <button
                          type="button"
                          onClick={() => retryHistoryItem(item.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#111111] px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                        >
                          <RotateCcw size={12} />
                          Retry
                        </button>
                      ) : item.status === "pending" ? (
                        confirmingId === item.id ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmingId(null)}
                              className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#111111] hover:bg-neutral-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={removingId === item.id}
                              onClick={() => handleRemove(item.id)}
                              className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              {removingId === item.id ? "Removing..." : "Confirm"}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#111111] transition-colors hover:bg-neutral-50">
                              <Upload size={12} />
                              {uploadingId === item.id ? "Uploading..." : item.staged ? "Replace .mp4" : "Upload .mp4"}
                              <input
                                type="file"
                                accept=".mp4,.mov,.webm,.m4v,video/*"
                                disabled={uploadingId === item.id}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  handleFileUpload(item.id, file);
                                }}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setConfirmingId(item.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-[#111111] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 size={12} />
                              Remove
                            </button>
                          </div>
                        )
                      ) : item.status === "cancelled" ? (
                        <span className="text-xs font-medium text-[#737373]">Cancelled</span>
                      ) : item.status === "uploaded" ? (
                        <span className="text-xs font-medium text-[#737373]">
                          Done
                        </span>
                      ) : (
                        <span className="text-xs text-neutral-400">
                          Processing
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </div>
  );
}

export default MigrationHistory;
