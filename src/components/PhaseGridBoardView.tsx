import React, { useMemo } from 'react';
import { Archive, Mail, MailOpen } from 'lucide-react';
import {
  DateRangeFilter,
  ProdDept,
  QueueStatusFilter,
  Role,
  Ticket,
  TicketPriority,
} from '../types/ngflow';
import {
  FALLBACK_TAG,
  formatDateTime,
  formatPhaseDateTime,
  matchesDateRange,
  matchesSmartQuery,
  PRIORITY_ORDER,
  summarizeComplaintTitle,
} from '../utils/ngflow';
import { HistorySearchModal } from './HistorySearchModal';

const LATEST_REPORT_LIMIT = 33;

interface PhaseGridBoardViewProps {
  workspaceId: string;
  role: Role;
  prodDept?: 'all' | ProdDept;
  tickets: Ticket[];
  nowMs: number;
  selectedTicketId: string | null;
  searchQuery: string;
  priorityFilter: 'all' | TicketPriority;
  queueStatusFilter: QueueStatusFilter;
  dateRangeFilter: DateRangeFilter;
  selectedTag: string;
  historyModalOpen: boolean;
  onOpenHistoryModal: () => void;
  onCloseHistoryModal: () => void;
  onOpenTicket: (ticketId: string) => void;
}

interface GridColumnDef {
  phase: 1 | 2 | 3 | 4;
  index: string;
  title: string;
  topBarClass: string;
  accentClass: string;
  countLabel: string;
  items: Ticket[];
  totalCount: number;
  showHistoryButton?: boolean;
}

export function PhaseGridBoardView({
  workspaceId,
  role,
  prodDept = 'all',
  tickets,
  nowMs,
  selectedTicketId,
  searchQuery,
  priorityFilter,
  queueStatusFilter,
  dateRangeFilter,
  selectedTag,
  historyModalOpen,
  onOpenHistoryModal,
  onCloseHistoryModal,
  onOpenTicket,
}: PhaseGridBoardViewProps) {
  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    tickets.forEach((t) => {
      const list = t.tags.length > 0 ? t.tags : [FALLBACK_TAG];
      list.forEach((tag) => {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }, [tickets]);

  const effectiveTag = useMemo(() => {
    if (selectedTag === 'ALL') return 'ALL';
    return availableTags.some((item) => item.tag === selectedTag) ? selectedTag : 'ALL';
  }, [selectedTag, availableTags]);

  const buckets = useMemo(() => {
    const col1Raw: Ticket[] = [];
    const col2Raw: Ticket[] = [];
    const col3Raw: Ticket[] = [];
    const col4Raw: Ticket[] = [];

    for (const t of tickets) {
      const isSolved = t.status === 'solved';
      const isNeedInfo = t.status === 'need_info';
      const isEngViewed = Boolean(t.engViewedAtMs);

      if (role === 'produksi') {
        if (!isSolved && !isNeedInfo && !isEngViewed) {
          col1Raw.push(t);
        } else if (!isSolved && !isNeedInfo && isEngViewed) {
          col2Raw.push(t);
        } else {
          col3Raw.push(t);
        }
      } else {
        if (!isSolved && !isNeedInfo && !isEngViewed) {
          col1Raw.push(t);
        } else if (!isSolved && !isNeedInfo && isEngViewed) {
          col2Raw.push(t);
        } else if (isNeedInfo || (isSolved && !t.prodReceivedAtMs)) {
          col3Raw.push(t);
        } else {
          col4Raw.push(t);
        }
      }
    }

    col1Raw.sort((a, b) => {
      const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (pDiff !== 0) return pDiff;
      return (b.reportedAtMs || b.lastMessageAtMs) - (a.reportedAtMs || a.lastMessageAtMs);
    });

    col2Raw.sort((a, b) => {
      const aUnread = role === 'produksi' ? a.unreadForProd : a.unreadForEng;
      const bUnread = role === 'produksi' ? b.unreadForProd : b.unreadForEng;
      if (aUnread !== bUnread) return aUnread ? -1 : 1;
      const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (pDiff !== 0) return pDiff;
      return b.lastMessageAtMs - a.lastMessageAtMs;
    });

    col3Raw.sort((a, b) => {
      const aNeedInfo = a.status === 'need_info' ? 0 : 1;
      const bNeedInfo = b.status === 'need_info' ? 0 : 1;
      if (aNeedInfo !== bNeedInfo) return aNeedInfo - bNeedInfo;

      const aUnread = role === 'produksi' ? a.unreadForProd : a.unreadForEng;
      const bUnread = role === 'produksi' ? b.unreadForProd : b.unreadForEng;
      if (aUnread !== bUnread) return aUnread ? -1 : 1;

      const bTime = b.validatedAtMs || b.revisionRequestedAtMs || b.lastMessageAtMs;
      const aTime = a.validatedAtMs || a.revisionRequestedAtMs || a.lastMessageAtMs;
      return bTime - aTime;
    });

    col4Raw.sort((a, b) => {
      const bTime = b.prodReceivedAtMs || b.validatedAtMs || b.lastMessageAtMs;
      const aTime = a.prodReceivedAtMs || a.validatedAtMs || a.lastMessageAtMs;
      return bTime - aTime;
    });

    const prodCol3LatestRaw =
      role === 'produksi' ? col3Raw.slice(0, LATEST_REPORT_LIMIT) : col3Raw;
    const prodCol3OverflowTotal =
      role === 'produksi' ? Math.max(0, col3Raw.length - LATEST_REPORT_LIMIT) : 0;

    const engCol4LatestRaw =
      role === 'engineering' ? col4Raw.slice(0, LATEST_REPORT_LIMIT) : col4Raw;
    const engCol4OverflowTotal =
      role === 'engineering' ? Math.max(0, col4Raw.length - LATEST_REPORT_LIMIT) : 0;

    const matchesFilter = (t: Ticket) => {
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (queueStatusFilter !== 'all' && t.status !== queueStatusFilter) return false;
      if (!matchesDateRange(t.lastMessageAtMs || t.reportedAtMs, dateRangeFilter, nowMs)) {
        return false;
      }
      if (effectiveTag !== 'ALL') {
        const tags = t.tags.length > 0 ? t.tags : [FALLBACK_TAG];
        if (!tags.includes(effectiveTag)) return false;
      }
      return matchesSmartQuery(t, searchQuery);
    };

    const liveHistoryColumnItems =
      role === 'produksi' ? prodCol3LatestRaw : engCol4LatestRaw;
    const liveBoardIds = liveHistoryColumnItems
      .filter((t) => t.status === 'solved')
      .map((t) => t.id);

    return {
      col1Total: col1Raw.length,
      col2Total: col2Raw.length,
      col3Total: prodCol3LatestRaw.length,
      col4Total: engCol4LatestRaw.length,
      overflowHistoryTotal:
        role === 'produksi' ? prodCol3OverflowTotal : engCol4OverflowTotal,
      liveBoardCount: liveHistoryColumnItems.length,
      liveBoardIds,
      col1: col1Raw.filter(matchesFilter),
      col2: col2Raw.filter(matchesFilter),
      col3: prodCol3LatestRaw.filter(matchesFilter),
      col4: engCol4LatestRaw.filter(matchesFilter),
    };
  }, [
    tickets,
    role,
    priorityFilter,
    queueStatusFilter,
    dateRangeFilter,
    nowMs,
    effectiveTag,
    searchQuery,
  ]);

  const renderPhaseCard = (ticket: Ticket, phaseIndex: 1 | 2 | 3 | 4) => {
    const isSelected = selectedTicketId === ticket.id;
    const isUnread = role === 'produksi' ? ticket.unreadForProd : ticket.unreadForEng;
    const isNeedInfo = ticket.status === 'need_info';
    const summaryTitle = summarizeComplaintTitle(ticket.rawText, ticket.tags[0]);

    const phaseTimeMs =
      phaseIndex === 1
        ? ticket.reportedAtMs
        : phaseIndex === 2
          ? ticket.engViewedAtMs || ticket.lastMessageAtMs
          : phaseIndex === 3
            ? isNeedInfo
              ? ticket.revisionRequestedAtMs || ticket.lastMessageAtMs
              : ticket.validatedAtMs || ticket.lastMessageAtMs
            : ticket.prodReceivedAtMs || ticket.validatedAtMs || ticket.lastMessageAtMs;

    const senderName =
      phaseIndex <= 2
        ? ticket.prodPic
        : isNeedInfo
          ? ticket.revisionRequestedBy || ticket.lastSenderName || ticket.prodPic
          : ticket.engPic || ticket.lastSenderName || ticket.prodPic;

    const cardSurfaceClass = isSelected
      ? 'bg-[#DCEBFF] border-[#1D6BFF] ring-1 ring-[#1D6BFF]'
      : isUnread
        ? role === 'engineering'
          ? 'bg-[#E9F2FF] hover:bg-[#DCEBFF] border-[#1D6BFF] shadow-xs'
          : isNeedInfo
            ? 'bg-[#FEF3C7] hover:bg-[#FDE68A]/85 border-[#D97706] shadow-xs'
            : 'bg-[#FFF0E2] hover:bg-[#FFE3C7] border-[#EA580C] shadow-xs'
        : isNeedInfo
          ? 'bg-[#FAF8F2] hover:bg-white border-[#D97706]/35'
          : 'bg-[#F8FAFC] hover:bg-white hover:border-[#94A9C8] border-[#D8E2F0]';

    const unreadToneClass =
      role === 'engineering'
        ? 'text-[#1D4ED8]'
        : isNeedInfo
          ? 'text-[#B45309]'
          : 'text-[#C2410C]';

    const unreadDotClass =
      role === 'engineering'
        ? 'bg-[#1D6BFF]'
        : isNeedInfo
          ? 'bg-[#D97706]'
          : 'bg-[#EA580C]';

    return (
      <article
        key={ticket.id}
        onClick={() => onOpenTicket(ticket.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenTicket(ticket.id);
          }
        }}
        className={`rounded-lg border p-3.5 space-y-2 cursor-pointer transition-all focus:outline-none focus-visible:ring-2 ${
          role === 'engineering'
            ? 'focus-visible:ring-[#1D6BFF]'
            : 'focus-visible:ring-[#EA580C]'
        } ${cardSurfaceClass}`}
      >
        {/* Row 1: Catalog Code + Time */}
        <div className="flex items-center justify-between gap-2 text-[0.68rem]">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            {role === 'engineering' && (
              <span
                className={`font-mono-tabular text-[0.62rem] font-extrabold px-1.5 py-0.5 rounded leading-none shrink-0 ${
                  isUnread
                    ? 'text-[#1D4ED8] bg-white border border-[#93C5FD]'
                    : 'text-[#64748B] bg-white border border-[#CBD5E1]'
                }`}
              >
                {ticket.prodDept}
              </span>
            )}
            <span
              className={`font-mono-tabular truncate ${
                isUnread ? 'font-extrabold text-[#0B162C]' : 'font-semibold text-[#475569]'
              }`}
            >
              {ticket.assyNo}
              {ticket.cctNo ? ` · ${ticket.cctNo}` : ''}
            </span>
            {ticket.wpNo && (
              <span
                className={`font-mono-tabular shrink-0 ${
                  isUnread ? 'font-semibold text-[#334155]' : 'text-[#94A3B8]'
                }`}
              >
                · {ticket.wpNo.toUpperCase().startsWith('WP') ? ticket.wpNo : `WP ${ticket.wpNo}`}
              </span>
            )}
          </div>

          <span
            title={formatDateTime(phaseTimeMs)}
            className={`font-mono-tabular text-[0.66rem] whitespace-nowrap shrink-0 ${
              isUnread ? `font-extrabold ${unreadToneClass}` : 'text-[#94A3B8]'
            }`}
          >
            {formatPhaseDateTime(phaseTimeMs)}
          </span>
        </div>

        {/* Row 2: Complaint Title */}
        <p
          className={`text-[0.84rem] leading-snug line-clamp-2 break-words ${
            isUnread ? 'font-extrabold text-[#0B162C]' : 'font-normal text-[#475569]'
          }`}
        >
          {summaryTitle}
        </p>

        {/* Row 3: Sender + Read/Unread & Semantic Status */}
        <div className="pt-2 border-t border-[#E2E8F0]/80 flex items-center justify-between gap-2 text-[0.68rem]">
          <span
            className={`truncate ${
              isUnread ? 'font-semibold text-[#334155]' : 'font-normal text-[#94A3B8]'
            }`}
          >
            {senderName}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            {ticket.priority === 'critical' && (
              <span className={`font-bold ${isUnread ? 'text-[#DC2626]' : 'text-[#DC2626]/75'}`}>
                Kritis
              </span>
            )}
            {isNeedInfo && (
              <span className={`font-bold ${isUnread ? 'text-[#D97706]' : 'text-[#D97706]/75'}`}>
                Perlu Info
              </span>
            )}
            {isUnread ? (
              <span className={`inline-flex items-center gap-1 font-extrabold ${unreadToneClass}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${unreadDotClass}`} aria-hidden="true" />
                <Mail className="w-3 h-3" />
                <span>Belum dibaca</span>
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1 font-medium text-[#94A3B8]"
                title="Sudah dibaca"
              >
                <MailOpen className="w-3 h-3" />
                <span>Dibaca</span>
              </span>
            )}
          </div>
        </div>
      </article>
    );
  };

  const columns: GridColumnDef[] =
    role === 'produksi'
      ? [
          {
            phase: 1,
            index: '01',
            title: 'Request Dikirim',
            topBarClass: 'bg-[#EA580C]',
            accentClass: 'text-[#EA580C]',
            countLabel: String(buckets.col1.length),
            items: buckets.col1,
            totalCount: buckets.col1Total,
          },
          {
            phase: 2,
            index: '02',
            title: 'Validasi Engineering',
            topBarClass: 'bg-[#1D6BFF]',
            accentClass: 'text-[#1D6BFF]',
            countLabel: String(buckets.col2.length),
            items: buckets.col2,
            totalCount: buckets.col2Total,
          },
          {
            phase: 3,
            index: '03',
            title: 'Hasil Validasi',
            topBarClass: 'bg-[#059669]',
            accentClass: 'text-[#059669]',
            countLabel: `${buckets.col3Total}/${LATEST_REPORT_LIMIT}`,
            items: buckets.col3,
            totalCount: buckets.col3Total,
            showHistoryButton: true,
          },
        ]
      : [
          {
            phase: 1,
            index: '01',
            title: 'Request Masuk',
            topBarClass: 'bg-[#EA580C]',
            accentClass: 'text-[#EA580C]',
            countLabel: String(buckets.col1.length),
            items: buckets.col1,
            totalCount: buckets.col1Total,
          },
          {
            phase: 2,
            index: '02',
            title: 'Proses Validasi',
            topBarClass: 'bg-[#1D6BFF]',
            accentClass: 'text-[#1D6BFF]',
            countLabel: String(buckets.col2.length),
            items: buckets.col2,
            totalCount: buckets.col2Total,
          },
          {
            phase: 3,
            index: '03',
            title: 'Hasil Validasi',
            topBarClass: 'bg-[#4338CA]',
            accentClass: 'text-[#4338CA]',
            countLabel: String(buckets.col3.length),
            items: buckets.col3,
            totalCount: buckets.col3Total,
          },
          {
            phase: 4,
            index: '04',
            title: 'Diterima User',
            topBarClass: 'bg-[#059669]',
            accentClass: 'text-[#059669]',
            countLabel: `${buckets.col4Total}/${LATEST_REPORT_LIMIT}`,
            items: buckets.col4,
            totalCount: buckets.col4Total,
            showHistoryButton: true,
          },
        ];

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* ENDOC PHASE BOARD */}
      <div
        className={`flex-1 min-h-0 grid gap-4 items-stretch ${
          role === 'produksi'
            ? 'grid-cols-1 lg:grid-cols-3'
            : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
        }`}
      >
        {columns.map((col) => (
          <section
            key={col.phase}
            aria-label={`${col.index} ${col.title}`}
            className={`glass-panel rounded-xl overflow-hidden flex flex-col min-h-0 ${
              role === 'produksi' ? 'h-[460px] lg:h-full' : 'h-[440px] xl:h-full'
            }`}
          >
            <div className={`h-[3px] w-full shrink-0 ${col.topBarClass}`} aria-hidden="true" />

            <div className="px-3.5 py-2.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className={`font-mono-tabular text-xs font-bold leading-none ${col.accentClass}`}>
                  {col.index}
                </span>
                <h2 className="font-display text-[0.8125rem] font-bold text-[#0B162C] truncate">
                  {col.title}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {col.showHistoryButton && (
                  <button
                    type="button"
                    onClick={onOpenHistoryModal}
                    title="Cari arsip lama di History"
                    className="px-2 py-1 text-[0.68rem] font-semibold text-[#0B162C] bg-white hover:bg-[#EEF3FA] border border-[#D8E2F0] rounded-md cursor-pointer inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <Archive className="w-3 h-3 text-[#64748B]" />
                    <span>
                      History
                      {buckets.overflowHistoryTotal > 0 ? ` (${buckets.overflowHistoryTotal})` : ''}
                    </span>
                  </button>
                )}

                <span className={`font-mono-tabular text-xs font-bold shrink-0 ${col.accentClass}`}>
                  {col.countLabel}
                </span>
              </div>
            </div>

            <div className="p-2.5 space-y-2.5 flex-1 min-h-0 overflow-y-auto bg-[#F4F7FC]/60">
              {col.items.length === 0 ? (
                <div className="h-full min-h-[180px] flex flex-col items-center justify-center p-5 text-center">
                  <p className="text-xs text-[#64748B]">
                    {col.totalCount === 0
                      ? 'Belum ada pesan di fase ini'
                      : 'Tidak ada yang cocok dengan filter'}
                  </p>
                </div>
              ) : (
                col.items.map((ticket) => renderPhaseCard(ticket, col.phase))
              )}
            </div>
          </section>
        ))}
      </div>

      {/* ON-DEMAND HISTORY SEARCH MODAL */}
      <HistorySearchModal
        open={historyModalOpen}
        workspaceId={workspaceId}
        role={role}
        prodDept={prodDept}
        liveBoardIds={buckets.liveBoardIds}
        liveBoardCount={buckets.liveBoardCount}
        overflowHistoryCount={buckets.overflowHistoryTotal}
        availableTags={availableTags}
        onClose={onCloseHistoryModal}
        onOpenTicket={onOpenTicket}
      />
    </div>
  );
}
