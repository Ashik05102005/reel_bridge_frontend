import { NavLink, useLocation } from "react-router-dom";
import {
  History,
  LayoutDashboard,
  LogOut,
  Plug,
  Repeat2,
  Settings,
  SlidersHorizontal,
  Video,
  X,
} from "lucide-react";
import { useReelBridge } from "../hooks/useReelBridge";

const primaryMenu = [
  { name: "Dashboard", icon: LayoutDashboard, path: "/" },
  { name: "Connect Accounts", icon: Plug, path: "/connect-accounts" },
  { name: "Instagram Media", icon: Video, path: "/instagram-media" },
  {
    name: "Automation Setup",
    icon: SlidersHorizontal,
    path: "/automation-setup",
    alsoMatch: "/start-migration",
  },
  { name: "Migration History", icon: History, path: "/migration-history" },
];

const preferenceMenu = [
  { name: "Settings", icon: Settings, path: "/settings" },
];

function Sidebar({ mobileOpen, onClose }) {
  const location = useLocation();
  const { settings, demoMode, isAuthenticated, logout } = useReelBridge();

  const initials = (settings.displayName || "Admin User")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      {/* Brand */}
      <div className="flex h-18 items-center justify-between border-b border-neutral-200 px-5">
        <NavLink
          to="/"
          onClick={onClose}
          className="flex items-center gap-2.5 text-[#111111]"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#111111] text-white">
            <Repeat2 size={18} strokeWidth={2} />
          </div>
          <div>
            <span className="block text-[15px] font-bold tracking-tight leading-none">
              ReelBridge
            </span>
            <span className="mt-1 block text-[11px] font-medium text-[#737373] leading-none">
              Reels → Shorts
            </span>
          </div>
        </NavLink>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close sidebar"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#737373] hover:bg-neutral-100 hover:text-[#111111] lg:hidden"
        >
          <X size={18} />
        </button>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-6">
        <p className="mb-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
          Workspace
        </p>

        <nav className="space-y-1">
          {primaryMenu.map((item) => {
            const Icon = item.icon;
            const isManualActive =
              item.alsoMatch && location.pathname === item.alsoMatch;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/"}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive || isManualActive
                      ? "bg-[#111111] text-white"
                      : "text-neutral-600 hover:bg-neutral-100 hover:text-[#111111]"
                  }`
                }
              >
                <Icon size={17} strokeWidth={1.75} />
                {item.name}
              </NavLink>
            );
          })}
        </nav>

        <p className="mb-2.5 mt-8 px-3 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
          Preferences
        </p>

        <nav className="space-y-1">
          {preferenceMenu.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-[#111111] text-white"
                      : "text-neutral-600 hover:bg-neutral-100 hover:text-[#111111]"
                  }`
                }
              >
                <Icon size={17} strokeWidth={1.75} />
                {item.name}
              </NavLink>
            );
          })}
        </nav>

        {demoMode && (
          <div className="mx-1 mt-8 rounded-xl border border-neutral-200 bg-[#FAFAFA] p-3.5">
            <p className="text-xs font-semibold text-[#111111]">Demo Mode</p>
            <p className="mt-1 text-[11px] leading-4 text-[#737373]">
              Simulated frontend data. Connect the DRF + Celery backend for live uploads.
            </p>
          </div>
        )}
      </div>

      {/* Footer Profile */}
      <div className="border-t border-neutral-200 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-[#FAFAFA] text-xs font-semibold text-[#111111]">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[#111111]">
                {settings.displayName}
              </p>
              <p className="truncate text-xs text-[#737373]">{settings.email}</p>
            </div>
          </div>
          {!demoMode && isAuthenticated && (
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              aria-label="Sign out"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-[#111111]"
            >
              <LogOut size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-neutral-200 bg-white lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/25 backdrop-blur-[1px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-neutral-200 bg-white shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}

export default Sidebar;
