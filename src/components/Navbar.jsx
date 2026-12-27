import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bell, Menu, Search } from "lucide-react";
import { useReelBridge } from "../hooks/useReelBridge";
import { formatDateTime } from "../utils/metadata";

const PAGE_META = {
  "/": {
    title: "Dashboard",
    subtitle: "Overview of your Instagram-to-YouTube Shorts migration.",
  },
  "/connect-accounts": {
    title: "Connect Accounts",
    subtitle: "Authorize official Instagram and YouTube integrations.",
  },
  "/instagram-media": {
    title: "Instagram Media",
    subtitle: "Browse, search, and select eligible Reels and videos.",
  },
  "/automation-setup": {
    title: "Automation Setup",
    subtitle: "Configure Auto Sync and scheduled Bulk Migration.",
  },
  "/start-migration": {
    title: "Automation Setup",
    subtitle: "Configure Auto Sync and scheduled Bulk Migration.",
  },
  "/migration-history": {
    title: "Migration History",
    subtitle: "Monitor queued, processing, uploaded, and failed videos.",
  },
  "/settings": {
    title: "Settings",
    subtitle: "Default YouTube privacy, metadata rules, and sync preferences.",
  },
};

function Navbar({ onOpenSidebar }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { accounts, autoSync, metrics, notifications = [] } = useReelBridge();
  const [searchQuery, setSearchQuery] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);

  const meta = PAGE_META[location.pathname] || PAGE_META["/"];
  const bothConnected = accounts.instagram.connected && accounts.youtube.connected;
  const recentNotifications = [...notifications, ...autoSync.activity]
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 4);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    navigate("/instagram-media", { state: { initialSearch: searchQuery.trim() } });
  };

  return (
    <header className="sticky top-0 z-20 flex h-18 items-center justify-between gap-4 border-b border-neutral-200 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Open menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-white text-[#111111] hover:bg-neutral-50 lg:hidden"
        >
          <Menu size={18} />
        </button>

        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold tracking-tight text-[#111111] sm:text-lg">
            {meta.title}
          </h2>
          <p className="hidden truncate text-xs text-[#737373] sm:block">
            {meta.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* Global search shortcut */}
        <form
          onSubmit={handleSearchSubmit}
          className="hidden items-center gap-2 rounded-xl border border-neutral-200 bg-[#FAFAFA] px-3 py-2 transition-colors focus-within:border-[#111111] focus-within:bg-white md:flex"
        >
          <Search size={15} className="text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search reels..."
            className="w-40 bg-transparent text-xs text-[#111111] outline-none placeholder:text-neutral-400 lg:w-48"
          />
        </form>

        {/* Notifications popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowNotifications((prev) => !prev)}
            aria-label="Notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-600 transition-colors hover:border-neutral-300 hover:text-[#111111]"
          >
            <Bell size={16} strokeWidth={1.75} />
            {(metrics.failed > 0 || metrics.pending > 0) && (
              <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#111111]" />
            )}
          </button>

          {showNotifications && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setShowNotifications(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-lg">
                <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
                  <span className="text-xs font-semibold text-[#111111]">
                    Recent Activity
                  </span>
                  <Link
                    to="/migration-history"
                    onClick={() => setShowNotifications(false)}
                    className="text-xs font-medium text-[#737373] hover:text-[#111111]"
                  >
                    View all
                  </Link>
                </div>
                <div className="max-h-72 divide-y divide-neutral-100 overflow-y-auto">
                  {recentNotifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-[#737373]">
                      No recent activity yet.
                    </div>
                  ) : (
                    recentNotifications.map((item) => (
                      <div key={item.id} className="px-4 py-3">
                        <p className="text-xs leading-5 text-[#111111]">
                          {item.message}
                        </p>
                        <p className="mt-1 text-[11px] text-[#737373]">
                          {formatDateTime(item.timestamp)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Account quick status link */}
        <Link
          to="/connect-accounts"
          className={`hidden items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors sm:inline-flex ${
            bothConnected
              ? "border border-neutral-200 bg-white text-[#111111] hover:bg-neutral-50"
              : "bg-[#111111] text-white hover:bg-neutral-800"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              bothConnected ? "bg-emerald-500" : "bg-white/60"
            }`}
          />
          {bothConnected ? "Accounts Ready" : "Connect"}
        </Link>
      </div>
    </header>
  );
}

export default Navbar;
