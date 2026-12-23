import { ProjectStatus } from '../types/bei';
import { STATUS_META } from '../utils/bei';

interface ProjectStatusBadgeProps {
  status: ProjectStatus;
  compact?: boolean;
}

/** Distinct upright status badge matching ENDOC's .mon-status-badge character */
export function ProjectStatusBadge({ status, compact = false }: ProjectStatusBadgeProps) {
  const meta = STATUS_META[status];
  const stateClass =
    status === 'close'
      ? 'mon-status-closed'
      : status === 'close_breakdown'
        ? 'mon-status-pending'
        : status === 'in_progress'
          ? 'mon-status-progress'
          : 'mon-status-open';

  return (
    <span
      className={`mon-status-badge ${stateClass} rounded-md ${
        compact ? 'px-2 py-1 text-[0.62rem] gap-1.5' : 'px-2.5 py-1.5 text-[0.66rem] gap-1.5'
      }`}
    >
      <span className="mon-status-dot w-1.5 h-1.5 rounded-full shrink-0" aria-hidden="true" />
      <span className="mon-status-text">{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
