function StatCard({ title, value, icon: Icon, description, meta }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-6 transition-colors hover:border-neutral-300">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-[#737373]">{title}</p>
        {Icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#FAFAFA] text-[#111111]">
            <Icon size={17} strokeWidth={1.75} />
          </div>
        )}
      </div>

      <div className="mt-4 flex items-baseline justify-between gap-2">
        <h3 className="text-3xl font-semibold tracking-tight text-[#111111]">
          {value}
        </h3>
        {meta && (
          <span className="text-xs font-medium text-[#737373]">{meta}</span>
        )}
      </div>

      {description && (
        <p className="mt-2 text-xs leading-5 text-[#737373]">{description}</p>
      )}
    </div>
  );
}

export default StatCard;
