
import { Bell, Search } from "lucide-react";

function Navbar() {
  return (
    <header className="flex h-20 items-center
      justify-between border-b border-zinc-800
      bg-zinc-950 px-8">

      <div>
        <h2 className="text-xl font-semibold">
          Dashboard
        </h2>
        <p className="text-sm text-zinc-500">
          Welcome back! Here's your migration overview.
        </p>
      </div>

      <div className="flex items-center gap-5">

        <div className="flex items-center gap-2 rounded-lg
          border border-zinc-800 bg-zinc-900 px-3 py-2">
          <Search size={17} className="text-zinc-500" />
          <input
            type="text"
            placeholder="Search..."
            className="w-36 bg-transparent text-sm
              outline-none placeholder:text-zinc-500"
          />
        </div>

        <button className="relative text-zinc-400
          hover:text-white">
          <Bell size={21} />
          <span className="absolute -right-1 -top-1
            h-2 w-2 rounded-full bg-indigo-500" />
        </button>

      </div>
    </header>
  );
}

export default Navbar;
