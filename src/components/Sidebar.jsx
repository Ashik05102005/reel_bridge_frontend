
import {
  LayoutDashboard,
  Instagram,
  Youtube,
  Plug,
  UploadCloud,
  History,
  Settings,
  UserRound,
  Repeat2
} from "lucide-react";

const menuItems = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Connect Accounts", icon: Plug },
  { name: "Instagram Media", icon: Instagram },
  { name: "Start Migration", icon: UploadCloud },
  { name: "Migration History", icon: History },
];

function Sidebar() {
  return (
    <aside className="fixed left-0 top-0 h-screen w-64
      border-r border-zinc-800 bg-zinc-950 p-5">

      {/* Logo */}
      <div className="mb-10 flex items-center gap-3">
        <div className="rounded-xl bg-indigo-600 p-2">
          <Repeat2 size={24} />
        </div>

        <h1 className="text-xl font-bold tracking-wide">
          ReelBridge
        </h1>
      </div>

      {/* Main Menu */}
      <p className="mb-4 text-xs font-semibold uppercase
        tracking-wider text-zinc-500">
        Main Menu
      </p>

      <nav className="space-y-2">
        {menuItems.map((item, index) => {
          const Icon = item.icon;

          return (
            <button
              key={item.name}
              className={`flex w-full items-center gap-3
                rounded-lg px-4 py-3 text-sm transition
                ${
                  index === 0
                    ? "bg-indigo-600 text-white"
                    : "text-zinc-400 hover:bg-zinc-800 hover:text-white"
                }`}
            >
              <Icon size={19} />
              {item.name}
            </button>
          );
        })}
      </nav>

      {/* Preferences */}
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

      {/* Bottom Profile */}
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
