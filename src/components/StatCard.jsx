
function StatCard({ title, value, icon: Icon, color, description }) {
  return (
    <div className="rounded-xl border border-zinc-800
      bg-zinc-900 p-5">

      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-400">
          {title}
        </p>

        <div className={`rounded-lg p-2 ${color}`}>
          <Icon size={20} />
        </div>
      </div>

      <h3 className="mt-4 text-3xl font-bold">
        {value}
      </h3>

      <p className="mt-2 text-xs text-zinc-500">
        {description}
      </p>

    </div>
  );
}

export default StatCard;
