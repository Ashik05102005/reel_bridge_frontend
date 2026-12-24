
import { NavLink } from "react-router-dom";

import {
  LayoutDashboard,
  Video,
  PlayCircle,
  Plug,
  UploadCloud,
  History,
  Settings,
  UserRound,
  Repeat2
} from "lucide-react";

const menuItems = [
  { name: "Dashboard", icon: LayoutDashboard, path: "/" },
  { name: "Connect Accounts", icon: Plug, path: "/connect-accounts" },
  { name: "Instagram Media", icon: Video, path: "/instagram-media" },
  { name: "Start Migration", icon: UploadCloud, path: "/start-migration" },
  { name: "Migration History", icon: History, path: "/migration-history" },
];

function Sidebar() {
  return (
    <aside className="fixed left-0 top-0 h-screen w-64
      border-r border-zinc-800 bg-zinc-950 p-5">

      <div className="mb-10 flex items-center gap-3">
        <div className="rounded-xl bg-indigo-600 p-2">
          <Repeat2 size={24} />
        </div>

        <h1 className="text-xl font-bold">ReelBridge</h1>
      </div>

      <p className="mb-4 text-xs font-semibold uppercase
        tracking-wider text-zinc-500">
        Main Menu
      </p>

      <nav className="space-y-2">
        {menuItems.map((item) => {
          const Icon = item.icon;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-4 py-3
                text-sm transition ${
                  isActive
                    ? "bg-indigo-600 text-white"
                    : "text-zinc-400 hover:bg-zinc-800 hover:text-white"
                }`
              }
            >
              <Icon size={19} />
              {item.name}
            </NavLink>
          );
        })}
      </nav>

      <div className="mt-10">
        <p className="mb-4 text-xs font-semibold uppercase
          tracking-wider text-zinc-500">
          Preferences
        </p>

        <button className="flex w-full items-center gap-3
          rounded-lg px-4 py-3 text-sm text-zinc-400
          hover:bg-zinc-800 hover:text-white">
          <Settings size={19} />
          Settings
        </button>

        <button className="flex w-full items-center gap-3
          rounded-lg px-4 py-3 text-sm text-zinc-400
          hover:bg-zinc-800 hover:text-white">
          <UserRound size={19} />
          Profile
        </button>
      </div>

      <div className="absolute bottom-5 left-5 right-5
        flex items-center gap-3 border-t border-zinc-800 pt-5">

        <div className="flex h-10 w-10 items-center
          justify-center rounded-full bg-indigo-600 font-semibold">
          A
        </div>

        <div>
          <p className="text-sm font-medium">Admin User</p>
          <p className="text-xs text-zinc-500">Administrator</p>
        </div>
      </div>

    </aside>
  );
}

export default Sidebar;
