import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Columns3,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  Image as ImageIcon,
  Layers,
  List,
  PauseCircle,
  PlayCircle,
  SlidersHorizontal,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AdminMonitoringStatus,
  ENG_SECTION_IDS,
  EngSectionId,
  PicEngUser,
  PROD_DEPTS,
  ProdDept,
  SectionPicAssignmentMap,
  SectionTaskStatus,
  SlaConfig,
  SlaEvaluation,
  Ticket,
  TicketPriority,
  ToastType,
} from '../types/ngflow';
import {
  computeAdminMonitoringStatus,
  computeAssyGroupMonitoringStatus,
  ENG_SECTION_META,
  formatDateTime,
  formatPhaseDateTime,
  getTicketSectionState,
  matchesSmartQuery,
  normalizeAssyKey,
  PRIORITY_META,
  PRIORITY_ORDER,
  summarizeComplaintTitle,
} from '../utils/ngflow';
import {
  DEFAULT_SLA_CONFIG,
  evaluateTicketSla,
  exportFilteredTicketsToCsv,
} from '../utils/slaAndExport';
import { GeneralSearchBar } from './GeneralSearchBar';
import { StatusFilterBar, StatusFilterTone } from './StatusFilterBar';
import { SectionFilterSelector } from './SectionFilterSelector';
import {
  MonitoringStatusTile,
  SectionMatrixCellData,
  SectionMatrixLegend,
  SectionProgressMatrix,
} from './SectionProgressMatrix';
import { TicketAuditTimeline } from './TicketAuditTimeline';
import { TicketStatusMarker } from './TicketStatusMarker';

interface AdminSectionMonitoringViewProps {
  tickets: Ticket[];
  defaultAdminPic: string;
  picUsers?: PicEngUser[];
  photoCache: Record<string, string>;
  submitting: boolean;
  readOnly?: boolean;
  customerDept?: ProdDept;
  nowMs?: number;
  slaConfig?: SlaConfig;
  workspaceName?: string;
  prodDeptFilter?: 'all' | ProdDept;
  deptCounts?: Record<ProdDept, number>;
  onProdDeptFilterChange?: (dept: 'all' | ProdDept) => void;
  onOpenSlaConfig?: () => void;
  onShowToast?: (message: string, type: ToastType) => void;
  onEnsurePhoto: (photoId: string) => void;
  onZoomImage: (src: string, caption: string) => void;
  onSaveAffectedSections?: (
    ticket: Ticket,
    selectedSections: EngSectionId[],
    adminPicName: string,
    sectionPicAssignments?: SectionPicAssignmentMap
  ) => Promise<void>;
  onToggleAdminSectionPending?: (
    ticket: Ticket,
    pending: boolean,
    pendingNote: string
  ) => Promise<void>;
  onOpenTicketThread?: (ticketId: string) => void;
  onOpenEngValidationForTicket?: (ticketId: string) => void;
  onOpenEnderModal?: (ticket: Ticket) => void;
}

interface MergedSectionSummary {
  sectionId: EngSectionId;
  status: SectionTaskStatus;
  closedCount: number;
  pendingCount: number;
  totalCount: number;
  picNames: string[];
  assignedPicNames: string[];
}

interface AssyMonitoringGroup {
  assyKey: string;
  assyNo: string;
  tickets: Ticket[];
  status: AdminMonitoringStatus;
  highestPriority: TicketPriority;
  latestUpdatedMs: number;
  mergedSections: MergedSectionSummary[];
  cellsBySection: Partial<Record<EngSectionId, SectionMatrixCellData>>;
  totalSlots: number;
  closedSlots: number;
  picPendingSlots: number;
  allTicketsSolved: boolean;
  adminPendingNotes: string[];
  slaEval: SlaEvaluation;
}

interface MonitoringColumnDef {
  key: AdminMonitoringStatus;
  title: string;
  subtitle: string;
  topBarClass: string;
  countClass: string;
  icon: React.ReactNode;
  items: AssyMonitoringGroup[];
  totalCount: number;
}

export function AdminSectionMonitoringView({
  tickets,
  defaultAdminPic,
  picUsers = [],
  photoCache,
  submitting,
  readOnly = false,
  customerDept,
  nowMs,
  slaConfig,
  workspaceName,
  prodDeptFilter = 'all',
  deptCounts,
  onProdDeptFilterChange,
  onOpenSlaConfig,
  onShowToast,
  onEnsurePhoto,
  onZoomImage,
  onSaveAffectedSections,
  onToggleAdminSectionPending,
  onOpenTicketThread,
  onOpenEngValidationForTicket,
  onOpenEnderModal,
}: AdminSectionMonitoringViewProps) {
  const effectiveSlaConfig = slaConfig || DEFAULT_SLA_CONFIG;
  const effectiveNowMs = nowMs ?? Date.now();
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | EngSectionId>('ALL');
  const [statusTab, setStatusTab] = useState<'all' | AdminMonitoringStatus>('all');
  const [sortMode, setSortMode] = useState<'sla' | 'priority' | 'newest'>('sla');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [layoutMode, setLayoutMode] = useState<'list' | 'kanban'>('list');
  const [detailAssyKey, setDetailAssyKey] = useState<string | null>(null);
  const [activeProblemTicketId, setActiveProblemTicketId] = useState<string | null>(null);
  const [unassignedModalOpen, setUnassignedModalOpen] = useState(false);
  const [pendingNoteDraft, setPendingNoteDraft] = useState('');

  const {
    unassignedTickets,
    sectionCounts,
    columns,
    allFilteredGroups,
    allAssyGroupsByKey,
    totalMonitoredAssyCount,
    totalMonitoredReportCount,
    overdueAssyCount,
  } = useMemo(() => {
    const scopedTickets =
      readOnly && customerDept
        ? tickets.filter((t) => !t.isDeleted && t.prodDept === customerDept)
        : tickets;

    const unassigned: Ticket[] = [];
    const groupedMap = new Map<string, Ticket[]>();

    for (const t of scopedTickets) {
      if (!readOnly && (!t.affectedSections || t.affectedSections.length === 0)) {
        unassigned.push(t);
        continue;
      }
      const key = normalizeAssyKey(t.assyNo) || t.id;
      const bucket = groupedMap.get(key);
      if (bucket) {
        bucket.push(t);
      } else {
        groupedMap.set(key, [t]);
      }
    }

    const perSectionCounts = new Map<EngSectionId, number>();
    ENG_SECTION_IDS.forEach((id) => perSectionCounts.set(id, 0));

    const openRaw: AssyMonitoringGroup[] = [];
    const onProgressRaw: AssyMonitoringGroup[] = [];
    const closeRaw: AssyMonitoringGroup[] = [];
    const pendingRaw: AssyMonitoringGroup[] = [];
    const groupsByKey = new Map<string, AssyMonitoringGroup>();
    let reportCount = 0;

    for (const [assyKey, groupTicketsRaw] of groupedMap.entries()) {
      const sortedTickets = [...groupTicketsRaw].sort((a, b) => {
        const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (pDiff !== 0) return pDiff;
        return (
          (b.affectedSectionsUpdatedAtMs || b.reportedAtMs) -
          (a.affectedSectionsUpdatedAtMs || a.reportedAtMs)
        );
      });

      const allTicketsSolved = sortedTickets.every((t) => t.status === 'solved');
      const computedStatus = computeAssyGroupMonitoringStatus(sortedTickets);
      const groupStatus: AdminMonitoringStatus | null =
        computedStatus || (readOnly ? (allTicketsSolved ? 'close' : 'open') : null);
      if (!groupStatus) continue;

      reportCount += sortedTickets.length;

      let highestPriority: TicketPriority = 'normal';
      let latestUpdatedMs = 0;
      let totalSlots = 0;
      let closedSlots = 0;
      let picPendingSlots = 0;
      const adminPendingNotes: string[] = [];

      const secMap = new Map<
        EngSectionId,
        {
          closedCount: number;
          pendingCount: number;
          totalCount: number;
          picNames: Set<string>;
          assignedPicNames: Set<string>;
        }
      >();

      for (const t of sortedTickets) {
        if (PRIORITY_ORDER[t.priority] < PRIORITY_ORDER[highestPriority]) {
          highestPriority = t.priority;
        }
        const ts = t.affectedSectionsUpdatedAtMs || t.lastMessageAtMs || t.reportedAtMs;
        if (ts > latestUpdatedMs) latestUpdatedMs = ts;

        if (t.adminSectionMonitoringPending && t.adminSectionPendingNote.trim()) {
          const cleanNote = t.adminSectionPendingNote.trim();
          if (!adminPendingNotes.includes(cleanNote)) {
            adminPendingNotes.push(cleanNote);
          }
        }

        for (const secId of t.affectedSections) {
          totalSlots += 1;
          const stObj = getTicketSectionState(t, secId);
          const st = stObj.status;
          if (st === 'close') closedSlots += 1;
          if (st === 'pending') picPendingSlots += 1;

          const acc = secMap.get(secId) || {
            closedCount: 0,
            pendingCount: 0,
            totalCount: 0,
            picNames: new Set<string>(),
            assignedPicNames: new Set<string>(),
          };
          acc.totalCount += 1;
          if (st === 'close') acc.closedCount += 1;
          if (st === 'pending') acc.pendingCount += 1;
          if (stObj.picName.trim()) acc.picNames.add(stObj.picName.trim());
          if (stObj.assignedPicName?.trim()) acc.assignedPicNames.add(stObj.assignedPicName.trim());
          secMap.set(secId, acc);
        }
      }

      const cellsBySection: Partial<Record<EngSectionId, SectionMatrixCellData>> = {};

      const mergedSections: MergedSectionSummary[] = ENG_SECTION_IDS.filter((id) =>
        secMap.has(id)
      ).map((secId) => {
        const acc = secMap.get(secId)!;
        perSectionCounts.set(secId, (perSectionCounts.get(secId) || 0) + 1);
        const status: SectionTaskStatus =
          acc.closedCount === acc.totalCount
            ? 'close'
            : acc.pendingCount > 0
              ? 'pending'
              : 'open';
        const picNames = Array.from(acc.picNames);
        const assignedPicNames = Array.from(acc.assignedPicNames);
        cellsBySection[secId] = {
          affected: true,
          status,
          closedCount: acc.closedCount,
          totalCount: acc.totalCount,
          picNames,
          assignedPicNames,
        };
        return {
          sectionId: secId,
          status,
          closedCount: acc.closedCount,
          pendingCount: acc.pendingCount,
          totalCount: acc.totalCount,
          picNames,
          assignedPicNames,
        };
      });

      let worstSlaEval = evaluateTicketSla(sortedTickets[0], effectiveSlaConfig, effectiveNowMs);
      for (let i = 1; i < sortedTickets.length; i++) {
        const candidate = evaluateTicketSla(sortedTickets[i], effectiveSlaConfig, effectiveNowMs);
        if (candidate.urgencyRank > worstSlaEval.urgencyRank) {
          worstSlaEval = candidate;
        }
      }

      const group: AssyMonitoringGroup = {
        assyKey,
        assyNo: sortedTickets[0].assyNo.trim() || assyKey,
        tickets: sortedTickets,
        status: groupStatus,
        highestPriority,
        latestUpdatedMs,
        mergedSections,
        cellsBySection,
        totalSlots,
        closedSlots,
        picPendingSlots,
        allTicketsSolved,
        adminPendingNotes,
        slaEval: worstSlaEval,
      };

      groupsByKey.set(assyKey, group);

      if (groupStatus === 'pending') pendingRaw.push(group);
      else if (groupStatus === 'close') closeRaw.push(group);
      else if (groupStatus === 'on_progress') onProgressRaw.push(group);
      else openRaw.push(group);
    }

    const sortGroupBucket = (list: AssyMonitoringGroup[]) =>
      [...list].sort((a, b) => {
        if (sortMode === 'sla') {
          if (a.slaEval.urgencyRank !== b.slaEval.urgencyRank) {
            return b.slaEval.urgencyRank - a.slaEval.urgencyRank;
          }
          const pDiff = PRIORITY_ORDER[a.highestPriority] - PRIORITY_ORDER[b.highestPriority];
          if (pDiff !== 0) return pDiff;
          return b.latestUpdatedMs - a.latestUpdatedMs;
        }
        if (sortMode === 'newest') {
          return b.latestUpdatedMs - a.latestUpdatedMs;
        }
        const pDiff = PRIORITY_ORDER[a.highestPriority] - PRIORITY_ORDER[b.highestPriority];
        if (pDiff !== 0) return pDiff;
        return b.latestUpdatedMs - a.latestUpdatedMs;
      });

    const openSorted = sortGroupBucket(openRaw);
    const onProgressSorted = sortGroupBucket(onProgressRaw);
    const closeSorted = sortGroupBucket(closeRaw);
    const pendingSorted = sortGroupBucket(pendingRaw);

    const overdueCountTotal = [...openSorted, ...onProgressSorted, ...pendingSorted].filter(
      (g) => g.slaEval.isActiveOverdue
    ).length;

    const matchesGroupFilters = (group: AssyMonitoringGroup) => {
      if (onlyOverdue && !group.slaEval.isActiveOverdue) {
        return false;
      }
      if (
        sectionFilter !== 'ALL' &&
        !group.mergedSections.some((s) => s.sectionId === sectionFilter)
      ) {
        return false;
      }
      const trimmed = searchQuery.trim();
      if (!trimmed) return true;
      const lower = trimmed.toLowerCase();
      if (group.assyNo.toLowerCase().includes(lower)) return true;
      if (
        group.mergedSections.some(
          (s) =>
            s.sectionId.toLowerCase().includes(lower) ||
            ENG_SECTION_META[s.sectionId].label.toLowerCase().includes(lower)
        )
      ) {
        return true;
      }
      return group.tickets.some((t) => matchesSmartQuery(t, trimmed));
    };

    const filteredOpen = openSorted.filter(matchesGroupFilters);
    const filteredOnProgress = onProgressSorted.filter(matchesGroupFilters);
    const filteredClose = closeSorted.filter(matchesGroupFilters);
    const filteredPending = pendingSorted.filter(matchesGroupFilters);

    const cols: MonitoringColumnDef[] = [
      {
        key: 'open',
        title: 'Open',
        subtitle: 'Belum ada section close',
        topBarClass: 'bg-[#EA580C]',
        countClass: 'text-[#EA580C]',
        icon: <Clock className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />,
        items: filteredOpen,
        totalCount: openSorted.length,
      },
      {
        key: 'on_progress',
        title: 'On Progress',
        subtitle: 'Sebagian section close',
        topBarClass: 'bg-[#1D6BFF]',
        countClass: 'text-[#1D6BFF]',
        icon: <Layers className="w-3.5 h-3.5 text-[#1D6BFF] shrink-0" />,
        items: filteredOnProgress,
        totalCount: onProgressSorted.length,
      },
      {
        key: 'close',
        title: 'Close',
        subtitle: 'Semua section close',
        topBarClass: 'bg-[#059669]',
        countClass: 'text-[#059669]',
        icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />,
        items: filteredClose,
        totalCount: closeSorted.length,
      },
      {
        key: 'pending',
        title: 'Pending',
        subtitle: 'Pending oleh Admin ENG',
        topBarClass: 'bg-[#D97706]',
        countClass: 'text-[#D97706]',
        icon: <PauseCircle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />,
        items: filteredPending,
        totalCount: pendingSorted.length,
      },
    ];

    unassigned.sort((a, b) => {
      const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (pDiff !== 0) return pDiff;
      return b.reportedAtMs - a.reportedAtMs;
    });

    return {
      unassignedTickets: unassigned,
      sectionCounts: perSectionCounts,
      columns: cols,
      allFilteredGroups: [
        ...filteredOpen,
        ...filteredOnProgress,
        ...filteredPending,
        ...filteredClose,
      ],
      allAssyGroupsByKey: groupsByKey,
      totalMonitoredAssyCount:
        openSorted.length + onProgressSorted.length + closeSorted.length + pendingSorted.length,
      totalMonitoredReportCount: reportCount,
      overdueAssyCount: overdueCountTotal,
    };
  }, [
    tickets,
    readOnly,
    customerDept,
    sectionFilter,
    searchQuery,
    sortMode,
    onlyOverdue,
    effectiveSlaConfig,
    effectiveNowMs,
  ]);

  const visibleListGroups = useMemo(() => {
    const base =
      statusTab === 'all'
        ? allFilteredGroups
        : columns.find((c) => c.key === statusTab)?.items || [];
    if (statusTab !== 'all' || sortMode !== 'sla') return base;
    return [...base].sort((a, b) => {
      const aClosed = a.status === 'close' ? 1 : 0;
      const bClosed = b.status === 'close' ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;
      if (a.slaEval.urgencyRank !== b.slaEval.urgencyRank) {
        return b.slaEval.urgencyRank - a.slaEval.urgencyRank;
      }
      return b.latestUpdatedMs - a.latestUpdatedMs;
    });
  }, [statusTab, allFilteredGroups, columns, sortMode]);

  const handleExportMonitoringCsv = () => {
    const groupsToExport = layoutMode === 'list' ? visibleListGroups : allFilteredGroups;
    const flatTickets = groupsToExport.flatMap((g) => g.tickets);
    if (flatTickets.length === 0) {
      onShowToast?.('Tidak ada data monitoring terfilter untuk diekspor.', 'warning');
      return;
    }
    const { rowCount } = exportFilteredTicketsToCsv(flatTickets, effectiveSlaConfig, effectiveNowMs, {
      workspaceName,
      scopeLabel: `monitoring-${statusTab}${sectionFilter !== 'ALL' ? `-${sectionFilter}` : ''}`,
    });
    onShowToast?.(`Berhasil mengekspor ${rowCount} laporan Monitoring ke CSV Excel.`, 'success');
  };

  const detailGroup = useMemo(
    () => (detailAssyKey ? allAssyGroupsByKey.get(detailAssyKey) || null : null),
    [allAssyGroupsByKey, detailAssyKey]
  );

  const detailTicket = useMemo(() => {
    if (!detailGroup || detailGroup.tickets.length === 0) return null;
    if (activeProblemTicketId) {
      const matched = detailGroup.tickets.find((t) => t.id === activeProblemTicketId);
      if (matched) return matched;
    }
    return detailGroup.tickets[0];
  }, [detailGroup, activeProblemTicketId]);

  useEffect(() => {
    if (detailAssyKey && !detailGroup) {
      setDetailAssyKey(null);
      setActiveProblemTicketId(null);
    }
  }, [detailAssyKey, detailGroup]);

  const handleOpenAssyDetail = (group: AssyMonitoringGroup, focusTicketId?: string) => {
    setDetailAssyKey(group.assyKey);
    setActiveProblemTicketId(focusTicketId || group.tickets[0]?.id || null);
  };

  const handleCloseAssyDetail = () => {
    setDetailAssyKey(null);
    setActiveProblemTicketId(null);
  };

  const prevDetailTicketIdRef = useRef<string | null>(null);
  const prevServerPendingNoteRef = useRef<string>('');

  useEffect(() => {
    if (!detailTicket) {
      prevDetailTicketIdRef.current = null;
      prevServerPendingNoteRef.current = '';
      setPendingNoteDraft('');
      return;
    }

    const serverNote = detailTicket.adminSectionPendingNote || '';
    if (prevDetailTicketIdRef.current !== detailTicket.id) {
      prevDetailTicketIdRef.current = detailTicket.id;
      prevServerPendingNoteRef.current = serverNote;
      setPendingNoteDraft(serverNote);
    } else if (prevServerPendingNoteRef.current !== serverNote) {
      prevServerPendingNoteRef.current = serverNote;
      setPendingNoteDraft(serverNote);
    }
  }, [detailTicket?.id, detailTicket?.adminSectionPendingNote]);

  useEffect(() => {
    if (!detailTicket) return;
    detailTicket.affectedSections.forEach((secId) => {
      const state = getTicketSectionState(detailTicket, secId);
      if (state.hasEvidence && state.evidencePhotoId && !(state.evidencePhotoId in photoCache)) {
        onEnsurePhoto(state.evidencePhotoId);
      }
    });
  }, [detailTicket, photoCache, onEnsurePhoto]);

  useEffect(() => {
    if (!detailAssyKey && !unassignedModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-lightbox-open="true"], [data-ender-open="true"]')) return;
        if (detailAssyKey) {
          e.stopPropagation();
          handleCloseAssyDetail();
        } else if (unassignedModalOpen) {
          e.stopPropagation();
          setUnassignedModalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [detailAssyKey, unassignedModalOpen]);

  const renderKanbanCard = (group: AssyMonitoringGroup) => {
    const pMeta = PRIORITY_META[group.highestPriority];
    const isMergedMulti = group.tickets.length > 1;
    const primaryTicket = group.tickets[0];

    return (
      <article
        key={group.assyKey}
        onClick={() => handleOpenAssyDetail(group)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenAssyDetail(group);
          }
        }}
        className="rounded-lg border border-[#D8E2F0] bg-white hover:border-[#1D6BFF]/45 hover:bg-[#F8FAFD] transition-colors cursor-pointer p-3.5 space-y-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6BFF]"
      >
        {/* Top Row: Unique Assy + Quiet Time */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="font-mono-tabular text-[0.62rem] font-extrabold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 rounded leading-none shrink-0">
              {Array.from(new Set(group.tickets.map((t) => t.prodDept))).join('/')}
            </span>
            <span className="font-mono-tabular font-extrabold text-[#0B162C] truncate">
              {group.assyNo}
            </span>
            {isMergedMulti ? (
              <span className="font-mono-tabular text-[0.7rem] font-bold text-[#1D6BFF] shrink-0">
                · {group.tickets.length} masalah
              </span>
            ) : (
              <span className="font-mono-tabular text-[0.7rem] text-[#64748B] truncate">
                · {primaryTicket.cctNo}
              </span>
            )}
          </div>
          <span
            title={formatDateTime(group.latestUpdatedMs)}
            className="font-mono-tabular text-[0.68rem] text-[#64748B] shrink-0"
          >
            {formatPhaseDateTime(group.latestUpdatedMs)}
          </span>
        </div>

        {/* Complaint Title(s) */}
        {!isMergedMulti ? (
          <p className="text-[0.8125rem] font-bold text-[#0B162C] leading-snug line-clamp-2 break-words">
            {summarizeComplaintTitle(primaryTicket.rawText, primaryTicket.tags[0])}
          </p>
        ) : (
          <div className="space-y-1">
            {group.tickets.slice(0, 2).map((t, idx) => (
              <p
                key={t.id}
                className="text-xs font-semibold text-[#0B162C] leading-snug line-clamp-1 break-words"
              >
                <span className="font-mono-tabular font-bold text-[#1D6BFF] mr-1.5">
                  0{idx + 1}.
                </span>
                {summarizeComplaintTitle(t.rawText, t.tags[0])}
              </p>
            ))}
            {group.tickets.length > 2 && (
              <p className="text-[0.7rem] font-bold text-[#1D6BFF]">
                +{group.tickets.length - 2} masalah lainnya
              </p>
            )}
          </div>
        )}

        {group.adminPendingNotes.length > 0 && (
          <p className="text-[0.72rem] font-bold text-[#D97706] line-clamp-1">
            Pending: {group.adminPendingNotes[0]}
          </p>
        )}

        {/* Compact 9-Section Status Grid */}
        <div className="pt-0.5">
          <SectionProgressMatrix
            cellsBySection={group.cellsBySection}
            compact
            highlightSection={sectionFilter}
          />
        </div>

        {/* Quiet Footer + Matching Compact Status Tile */}
        <div className="pt-2 border-t border-[#E6EDF7] flex items-center justify-between gap-2 text-[0.7rem] text-[#64748B]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`font-bold uppercase tracking-wider shrink-0 ${pMeta.textClass}`}>
              {pMeta.shortLabel}
            </span>
            {(group.slaEval.isActiveOverdue || group.slaEval.state === 'warning') && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono-tabular inline-flex items-center gap-1 font-bold whitespace-nowrap ${
                    group.slaEval.isActiveOverdue ? 'text-[#DC2626]' : 'text-[#D97706]'
                  }`}
                >
                  {group.slaEval.isActiveOverdue ? (
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                  ) : (
                    <Clock className="w-3 h-3 shrink-0" />
                  )}
                  <span>{group.slaEval.shortLabel}</span>
                </span>
              </>
            )}
          </div>
          <MonitoringStatusTile
            status={group.status}
            unassigned={group.totalSlots === 0}
            ticketSolved={group.allTicketsSolved}
            compact
          />
        </div>
      </article>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-4">
      {/* ENDOC Precision Header + Single-Row Toolbar */}
      <div className="pb-3 border-b border-[#D8E2F0] flex items-end justify-between gap-4 flex-wrap shrink-0">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-mono-tabular text-[0.65rem] font-bold uppercase tracking-[0.2em] text-[#1D6BFF]">
              {readOnly && customerDept
                ? `Monitoring Report NG · Dept ${customerDept}`
                : 'Monitoring · Assy Unik'}
            </p>
            {readOnly && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.62rem] font-extrabold uppercase tracking-wider bg-[#EEF3FA] text-[#3B4B68] border border-[#D8E2F0]">
                <Eye className="w-3 h-3 shrink-0" />
                <span>Read-Only</span>
              </span>
            )}
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B162C] leading-none mt-1">
            Monitoring <span className="endoc-gradient-text">Section</span>
          </h2>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap flex-1 justify-end min-w-[260px]">
          {!customerDept && onProdDeptFilterChange && (
            <div
              className="flex items-center p-0.5 rounded-lg border border-[#D8E2F0] bg-[#EEF3FA]/80 gap-0.5 shrink-0"
              role="tablist"
              aria-label="Filter Departemen Customer Monitoring"
            >
              <button
                type="button"
                role="tab"
                aria-selected={prodDeptFilter === 'all'}
                onClick={() => onProdDeptFilterChange('all')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  prodDeptFilter === 'all'
                    ? 'bg-[#1D6BFF] text-white shadow-xs'
                    : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
                }`}
              >
                Semua Dept
              </button>
              {PROD_DEPTS.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  role="tab"
                  aria-selected={prodDeptFilter === dept}
                  onClick={() => onProdDeptFilterChange(dept)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                    prodDeptFilter === dept
                      ? 'bg-[#1D6BFF] text-white shadow-xs'
                      : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
                  }`}
                >
                  <span>{dept}</span>
                  {deptCounts && (
                    <span className="font-mono-tabular text-[0.68rem] opacity-80">
                      {deptCounts[dept] || 0}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <select
              aria-label="Filter Berdasarkan Section"
              value={sectionFilter}
              onChange={(e) =>
                setSectionFilter(e.target.value === 'ALL' ? 'ALL' : (e.target.value as EngSectionId))
              }
              className="h-9 px-3 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
            >
              <option value="ALL">Semua Section ({totalMonitoredAssyCount} Assy)</option>
              {ENG_SECTION_IDS.map((secId) => (
                <option key={secId} value={secId}>
                  {ENG_SECTION_META[secId].label} ({sectionCounts.get(secId) || 0})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <select
              aria-label="Urutkan Antrean Monitoring"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as 'sla' | 'priority' | 'newest')}
              className="h-9 px-2.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
            >
              <option value="sla">Urut: SLA Overdue</option>
              <option value="priority">Urut: Prioritas</option>
              <option value="newest">Urut: Update Terbaru</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setOnlyOverdue((prev) => !prev)}
            className={`h-9 px-3 text-xs font-bold rounded-lg border cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              onlyOverdue
                ? 'bg-[#DC2626] text-white border-[#DC2626]'
                : overdueAssyCount > 0
                  ? 'bg-red-50 text-[#DC2626] border-red-200 hover:bg-red-100'
                  : 'bg-white text-[#64748B] border-[#D8E2F0] hover:text-[#0B162C]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Overdue</span>
            <span className="font-mono-tabular">({overdueAssyCount})</span>
          </button>

          {!readOnly && onOpenSlaConfig && (
            <button
              type="button"
              onClick={onOpenSlaConfig}
              title="Atur target SLA respon & penyelesaian"
              className="h-9 px-3 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] hover:bg-[#EEF3FA] rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#1D6BFF] shrink-0" />
              <span>Atur SLA</span>
            </button>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={handleExportMonitoringCsv}
              title="Ekspor data Monitoring terfilter ke file CSV Excel"
              className="h-9 px-3 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] hover:bg-[#EEF3FA] rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span>Export CSV</span>
            </button>
          )}

          {(searchQuery || sectionFilter !== 'ALL' || onlyOverdue) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSectionFilter('ALL');
                setOnlyOverdue(false);
              }}
              className="px-2 py-1.5 text-xs font-semibold text-[#1D6BFF] hover:underline cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          )}

          {!readOnly && unassignedTickets.length > 0 && (
            <button
              type="button"
              onClick={() => setUnassignedModalOpen(true)}
              className="h-9 px-3.5 text-xs font-bold text-white bg-[#EA580C] hover:bg-[#C2410C] rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{unassignedTickets.length} Belum Difilter</span>
            </button>
          )}

          {/* Prominent Daftar / Kolom View Switcher */}
          <div
            className="flex items-center bg-white border-2 border-[#0B162C]/20 rounded-xl p-1 gap-1 shrink-0 shadow-xs"
            role="group"
            aria-label="Mode Tampilan Monitoring"
          >
            <button
              type="button"
              onClick={() => setLayoutMode('list')}
              className={`h-8 px-3.5 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                layoutMode === 'list'
                  ? 'bg-[#0B162C] text-white shadow-xs'
                  : 'text-[#3B4B68] hover:bg-[#EEF3FA] hover:text-[#0B162C]'
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" />
              <span>Daftar</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('kanban')}
              className={`h-8 px-3.5 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                layoutMode === 'kanban'
                  ? 'bg-[#0B162C] text-white shadow-xs'
                  : 'text-[#3B4B68] hover:bg-[#EEF3FA] hover:text-[#0B162C]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5 shrink-0" />
              <span>Kolom</span>
            </button>
          </div>
        </div>
      </div>

      {/* FULL-WIDTH GOOGLE-STYLE GENERAL SEARCH BAR */}
      <div className="shrink-0">
        <GeneralSearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Cari umum Assy unik, CCT, nama section, PIC, atau masalah NG..."
          ariaLabel="Pencarian umum Monitoring Section"
          accent="blue"
          resultHint={searchQuery.trim() ? `${allFilteredGroups.length} Assy` : undefined}
        />
      </div>

      {layoutMode === 'list' ? (
        /* DEFAULT UNIQUE-ASSY LIST VIEW */
        <section className="glass-panel rounded-xl overflow-hidden flex-1 min-h-0 flex flex-col">
          {/* Tactile Color-Coded Status Filter Tabs Bar */}
          <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-3 flex-wrap shrink-0">
            <StatusFilterBar
              ariaLabel="Filter Status Monitoring Section"
              value={statusTab}
              onChange={setStatusTab}
              options={[
                {
                  value: 'all' as const,
                  label: 'Semua',
                  count: allFilteredGroups.length,
                  tone: 'all' as StatusFilterTone,
                },
                ...columns.map((col) => ({
                  value: col.key,
                  label: col.title,
                  count: col.items.length,
                  tone: (col.key === 'open'
                    ? 'open'
                    : col.key === 'on_progress'
                      ? 'progress'
                      : col.key === 'pending'
                        ? 'pending'
                        : 'close') as StatusFilterTone,
                })),
              ]}
            />

            <div className="flex items-center gap-4 flex-wrap">
              <SectionMatrixLegend />
              <span className="text-[0.72rem] font-semibold text-[#64748B] font-mono-tabular">
                {totalMonitoredAssyCount} Assy unik
                {totalMonitoredReportCount > totalMonitoredAssyCount
                  ? ` · ${totalMonitoredReportCount} masalah`
                  : ''}
              </span>
            </div>
          </div>

          {/* Horizontal-Scroll-Safe Table Wrapper for 9-Cell Section Grid */}
          <div className="flex-1 min-h-0 overflow-auto flex flex-col bg-white">
            {/* Midnight Navy Table Header (Desktop) */}
            <div className="hidden lg:grid lg:grid-cols-[minmax(148px,1.45fr)_minmax(185px,2.05fr)_minmax(490px,4.9fr)_98px_92px] gap-3.5 px-5 py-2.5 bg-[#0B162C] text-white text-[0.68rem] font-bold uppercase tracking-[0.14em] shrink-0 sticky top-0 z-10 min-w-[1070px]">
              <div>Assy</div>
              <div>Ringkasan Masalah</div>
              <div className="text-center">Progres Section</div>
              <div className="text-center">Status</div>
              <div className="text-right">Update</div>
            </div>

            {/* Scrollable Unique-Assy Rows */}
            <div className="flex-1 divide-y divide-[#E6EDF7] bg-white lg:min-w-[1070px]">
              {visibleListGroups.length === 0 ? (
                <div className="py-16 px-6 text-center space-y-1.5">
                  <p className="font-display text-lg font-bold text-[#0B162C]">
                    Belum ada Assy di daftar ini
                  </p>
                  <p className="text-xs text-[#64748B]">
                    {readOnly && customerDept
                      ? `Report NG yang dikirim Dept ${customerDept} akan tampil di sini beserta progres 9 section ENG.`
                      : readOnly
                        ? 'Seluruh report NG lintas departemen beserta progres 9 section ENG akan tampil di sini (Read-Only).'
                        : 'Report NG yang sudah dipilih section-nya akan tampil otomatis dan disatukan per Assy unik.'}
                  </p>
                </div>
              ) : (
                visibleListGroups.map((group) => {
                  const isMergedMulti = group.tickets.length > 1;
                  const primaryTicket = group.tickets[0];
                  const primaryTitle = summarizeComplaintTitle(
                    primaryTicket.rawText,
                    primaryTicket.tags[0]
                  );
                  const pMeta = PRIORITY_META[group.highestPriority];

                  return (
                    <button
                      key={group.assyKey}
                      type="button"
                      onClick={() => handleOpenAssyDetail(group)}
                      className="w-full text-left px-4 sm:px-5 py-3 hover:bg-[#F4F8FF] transition-colors cursor-pointer grid grid-cols-1 lg:grid-cols-[minmax(148px,1.45fr)_minmax(185px,2.05fr)_minmax(490px,4.9fr)_98px_92px] gap-2.5 lg:gap-3.5 items-center"
                    >
                      {/* Column 1: Assy + Merged Problem Count */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono-tabular text-[0.62rem] font-extrabold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 rounded leading-none shrink-0">
                            {Array.from(new Set(group.tickets.map((t) => t.prodDept))).join('/')}
                          </span>
                          <span className="font-mono-tabular text-[0.8125rem] font-extrabold text-[#0B162C] truncate">
                            {group.assyNo}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[0.72rem] text-[#64748B] mt-0.5 truncate">
                          {isMergedMulti ? (
                            <span className="font-bold text-[#1D6BFF]">
                              {group.tickets.length} masalah disatukan
                            </span>
                          ) : (
                            <span className="font-mono-tabular truncate">
                              {primaryTicket.cctNo}
                              {primaryTicket.wpNo
                                ? ` · ${
                                    primaryTicket.wpNo.toUpperCase().startsWith('WP')
                                      ? primaryTicket.wpNo
                                      : `WP ${primaryTicket.wpNo}`
                                  }`
                                : ''}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Column 2: Problem Summary */}
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[0.8125rem] font-bold text-[#0B162C] truncate">
                          {primaryTitle}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-[#64748B] truncate">
                          <span
                            className={`font-bold uppercase tracking-wider text-[0.68rem] shrink-0 ${pMeta.textClass}`}
                          >
                            {pMeta.shortLabel}
                          </span>
                          {(group.slaEval.isActiveOverdue || group.slaEval.state === 'warning') && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-mono-tabular inline-flex items-center gap-1 text-[0.7rem] font-bold shrink-0 ${
                                  group.slaEval.isActiveOverdue
                                    ? 'text-[#DC2626]'
                                    : 'text-[#D97706]'
                                }`}
                              >
                                {group.slaEval.isActiveOverdue ? (
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Clock className="w-3 h-3 shrink-0" />
                                )}
                                <span>{group.slaEval.shortLabel}</span>
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          {group.adminPendingNotes.length > 0 ? (
                            <span className="text-[#D97706] font-semibold truncate">
                              Pending: {group.adminPendingNotes[0]}
                            </span>
                          ) : isMergedMulti ? (
                            <span className="truncate">
                              +{group.tickets.length - 1} masalah lain:{' '}
                              {summarizeComplaintTitle(
                                group.tickets[1].rawText,
                                group.tickets[1].tags[0]
                              )}
                            </span>
                          ) : (
                            <span className="truncate">{primaryTicket.prodPic}</span>
                          )}
                        </div>
                      </div>

                      {/* Column 3: 9-Cell Section Status Grid */}
                      <div className="min-w-0 overflow-x-auto py-0.5">
                        <SectionProgressMatrix
                          cellsBySection={group.cellsBySection}
                          highlightSection={sectionFilter}
                        />
                      </div>

                      {/* Column 4: Matching Status Grid Tile */}
                      <div className="flex items-center justify-between lg:justify-center gap-2">
                        <MonitoringStatusTile
                          status={group.status}
                          unassigned={group.totalSlots === 0}
                          ticketSolved={group.allTicketsSolved}
                        />
                        <span
                          title={formatDateTime(group.latestUpdatedMs)}
                          className="lg:hidden font-mono-tabular text-xs text-[#64748B] whitespace-nowrap"
                        >
                          {formatPhaseDateTime(group.latestUpdatedMs)}
                        </span>
                      </div>

                      {/* Column 5: Updated Time (Desktop) */}
                      <div
                        title={formatDateTime(group.latestUpdatedMs)}
                        className="hidden lg:block text-right font-mono-tabular text-xs text-[#64748B] whitespace-nowrap"
                      >
                        {formatPhaseDateTime(group.latestUpdatedMs)}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </section>
      ) : (
        /* OPTIONAL 4-COLUMN KANBAN VIEW */
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
          {columns.map((col, colIdx) => (
            <section
              key={col.key}
              aria-label={col.title}
              className="glass-panel rounded-xl overflow-hidden flex flex-col min-h-0 h-[440px] xl:h-full"
            >
              <div className={`h-[3px] w-full shrink-0 ${col.topBarClass}`} aria-hidden="true" />

              <div className="px-4 py-3 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-tabular text-xs font-bold text-[#64748B]">
                    0{colIdx + 1}
                  </span>
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0B162C] truncate">
                    {col.title}
                  </h2>
                </div>
                <span className={`font-display text-lg font-extrabold leading-none shrink-0 ${col.countClass}`}>
                  {col.items.length}
                </span>
              </div>

              <div className="p-3 space-y-2.5 flex-1 min-h-0 overflow-y-auto bg-[#F4F7FC]">
                {col.items.length === 0 ? (
                  <div className="h-full min-h-[160px] flex items-center justify-center p-4 text-center">
                    <p className="text-xs font-medium text-[#64748B]">
                      {col.totalCount === 0 ? 'Belum ada Assy' : 'Tidak ada yang cocok'}
                    </p>
                  </div>
                ) : (
                  col.items.map(renderKanbanCard)
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* UNASSIGNED REPORTS MODAL */}
      {unassignedModalOpen && (
        <div
          className="fixed inset-0 z-70 bg-[#0B162C]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Report Belum Difilter Section"
          onClick={() => setUnassignedModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[82vh] bg-white rounded-xl overflow-hidden endoc-modal-frame flex flex-col animate-modal-enter"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#F97316] text-white border-b border-[#C2410C]/30 flex items-center justify-between gap-3 shrink-0">
              <div>
                <p className="font-mono-tabular text-[0.65rem] font-bold uppercase tracking-[0.18em] text-orange-100">
                  Antrean Filter Section
                </p>
                <h3 className="font-display text-lg font-extrabold text-white mt-0.5">
                  Report Belum Difilter Section ({unassignedTickets.length})
                </h3>
                <p className="text-xs text-orange-50/90 mt-0.5">
                  Pilih report untuk membuka pesan dan menentukan section terdampak.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUnassignedModalOpen(false)}
                className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors shrink-0"
                aria-label="Tutup daftar report belum difilter"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#E6EDF7]">
              {unassignedTickets.length === 0 ? (
                <div className="p-10 text-center text-sm font-medium text-[#64748B]">
                  Semua report NG aktif sudah difilter ke section.
                </div>
              ) : (
                unassignedTickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setUnassignedModalOpen(false);
                      onOpenTicketThread?.(t.id);
                    }}
                    className="w-full text-left px-5 py-3.5 hover:bg-[#F4F8FF] transition-colors cursor-pointer flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className="font-mono-tabular font-extrabold text-[#0B162C]">
                          {t.assyNo} · {t.cctNo}
                          {t.wpNo ? ` · ${t.wpNo}` : ''}
                        </span>
                        <span className="text-[#CBD5E1]">·</span>
                        <span className={`font-bold uppercase tracking-wider text-[0.68rem] ${PRIORITY_META[t.priority].textClass}`}>
                          {PRIORITY_META[t.priority].shortLabel}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#0B162C] line-clamp-1">
                        {summarizeComplaintTitle(t.rawText, t.tags[0])}
                      </p>
                      <p className="text-[0.72rem] text-[#64748B]">
                        {t.prodPic} · {formatPhaseDateTime(t.reportedAtMs)}
                      </p>
                    </div>
                    <span className="px-3 py-1.5 text-xs font-bold text-white bg-[#1D6BFF] rounded-lg shrink-0">
                      Filter
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* DETAIL MONITORING SECTION MODAL (UNIQUE ASSY + MERGED PROBLEMS) */}
      {detailGroup && detailTicket && (
        <div
          className="fixed inset-0 z-70 bg-[#0B162C]/60 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={`Monitoring Section ${detailGroup.assyNo}`}
          onClick={handleCloseAssyDetail}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] bg-white rounded-xl overflow-hidden endoc-modal-frame flex flex-col animate-modal-enter"
          >
            {/* Colored Indigo Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#1E1B4B] via-[#312E81] to-[#4338CA] text-white border-b border-[#1E1B4B]/30 flex items-center justify-between gap-3 flex-wrap shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span className="font-mono-tabular text-sm sm:text-base font-extrabold text-white">
                    {detailTicket.assyNo} · {detailTicket.cctNo}
                    {detailTicket.wpNo ? ` · ${detailTicket.wpNo}` : ''}
                  </span>
                  <span className="text-white/45">·</span>
                  <span className="bg-white/95 rounded-md px-1.5 py-0.5 inline-flex items-center shadow-2xs">
                    <TicketStatusMarker status={detailTicket.status} compact />
                  </span>
                  <span className="text-white/45">·</span>
                  <span className="font-bold uppercase tracking-wider text-[0.68rem] text-indigo-100">
                    {PRIORITY_META[detailTicket.priority].shortLabel}
                  </span>
                </div>
                <p className="text-xs text-indigo-100/90 line-clamp-1">
                  {summarizeComplaintTitle(detailTicket.rawText, detailTicket.tags[0])}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {onOpenEnderModal && (
                  <button
                    type="button"
                    onClick={() => onOpenEnderModal(detailTicket)}
                    className="h-8 px-3 text-xs font-bold text-white bg-white/15 border border-white/25 rounded-lg hover:bg-white hover:text-[#1E1B4B] cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Laporan ENDER</span>
                  </button>
                )}

                {onOpenTicketThread && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = detailTicket.id;
                      handleCloseAssyDetail();
                      onOpenTicketThread(targetId);
                    }}
                    className="h-8 px-3 text-xs font-bold text-white bg-white/15 border border-white/25 rounded-lg hover:bg-white hover:text-[#1E1B4B] cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{readOnly ? 'Lihat Pesan' : 'Pesan Customer'}</span>
                  </button>
                )}

                {!readOnly && onOpenEngValidationForTicket && detailTicket.status !== 'solved' && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = detailTicket.id;
                      handleCloseAssyDetail();
                      onOpenEngValidationForTicket(targetId);
                    }}
                    className="h-8 px-3 text-xs font-extrabold text-[#1E1B4B] bg-white hover:bg-indigo-50 rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors shadow-sm"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-[#4338CA]" />
                    <span>Input Validasi</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCloseAssyDetail}
                  aria-label="Tutup detail monitoring (Esc)"
                  className="h-8 w-8 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#1E1B4B] rounded-lg cursor-pointer inline-flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Problem Tabs Strip when an Assy has multiple merged problems */}
            {detailGroup.tickets.length > 1 && (
              <div className="px-5 py-3 bg-[#F4F7FC] border-b border-[#D8E2F0] shrink-0 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-[#3B4B68]">
                  <span className="font-bold text-[#0B162C]">
                    {detailGroup.tickets.length} Masalah pada Assy {detailGroup.assyNo}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#64748B]">
                    Total Assy: {detailGroup.closedSlots}/{detailGroup.totalSlots} Section Close
                  </span>
                </div>
                <div className="flex items-stretch gap-2 overflow-x-auto pb-0.5">
                  {detailGroup.tickets.map((t, idx) => {
                    const isSelected = t.id === detailTicket.id;
                    const tClosed = t.affectedSections.filter(
                      (s) => t.sectionStates?.[s]?.status === 'close'
                    ).length;
                    const tStatus = computeAdminMonitoringStatus(t);
                    const dotCls =
                      tStatus === 'close'
                        ? 'bg-[#059669]'
                        : tStatus === 'pending'
                          ? 'bg-[#D97706]'
                          : tStatus === 'on_progress'
                            ? 'bg-[#1D6BFF]'
                            : 'bg-[#EA580C]';
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveProblemTicketId(t.id)}
                        className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer shrink-0 min-w-[200px] max-w-[260px] space-y-0.5 ${
                          isSelected
                            ? 'bg-[#0B162C] text-white border-[#0B162C]'
                            : 'bg-white text-[#0B162C] border-[#D8E2F0] hover:border-[#1D6BFF]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[0.7rem]">
                          <span className="inline-flex items-center gap-1.5 font-mono-tabular font-bold truncate">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${dotCls}`} />
                            <span>
                              #{idx + 1} · {t.cctNo}
                              {t.wpNo ? ` · ${t.wpNo}` : ''}
                            </span>
                          </span>
                          <span
                            className={`font-mono-tabular shrink-0 ${
                              isSelected ? 'text-[#7DD3FC]' : 'text-[#64748B]'
                            }`}
                          >
                            {tClosed}/{t.affectedSections.length}
                          </span>
                        </div>
                        <p
                          className={`text-xs line-clamp-1 ${
                            isSelected ? 'text-white/85' : 'text-[#64748B]'
                          }`}
                        >
                          {summarizeComplaintTitle(t.rawText, t.tags[0])}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Modal Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6 bg-[#F4F7FC]">
              {/* Complaint Summary */}
              <div className="p-4 rounded-xl bg-white border border-[#D8E2F0] space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-[#64748B] flex-wrap">
                  <span>
                    Pelapor: <strong className="text-[#0B162C]">{detailTicket.prodPic}</strong>
                  </span>
                  <span className="font-mono-tabular">
                    {formatDateTime(detailTicket.reportedAtMs)}
                  </span>
                </div>
                <p className="text-sm text-[#0B162C] whitespace-pre-wrap leading-relaxed">
                  {detailTicket.rawText}
                </p>
                {detailTicket.engSolution && (
                  <p className="pt-2 border-t border-[#E6EDF7] text-xs text-[#059669]">
                    <strong>Solusi ({detailTicket.engPic}):</strong> {detailTicket.engSolution}
                  </p>
                )}
              </div>

              {/* Admin Pending Override (Admin ENG Only) */}
              {!readOnly && onToggleAdminSectionPending && detailTicket.affectedSections.length > 0 && (
                <div className="p-4 rounded-xl bg-white border border-[#D8E2F0] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#0B162C]">
                      Status Pending Khusus (Admin ENG)
                    </span>
                    <span className="text-xs text-[#64748B]">
                      {detailTicket.adminSectionMonitoringPending
                        ? 'Sedang ditandai Pending'
                        : 'Mengikuti progres section otomatis'}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={pendingNoteDraft}
                      onChange={(e) => setPendingNoteDraft(e.target.value)}
                      maxLength={500}
                      placeholder="Catatan alasan pending (opsional)..."
                      className="flex-1 px-3 py-1.5 text-xs border border-[#D8E2F0] rounded-lg bg-white text-[#0B162C] placeholder:text-[#64748B] focus:outline-none focus:border-[#1D6BFF]"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      {detailTicket.adminSectionMonitoringPending ? (
                        <>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              onToggleAdminSectionPending(detailTicket, true, pendingNoteDraft)
                            }
                            className="px-3 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer disabled:opacity-50 transition-colors"
                          >
                            Simpan Catatan
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              onToggleAdminSectionPending(detailTicket, false, '')
                            }
                            className="px-3 py-1.5 text-xs font-bold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>Lepas Pending</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            onToggleAdminSectionPending(detailTicket, true, pendingNoteDraft)
                          }
                          className="px-3 py-1.5 text-xs font-bold text-white bg-[#D97706] hover:bg-[#B45309] rounded-lg cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                          <span>Tetapkan Pending</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Read-Only Section Status Matrix & PIC Remarks for Customer OR Editable Selector for Admin ENG */}
              {readOnly ? (
                <div className="p-4 rounded-xl bg-white border border-[#D8E2F0] space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#0B162C]">
                        Progres 9 Section ENG (Read-Only)
                      </p>
                      <p className="text-[0.72rem] text-[#64748B] mt-0.5">
                        {detailTicket.affectedSections.length > 0
                          ? `${detailTicket.affectedSections.filter((s) => getTicketSectionState(detailTicket, s).status === 'close').length}/${detailTicket.affectedSections.length} section terdampak telah Close`
                          : 'Menunggu Admin ENG menentukan section terdampak.'}
                      </p>
                    </div>
                    <SectionMatrixLegend />
                  </div>

                  <div className="overflow-x-auto pb-0.5">
                    <SectionProgressMatrix
                      cellsBySection={Object.fromEntries(
                        detailTicket.affectedSections.map((secId) => {
                          const st = getTicketSectionState(detailTicket, secId);
                          return [
                            secId,
                            {
                              affected: true,
                              status: st.status,
                              closedCount: st.status === 'close' ? 1 : 0,
                              totalCount: 1,
                              picNames: st.picName ? [st.picName] : [],
                              assignedPicNames: st.assignedPicName ? [st.assignedPicName] : [],
                            },
                          ];
                        })
                      )}
                    />
                  </div>

                  {detailTicket.adminSectionMonitoringPending && detailTicket.adminSectionPendingNote && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#92400E]">
                      <strong>Catatan Pending Admin ENG:</strong> {detailTicket.adminSectionPendingNote}
                    </div>
                  )}

                  {detailTicket.affectedSections.length > 0 && (
                    <div className="rounded-lg border border-[#D8E2F0] overflow-hidden">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#0B162C] text-white text-[0.65rem] font-bold uppercase tracking-wider">
                            <th className="py-2 px-3 w-10 text-center">No</th>
                            <th className="py-2 px-3 w-[160px]">Section ENG</th>
                            <th className="py-2 px-3 w-[170px]">PIC ENG</th>
                            <th className="py-2 px-3">Remarks & Evidence</th>
                            <th className="py-2 px-3 w-[108px] text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6EDF7] bg-white">
                          {detailTicket.affectedSections.map((secId, idx) => {
                            const st = getTicketSectionState(detailTicket, secId);
                            const evidenceSrc =
                              st.hasEvidence && st.evidencePhotoId
                                ? photoCache[st.evidencePhotoId]
                                : null;
                            const statusBadge =
                              st.status === 'close'
                                ? { cls: 'mon-tile-closed', label: 'CLOSED' }
                                : st.status === 'pending'
                                  ? { cls: 'mon-tile-pending', label: 'PENDING' }
                                  : { cls: 'mon-tile-progress', label: 'ON PROG' };

                            return (
                              <tr key={secId} className="align-top">
                                <td className="py-2.5 px-3 text-center font-mono-tabular font-bold text-[#64748B]">
                                  {idx + 1}
                                </td>
                                <td className="py-2.5 px-3 font-bold text-[#0B162C]">
                                  {ENG_SECTION_META[secId].label}
                                </td>
                                <td className="py-2.5 px-3 text-[#3B4B68]">
                                  {st.picName ? (
                                    <span className="inline-flex items-center gap-1 font-semibold text-[#0B162C]">
                                      <UserCheck className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                                      <span>{st.picName}</span>
                                    </span>
                                  ) : st.assignedPicName ? (
                                    <span className="text-[#1D6BFF] font-semibold">
                                      Target: {st.assignedPicName}
                                    </span>
                                  ) : (
                                    <span className="text-[#94A3B8]">—</span>
                                  )}
                                  {st.updatedAtMs > 0 && (
                                    <p className="text-[0.66rem] text-[#64748B] font-mono-tabular mt-0.5">
                                      {formatPhaseDateTime(st.updatedAtMs)}
                                    </p>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 space-y-1.5 text-[#3B4B68]">
                                  {st.note ? (
                                    <p className="whitespace-pre-wrap leading-relaxed text-[#0B162C]">
                                      {st.note}
                                    </p>
                                  ) : st.pendingReason ? (
                                    <p className="whitespace-pre-wrap leading-relaxed text-[#B45309] font-medium">
                                      Pending: {st.pendingReason}
                                    </p>
                                  ) : (
                                    <span className="text-[#94A3B8] italic">Belum ada remarks PIC</span>
                                  )}
                                  {st.hasEvidence && (
                                    <div className="pt-1">
                                      {evidenceSrc ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onZoomImage(
                                              evidenceSrc,
                                              `Evidence ${ENG_SECTION_META[secId].label} · ${detailTicket.assyNo}`
                                            )
                                          }
                                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[#D8E2F0] bg-[#F8FAFD] hover:bg-[#EFF6FF] text-[0.7rem] font-semibold text-[#1D6BFF] cursor-pointer"
                                        >
                                          <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                                          <span>Lihat Foto Evidence</span>
                                        </button>
                                      ) : (
                                        <span className="text-[0.68rem] text-[#64748B]">
                                          Memuat foto evidence...
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <span
                                    className={`mon-tile ${statusBadge.cls} inline-flex px-2 py-1 rounded text-[0.64rem] font-extrabold tracking-wide`}
                                  >
                                    {statusBadge.label}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                onSaveAffectedSections && (
                  <div className="pt-1">
                    <SectionFilterSelector
                      ticket={detailTicket}
                      defaultAdminPic={defaultAdminPic}
                      picUsers={picUsers}
                      submitting={submitting}
                      compact
                      photoCache={photoCache}
                      onEnsurePhoto={onEnsurePhoto}
                      onZoomImage={onZoomImage}
                      onSaveSections={onSaveAffectedSections}
                    />
                  </div>
                )
              )}

              {/* Chronological Audit Trail */}
              <TicketAuditTimeline
                workspaceId={detailTicket.workspaceId}
                ticket={detailTicket}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
