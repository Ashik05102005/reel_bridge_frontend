import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Layers,
  RefreshCw,
  UploadCloud,
} from "lucide-react";
import StatCard from "../components/StatCard";
import StatusBadge from "../components/StatusBadge";
import ToggleSwitch from "../components/ToggleSwitch";
import { useReelBridge } from "../hooks/useReelBridge";
import { formatDateTime } from "../utils/metadata";

const featureCards = [
  {
    title: "Fetch Reels",
    description:
      "Retrieve eligible Instagram Reels and their metadata through official API integrations.",
    icon: Download,
    to: "/instagram-media",
  },
  {
    title: "Upload Shorts",
    description:
      "Upload videos to YouTube Shorts with captions, hashtags, and mapped metadata.",
    icon: UploadCloud,
    to: "/automation-setup?tab=bulk",
  },
  {
    title: "Auto Sync",
    description:
      "Automatically detect and migrate newly published Instagram videos on schedule.",
    icon: RefreshCw,
    to: "/automation-setup?tab=autosync",
  },
  {
    title: "Bulk Migration",
    description:
      "Migrate existing selected videos according to a configurable daily upload limit.",
    icon: Layers,
    to: "/automation-setup?tab=bulk",
  },
];

function Dashboard() {
  const {
    accounts,
    autoSync,
    bulkMigration,
    history,
    metrics,
    toggleAutoSync,
  } = useReelBridge();

  const activeAutomationLabel =
    metrics.autoSyncActive && metrics.bulkActive
      ? "2 Active"
      : metrics.autoSyncActive || metrics.bulkActive
        ? "1 Active"
        : "Standby";

  const activeAutomationDesc =
    metrics.autoSyncActive && metrics.bulkActive
      ? "Auto Sync and Bulk Migration running"
      : metrics.autoSyncActive
        ? "Auto Sync is monitoring new Reels"
        : metrics.bulkActive
          ? `Bulk Migration is ${bulkMigration.status}`
          : "Enable Auto Sync or start a bulk batch";

  const bulkProgressPct =
    bulkMigration.schedule && bulkMigration.schedule.totalVideos > 0
      ? Math.round(
          (bulkMigration.uploadedCount / bulkMigration.schedule.totalVideos) * 100
        )
      : 0;

  return (
    <div className="space-y-10">
      {/* Hero / Landing Section matching minimalist SaaS specification */}
      <section className="rounded-3xl border border-neutral-200 bg-white p-6 sm:p-10 lg:p-12">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left column */}
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-[#FAFAFA] px-3 py-1 text-xs font-medium text-[#737373]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#111111]" />
              Official API Integration
            </div>

            <h1 className="mt-6 text-4xl font-bold leading-[1.06] tracking-tight text-[#111111] sm:text-5xl xl:text-[56px]">
              Reels In.
              <br />
              Shorts Out.
              <br />
              Done.
            </h1>

            <p className="mt-5 max-w-lg text-base leading-7 text-[#737373]">
              Automatically migrate your Instagram Reels to YouTube Shorts.
              Connect your accounts, configure your automation, and let
              ReelBridge handle the rest.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/automation-setup"
                className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-6 py-3.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
              >
                Get Started
                <ArrowRight size={16} />
              </Link>

              <Link
                to="/connect-accounts"
                className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-6 py-3.5 text-sm font-medium text-[#111111] transition-colors hover:border-neutral-300 hover:bg-neutral-50"
              >
                Connect Accounts
              </Link>
            </div>

            {/* Subtle account readiness strip */}
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-neutral-100 pt-5 text-xs text-[#737373]">
              <span className="inline-flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    accounts.instagram.connected
                      ? "bg-emerald-500"
                      : "bg-neutral-300"
                  }`}
                />
                Instagram:{" "}
                <strong className="font-medium text-[#111111]">
                  {accounts.instagram.connected ? "Connected" : "Not connected"}
                </strong>
              </span>
              <span className="inline-flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    accounts.youtube.connected
                      ? "bg-emerald-500"
                      : "bg-neutral-300"
                  }`}
                />
                YouTube:{" "}
                <strong className="font-medium text-[#111111]">
                  {accounts.youtube.connected ? "Connected" : "Not connected"}
                </strong>
              </span>
            </div>
          </div>

          {/* Right column: 2×2 Feature Card Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
            {featureCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.title}
                  to={card.to}
                  className="group flex flex-col justify-between rounded-2xl border border-neutral-200 bg-[#FAFAFA] p-6 transition-all duration-150 hover:border-neutral-300 hover:bg-white"
                >
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 bg-white text-[#111111] transition-colors group-hover:border-[#111111] group-hover:bg-[#111111] group-hover:text-white">
                      <Icon size={18} strokeWidth={1.75} />
                    </div>
                    <h3 className="mt-5 text-[15px] font-semibold tracking-tight text-[#111111]">
                      {card.title}
                    </h3>
                    <p className="mt-2 text-xs leading-5 text-[#737373]">
                      {card.description}
                    </p>
                  </div>

                  <div className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-[#111111] opacity-70 transition-opacity group-hover:opacity-100">
                    Open
                    <ArrowRight
                      size={13}
                      className="transition-transform group-hover:translate-x-0.5"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Key Metrics */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#737373]">
            Migration Overview
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Total Videos Migrated"
            value={metrics.uploaded}
            icon={CheckCircle2}
            description="Successfully uploaded to YouTube Shorts."
          />
          <StatCard
            title="Pending Uploads"
            value={metrics.pending}
            icon={Clock}
            description="Queued or actively processing in pipeline."
          />
          <StatCard
            title="Failed Uploads"
            value={metrics.failed}
            icon={AlertCircle}
            description="Require attention or retry from history."
          />
          <StatCard
            title="Active Automation"
            value={activeAutomationLabel}
            icon={Activity}
            description={activeAutomationDesc}
          />
        </div>
      </section>

      {/* Independent Automation Overview: Auto Sync & Bulk Migration */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Auto Sync Overview */}
        <div className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#FAFAFA] text-[#111111]">
                <RefreshCw size={18} strokeWidth={1.75} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-[#111111]">
                    Auto Sync
                  </h3>
                  <StatusBadge
                    status={autoSync.enabled ? "active" : "idle"}
                    label={autoSync.enabled ? "ON" : "OFF"}
                  />
                </div>
                <p className="mt-1 text-xs text-[#737373]">
                  Automatically detect and upload newly published Reels.
                </p>
              </div>
            </div>

            <ToggleSwitch
              checked={autoSync.enabled}
              onChange={toggleAutoSync}
              label="Toggle Auto Sync"
            />
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#737373]">Detected</p>
              <p className="mt-1 text-xl font-semibold text-[#111111]">
                {autoSync.detectedCount}
              </p>
            </div>
            <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#737373]">Uploaded</p>
              <p className="mt-1 text-xl font-semibold text-[#111111]">
                {autoSync.uploadedCount}
              </p>
            </div>
            <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#737373]">Waiting</p>
              <p className="mt-1 text-xl font-semibold text-[#111111]">
                {autoSync.waitingCount}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-4 text-xs text-[#737373]">
            <span>
              Last sync:{" "}
              <strong className="font-medium text-[#111111]">
                {formatDateTime(autoSync.lastSyncAt)}
              </strong>
            </span>
            <span>
              Next sync:{" "}
              <strong className="font-medium text-[#111111]">
                {autoSync.enabled ? formatDateTime(autoSync.nextSyncAt) : "Paused"}
              </strong>
            </span>
          </div>

          <div className="mt-4">
            <Link
              to="/automation-setup?tab=autosync"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111111] hover:underline"
            >
              Configure Auto Sync
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>

        {/* Bulk Migration Overview */}
        <div className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#FAFAFA] text-[#111111]">
                <CalendarClock size={18} strokeWidth={1.75} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-[#111111]">
                    Bulk Migration
                  </h3>
                  <StatusBadge status={bulkMigration.status} />
                </div>
                <p className="mt-1 text-xs text-[#737373]">
                  Migrate existing selected Reels with a daily upload limit.
                </p>
              </div>
            </div>

            <Link
              to="/automation-setup?tab=bulk"
              className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-[#111111] hover:bg-neutral-50"
            >
              Manage
            </Link>
          </div>

          {bulkMigration.schedule ? (
            <div className="mt-6 space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#737373]">
                  Day {bulkMigration.currentDay} of{" "}
                  {bulkMigration.schedule.totalDays} ·{" "}
                  {bulkMigration.dailyLimit}/day limit
                </span>
                <span className="font-semibold text-[#111111]">
                  {bulkMigration.uploadedCount} /{" "}
                  {bulkMigration.schedule.totalVideos} videos ({bulkProgressPct}%)
                </span>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                <div
                  className="h-full rounded-full bg-[#111111] transition-all duration-300"
                  style={{ width: `${bulkProgressPct}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs text-[#737373]">
                <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-3">
                  <span className="block text-[11px]">Start Date</span>
                  <strong className="mt-1 block text-sm font-semibold text-[#111111]">
                    {bulkMigration.startDate}
                  </strong>
                </div>
                <div className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-3">
                  <span className="block text-[11px]">Upload Time & Privacy</span>
                  <strong className="mt-1 block text-sm font-semibold capitalize text-[#111111]">
                    {bulkMigration.uploadTime} · {bulkMigration.privacy}
                  </strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-6 flex flex-1 flex-col justify-center rounded-xl border border-dashed border-neutral-200 bg-[#FAFAFA] p-5 text-center">
              <p className="text-sm font-medium text-[#111111]">
                No active bulk migration
              </p>
              <p className="mt-1 text-xs text-[#737373]">
                Select Instagram Reels, set a daily limit (e.g., 10 videos/day),
                and generate your schedule automatically.
              </p>
            </div>
          )}

          <div className="mt-4">
            <Link
              to="/automation-setup?tab=bulk"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111111] hover:underline"
            >
              {bulkMigration.schedule
                ? "Open schedule & controls"
                : "Schedule a bulk migration"}
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </section>

      {/* Recent Activity */}
      <section className="rounded-2xl border border-neutral-200 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-100 px-6 py-4">
          <div>
            <h3 className="text-sm font-semibold text-[#111111]">
              Recent Activity
            </h3>
            <p className="mt-0.5 text-xs text-[#737373]">
              Latest items across Auto Sync and Bulk Migration queues.
            </p>
          </div>
          <Link
            to="/migration-history"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#111111] hover:underline"
          >
            Full history
            <ArrowRight size={13} />
          </Link>
        </div>

        <div className="divide-y divide-neutral-100">
          {history.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#737373]">
              No migration activity yet. Connect your accounts to get started.
            </div>
          ) : (
            history.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-[#111111]">
                      {item.title}
                    </p>
                    <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                      {item.source}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#737373]">
                    {item.type} · {item.duration} · Privacy:{" "}
                    <span className="capitalize">{item.privacy}</span> ·{" "}
                    {formatDateTime(item.timestamp)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  {item.status === "processing" && (
                    <span className="text-xs font-medium text-[#737373]">
                      {item.progress}%
                    </span>
                  )}
                  <StatusBadge status={item.status} />
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

export default Dashboard;
