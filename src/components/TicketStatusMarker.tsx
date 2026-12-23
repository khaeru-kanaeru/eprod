import { TicketStatus } from '../types/ngflow';

interface TicketStatusMarkerProps {
  status: TicketStatus;
  compact?: boolean;
}

const STATUS_STYLE: Record<
  TicketStatus,
  {
    label: string;
    compactLabel: string;
    textClass: string;
    dotClass: string;
  }
> = {
  pending: {
    label: 'Belum Solved',
    compactLabel: 'Belum Solved',
    textClass: 'text-orange-700',
    dotClass: 'bg-orange-500',
  },
  need_info: {
    label: 'Perlu Info',
    compactLabel: 'Perlu Info',
    textClass: 'text-amber-700',
    dotClass: 'bg-amber-500',
  },
  solved: {
    label: 'Solved',
    compactLabel: 'Solved',
    textClass: 'text-emerald-700',
    dotClass: 'bg-emerald-600',
  },
};

export function TicketStatusMarker({ status, compact = false }: TicketStatusMarkerProps) {
  const meta = STATUS_STYLE[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-bold leading-none whitespace-nowrap shrink-0 ${meta.textClass}`}
    >
      <span className={`w-2 h-2 rounded-[2px] shrink-0 ${meta.dotClass}`} aria-hidden="true" />
      <span>{compact ? meta.compactLabel : meta.label}</span>
    </span>
  );
}
