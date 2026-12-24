
import {
  Instagram,
  Youtube,
  Clock,
  AlertCircle
} from "lucide-react";

import StatCard from "../components/StatCard";

function Dashboard() {

  const stats = [
    {
      title: "Videos Retrieved",
      value: "128",
      icon: Instagram,
      color: "bg-pink-500/10 text-pink-500",
      description: "From connected Instagram account"
    },
    {
      title: "Videos Uploaded",
      value: "96",
      icon: Youtube,
      color: "bg-red-500/10 text-red-500",
      description: "Successfully uploaded"
    },
    {
      title: "Pending Jobs",
      value: "12",
      icon: Clock,
      color: "bg-yellow-500/10 text-yellow-500",
      description: "Waiting for processing"
    },
    {
      title: "Failed Jobs",
      value: "3",
      icon: AlertCircle,
      color: "bg-orange-500/10 text-orange-500",
      description: "Need attention"
    }
  ];

  return (
    <div className="space-y-8">

      {/* Page Heading */}
      <div>
        <h1 className="text-2xl font-bold">
          Overview
        </h1>

        <p className="mt-1 text-sm text-zinc-500">
          Monitor your Instagram to YouTube migration.
        </p>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-1 gap-5
        sm:grid-cols-2 xl:grid-cols-4">

        {stats.map((stat) => (
          <StatCard
            key={stat.title}
            {...stat}
          />
        ))}

      </div>

      {/* Recent Activity */}
      <div className="rounded-xl border border-zinc-800
        bg-zinc-900 p-6">

        <h2 className="text-lg font-semibold">
          Recent Activity
        </h2>

        <p className="mt-2 text-sm text-zinc-500">
          Your recent migration jobs will appear here.
        </p>

        <div className="mt-8 flex flex-col items-center
          justify-center py-10 text-center">

          <div className="rounded-full bg-zinc-800 p-4">
            <Clock size={28} className="text-zinc-400" />
          </div>

          <h3 className="mt-4 font-medium">
            No recent activity
          </h3>

          <p className="mt-1 text-sm text-zinc-500">
            Start a migration to see your activity here.
          </p>

        </div>
      </div>

    </div>
  );
}

export default Dashboard;
