import { useState } from 'react';
import {
  CheckCircle,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  Image as ImageIcon,
  MessageSquareWarning,
  Plus,
  Trash2,
} from 'lucide-react';
import { Role, Ticket } from '../types/ngflow';
import { formatAgingDuration, formatDateTime, PRIORITY_META } from '../utils/ngflow';
import { KebabMenu, KebabMenuGroup } from './KebabMenu';
import { TicketStatusMarker } from './TicketStatusMarker';

interface QueueEntryListProps {
  role: Role;
  nowMs: number;
  allQueueCount: number;
  tickets: Ticket[];
  onOpenTicket: (ticketId: string) => void;
  onOpenCreateModal?: () => void;
  onRequestDeleteTicket?: (ticket: Ticket) => void;
}

export function QueueEntryList({
  role,
  nowMs,
  allQueueCount,
  tickets,
  onOpenTicket,
  onOpenCreateModal,
  onRequestDeleteTicket,
}: QueueEntryListProps) {
  const [defaultExpanded, setDefaultExpanded] = useState(true);
  const [rowOverrides, setRowOverrides] = useState<Record<string, boolean>>({});

  const isRowExpanded = (id: string) => {
    if (id in rowOverrides) return rowOverrides[id];
    return defaultExpanded;
  };

  const toggleRow = (id: string) => {
    setRowOverrides((prev) => {
      const current = id in prev ? prev[id] : defaultExpanded;
      return { ...prev, [id]: !current };
    });
  };

  const toggleAllRows = () => {
    setDefaultExpanded((prev) => !prev);
    setRowOverrides({});
  };

  const headerTitle = role === 'engineering' ? 'Belum Solved · Antrean' : 'Belum Solved · Laporan';

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      {/* Panel Header */}
      <div className="px-4 py-3 bg-orange-50/45 border-b border-orange-200/80 flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-[3px] bg-orange-500 shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">{headerTitle}</span>
          <span className="font-mono-tabular text-orange-700 shrink-0">({tickets.length})</span>
        </h2>

        {tickets.length > 0 && (
          <button
            type="button"
            onClick={toggleAllRows}
            title={
              defaultExpanded
                ? 'Collapse semua baris (hanya Assy / CCT / WP / Waktu / From)'
                : 'Expand semua baris untuk lihat cuplikan keluhan'
            }
            className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 cursor-pointer inline-flex items-center gap-1 transition-colors shrink-0 whitespace-nowrap"
          >
            {defaultExpanded ? (
              <>
                <ChevronsDownUp className="w-3.5 h-3.5 text-slate-500" />
                <span>Collapse Semua</span>
              </>
            ) : (
              <>
                <ChevronsUpDown className="w-3.5 h-3.5 text-slate-500" />
                <span>Expand Semua</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Desktop Column Headers */}
      {tickets.length > 0 && (
        <div className="hidden md:grid md:grid-cols-[28px_minmax(170px,1.4fr)_minmax(115px,0.9fr)_minmax(80px,0.6fr)_minmax(175px,1.2fr)_minmax(140px,1fr)_136px] gap-3 items-center px-4 py-2 bg-slate-50/90 border-b border-slate-200 text-xs font-semibold text-slate-500">
          <span className="sr-only">Toggle</span>
          <span>Assy No</span>
          <span>CCT</span>
          <span>WP</span>
          <span>Waktu</span>
          <span>From</span>
          <span className="text-right">Aksi</span>
        </div>
      )}

      {/* Queue Rows */}
      <div className="divide-y divide-slate-200/80">
        {allQueueCount === 0 ? (
          <div className="py-12 px-5 text-center space-y-3">
            <div className="flex justify-center text-emerald-600">
              <CheckCircle className="w-7 h-7" />
            </div>
            <p className="text-sm font-bold text-slate-900">
              {role === 'engineering' ? 'Antrean Validasi Kosong' : 'Belum Ada Laporan Aktif'}
            </p>
            {role === 'produksi' && onOpenCreateModal && (
              <button
                type="button"
                onClick={onOpenCreateModal}
                className="px-4 py-2 text-xs font-bold text-white bg-orange-600 rounded-lg cursor-pointer inline-flex items-center gap-1.5 hover:bg-orange-700"
              >
                <Plus className="w-3.5 h-3.5" />
                Lapor NG Baru
              </button>
            )}
          </div>
        ) : tickets.length === 0 ? (
          <div className="py-10 px-5 text-center">
            <p className="text-sm font-semibold text-slate-600">Tidak ada hasil yang cocok</p>
          </div>
        ) : (
          tickets.map((ticket) => {
            const pMeta = PRIORITY_META[ticket.priority];
            const aging = formatAgingDuration(ticket.reportedAtMs, nowMs);
            const isNeedInfo = ticket.status === 'need_info';
            const expanded = isRowExpanded(ticket.id);

            const actionLabel =
              role === 'engineering'
                ? 'Validasi'
                : isNeedInfo
                  ? 'Balas'
                  : 'Detail';

            const actionBtnClass =
              role === 'engineering'
                ? 'bg-blue-700 text-white hover:bg-blue-800 border-blue-700'
                : isNeedInfo
                  ? 'bg-amber-600 text-white hover:bg-amber-700 border-amber-600'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-200';

            const itemMenuGroups: KebabMenuGroup[] = [
              {
                title: role === 'engineering' ? 'Pemeriksaan Engineering' : 'Aksi Laporan',
                items: [
                  {
                    id: 'open',
                    label:
                      role === 'engineering'
                        ? isNeedInfo
                          ? 'Lanjutkan Validasi'
                          : 'Review & Validasi'
                        : isNeedInfo
                          ? 'Balas Revisi Engineering'
                          : 'Lihat Detail',
                    icon: <ExternalLink className="w-3.5 h-3.5" />,
                    onClick: () => onOpenTicket(ticket.id),
                  },
                  {
                    id: 'toggle-expand',
                    label: expanded ? 'Collapse Baris' : 'Expand Cuplikan',
                    icon: expanded ? (
                      <ChevronsDownUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronsUpDown className="w-3.5 h-3.5" />
                    ),
                    onClick: () => toggleRow(ticket.id),
                  },
                  ...(role === 'produksi' && onRequestDeleteTicket
                    ? [
                        {
                          id: 'delete',
                          label: 'Hapus Laporan',
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          danger: true,
                          onClick: () => onRequestDeleteTicket(ticket),
                        },
                      ]
                    : []),
                ],
              },
            ];

            return (
              <article
                key={ticket.id}
                className={`transition-colors ${
                  isNeedInfo ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'bg-white hover:bg-slate-50/80'
                }`}
              >
                {/* Primary Aligned Summary Row (Collapsed shows ONLY Assy / CCT / WP / Waktu / From) */}
                <div
                  onClick={() => toggleRow(ticket.id)}
                  className="px-4 py-3 cursor-pointer grid grid-cols-1 md:grid-cols-[28px_minmax(170px,1.4fr)_minmax(115px,0.9fr)_minmax(80px,0.6fr)_minmax(175px,1.2fr)_minmax(140px,1fr)_136px] gap-2 md:gap-3 items-center"
                >
                  {/* Desktop Chevron + Mobile Top Strip */}
                  <div className="flex items-center justify-between md:justify-start gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRow(ticket.id);
                        }}
                        aria-expanded={expanded}
                        aria-label={
                          expanded
                            ? `Collapse detail ${ticket.assyNo}`
                            : `Expand cuplikan ${ticket.assyNo}`
                        }
                        className="p-1 -ml-1 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 cursor-pointer shrink-0 transition-colors"
                      >
                        {expanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>

                      {/* Mobile-only inline Assy/CCT/WP */}
                      <div className="flex md:hidden items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0 font-mono-tabular">
                        <span
                          className={`w-2 h-2 rounded-[2px] shrink-0 ${
                            isNeedInfo ? 'bg-amber-500' : 'bg-orange-500'
                          }`}
                        />
                        <span className="text-sm font-bold text-slate-900">{ticket.assyNo}</span>
                        <span className="text-slate-300">/</span>
                        <span className="text-xs font-semibold text-slate-700">{ticket.cctNo}</span>
                        {ticket.wpNo && (
                          <>
                            <span className="text-slate-300">/</span>
                            <span className="text-xs font-semibold text-blue-700">
                              WP {ticket.wpNo}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Mobile-only Action + Kebab */}
                    <div
                      className="flex md:hidden items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenTicket(ticket.id)}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg border cursor-pointer whitespace-nowrap transition-colors ${actionBtnClass}`}
                      >
                        {actionLabel}
                      </button>
                      <KebabMenu
                        groups={itemMenuGroups}
                        ariaLabel={`Menu laporan ${ticket.assyNo}`}
                        stopPropagation
                      />
                    </div>
                  </div>

                  {/* Desktop Col 2: Status Color Square + Assy No */}
                  <div className="hidden md:flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-[3px] shrink-0 ${
                        isNeedInfo ? 'bg-amber-500' : 'bg-orange-500'
                      }`}
                      title={isNeedInfo ? 'Belum Solved · Perlu Info' : 'Belum Solved'}
                    />
                    <span className="font-mono-tabular text-sm font-bold text-slate-900 truncate">
                      {ticket.assyNo}
                    </span>
                  </div>

                  {/* Desktop Col 3: CCT */}
                  <div className="hidden md:block font-mono-tabular text-xs font-semibold text-slate-700 truncate">
                    {ticket.cctNo}
                  </div>

                  {/* Desktop Col 4: WP */}
                  <div className="hidden md:block font-mono-tabular text-xs font-semibold text-blue-700 truncate">
                    {ticket.wpNo ? `WP ${ticket.wpNo}` : <span className="text-slate-300">—</span>}
                  </div>

                  {/* Col 5: Waktu (+ Aging Timer) — Mobile shows Waktu · From together */}
                  <div className="pl-7 md:pl-0 flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs font-mono-tabular">
                    <span className="text-slate-600 whitespace-nowrap">
                      {formatDateTime(ticket.reportedAtMs)}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span
                      className={`font-bold whitespace-nowrap ${
                        aging.severity === 'overdue'
                          ? 'text-red-700'
                          : aging.severity === 'warning'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {aging.label}
                    </span>
                    <span className="md:hidden text-slate-300">·</span>
                    <span className="md:hidden font-sans text-slate-700 font-semibold truncate">
                      {ticket.prodPic}
                    </span>
                  </div>

                  {/* Desktop Col 6: From */}
                  <div className="hidden md:block text-xs font-semibold text-slate-800 truncate">
                    {ticket.prodPic}
                  </div>

                  {/* Desktop Col 7: Direct Action + Kebab */}
                  <div
                    className="hidden md:flex items-center justify-end gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenTicket(ticket.id)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer whitespace-nowrap transition-colors ${actionBtnClass}`}
                    >
                      {actionLabel}
                    </button>
                    <KebabMenu
                      groups={itemMenuGroups}
                      ariaLabel={`Menu laporan ${ticket.assyNo}`}
                      stopPropagation
                    />
                  </div>
                </div>

                {/* Expanded Detail Drawer (Clean Full-Width Snippet & Context) */}
                {expanded && (
                  <div
                    onClick={() => onOpenTicket(ticket.id)}
                    className="pl-11 pr-4 pb-3.5 pt-2.5 border-t border-slate-100 bg-slate-50/60 cursor-pointer flex flex-col md:flex-row md:items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-2 max-w-4xl">
                      <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap line-clamp-3">
                        {ticket.rawText}
                      </p>

                      {role === 'produksi' && isNeedInfo && ticket.revisionNote && (
                        <div className="flex items-start gap-1.5 text-xs text-amber-900 font-medium">
                          <MessageSquareWarning className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">
                            <strong>Revisi Engineering:</strong> {ticket.revisionNote}
                          </span>
                        </div>
                      )}

                      {role === 'engineering' && ticket.revisionReply && (
                        <div className="text-xs text-blue-800 font-medium line-clamp-2">
                          <strong>Klarifikasi Customer:</strong> {ticket.revisionReply}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center flex-wrap md:justify-end gap-x-3 gap-y-1 text-xs shrink-0">
                      <TicketStatusMarker status={ticket.status} />
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className={`font-mono-tabular font-bold ${pMeta.textClass}`}>
                        {pMeta.shortLabel}
                      </span>
                      {ticket.hasProdPhoto && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-600 inline-flex items-center gap-1 font-medium">
                            <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                            Foto
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
