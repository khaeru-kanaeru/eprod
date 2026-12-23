import { useEffect, useRef } from 'react';
import { AlertTriangle, Clock, Mail, MailOpen, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DraftItem, MailFolder, Role, SlaConfig, Ticket } from '../types/ngflow';
import {
  formatDateTime,
  formatPhaseDateTime,
  PRIORITY_META,
  summarizeComplaintTitle,
} from '../utils/ngflow';
import { evaluateTicketSla } from '../utils/slaAndExport';

interface MailSidebarListProps {
  folder: MailFolder;
  role: Role;
  nowMs: number;
  slaConfig?: SlaConfig;
  tickets: Ticket[];
  drafts: DraftItem[];
  totalFolderCount: number;
  selectedTicketId: string | null;
  selectedDraftId: string | null;
  expanded?: boolean;
  submitting?: boolean;
  onSelectTicket: (ticketId: string) => void;
  onSelectDraft: (draft: DraftItem) => void;
  onDeleteDraft: (draftId: string) => void;
  onStartCompose?: () => void;
  onMoveToTrash?: (ticket: Ticket) => void;
  onRestoreFromTrash?: (ticket: Ticket) => void;
  onPermanentDelete?: (ticket: Ticket) => void;
  onEmptyTrash?: () => void;
}

export function MailSidebarList({
  folder,
  role,
  nowMs,
  slaConfig,
  tickets,
  drafts,
  totalFolderCount,
  selectedTicketId,
  selectedDraftId,
  expanded = false,
  submitting = false,
  onSelectTicket,
  onSelectDraft,
  onDeleteDraft,
  onStartCompose,
  onMoveToTrash,
  onRestoreFromTrash,
  onPermanentDelete,
  onEmptyTrash,
}: MailSidebarListProps) {
  const isDrafts = folder === 'drafts';
  const isTrash = folder === 'trash';
  const isInbox = folder === 'inbox';
  const listScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedTicketId || !listScrollRef.current) return;
    const target = Array.from(
      listScrollRef.current.querySelectorAll<HTMLElement>('[data-ticket-id]')
    ).find((el) => el.dataset.ticketId === selectedTicketId);
    target?.scrollIntoView({ block: 'nearest' });
  }, [selectedTicketId, expanded]);

  if (isDrafts) {
    if (drafts.length === 0) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 bg-white">
          <div className="space-y-1.5">
            <p className="font-mono-tabular text-[0.68rem] font-semibold tracking-widest text-[#1D6BFF]">
              ARSIP DRAF
            </p>
            <p className="font-display text-xl font-bold text-[#0B162C]">
              Belum ada draf tersimpan
            </p>
            <p className="text-xs text-[#64748B] max-w-[260px] leading-relaxed">
              Pesan yang ditunda dari form Report NG Document akan tersimpan otomatis di sini.
            </p>
          </div>
          {onStartCompose && (
            <button
              type="button"
              onClick={onStartCompose}
              className="px-4 py-2 text-xs font-bold text-white bg-[#EA580C] hover:bg-[#C2410C] rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Buat Report NG
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="divide-y divide-[#E6EDF7] flex-1 min-h-0 overflow-y-auto bg-white">
        {drafts.map((draft) => {
          const isSelected = selectedDraftId === draft.id;
          const draftTitle = summarizeComplaintTitle(draft.rawText, draft.tags[0] || 'Draf NG');

          return (
            <div
              key={draft.id}
              onClick={() => onSelectDraft(draft)}
              className={`${expanded ? 'px-4 sm:px-6 py-4' : 'px-4 py-3.5'} cursor-pointer transition-colors space-y-1 ${
                isSelected ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFD]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.68rem] font-bold text-[#D97706]">Draf</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono-tabular text-[0.68rem] text-[#64748B] whitespace-nowrap">
                    {formatPhaseDateTime(draft.updatedAtMs)}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteDraft(draft.id);
                    }}
                    title="Hapus Draf"
                    className="p-0.5 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p
                className="text-[0.84rem] font-semibold text-[#0B162C] leading-snug break-words"
                title={draft.rawText}
              >
                {draftTitle}
              </p>

              {expanded && draft.rawText.trim() && (
                <p title={draft.rawText} className="text-xs text-[#64748B] truncate leading-relaxed">
                  {draft.rawText.replace(/\s+/g, ' ').trim()}
                </p>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // Empty Inbox / Outbox / Trash
  if (totalFolderCount === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 bg-white">
        <div className="space-y-1.5">
          <p className="font-mono-tabular text-[0.68rem] font-semibold tracking-widest text-[#1D6BFF]">
            {isTrash ? 'KOTAK SAMPAH' : isInbox ? 'KOTAK MASUK' : 'KOTAK KELUAR'}
          </p>
          <p className="font-display text-xl font-bold text-[#0B162C]">
            {isTrash
              ? 'Kotak sampah kosong'
              : isInbox
                ? 'Belum ada pesan masuk'
                : 'Belum ada pesan keluar'}
          </p>
          <p className="text-xs text-[#64748B] max-w-[250px] leading-relaxed">
            {isTrash
              ? 'Pesan yang dihapus dari Kotak Masuk atau Kotak Keluar akan tersimpan di sini.'
              : isInbox
                ? role === 'produksi'
                  ? 'Balasan dan solusi dari Engineering akan muncul di sini.'
                  : 'Laporan NG masuk dari Customer akan muncul di sini.'
                : 'Pesan yang sudah dikirim akan tercatat beserta progres validasinya.'}
          </p>
        </div>
        {!isTrash && role === 'produksi' && onStartCompose && (
          <button
            type="button"
            onClick={onStartCompose}
            className="px-4 py-2 text-xs font-bold text-white bg-[#EA580C] hover:bg-[#C2410C] rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Buat Report NG
          </button>
        )}
      </div>
    );
  }

  if (tickets.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-white">
        <p className="font-display text-lg font-bold text-[#0B162C]">
          Tidak ada pesan yang cocok
        </p>
        <p className="text-xs text-[#64748B] mt-1">
          Coba ubah kata kunci pencarian atau filter kategori.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
      {/* Trash Empty Action Bar */}
      {isTrash && totalFolderCount > 0 && onEmptyTrash && (
        <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-semibold text-[#0B162C]">
            {totalFolderCount} pesan di Sampah
          </span>
          <button
            type="button"
            disabled={submitting}
            onClick={onEmptyTrash}
            className="px-3 py-1 text-xs font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg cursor-pointer disabled:opacity-50 transition-colors"
          >
            Kosongkan
          </button>
        </div>
      )}

      <div ref={listScrollRef} className="divide-y divide-[#E6EDF7] flex-1 min-h-0 overflow-y-auto">
        {tickets.map((ticket, idx) => {
          const isSelected = selectedTicketId === ticket.id;
          const isUnread =
            !isTrash && (role === 'produksi' ? ticket.unreadForProd : ticket.unreadForEng);
          const isSolved = ticket.status === 'solved';
          const isNeedInfo = ticket.status === 'need_info';
          const prevTicket = idx > 0 ? tickets[idx - 1] : null;
          const showUnsolvedHeader = !isTrash && idx === 0 && !isSolved;
          const showSolvedDivider =
            !isTrash && isSolved && prevTicket !== null && prevTicket.status !== 'solved';
          const unsolvedCountInList = showUnsolvedHeader
            ? tickets.filter((t) => t.status !== 'solved').length
            : 0;
          const solvedCountInList = showSolvedDivider
            ? tickets.filter((t) => t.status === 'solved').length
            : 0;
          const pMeta = PRIORITY_META[ticket.priority];
          const summaryTitle = summarizeComplaintTitle(ticket.rawText, ticket.tags[0]);

          const unreadTextLabel =
            role === 'produksi'
              ? isSolved
                ? 'Solusi baru'
                : 'Balasan baru'
              : ticket.messageCount > 1
                ? 'Balasan baru'
                : 'Belum dibaca';

          const unreadLabelTone =
            role === 'engineering'
              ? 'text-[#1D4ED8]'
              : isNeedInfo
                ? 'text-[#B45309]'
                : 'text-[#C2410C]';

          const unreadDotTone =
            role === 'engineering'
              ? 'bg-[#1D6BFF]'
              : isNeedInfo
                ? 'bg-[#D97706]'
                : 'bg-[#EA580C]';

          const unreadTimeTone =
            role === 'engineering'
              ? 'font-extrabold text-[#1D4ED8]'
              : isNeedInfo
                ? 'font-extrabold text-[#B45309]'
                : 'font-extrabold text-[#C2410C]';

          const rowSurfaceClass = isSelected
            ? isUnread
              ? role === 'engineering'
                ? 'bg-[#DCEBFF] ring-1 ring-inset ring-[#1D6BFF]/60'
                : 'bg-[#FFE7D1] ring-1 ring-inset ring-[#EA580C]/60'
              : 'bg-[#E2E8F0]/75 ring-1 ring-inset ring-[#64748B]/40'
            : isUnread
              ? role === 'engineering'
                ? 'bg-[#E9F2FF] hover:bg-[#DCEBFF]'
                : isNeedInfo
                  ? 'bg-[#FEF3C7] hover:bg-[#FDE68A]/80'
                  : 'bg-[#FFF0E2] hover:bg-[#FFE3C7]'
              : isTrash
                ? 'bg-white hover:bg-[#F8FAFD]'
                : 'bg-[#F6F8FB] hover:bg-[#EDF2F7]';

          return (
            <div key={ticket.id}>
              {showUnsolvedHeader && (
                <div className="px-4 py-2 bg-[#0B162C] text-white flex items-center justify-between text-[0.68rem] font-semibold tracking-wider">
                  <span>BELUM TERSOLVED ({unsolvedCountInList})</span>
                  <span className="font-mono-tabular text-[0.68rem] text-[#7DD3FC]">Aktif</span>
                </div>
              )}
              {showSolvedDivider && (
                <div className="px-4 py-2 bg-[#F8FAFD] border-y border-[#D8E2F0] flex items-center justify-between text-[0.68rem] font-bold tracking-wider text-[#3B4B68]">
                  <span>SUDAH TERSOLVED ({solvedCountInList})</span>
                  <span className="text-[0.7rem] font-semibold text-[#059669]">Arsip</span>
                </div>
              )}
              <article
                data-ticket-id={ticket.id}
                onClick={() => onSelectTicket(ticket.id)}
                className={`group ${expanded ? 'px-4 sm:px-6 py-4' : 'px-4 py-3.5'} cursor-pointer transition-colors space-y-1.5 ${rowSurfaceClass}`}
              >
                {/* Row 1: Read/Unread State + Catalog Code + Time */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 truncate text-[0.7rem]">
                    {!isTrash &&
                      (isUnread ? (
                        <span
                          className={`inline-flex items-center gap-1.5 font-extrabold shrink-0 ${unreadLabelTone}`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${unreadDotTone}`}
                            aria-hidden="true"
                          />
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          <span>{unreadTextLabel}</span>
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 font-medium text-[#94A3B8] shrink-0"
                          title="Sudah dibaca"
                        >
                          <MailOpen className="w-3.5 h-3.5 shrink-0" />
                          <span>Dibaca</span>
                        </span>
                      ))}

                    {role === 'engineering' && (
                      <>
                        {!isTrash && <span className="text-[#CBD5E1]">·</span>}
                        <span
                          className={`font-mono-tabular text-[0.64rem] font-extrabold px-1.5 py-0.5 rounded leading-none shrink-0 ${
                            isUnread
                              ? 'text-[#1D4ED8] bg-white border border-[#93C5FD]'
                              : 'text-[#64748B] bg-white/80 border border-[#CBD5E1]'
                          }`}
                        >
                          {ticket.prodDept}
                        </span>
                      </>
                    )}

                    {ticket.priority !== 'normal' && (
                      <>
                        <span className="text-[#CBD5E1]">·</span>
                        <span
                          title={`Prioritas: ${pMeta.fullLabel}`}
                          className={`font-bold shrink-0 ${
                            ticket.priority === 'critical'
                              ? isUnread
                                ? 'text-[#DC2626]'
                                : 'text-[#DC2626]/75'
                              : isUnread
                                ? 'text-[#D97706]'
                                : 'text-[#D97706]/75'
                          }`}
                        >
                          {ticket.priority === 'critical' ? 'Kritis' : 'Tinggi'}
                        </span>
                      </>
                    )}

                    <span className="text-[#CBD5E1]">·</span>
                    <span
                      className={`font-mono-tabular truncate ${
                        isUnread
                          ? 'font-extrabold text-[#0B162C]'
                          : 'font-medium text-[#64748B]'
                      }`}
                    >
                      {ticket.assyNo}
                      {ticket.cctNo ? ` · ${ticket.cctNo}` : ''}
                    </span>
                  </div>

                  {/* Top-Right: Date & Time + Hover Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      title={formatDateTime(
                        isTrash
                          ? ticket.deletedAtMs || ticket.lastMessageAtMs
                          : ticket.lastMessageAtMs
                      )}
                      className={`font-mono-tabular text-[0.68rem] whitespace-nowrap ${
                        isUnread ? unreadTimeTone : 'font-normal text-[#94A3B8]'
                      }`}
                    >
                      {formatPhaseDateTime(
                        isTrash
                          ? ticket.deletedAtMs || ticket.lastMessageAtMs
                          : ticket.lastMessageAtMs
                      )}
                    </span>

                    {isTrash ? (
                      <>
                        {onRestoreFromTrash && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRestoreFromTrash(ticket);
                            }}
                            title="Pulihkan Pesan"
                            className="p-0.5 text-[#64748B] hover:text-[#059669] cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onPermanentDelete && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={(e) => {
                              e.stopPropagation();
                              onPermanentDelete(ticket);
                            }}
                            title="Hapus Permanen"
                            className="p-0.5 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    ) : (
                      onMoveToTrash && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveToTrash(ticket);
                          }}
                          title="Pindahkan ke Kotak Sampah"
                          className="p-0.5 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer transition-opacity text-[#64748B] hover:text-[#DC2626]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Row 2: Crisp Title + Unboxed Semantic Status */}
                <div className="flex items-start justify-between gap-3">
                  <p
                    title={ticket.rawText}
                    className={`text-[0.86rem] leading-snug break-words min-w-0 flex-1 ${
                      isUnread
                        ? 'font-extrabold text-[#0B162C]'
                        : 'font-normal text-[#475569]'
                    }`}
                  >
                    {summaryTitle}
                  </p>

                  <div className="flex items-center gap-2 shrink-0 pt-0.5">
                    {role === 'engineering' &&
                      !isTrash &&
                      !isSolved &&
                      slaConfig &&
                      (() => {
                        const sla = evaluateTicketSla(ticket, slaConfig, nowMs);
                        if (sla.state !== 'overdue' && sla.state !== 'warning') return null;
                        return (
                          <span
                            title={`Target SLA Solve: ${sla.targetResolveMinutes} menit`}
                            className={`font-mono-tabular inline-flex items-center gap-1 text-[0.7rem] font-bold whitespace-nowrap ${
                              sla.state === 'overdue' ? 'text-[#DC2626]' : 'text-[#D97706]'
                            }`}
                          >
                            {sla.state === 'overdue' ? (
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                            ) : (
                              <Clock className="w-3 h-3 shrink-0" />
                            )}
                            <span>{sla.shortLabel}</span>
                          </span>
                        );
                      })()}

                    {(isSolved || isNeedInfo) && (
                      <span
                        className={`shrink-0 text-xs ${
                          isUnread ? 'font-extrabold' : 'font-semibold opacity-80'
                        } ${isSolved ? 'text-[#059669]' : 'text-[#D97706]'}`}
                      >
                        {isSolved ? 'Solved' : 'Perlu Info'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Row 3 (Expanded list): Single-line message excerpt */}
                {expanded &&
                  (() => {
                    const fullMessageText = (
                      role === 'produksi' && isInbox
                        ? (ticket.status === 'solved'
                            ? ticket.engSolution
                            : ticket.status === 'need_info'
                              ? ticket.revisionNote
                              : '') || ticket.rawText
                        : role === 'engineering' &&
                            isInbox &&
                            ticket.messageCount > 1 &&
                            ticket.lastSenderRole === 'produksi' &&
                            ticket.revisionReply.trim()
                          ? ticket.revisionReply
                          : ticket.rawText
                    )
                      .replace(/\s+/g, ' ')
                      .trim();

                    if (!fullMessageText) return null;

                    return (
                      <p
                        title={fullMessageText}
                        className={`text-xs truncate leading-relaxed ${
                          isUnread ? 'font-medium text-[#1E293B]' : 'font-normal text-[#94A3B8]'
                        }`}
                      >
                        {fullMessageText}
                      </p>
                    );
                  })()}
              </article>
            </div>
          );
        })}
      </div>
    </div>
  );
}
