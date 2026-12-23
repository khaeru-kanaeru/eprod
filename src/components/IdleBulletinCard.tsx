import { ArrowUpRight, Pin, X } from 'lucide-react';
import { Role, TicketPriority, TicketStatus } from '../types/ngflow';
import { formatPhaseDateTime } from '../utils/ngflow';

export interface IdleBulletinItem {
  ticketId: string;
  senderName: string;
  senderRole: Role;
  eventTag?: string;
  snippet: string;
  summaryTitle: string;
  priority: TicketPriority;
  status: TicketStatus;
  assyNo: string;
  cctNo: string;
  arrivedAtMs: number;
}

interface IdleBulletinCardProps {
  items: IdleBulletinItem[];
  role: Role;
  onOpenTicket: (ticketId: string) => void;
  onDismiss: () => void;
}

export function IdleBulletinCard({
  items,
  role,
  onOpenTicket,
  onDismiss,
}: IdleBulletinCardProps) {
  if (items.length === 0) return null;

  const isEngPortal = role === 'engineering';
  const isPicPortal = role === 'pic_eng';
  const topStripeClass = isEngPortal
    ? 'from-blue-500/90 via-sky-400/90 to-indigo-400/90'
    : isPicPortal
      ? 'from-indigo-500/90 via-blue-500/90 to-emerald-400/90'
      : 'from-emerald-500/90 via-teal-400/90 to-orange-400/90';

  return (
    <aside
      role="region"
      aria-label="Mading Pemberitahuan Pesan Masuk"
      className="fixed top-16 right-4 sm:right-6 z-[110] w-[calc(100vw-2rem)] max-w-[410px] glass-panel bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-[#D8E2F0] overflow-hidden animate-modal-enter"
    >
      {/* Top Hairline */}
      <div className={`h-[3px] w-full bg-gradient-to-r ${topStripeClass}`} aria-hidden="true" />

      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200/70 flex items-start justify-between gap-3 bg-white/80">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              isEngPortal || isPicPortal
                ? 'bg-blue-100/90 text-blue-700'
                : 'bg-emerald-100/90 text-emerald-700'
            }`}
          >
            <Pin className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-slate-900 leading-tight">
              Mading Pemberitahuan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-snug">
              {items.length} pemberitahuan baru masuk saat layar idle / ditinggalkan
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup pemberitahuan"
          title="Tutup"
          className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100/90 rounded-xl cursor-pointer transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Bulletin Items */}
      <div className="max-h-[56vh] overflow-y-auto divide-y divide-slate-200/60">
        {items.map((item) => {
          const senderDept =
            item.senderRole === 'pic_eng'
              ? 'PIC ENG'
              : item.senderRole === 'engineering'
                ? 'Engineering'
                : 'Customer';
          const statusLabel =
            item.eventTag ||
            (item.status === 'solved'
              ? 'Solusi'
              : item.status === 'need_info'
                ? 'Perlu Info'
                : item.priority === 'critical'
                  ? 'Kritis'
                  : 'Baru');

          const statusToneClass =
            item.eventTag === 'Auto-Close PIC'
              ? 'text-emerald-700'
              : item.eventTag === 'Job Baru'
                ? 'text-blue-700'
                : item.status === 'solved'
                  ? 'text-emerald-700'
                  : item.status === 'need_info'
                    ? 'text-amber-700'
                    : item.priority === 'critical'
                      ? 'text-red-700'
                      : 'text-blue-700';

          return (
            <button
              key={`${item.ticketId}-${item.arrivedAtMs}`}
              type="button"
              onClick={() => onOpenTicket(item.ticketId)}
              className="w-full text-left px-4 py-3 bg-emerald-50/45 hover:bg-emerald-100/70 transition-colors cursor-pointer group flex flex-col gap-1.5"
            >
              {/* Meta Line: Sender + Dept + Status · Timestamp */}
              <div className="flex items-center justify-between gap-2 w-full">
                <div className="flex items-center gap-1.5 min-w-0 text-xs">
                  <span className="font-extrabold text-slate-900 truncate">
                    Dari: {item.senderName}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-slate-500 shrink-0">{senderDept}</span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className={`font-bold shrink-0 ${statusToneClass}`}>{statusLabel}</span>
                </div>

                <span className="font-mono-tabular text-[0.68rem] font-semibold text-slate-500 whitespace-nowrap shrink-0">
                  {formatPhaseDateTime(item.arrivedAtMs)}
                </span>
              </div>

              {/* Summary Title */}
              <div className="text-xs font-bold text-slate-900 leading-snug line-clamp-1">
                {item.summaryTitle}
              </div>

              {/* Message Snippet + Open Hint */}
              <div className="flex items-end justify-between gap-2 w-full">
                <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 flex-1 min-w-0">
                  “{item.snippet}”
                </p>
                <span className="inline-flex items-center gap-0.5 text-[0.68rem] font-bold text-emerald-700 group-hover:text-emerald-900 whitespace-nowrap shrink-0">
                  Buka
                  <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer Action Bar */}
      <div className="px-4 py-2.5 bg-white/80 border-t border-slate-200/70 flex items-center justify-between gap-3">
        <span className="text-[0.7rem] text-slate-500">
          Klik pemberitahuan untuk langsung membuka
        </span>
        <button
          type="button"
          onClick={onDismiss}
          className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-100 hover:text-slate-900 cursor-pointer transition-colors whitespace-nowrap"
        >
          Tutup
        </button>
      </div>
    </aside>
  );
}
