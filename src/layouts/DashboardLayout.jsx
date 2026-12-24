
import { Outlet } from "react-router-dom";

import Sidebar from "../components/Sidebar";
import Navbar from "../components/Navbar";

function DashboardLayout() {
  return (
    <div className="min-h-screen bg-zinc-950 text-white">

      <Sidebar />

      <div className="ml-64">
        <Navbar />

        <main className="p-8">
          <Outlet />
        </main>
      </div>

    </div>
  );
}

export default DashboardLayout;
