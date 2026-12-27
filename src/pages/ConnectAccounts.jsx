import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  ExternalLink,
  PlayCircle,
  Plug,
  ShieldCheck,
  Unplug,
} from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import { useReelBridge } from "../hooks/useReelBridge";
import { formatDateTime } from "../utils/metadata";

function ConnectAccounts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { accounts, connectAccount, disconnectAccount, syncFromBackend } =
    useReelBridge();

  const connectedParam = searchParams.get("connected");
  const errorParam = searchParams.get("error");

  useEffect(() => {
    if (!connectedParam) return undefined;
    const timer = setTimeout(() => {
      syncFromBackend();
    }, 0);
    return () => clearTimeout(timer);
  }, [connectedParam, syncFromBackend]);

  const { instagram, youtube } = accounts;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
            Connect Accounts
          </h1>
          <p className="mt-1.5 text-sm text-[#737373]">
            Connect eligible Instagram and YouTube accounts through official
            platform authorization.
          </p>
        </div>
      </div>

      {/* OAuth redirect feedback */}
      {connectedParam && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 size={17} className="shrink-0" />
            <span className="capitalize">{connectedParam}</span> account connected successfully.
          </span>
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}
      {errorParam && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-red-700">
          <span className="flex items-center gap-2">
            <AlertCircle size={17} className="shrink-0" />
            {errorParam}
          </span>
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Security & API Eligibility Banner */}
      <div className="flex items-start gap-3.5 rounded-2xl border border-neutral-200 bg-white p-5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#FAFAFA] text-[#111111]">
          <ShieldCheck size={18} strokeWidth={1.75} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-[#111111]">
            Official API authorization only
          </h3>
          <p className="mt-1 text-xs leading-5 text-[#737373]">
            ReelBridge uses the official Instagram Graph API (eligible
            Creator/Business professional accounts) and Google YouTube Data API
            v3 OAuth. Arbitrary profile scraping is never used, and account
            passwords are never collected.
          </p>
        </div>
      </div>

      {/* Platform Cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Instagram */}
        <section className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200 bg-[#FAFAFA] text-[#111111]">
              <Camera size={22} strokeWidth={1.75} />
            </div>
            <StatusBadge
              status={instagram.connected ? "connected" : "disconnected"}
            />
          </div>

          <h2 className="mt-5 text-lg font-semibold text-[#111111]">
            Instagram
          </h2>
          <p className="mt-1.5 text-sm leading-6 text-[#737373]">
            Connect an eligible Instagram professional account to fetch Reels,
            captions, hashtags, and media metadata.
          </p>

          <div className="mt-6 flex-1 space-y-3 rounded-xl border border-neutral-100 bg-[#FAFAFA] p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#737373]">Account Type</span>
              <span className="font-medium text-[#111111]">
                {instagram.accountType}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#737373]">Handle</span>
              <span className="font-medium text-[#111111]">
                {instagram.connected ? instagram.username : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#737373]">Connected At</span>
              <span className="font-medium text-[#111111]">
                {instagram.connected
                  ? formatDateTime(instagram.connectedAt)
                  : "Not connected"}
              </span>
            </div>
            <div className="border-t border-neutral-200 pt-3">
              <span className="mb-2 block text-[11px] font-medium text-[#737373]">
                Required API Permissions
              </span>
              <div className="flex flex-wrap gap-1.5">
                {instagram.scopes.map((scope) => (
                  <span
                    key={scope}
                    className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 py-0.5 text-[11px] text-neutral-700"
                  >
                    <Check size={10} />
                    {scope}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            {instagram.connected ? (
              <button
                type="button"
                onClick={() => disconnectAccount("instagram")}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm font-medium text-[#111111] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <Unplug size={16} />
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => connectAccount("instagram")}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#111111] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
              >
                <Plug size={16} />
                Connect Instagram
              </button>
            )}
          </div>
        </section>

        {/* YouTube */}
        <section className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200 bg-[#FAFAFA] text-[#111111]">
              <PlayCircle size={22} strokeWidth={1.75} />
            </div>
            <StatusBadge
              status={youtube.connected ? "connected" : "disconnected"}
            />
          </div>

          <h2 className="mt-5 text-lg font-semibold text-[#111111]">YouTube</h2>
          <p className="mt-1.5 text-sm leading-6 text-[#737373]">
            Connect your Google account via YouTube Data API v3 to upload videos
            and Shorts directly to your target channel.
          </p>

          <div className="mt-6 flex-1 space-y-3 rounded-xl border border-neutral-100 bg-[#FAFAFA] p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#737373]">Target Channel</span>
              <span className="font-medium text-[#111111]">
                {youtube.connected ? youtube.channelName : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#737373]">Channel Handle</span>
              <span className="font-medium text-[#111111]">
                {youtube.connected ? youtube.channelHandle : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#737373]">Connected At</span>
              <span className="font-medium text-[#111111]">
                {youtube.connected
                  ? formatDateTime(youtube.connectedAt)
                  : "Not connected"}
              </span>
            </div>
            <div className="border-t border-neutral-200 pt-3">
              <span className="mb-2 block text-[11px] font-medium text-[#737373]">
                Required API Permissions
              </span>
              <div className="flex flex-wrap gap-1.5">
                {youtube.scopes.map((scope) => (
                  <span
                    key={scope}
                    className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 py-0.5 text-[11px] text-neutral-700"
                  >
                    <Check size={10} />
                    {scope}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            {youtube.connected ? (
              <button
                type="button"
                onClick={() => disconnectAccount("youtube")}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm font-medium text-[#111111] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <Unplug size={16} />
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => connectAccount("youtube")}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#111111] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
              >
                <Plug size={16} />
                Connect YouTube
              </button>
            )}
          </div>
        </section>
      </div>

      {/* How It Works */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#111111]">
            How official account connections work
          </h3>
          <span className="inline-flex items-center gap-1 text-xs text-[#737373]">
            OAuth 2.0 Flow
            <ExternalLink size={12} />
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: "01",
              title: "Initiate Connection",
              desc: "Click Connect to request an OAuth URL from the DRF backend.",
            },
            {
              step: "02",
              title: "Platform Sign-in",
              desc: "Sign in directly with Meta or Google on their official screen.",
            },
            {
              step: "03",
              title: "Grant Scopes",
              desc: "Approve read-only Reel access and YouTube upload permissions.",
            },
            {
              step: "04",
              title: "Start Automating",
              desc: "Return to ReelBridge to enable Auto Sync or schedule Bulk Migration.",
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-neutral-100 bg-[#FAFAFA] p-4"
            >
              <span className="text-xs font-semibold text-neutral-400">
                {item.step}
              </span>
              <h4 className="mt-2 text-sm font-semibold text-[#111111]">
                {item.title}
              </h4>
              <p className="mt-1 text-xs leading-5 text-[#737373]">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default ConnectAccounts;
