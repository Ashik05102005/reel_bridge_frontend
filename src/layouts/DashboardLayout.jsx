import { useState } from "react";
import { Outlet } from "react-router-dom";
import { CheckCircle2, Info, X, AlertTriangle } from "lucide-react";
import Sidebar from "../components/Sidebar";
import Navbar from "../components/Navbar";
import { useReelBridge } from "../hooks/useReelBridge";

function DashboardLayout() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { toast, dismissToast } = useReelBridge();

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111111]">
      <Sidebar
        mobileOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
      />

      <div className="flex min-h-screen flex-col lg:ml-64">
        <Navbar onOpenSidebar={() => setMobileSidebarOpen(true)} />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
          <Outlet />
        </main>
      </div>

      {/* Subtle floating toast feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm text-[#111111] shadow-lg"
        >
          {toast.tone === "success" ? (
            <CheckCircle2 size={17} className="shrink-0 text-emerald-600" />
          ) : toast.tone === "warning" ? (
            <AlertTriangle size={17} className="shrink-0 text-amber-600" />
          ) : (
            <Info size={17} className="shrink-0 text-neutral-500" />
          )}
          <span className="leading-5">{toast.message}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="ml-1 shrink-0 rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-[#111111]"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export default DashboardLayout;
