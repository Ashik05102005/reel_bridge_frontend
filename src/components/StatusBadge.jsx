const STATUS_STYLES = {
  connected: {
    label: "Connected",
    classes: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  disconnected: {
    label: "Not connected",
    classes: "border-neutral-200 bg-neutral-100 text-neutral-600",
    dot: "bg-neutral-400",
  },
  active: {
    label: "Active",
    classes: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  running: {
    label: "Running",
    classes: "border-neutral-900 bg-neutral-900 text-white",
    dot: "bg-emerald-400",
  },
  scheduled: {
    label: "Scheduled",
    classes: "border-neutral-200 bg-neutral-100 text-neutral-800",
    dot: "bg-neutral-700",
  },
  paused: {
    label: "Paused",
    classes: "border-amber-200 bg-amber-50 text-amber-800",
    dot: "bg-amber-500",
  },
  idle: {
    label: "Idle",
    classes: "border-neutral-200 bg-neutral-100 text-neutral-600",
    dot: "bg-neutral-400",
  },
  completed: {
    label: "Completed",
    classes: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  cancelled: {
    label: "Cancelled",
    classes: "border-neutral-200 bg-neutral-100 text-neutral-600",
    dot: "bg-neutral-400",
  },
  uploaded: {
    label: "Uploaded",
    classes: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  processing: {
    label: "Processing",
    classes: "border-neutral-200 bg-neutral-100 text-neutral-900",
    dot: "bg-neutral-900 animate-pulse",
  },
  pending: {
    label: "Pending",
    classes: "border-amber-200 bg-amber-50 text-amber-800",
    dot: "bg-amber-500",
  },
  failed: {
    label: "Failed",
    classes: "border-red-200 bg-red-50 text-red-700",
    dot: "bg-red-500",
  },
  demo: {
    label: "Demo Mode",
    classes: "border-neutral-200 bg-white text-neutral-700",
    dot: "bg-neutral-400",
  },
};

function StatusBadge({ status = "idle", label, className = "", showDot = true }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.idle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${style.classes} ${className}`}
    >
      {showDot && <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />}
      {label || style.label}
    </span>
  );
}

export default StatusBadge;
