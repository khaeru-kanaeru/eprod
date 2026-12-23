import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  Image as ImageIcon,
  Inbox,
  Mail,
  MailOpen,
  MessageSquare,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { Role, Ticket } from '../types/ngflow';
import { formatAgingDuration, formatDateTime, PRIORITY_META } from '../utils/ngflow';
import { KebabMenu, KebabMenuGroup } from './KebabMenu';
import { MailProgressStepper } from './MailProgressStepper';
import { TicketStatusMarker } from './TicketStatusMarker';

interface MailLogListProps {
  folder: 'inbox' | 'outbox';
  role: Role;
  nowMs: number;
  totalFolderCount: number;
  unreadCount: number;
  tickets: Ticket[];
  onOpenTicket: (ticket: Ticket) => void;
  onOpenCreateModal?: () => void;
  onRequestDeleteTicket?: (ticket: Ticket) => void;
}

export function MailLogList({
  folder,
  role,
  nowMs,
  totalFolderCount,
  unreadCount,
  tickets,
  onOpenTicket,
  onOpenCreateModal,
  onRequestDeleteTicket,
}: MailLogListProps) {
  const [defaultExpanded, setDefaultExpanded] = useState(false);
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

  const isInbox = folder === 'inbox';
  const title = isInbox ? 'Kotak Masuk' : 'Kotak Keluar';
  const partyColumnLabel = isInbox ? 'Dari' : 'Kepada / Pengirim';

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      {/* Mail Folder Header */}
      <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {isInbox ? (
            <Inbox
              className={`w-4 h-4 shrink-0 ${
                role === 'engineering' ? 'text-blue-700' : 'text-orange-600'
              }`}
            />
          ) : (
            <Send className="w-4 h-4 shrink-0 text-slate-600" />
          )}
          <h2 className="text-sm font-bold text-slate-900 truncate">{title}</h2>
          <span className="font-mono-tabular text-xs font-bold text-slate-500 shrink-0">
            ({tickets.length})
          </span>
          {isInbox && unreadCount > 0 && (
            <>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span
                className={`text-xs font-bold font-mono-tabular whitespace-nowrap ${
                  role === 'engineering' ? 'text-blue-700' : 'text-orange-700'
                }`}
              >
                {unreadCount} baru
              </span>
            </>
          )}
        </div>

        {tickets.length > 0 && (
          <button
            type="button"
            onClick={toggleAllRows}
            title={
              defaultExpanded
                ? 'Collapse semua baris (Assy / CCT / WP / Waktu / From)'
                : 'Expand semua untuk lihat cuplikan pesan'
            }
            className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 cursor-pointer inline-flex items-center gap-1 transition-colors shrink-0 whitespace-nowrap"
          >
            {defaultExpanded ? (
              <>
                <ChevronsDownUp className="w-3.5 h-3.5 text-slate-500" />
                <span>Collapse</span>
              </>
            ) : (
              <>
                <ChevronsUpDown className="w-3.5 h-3.5 text-slate-500" />
                <span>Expand</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Desktop Column Headers */}
      {tickets.length > 0 && (
        <div className="hidden lg:grid lg:grid-cols-[28px_minmax(150px,1fr)_minmax(240px,1.7fr)_165px_minmax(145px,0.9fr)_110px] gap-3 items-center px-4 py-2 bg-slate-50/50 border-b border-slate-200 text-xs font-semibold text-slate-500">
          <span className="sr-only">Toggle</span>
          <span>{partyColumnLabel}</span>
          <span>Assy · CCT · WP</span>
          <span>Progress</span>
          <span>Waktu</span>
          <span className="text-right">Aksi</span>
        </div>
      )}

      {/* Email Log Rows */}
      <div className="divide-y divide-slate-200/75">
        {totalFolderCount === 0 ? (
          <div className="py-14 px-5 text-center space-y-3">
            <div className="flex justify-center text-slate-300">
              {isInbox ? <Inbox className="w-8 h-8" /> : <Send className="w-8 h-8" />}
            </div>
            <p className="text-sm font-bold text-slate-800">
              {isInbox ? 'Kotak Masuk Kosong' : 'Belum Ada Pesan Keluar'}
            </p>
            {role === 'produksi' && !isInbox && onOpenCreateModal && (
              <button
                type="button"
                onClick={onOpenCreateModal}
                className="px-4 py-2 text-xs font-bold text-white bg-orange-600 rounded-lg cursor-pointer inline-flex items-center gap-1.5 hover:bg-orange-700"
              >
                <Plus className="w-3.5 h-3.5" />
                Tulis Laporan NG
              </button>
            )}
          </div>
        ) : tickets.length === 0 ? (
          <div className="py-12 px-5 text-center">
            <p className="text-sm font-semibold text-slate-600">Tidak ada pesan yang cocok</p>
          </div>
        ) : (
          tickets.map((ticket) => {
            const pMeta = PRIORITY_META[ticket.priority];
            const aging = formatAgingDuration(ticket.reportedAtMs, nowMs);
            const expanded = isRowExpanded(ticket.id);
            const isUnread =
              isInbox && (role === 'produksi' ? ticket.unreadForProd : ticket.unreadForEng);
            const isSolved = ticket.status === 'solved';
            const isNeedInfo = ticket.status === 'need_info';

            const statusDotColor = isSolved
              ? 'bg-emerald-500'
              : isNeedInfo
                ? 'bg-amber-500'
                : 'bg-orange-500';

            const partyDisplay = isInbox
              ? role === 'produksi'
                ? ticket.engPic || ticket.revisionRequestedBy || 'Engineering'
                : ticket.prodPic
              : role === 'produksi'
                ? ticket.prodPic
                : ticket.engPic || ticket.revisionRequestedBy || 'Engineering';

            const canDelete =
              role === 'produksi' && !isSolved && Boolean(onRequestDeleteTicket);

            const itemMenuGroups: KebabMenuGroup[] = [
              {
                title: 'Aksi Pesan',
                items: [
                  {
                    id: 'open',
                    label: 'Buka Thread',
                    icon: <ExternalLink className="w-3.5 h-3.5" />,
                    onClick: () => onOpenTicket(ticket),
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
                  ...(canDelete && onRequestDeleteTicket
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

            const openActionLabel =
              isInbox && !isSolved
                ? role === 'engineering'
                  ? 'Balas'
                  : 'Balas'
                : 'Buka';

            const openActionBtnClass =
              isUnread && role === 'engineering'
                ? 'bg-blue-700 text-white border-blue-700 hover:bg-blue-800'
                : isUnread && role === 'produksi'
                  ? 'bg-orange-600 text-white border-orange-600 hover:bg-orange-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100';

            return (
              <article
                key={ticket.id}
                className={`transition-colors ${
                  isUnread
                    ? role === 'engineering'
                      ? 'bg-[#E9F2FF] hover:bg-[#DCEBFF]'
                      : 'bg-[#FFF0E2] hover:bg-[#FFE3C7]'
                    : 'bg-[#F8FAFC] hover:bg-[#EDF2F7]'
                }`}
              >
                {/* Primary 1-line Email Log Row */}
                <div
                  onClick={() => onOpenTicket(ticket)}
                  className="px-4 py-3 cursor-pointer grid grid-cols-1 lg:grid-cols-[28px_minmax(150px,1fr)_minmax(240px,1.7fr)_165px_minmax(145px,0.9fr)_110px] gap-2.5 lg:gap-3 items-center"
                >
                  {/* Col 1: Collapse / Expand Chevron + Mobile Header */}
                  <div className="flex items-center justify-between lg:justify-start gap-2">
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

                      {/* Mobile From + Status + Read/Unread */}
                      <div className="flex lg:hidden items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-[3px] shrink-0 ${statusDotColor}`}
                        />
                        {isInbox &&
                          (isUnread ? (
                            <Mail
                              className={`w-3.5 h-3.5 shrink-0 ${
                                role === 'engineering' ? 'text-blue-700' : 'text-orange-600'
                              }`}
                            />
                          ) : (
                            <MailOpen className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                          ))}
                        <span
                          className={`text-sm truncate ${
                            isUnread ? 'font-extrabold text-slate-950' : 'font-normal text-slate-600'
                          }`}
                        >
                          {partyDisplay}
                        </span>
                      </div>
                    </div>

                    {/* Mobile Action + Kebab */}
                    <div
                      className="flex lg:hidden items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenTicket(ticket)}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg border cursor-pointer whitespace-nowrap transition-colors ${openActionBtnClass}`}
                      >
                        {openActionLabel}
                      </button>
                      <KebabMenu
                        groups={itemMenuGroups}
                        ariaLabel={`Menu pesan ${ticket.assyNo}`}
                        stopPropagation
                      />
                    </div>
                  </div>

                  {/* Col 2 (Desktop): Status Square + Read/Unread + From/To */}
                  <div className="hidden lg:flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-[3px] shrink-0 ${statusDotColor}`}
                      title={
                        isSolved
                          ? 'Sudah Solved'
                          : isNeedInfo
                            ? 'Belum Solved · Perlu Info'
                            : 'Belum Solved'
                      }
                    />
                    {isInbox &&
                      (isUnread ? (
                        <Mail
                          className={`w-3.5 h-3.5 shrink-0 ${
                            role === 'engineering' ? 'text-blue-700' : 'text-orange-600'
                          }`}
                          aria-label="Belum dibaca"
                        />
                      ) : (
                        <MailOpen
                          className="w-3.5 h-3.5 shrink-0 text-slate-400"
                          aria-label="Sudah dibaca"
                        />
                      ))}
                    <span
                      className={`text-sm truncate ${
                        isUnread ? 'font-extrabold text-slate-950' : 'font-normal text-slate-600'
                      }`}
                    >
                      {partyDisplay}
                    </span>
                  </div>

                  {/* Col 3: Subject (Assy · CCT · WP) + Meta Icons */}
                  <div className="pl-7 lg:pl-0 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0">
                    <span
                      className={`font-mono-tabular text-sm ${
                        isUnread ? 'font-extrabold text-slate-950' : 'font-semibold text-slate-600'
                      }`}
                    >
                      {ticket.assyNo}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span
                      className={`font-mono-tabular text-xs ${
                        isUnread ? 'font-bold text-slate-800' : 'font-normal text-slate-500'
                      }`}
                    >
                      {ticket.cctNo}
                    </span>
                    {ticket.wpNo && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span
                          className={`font-mono-tabular text-xs font-semibold ${
                            isUnread ? 'text-blue-700' : 'text-blue-700/75'
                          }`}
                        >
                          WP {ticket.wpNo}
                        </span>
                      </>
                    )}
                    {ticket.priority !== 'normal' && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className={`font-mono-tabular text-[0.7rem] font-bold ${pMeta.textClass}`}>
                          {pMeta.shortLabel}
                        </span>
                      </>
                    )}
                    {ticket.messageCount > 1 && (
                      <span className="ml-1 inline-flex items-center gap-0.5 text-[0.7rem] font-mono-tabular font-semibold text-slate-400">
                        <MessageSquare className="w-3 h-3" />
                        {ticket.messageCount}
                      </span>
                    )}
                    {(ticket.hasProdPhoto || ticket.hasEngPhoto) && (
                      <ImageIcon className="w-3.5 h-3.5 text-slate-400 ml-0.5 shrink-0" />
                    )}
                  </div>

                  {/* Col 4: 4-Dot GoFood/Package Progress Tracker */}
                  <div className="pl-7 lg:pl-0">
                    <MailProgressStepper ticket={ticket} variant="compact" />
                  </div>

                  {/* Col 5: Waktu (+ Aging if not solved) */}
                  <div className="pl-7 lg:pl-0 flex lg:flex-col lg:items-start items-center gap-x-2 gap-y-0.5 text-xs font-mono-tabular">
                    <span
                      className={
                        isUnread
                          ? role === 'engineering'
                            ? 'font-extrabold text-blue-700'
                            : 'font-extrabold text-orange-700'
                          : 'font-normal text-slate-400'
                      }
                    >
                      {formatDateTime(ticket.lastMessageAtMs)}
                    </span>
                    {!isSolved && (
                      <span
                        className={`text-[0.7rem] font-bold ${
                          aging.severity === 'overdue'
                            ? 'text-red-700'
                            : aging.severity === 'warning'
                              ? 'text-amber-700'
                              : 'text-slate-400'
                        }`}
                      >
                        Tunggu {aging.label}
                      </span>
                    )}
                  </div>

                  {/* Col 6 (Desktop): Direct Open/Reply + Kebab */}
                  <div
                    className="hidden lg:flex items-center justify-end gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenTicket(ticket)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer whitespace-nowrap transition-colors ${openActionBtnClass}`}
                    >
                      {openActionLabel}
                    </button>
                    <KebabMenu
                      groups={itemMenuGroups}
                      ariaLabel={`Menu pesan ${ticket.assyNo}`}
                      stopPropagation
                    />
                  </div>
                </div>

                {/* Expanded Preview Snippet */}
                {expanded && (
                  <div
                    onClick={() => onOpenTicket(ticket)}
                    className="pl-11 pr-4 pb-3.5 pt-2 border-t border-slate-100 bg-slate-50/60 cursor-pointer flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                  >
                    <p className="text-sm text-slate-700 leading-relaxed line-clamp-2 max-w-4xl">
                      <span className="font-semibold text-slate-900">{ticket.lastSenderName}:</span>{' '}
                      {ticket.lastMessagePreview || ticket.rawText}
                    </p>
                    <div className="shrink-0">
                      <TicketStatusMarker status={ticket.status} />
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
