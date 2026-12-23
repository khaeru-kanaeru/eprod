import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Columns3,
  Eye,
  Filter,
  Layers,
  List,
  Loader2,
  Minus,
  RefreshCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  ENG_PROD_SECTIONS,
  EngProdSectionId,
  LightboxState,
  ProjectRecord,
  ProjectStatus,
} from '../types/bei';
import {
  allEngProdSectionsClosed,
  countClosedSections,
  formatDateShort,
  formatDateTimeId,
} from '../utils/bei';
import {
  fetchProjectsServerPage,
  fetchWorkspaceStatusCounts,
  ProjectPageCursor,
  searchProjectsByRequest,
  SERVER_PAGE_SIZE,
  ServerProjectSort,
  WorkspaceStatusCounts,
} from '../services/beiFirestoreService';
import { CACHE_TTL } from '../services/firestoreQuotaCache';
import { useServerPaginatedProjects } from '../hooks/useServerPaginatedProjects';
import { ServerPaginationBar } from '../components/ServerPaginationBar';
import { ProjectStatusBadge } from '../components/ProjectStatusBadge';
import { ProjectDetailDrawer } from '../components/ProjectDetailDrawer';

type StageKey = 'NPD' | EngProdSectionId | 'BREAKDOWN' | 'MARKETING';
type TileState = 'closed' | 'progress' | 'open' | 'pending' | 'na';

interface PipelineStageCell {
  key: StageKey;
  shortLabel: string;
  fullLabel: string;
  state: TileState;
  tooltip: string;
}

const SECTION_TILE_SHORT: Record<EngProdSectionId, string> = {
  'Joint Drawing': 'J-DWG',
  'Housing Drawing': 'H-DWG',
  'Layout Jig': 'JIG',
  'J/S Acc': 'JSA',
  'Drawing Visual': 'DWG-V',
  'J/S Finishing': 'JSF',
};

const ALL_STAGES: Array<{ key: StageKey; shortLabel: string; label: string }> = [
  { key: 'NPD', shortLabel: 'NPD', label: 'NPD Input' },
  ...ENG_PROD_SECTIONS.map((sec) => ({
    key: sec as StageKey,
    shortLabel: SECTION_TILE_SHORT[sec],
    label: sec,
  })),
  { key: 'BREAKDOWN', shortLabel: 'BD', label: 'ENG Breakdown' },
  { key: 'MARKETING', shortLabel: 'MKT', label: 'ENG Marketing' },
];

function buildPipelineCells(p: ProjectRecord): PipelineStageCell[] {
  const npdCell: PipelineStageCell = {
    key: 'NPD',
    shortLabel: 'NPD',
    fullLabel: 'NPD Input',
    state: 'closed',
    tooltip: `NPD Input: SELESAI (${formatDateTimeId(p.reportedAtMs)})`,
  };

  const secCells: PipelineStageCell[] = ENG_PROD_SECTIONS.map((sec) => {
    if (p.requestType !== 'RFP') {
      return {
        key: sec,
        shortLabel: SECTION_TILE_SHORT[sec],
        fullLabel: sec,
        state: 'na',
        tooltip: `${sec}: N/A (RFQ melewati ENG Production)`,
      };
    }
    const entry = p.engProdSections[sec];
    const isClosed = entry?.status === 'close';
    return {
      key: sec,
      shortLabel: SECTION_TILE_SHORT[sec],
      fullLabel: sec,
      state: isClosed ? 'closed' : 'open',
      tooltip: isClosed
        ? `${sec}: CLOSE (${formatDateTimeId(entry.closedAtMs)})${entry.remarks ? ` — ${entry.remarks}` : ''}`
        : `${sec}: OPEN`,
    };
  });

  const allProdDone = p.requestType === 'RFQ' || allEngProdSectionsClosed(p.engProdSections);
  const bdState: TileState =
    p.status === 'close_breakdown' || p.status === 'close'
      ? 'closed'
      : p.bdStartAct
        ? 'progress'
        : allProdDone
          ? 'pending'
          : 'open';

  const bdTooltip =
    bdState === 'closed'
      ? `ENG Breakdown: CLOSE (${formatDateTimeId(p.breakdownClosedAtMs)})`
      : bdState === 'progress'
        ? `ENG Breakdown: ON PROGRESS (Start Act ${formatDateShort(p.bdStartAct)})`
        : bdState === 'pending'
          ? 'ENG Breakdown: SIAP CLOSE BD (semua prasyarat selesai)'
          : `ENG Breakdown: Menunggu ${6 - countClosedSections(p.engProdSections)} section ENG Prod`;

  const bdCell: PipelineStageCell = {
    key: 'BREAKDOWN',
    shortLabel: 'BD',
    fullLabel: 'ENG Breakdown',
    state: bdState,
    tooltip: bdTooltip,
  };

  const mktState: TileState =
    p.status === 'close'
      ? 'closed'
      : p.status === 'close_breakdown'
        ? 'pending'
        : 'na';

  const mktTooltip =
    mktState === 'closed'
      ? `ENG Marketing: CLOSE TOTAL (${formatDateTimeId(p.sentToMktAtMs)})`
      : mktState === 'pending'
        ? 'ENG Marketing: Menunggu Sent to BEI MKT'
        : 'ENG Marketing: Belum masuk antrian';

  const mktCell: PipelineStageCell = {
    key: 'MARKETING',
    shortLabel: 'MKT',
    fullLabel: 'ENG Marketing',
    state: mktState,
    tooltip: mktTooltip,
  };

  return [npdCell, ...secCells, bdCell, mktCell];
}

function getTileClass(state: TileState): string {
  if (state === 'closed') return 'mon-tile-closed';
  if (state === 'progress') return 'mon-tile-progress';
  if (state === 'pending') return 'mon-tile-pending';
  if (state === 'open') return 'mon-tile-open';
  return 'mon-tile-na';
}

function getTileIcon(state: TileState, compact: boolean) {
  const cls = `${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} mon-tile-icon`;
  if (state === 'closed') return <CheckCircle2 className={cls} strokeWidth={2.3} />;
  if (state === 'progress') return <RefreshCw className={cls} strokeWidth={2.2} />;
  if (state === 'pending') return <Clock className={cls} strokeWidth={2.2} />;
  if (state === 'open') return <RefreshCw className={cls} strokeWidth={2.1} />;
  return <Minus className={cls} strokeWidth={2.2} />;
}

function getFinalStageClass(state: TileState): string {
  if (state === 'closed') {
    return 'bg-emerald-50 border-emerald-300 border-l-emerald-600 text-emerald-800';
  }
  if (state === 'progress') {
    return 'bg-blue-50 border-blue-300 border-l-blue-600 text-blue-800';
  }
  if (state === 'pending') {
    return 'bg-amber-50 border-amber-300 border-l-amber-500 text-amber-900';
  }
  if (state === 'open') {
    return 'bg-indigo-50/85 border-indigo-300 border-l-indigo-600 text-indigo-800';
  }
  return 'bg-slate-50 border-slate-200 border-l-slate-300 text-slate-400';
}

function getFinalStageIcon(state: TileState, compact: boolean) {
  const cls = `${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0`;
  if (state === 'closed') return <CheckCircle2 className={cls} strokeWidth={2.3} />;
  if (state === 'progress') return <RefreshCw className={cls} strokeWidth={2.2} />;
  if (state === 'pending') return <Clock className={cls} strokeWidth={2.2} />;
  if (state === 'open') return <Clock className={cls} strokeWidth={2.1} />;
  return <Minus className={cls} strokeWidth={2.2} />;
}

function PipelineStrip({
  cells,
  compact = false,
  highlightStage = 'ALL',
}: {
  cells: PipelineStageCell[];
  compact?: boolean;
  highlightStage?: 'ALL' | StageKey;
}) {
  const prodFlowCells = cells.slice(0, 7);
  const finalStageCells = cells.slice(7);

  return (
    <div
      className={`flex items-stretch w-full min-w-0 ${compact ? 'gap-1' : 'gap-1.5 sm:gap-2'}`}
      role="group"
      aria-label="Progres Alur"
    >
      <div
        className={`mon-grid-strip grid grid-cols-7 flex-[7] min-w-0 px-0.5 ${
          compact ? 'gap-[2px]' : 'gap-[3px] sm:gap-1'
        }`}
      >
        {prodFlowCells.map((cell) => {
          const isHighlighted = highlightStage !== 'ALL' && highlightStage === cell.key;
          return (
            <div
              key={cell.key}
              title={cell.tooltip}
              className={`mon-tile ${getTileClass(cell.state)} min-w-0 ${
                compact
                  ? 'py-1 px-0 rounded-[4px] min-h-[28px]'
                  : 'py-1.5 px-0.5 rounded-[5px] min-h-[38px]'
              } ${isHighlighted ? 'ring-2 ring-[#1D6BFF] ring-offset-1 z-10' : ''}`}
            >
              <div className="mon-tile-inner gap-0.5 min-w-0">
                <span
                  className={`mon-tile-label ${
                    compact
                      ? 'text-[0.42rem] sm:text-[0.48rem]'
                      : 'text-[0.44rem] sm:text-[0.52rem] xl:text-[0.58rem]'
                  }`}
                >
                  {cell.shortLabel}
                </span>
                {getTileIcon(cell.state, compact)}
              </div>
            </div>
          );
        })}
      </div>

      <div className="w-px bg-[#CBD5E1] self-stretch my-0.5 shrink-0" aria-hidden="true" />

      <div
        className={`grid grid-cols-2 flex-[2.2] min-w-0 ${
          compact ? 'gap-[3px]' : 'gap-1 sm:gap-1.5'
        }`}
      >
        {finalStageCells.map((cell) => {
          const isHighlighted = highlightStage !== 'ALL' && highlightStage === cell.key;
          return (
            <div
              key={cell.key}
              title={cell.tooltip}
              className={`border border-l-[3px] rounded-md flex flex-col items-center justify-center min-w-0 select-none transition-shadow ${getFinalStageClass(
                cell.state
              )} ${
                compact ? 'py-0.5 px-0.5 min-h-[28px]' : 'py-1 px-1 min-h-[38px]'
              } ${isHighlighted ? 'ring-2 ring-[#1D6BFF] ring-offset-1 z-10' : ''}`}
            >
              <span
                className={`font-extrabold tracking-tight leading-none truncate max-w-full ${
                  compact
                    ? 'text-[0.48rem] sm:text-[0.54rem]'
                    : 'text-[0.52rem] sm:text-[0.58rem] xl:text-[0.64rem]'
                }`}
              >
                {cell.shortLabel}
              </span>
              <span className="mt-0.5 flex items-center justify-center">
                {getFinalStageIcon(cell.state, compact)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function stageProgressRatio(p: ProjectRecord): number {
  const cells = buildPipelineCells(p).filter((c) => c.state !== 'na');
  if (!cells.length) return 0;
  const closed = cells.filter((c) => c.state === 'closed').length;
  return closed / cells.length;
}

function getLatestUpdateMs(p: ProjectRecord): number {
  let maxMs = p.reportedAtMs;
  ENG_PROD_SECTIONS.forEach((sec) => {
    const entry = p.engProdSections[sec];
    if (entry?.updatedAtMs && entry.updatedAtMs > maxMs) maxMs = entry.updatedAtMs;
    if (entry?.closedAtMs && entry.closedAtMs > maxMs) maxMs = entry.closedAtMs;
  });
  if (p.breakdownClosedAtMs && p.breakdownClosedAtMs > maxMs) maxMs = p.breakdownClosedAtMs;
  if (p.sentToMktAtMs && p.sentToMktAtMs > maxMs) maxMs = p.sentToMktAtMs;
  return maxMs;
}

function matchesSearchText(p: ProjectRecord, q: string): boolean {
  if (!q) return true;
  return (
    String(p.no).includes(q) ||
    p.newAssy.toLowerCase().includes(q) ||
    p.oldAssy.toLowerCase().includes(q) ||
    p.customer.toLowerCase().includes(q) ||
    p.model.toLowerCase().includes(q) ||
    p.pic.toLowerCase().includes(q) ||
    p.rfqNo.toLowerCase().includes(q)
  );
}

interface BeiMonitoringViewProps {
  workspaceId: string;
  activeQueueProjects: ProjectRecord[];
  mutationVersion?: number;
  onOpenLightbox: (state: LightboxState) => void;
  readOnly?: boolean;
}

export function BeiMonitoringView({
  workspaceId,
  activeQueueProjects,
  mutationVersion = 0,
  onOpenLightbox,
  readOnly = false,
}: BeiMonitoringViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [plantFilter, setPlantFilter] = useState<'ALL' | 'HE-EXP' | 'HE-DOM'>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'RFP' | 'RFQ'>('ALL');
  const [stageFilter, setStageFilter] = useState<'ALL' | StageKey>('ALL');
  const [statusTab, setStatusTab] = useState<'all' | ProjectStatus>('all');
  const [sortMode, setSortMode] = useState<'newest' | 'progress_asc' | 'progress_desc'>('newest');
  const [layoutMode, setLayoutMode] = useState<'list' | 'kanban'>('list');
  const [detailProject, setDetailProject] = useState<ProjectRecord | null>(null);

  // Server-side workspace counts (all 1,442+ docs via metadata aggregation)
  const [statusCounts, setStatusCounts] = useState<WorkspaceStatusCounts | null>(null);
  const [manualRefreshTick, setManualRefreshTick] = useState(0);
  const lastManualRefreshAtRef = useRef(0);
  const lastCountsRefreshTickRef = useRef(0);
  const lastKanbanRefreshTickRef = useRef(0);

  // Client pagination states for active-queue stageFilter & open kanban columns (capped at 33)
  const [stagePage, setStagePage] = useState(1);
  const [kanbanOpenLimit, setKanbanOpenLimit] = useState(SERVER_PAGE_SIZE);

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    const isManualRefresh = manualRefreshTick !== lastCountsRefreshTickRef.current;
    lastCountsRefreshTickRef.current = manualRefreshTick;
    void fetchWorkspaceStatusCounts(workspaceId, { forceRefresh: isManualRefresh })
      .then((counts) => {
        if (!cancelled) setStatusCounts(counts);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [workspaceId, mutationVersion, manualRefreshTick]);

  // Global Stage Summary combining server totals + active queue (~39 non-closed items)
  const stageSummary = useMemo(() => {
    const totalAll = statusCounts?.total ?? activeQueueProjects.length;
    const totalRfp =
      statusCounts?.rfp ?? activeQueueProjects.filter((p) => p.requestType === 'RFP').length;
    const closeBdCount =
      statusCounts?.closeBreakdown ??
      activeQueueProjects.filter((p) => p.status === 'close_breakdown').length;
    const closeTotalCount = statusCounts?.close ?? 0;

    return ALL_STAGES.map((stage) => {
      let open = 0;
      let done = 0;
      if (stage.key === 'NPD') {
        done = totalAll;
        open = 0;
      } else if (stage.key === 'BREAKDOWN') {
        open = activeQueueProjects.filter(
          (p) => p.status === 'open' || p.status === 'in_progress'
        ).length;
        done = closeBdCount + closeTotalCount;
      } else if (stage.key === 'MARKETING') {
        open = closeBdCount;
        done = closeTotalCount;
      } else {
        const secId = stage.key as EngProdSectionId;
        open = activeQueueProjects.filter(
          (p) => p.requestType === 'RFP' && p.engProdSections[secId]?.status !== 'close'
        ).length;
        done = Math.max(0, totalRfp - open);
      }
      return { ...stage, open, done };
    });
  }, [statusCounts, activeQueueProjects]);

  const serverSort: ServerProjectSort = useMemo(() => {
    if (sortMode === 'progress_asc') return 'status_desc';
    if (sortMode === 'progress_desc') return 'status_asc';
    return 'newest';
  }, [sortMode]);

  // Server-side 33-item cursor pagination for List view when stageFilter === 'ALL'
  const listServerPaginated = useServerPaginatedProjects({
    workspaceId,
    enabled: layoutMode === 'list' && stageFilter === 'ALL',
    pageSize: SERVER_PAGE_SIZE,
    plant: plantFilter,
    requestType: typeFilter,
    status: statusTab === 'all' ? 'ALL' : statusTab,
    sortBy: serverSort,
    searchQuery,
    refreshKey: mutationVersion,
  });

  // Active-queue client filtering (for stageFilter !== 'ALL' and Kanban Open/Progress/Close BD columns)
  const activeEnrichedFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeQueueProjects
      .map((p) => ({
        project: p,
        cells: buildPipelineCells(p),
        progress: stageProgressRatio(p),
        latestMs: getLatestUpdateMs(p),
      }))
      .filter(({ project: p, cells }) => {
        if (plantFilter !== 'ALL' && p.plant !== plantFilter) return false;
        if (typeFilter !== 'ALL' && p.requestType !== typeFilter) return false;
        if (stageFilter !== 'ALL') {
          const matched = cells.find((c) => c.key === stageFilter);
          if (!matched || matched.state === 'na' || matched.state === 'closed') {
            return false;
          }
        }
        return matchesSearchText(p, q);
      })
      .sort((a, b) => {
        if (sortMode === 'progress_asc') return a.progress - b.progress;
        if (sortMode === 'progress_desc') return b.progress - a.progress;
        return b.latestMs - a.latestMs;
      });
  }, [activeQueueProjects, plantFilter, typeFilter, stageFilter, searchQuery, sortMode]);

  useEffect(() => {
    setStagePage(1);
    setKanbanOpenLimit(SERVER_PAGE_SIZE);
  }, [plantFilter, typeFilter, stageFilter, statusTab, searchQuery, sortMode]);

  const stageScopedByStatus = useMemo(() => {
    if (statusTab === 'all') return activeEnrichedFiltered;
    return activeEnrichedFiltered.filter((x) => x.project.status === statusTab);
  }, [activeEnrichedFiltered, statusTab]);

  const stagePagedItems = useMemo(() => {
    const start = (stagePage - 1) * SERVER_PAGE_SIZE;
    return stageScopedByStatus.slice(start, start + SERVER_PAGE_SIZE);
  }, [stageScopedByStatus, stagePage]);

  const listItems = useMemo(() => {
    if (stageFilter !== 'ALL') return stagePagedItems;
    return listServerPaginated.items.map((p) => ({
      project: p,
      cells: buildPipelineCells(p),
      progress: stageProgressRatio(p),
      latestMs: getLatestUpdateMs(p),
    }));
  }, [stageFilter, stagePagedItems, listServerPaginated.items]);

  // Kanban "Close Total" column: server-side paginated by request (33 items initial, +33 on click)
  const [kanbanClosedItems, setKanbanClosedItems] = useState<ProjectRecord[]>([]);
  const [kanbanClosedHasMore, setKanbanClosedHasMore] = useState(false);
  const [kanbanClosedLoading, setKanbanClosedLoading] = useState(false);
  const [kanbanClosedCursor, setKanbanClosedCursor] = useState<ProjectPageCursor | null>(null);
  const [kanbanSearchOffset, setKanbanSearchOffset] = useState(0);
  const [kanbanClosedTotalMatch, setKanbanClosedTotalMatch] = useState<number | null>(null);

  const loadKanbanClosedInitial = useCallback(
    async (forceRefresh = false) => {
      if (!workspaceId || layoutMode !== 'kanban') return;
      if (stageFilter !== 'ALL') {
        setKanbanClosedItems([]);
        setKanbanClosedHasMore(false);
        setKanbanClosedTotalMatch(0);
        return;
      }
      setKanbanClosedLoading(true);
      try {
        const q = searchQuery.trim();
        if (q) {
          const matched = await searchProjectsByRequest(workspaceId, q, {
            plant: plantFilter,
            requestType: typeFilter,
            status: 'close',
          });
          setKanbanClosedItems(matched.slice(0, SERVER_PAGE_SIZE));
          setKanbanSearchOffset(SERVER_PAGE_SIZE);
          setKanbanClosedHasMore(matched.length > SERVER_PAGE_SIZE);
          setKanbanClosedTotalMatch(matched.length);
          setKanbanClosedCursor(null);
        } else {
          const res = await fetchProjectsServerPage(workspaceId, {
            plant: plantFilter,
            requestType: typeFilter,
            status: 'close',
            sortBy: 'newest',
            pageSize: SERVER_PAGE_SIZE,
            includeCount: true,
            forceRefresh,
          });
          setKanbanClosedItems(res.items);
          setKanbanClosedCursor(res.lastDoc ?? res.lastCursorValues);
          setKanbanClosedHasMore(
            typeof res.totalMatching === 'number'
              ? res.items.length < res.totalMatching
              : res.hasMore
          );
          setKanbanClosedTotalMatch(res.totalMatching ?? null);
        }
      } catch {
        setKanbanClosedItems([]);
        setKanbanClosedHasMore(false);
      } finally {
        setKanbanClosedLoading(false);
      }
    },
    [workspaceId, layoutMode, stageFilter, searchQuery, plantFilter, typeFilter]
  );

  useEffect(() => {
    if (layoutMode !== 'kanban') return;
    const isManualRefresh = manualRefreshTick !== lastKanbanRefreshTickRef.current;
    lastKanbanRefreshTickRef.current = manualRefreshTick;
    const timer = window.setTimeout(() => {
      void loadKanbanClosedInitial(isManualRefresh);
    }, searchQuery.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [layoutMode, loadKanbanClosedInitial, mutationVersion, manualRefreshTick, searchQuery]);

  const loadKanbanClosedMore = async () => {
    if (!workspaceId || kanbanClosedLoading || !kanbanClosedHasMore) return;
    setKanbanClosedLoading(true);
    try {
      const q = searchQuery.trim();
      if (q) {
        const matched = await searchProjectsByRequest(workspaceId, q, {
          plant: plantFilter,
          requestType: typeFilter,
          status: 'close',
        });
        const nextSlice = matched.slice(kanbanSearchOffset, kanbanSearchOffset + SERVER_PAGE_SIZE);
        setKanbanClosedItems((prev) => [...prev, ...nextSlice]);
        const nextOffset = kanbanSearchOffset + nextSlice.length;
        setKanbanSearchOffset(nextOffset);
        setKanbanClosedHasMore(nextOffset < matched.length);
      } else if (kanbanClosedCursor) {
        const res = await fetchProjectsServerPage(workspaceId, {
          plant: plantFilter,
          requestType: typeFilter,
          status: 'close',
          sortBy: 'newest',
          pageSize: SERVER_PAGE_SIZE,
          cursor: kanbanClosedCursor,
          includeCount: false,
        });
        setKanbanClosedItems((prev) => [...prev, ...res.items]);
        setKanbanClosedCursor(res.lastDoc ?? res.lastCursorValues);
        setKanbanClosedHasMore(res.hasMore && res.items.length === SERVER_PAGE_SIZE);
      }
    } finally {
      setKanbanClosedLoading(false);
    }
  };

  const kanbanClosedEnriched = useMemo(() => {
    return kanbanClosedItems.map((p) => ({
      project: p,
      cells: buildPipelineCells(p),
      progress: stageProgressRatio(p),
      latestMs: getLatestUpdateMs(p),
    }));
  }, [kanbanClosedItems]);

  const hasCommonFilter =
    Boolean(searchQuery.trim()) ||
    plantFilter !== 'ALL' ||
    typeFilter !== 'ALL' ||
    stageFilter !== 'ALL';

  const statusTabCounts = useMemo(() => {
    if (stageFilter !== 'ALL') {
      return {
        all: activeEnrichedFiltered.length,
        open: activeEnrichedFiltered.filter((x) => x.project.status === 'open').length,
        in_progress: activeEnrichedFiltered.filter((x) => x.project.status === 'in_progress').length,
        close_breakdown: activeEnrichedFiltered.filter((x) => x.project.status === 'close_breakdown').length,
        close: 0,
      };
    }
    if (!hasCommonFilter && statusCounts) {
      return {
        all: statusCounts.total,
        open: statusCounts.open,
        in_progress: statusCounts.inProgress,
        close_breakdown: statusCounts.closeBreakdown,
        close: statusCounts.close,
      };
    }
    return {
      all: null,
      open: activeEnrichedFiltered.filter((x) => x.project.status === 'open').length,
      in_progress: activeEnrichedFiltered.filter((x) => x.project.status === 'in_progress').length,
      close_breakdown: activeEnrichedFiltered.filter((x) => x.project.status === 'close_breakdown').length,
      close: null,
    };
  }, [stageFilter, hasCommonFilter, statusCounts, activeEnrichedFiltered]);

  const columns = useMemo(
    () => [
      {
        key: 'open' as ProjectStatus,
        title: 'Open',
        subtitle: 'Antrian baru / belum ada progres',
        topBarClass: 'bg-[#EA580C]',
        countClass: 'text-[#EA580C]',
        tabActive: 'bg-[#EA580C] text-white border-[#EA580C]',
        tabCount: statusTabCounts.open,
        items: activeEnrichedFiltered.filter((x) => x.project.status === 'open'),
        isServerPaginated: false,
      },
      {
        key: 'in_progress' as ProjectStatus,
        title: 'On Progress',
        subtitle: 'Sebagian section close / BD berjalan',
        topBarClass: 'bg-[#1D6BFF]',
        countClass: 'text-[#1D6BFF]',
        tabActive: 'bg-[#1D6BFF] text-white border-[#1D6BFF]',
        tabCount: statusTabCounts.in_progress,
        items: activeEnrichedFiltered.filter((x) => x.project.status === 'in_progress'),
        isServerPaginated: false,
      },
      {
        key: 'close_breakdown' as ProjectStatus,
        title: 'Close BD',
        subtitle: 'Menunggu Sent to BEI MKT',
        topBarClass: 'bg-[#4F46E5]',
        countClass: 'text-[#4F46E5]',
        tabActive: 'bg-[#4F46E5] text-white border-[#4F46E5]',
        tabCount: statusTabCounts.close_breakdown,
        items: activeEnrichedFiltered.filter((x) => x.project.status === 'close_breakdown'),
        isServerPaginated: false,
      },
      {
        key: 'close' as ProjectStatus,
        title: 'Close Total',
        subtitle: 'Sent to BEI MKT selesai (33/req)',
        topBarClass: 'bg-[#059669]',
        countClass: 'text-[#059669]',
        tabActive: 'bg-[#059669] text-white border-[#059669]',
        tabCount: kanbanClosedTotalMatch ?? statusTabCounts.close,
        items: kanbanClosedEnriched,
        isServerPaginated: true,
      },
    ],
    [activeEnrichedFiltered, kanbanClosedEnriched, kanbanClosedTotalMatch, statusTabCounts]
  );

  const stageTotalPages = Math.max(1, Math.ceil(stageScopedByStatus.length / SERVER_PAGE_SIZE));

  return (
    <div className="w-full px-4 sm:px-6 py-5 space-y-4">
      {/* ENDOC Precision Header + Toolbar */}
      <div className="pb-3 border-b border-[#D8E2F0] flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono-tabular text-[0.65rem] font-bold uppercase tracking-[0.2em] text-[#1D6BFF]">
              Monitoring · Alur NPD → 6 Sec ENG Prod → Breakdown → Marketing
            </p>
            {readOnly && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-300 bg-slate-100 text-[0.62rem] font-extrabold uppercase tracking-wider text-slate-700">
                <Eye className="w-3 h-3" />
                Mode Read-Only
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B162C] leading-none mt-1">
            Monitoring <span className="endoc-gradient-text">Section</span>
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          {/* Plant Filter */}
          <div className="flex items-center p-0.5 rounded-lg border border-[#D8E2F0] bg-[#EEF3FA]/80 gap-0.5">
            {(['ALL', 'HE-EXP', 'HE-DOM'] as const).map((plant) => (
              <button
                key={plant}
                type="button"
                onClick={() => setPlantFilter(plant)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  plantFilter === plant
                    ? 'bg-[#1D6BFF] text-white shadow-xs'
                    : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
                }`}
              >
                {plant === 'ALL' ? 'Semua Plant' : plant}
              </button>
            ))}
          </div>

          {/* RFP/RFQ Filter */}
          <div className="flex items-center p-0.5 rounded-lg border border-[#D8E2F0] bg-[#EEF3FA]/80 gap-0.5">
            {(['ALL', 'RFP', 'RFQ'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'text-[#3B4B68] hover:text-[#0B162C] hover:bg-white/70'
                }`}
              >
                {t === 'ALL' ? 'RFP/RFQ' : t}
              </button>
            ))}
          </div>

          {/* Stage Queue Filter */}
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <select
              aria-label="Filter Antrian Per Section"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as 'ALL' | StageKey)}
              className="h-9 px-2.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
            >
              <option value="ALL">
                Semua Section ({statusCounts ? statusCounts.total.toLocaleString('id-ID') : activeQueueProjects.length})
              </option>
              {stageSummary
                .filter((s) => s.key !== 'NPD')
                .map((s) => (
                  <option key={s.key} value={s.key}>
                    Antrian {s.label} ({s.open} open)
                  </option>
                ))}
            </select>
          </div>

          {/* Sort */}
          <div className="flex items-center gap-1.5">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <select
              aria-label="Urutkan Monitoring"
              value={sortMode}
              onChange={(e) =>
                setSortMode(e.target.value as 'newest' | 'progress_asc' | 'progress_desc')
              }
              className="h-9 px-2.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
            >
              <option value="newest">Urut: Update Terbaru</option>
              <option value="progress_asc">Urut: Status Open Dulu</option>
              <option value="progress_desc">Urut: Status Close Dulu</option>
            </select>
          </div>

          {hasCommonFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setPlantFilter('ALL');
                setTypeFilter('ALL');
                setStageFilter('ALL');
              }}
              className="px-2 py-1.5 text-xs font-semibold text-[#1D6BFF] hover:underline cursor-pointer whitespace-nowrap"
            >
              Reset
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

      {/* Live Queue by Section Strip (NPD -> 6 ENG Prod -> Breakdown -> Marketing) */}
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
        {stageSummary.map((s) => {
          const clickable = s.key !== 'NPD';
          const active = stageFilter === s.key;
          const allDone = s.open === 0 && s.done > 0;
          return (
            <button
              key={s.key}
              type="button"
              disabled={!clickable}
              onClick={() => {
                if (!clickable) return;
                setStageFilter((prev) => (prev === s.key ? 'ALL' : s.key));
              }}
              className={`text-left rounded-xl p-2.5 border transition-all ${
                active
                  ? 'bg-[#EFF6FF] border-[#1D6BFF] ring-1 ring-[#1D6BFF]'
                  : clickable
                    ? 'bg-white border-[#D8E2F0] hover:border-[#1D6BFF]/50 cursor-pointer'
                    : 'bg-[#F8FAFD] border-[#D8E2F0] cursor-default'
              }`}
              title={
                clickable
                  ? `Klik untuk filter item yang masih antri di ${s.label}`
                  : 'Total project yang diinput oleh NPD'
              }
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono-tabular text-[0.65rem] font-extrabold uppercase tracking-wider text-[#3B4B68] truncate">
                  {s.shortLabel}
                </span>
                {s.key === 'MARKETING' ? (
                  <Send className="w-3 h-3 text-emerald-600 shrink-0" />
                ) : s.key === 'BREAKDOWN' ? (
                  <Layers className="w-3 h-3 text-indigo-600 shrink-0" />
                ) : allDone ? (
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                ) : null}
              </div>
              <div className="mt-1 flex items-baseline gap-1 font-mono-tabular">
                <span
                  className={`text-lg font-extrabold leading-none ${
                    s.key === 'NPD'
                      ? 'text-[#0B162C]'
                      : s.open > 0
                        ? s.key === 'MARKETING'
                          ? 'text-indigo-600'
                          : 'text-orange-600'
                        : 'text-emerald-600'
                  }`}
                >
                  {s.key === 'NPD' ? s.done.toLocaleString('id-ID') : s.open}
                </span>
                <span className="text-[0.62rem] font-semibold text-[#64748B]">
                  {s.key === 'NPD' ? 'input' : 'open'}
                </span>
              </div>
              <div className="text-[0.62rem] font-mono-tabular text-[#64748B] mt-0.5 truncate">
                {s.key === 'NPD' ? 'Tahap awal' : `${s.done.toLocaleString('id-ID')} close`}
              </div>
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari No (contoh: 1448), Assy No (Old/New), Customer, Model, PIC, atau RFQ No…"
          className="w-full h-11 pl-10 pr-32 rounded-xl border border-[#D8E2F0] bg-white focus:border-[#1D6BFF] focus:ring-2 focus:ring-[#1D6BFF]/15 outline-none text-sm text-[#0B162C] shadow-xs"
        />
        {searchQuery && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
            {layoutMode === 'list' && (
              <span className="font-mono-tabular text-[0.7rem] font-bold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded-md">
                {stageFilter !== 'ALL'
                  ? `${stageScopedByStatus.length} item`
                  : listServerPaginated.totalCount !== null
                    ? `${listServerPaginated.totalCount} hasil`
                    : 'Mencari…'}
              </span>
            )}
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Hapus pencarian"
              className="p-1 rounded-md text-[#64748B] hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {layoutMode === 'list' ? (
        <section className="glass-panel rounded-xl overflow-hidden flex flex-col">
          {/* Status Filter Bar + Legend */}
          <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-3 flex-wrap">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStatusTab('all')}
                className={`h-8 px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  statusTab === 'all'
                    ? 'bg-[#0B162C] text-white border-[#0B162C]'
                    : 'bg-white text-[#3B4B68] border-[#D8E2F0] hover:bg-[#EEF3FA]'
                }`}
              >
                <span>Semua</span>
                {statusTabCounts.all !== null && (
                  <span className="font-mono-tabular opacity-85">
                    {statusTabCounts.all.toLocaleString('id-ID')}
                  </span>
                )}
              </button>
              {columns.map((col) => (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => setStatusTab(col.key)}
                  className={`h-8 px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    statusTab === col.key
                      ? col.tabActive
                      : 'bg-white text-[#3B4B68] border-[#D8E2F0] hover:bg-[#EEF3FA]'
                  }`}
                >
                  <span>{col.title}</span>
                  {col.tabCount !== null && col.tabCount !== undefined && (
                    <span className="font-mono-tabular opacity-85">
                      {col.tabCount.toLocaleString('id-ID')}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Compact Tile Legend */}
            <div className="flex items-center gap-3 text-[0.65rem] font-semibold text-[#64748B] flex-wrap">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#E2E8F0] border border-[#CBD5E1]" />
                N/A
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#EA580C]" />
                Open
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1D6BFF]" />
                Progress
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#D97706]" />
                Siap / Antri
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#059669]" />
                Close
              </span>
            </div>
          </div>

          {/* Midnight Navy Table Header */}
          <div className="bg-white overflow-hidden">
            <div className="hidden lg:grid lg:grid-cols-[minmax(130px,1.25fr)_minmax(140px,1.35fr)_minmax(0,4.8fr)_108px_84px] gap-3 px-4 xl:px-5 py-2.5 bg-[#0B162C] text-white text-[0.68rem] font-bold uppercase tracking-[0.12em]">
              <div>Assy / No</div>
              <div>Customer &amp; Model</div>
              <div className="text-center">Progres Alur</div>
              <div className="text-center">Status</div>
              <div className="text-right">Update</div>
            </div>

            {stageFilter === 'ALL' && listServerPaginated.error && (
              <div className="px-4 py-3 bg-red-50 border-b border-red-200 text-xs font-semibold text-red-700">
                {listServerPaginated.error}
              </div>
            )}

            <div className="divide-y divide-[#E6EDF7]">
              {stageFilter === 'ALL' && listServerPaginated.loading && listItems.length === 0 ? (
                <div className="py-16 px-6 text-center space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin text-[#1D6BFF] mx-auto" />
                  <p className="text-xs font-semibold text-[#64748B]">
                    Memuat 33 data project dari server…
                  </p>
                </div>
              ) : listItems.length === 0 ? (
                <div className="py-16 px-6 text-center space-y-1.5">
                  <p className="font-display text-lg font-bold text-[#0B162C]">
                    Belum ada project di antrian ini
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Project yang diinput dari NPD akan tampil otomatis di sini lengkap dengan progres setiap section hingga ENG Marketing.
                  </p>
                </div>
              ) : (
                listItems.map(({ project: p, cells, latestMs }) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setDetailProject(p)}
                    className="w-full text-left px-4 xl:px-5 py-3 hover:bg-[#F4F8FF] transition-colors cursor-pointer grid grid-cols-1 lg:grid-cols-[minmax(130px,1.25fr)_minmax(140px,1.35fr)_minmax(0,4.8fr)_108px_84px] gap-2.5 lg:gap-3 items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono-tabular text-[0.68rem] font-extrabold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 rounded leading-none shrink-0">
                          #{p.no}
                        </span>
                        <span className="text-[0.62rem] font-bold text-[#3B4B68] bg-[#F8FAFD] border border-[#D8E2F0] px-1.5 py-0.5 rounded leading-none shrink-0">
                          {p.plant}
                        </span>
                        <span
                          className={`text-[0.62rem] font-extrabold px-1.5 py-0.5 rounded leading-none shrink-0 border ${
                            p.requestType === 'RFP'
                              ? 'bg-orange-50 text-orange-700 border-orange-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {p.requestType}
                        </span>
                      </div>
                      <div className="font-mono-tabular text-[0.8125rem] font-extrabold text-[#0B162C] truncate mt-1">
                        {p.newAssy}
                      </div>
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[0.8125rem] font-bold text-[#0B162C] truncate">
                        {p.customer}
                      </div>
                      <div className="text-xs text-[#64748B] truncate">
                        {p.model || '—'} • <span className="font-mono-tabular">{p.cct || '—'} CCT</span>
                        {p.pic ? ` • ${p.pic}` : ''}
                      </div>
                    </div>

                    <div className="min-w-0 w-full py-0.5">
                      <PipelineStrip cells={cells} highlightStage={stageFilter} />
                    </div>

                    <div className="flex items-center justify-between lg:justify-center gap-2">
                      <ProjectStatusBadge status={p.status} compact />
                      <span className="lg:hidden font-mono-tabular text-[0.68rem] text-[#64748B]">
                        {formatDateTimeId(latestMs)}
                      </span>
                    </div>

                    <div className="hidden lg:block text-right font-mono-tabular text-[0.68rem] text-[#64748B] whitespace-nowrap">
                      <div>{formatDateShort(p.orderDate)}</div>
                      <div className="text-[0.62rem] opacity-80">
                        {p.requestType === 'RFP'
                          ? `${countClosedSections(p.engProdSections)}/6 Sec`
                          : 'Bypass Prod'}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>

            {stageFilter === 'ALL' ? (
              <ServerPaginationBar
                page={listServerPaginated.page}
                pageSize={SERVER_PAGE_SIZE}
                itemCountOnPage={listItems.length}
                totalCount={listServerPaginated.totalCount}
                totalPages={listServerPaginated.totalPages}
                hasPrev={listServerPaginated.hasPrev}
                hasMore={listServerPaginated.hasMore}
                loading={listServerPaginated.loading}
                isSearchMode={listServerPaginated.isSearchMode}
                label="project"
                onFirst={listServerPaginated.goFirst}
                onPrev={listServerPaginated.goPrev}
                onNext={listServerPaginated.goNext}
                onRefresh={() => {
                  const now = Date.now();
                  if (now - lastManualRefreshAtRef.current < CACHE_TTL.MANUAL_REFRESH_COOLDOWN_MS) {
                    return;
                  }
                  lastManualRefreshAtRef.current = now;
                  listServerPaginated.refresh();
                  setManualRefreshTick((t) => t + 1);
                }}
              />
            ) : (
              <ServerPaginationBar
                page={stagePage}
                pageSize={SERVER_PAGE_SIZE}
                itemCountOnPage={stagePagedItems.length}
                totalCount={stageScopedByStatus.length}
                totalPages={stageTotalPages}
                hasPrev={stagePage > 1}
                hasMore={stagePage < stageTotalPages}
                loading={false}
                isSearchMode
                label={`antrian ${stageFilter}`}
                onFirst={() => setStagePage(1)}
                onPrev={() => setStagePage((p) => Math.max(1, p - 1))}
                onNext={() => setStagePage((p) => Math.min(stageTotalPages, p + 1))}
              />
            )}
          </div>
        </section>
      ) : (
        /* 4-Column Kanban Board View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
          {columns.map((col, idx) => {
            const visibleCards = col.isServerPaginated
              ? col.items
              : col.items.slice(0, kanbanOpenLimit);
            const hasMoreClient = !col.isServerPaginated && col.items.length > kanbanOpenLimit;

            return (
              <section
                key={col.key}
                className="glass-panel rounded-xl overflow-hidden flex flex-col min-h-[380px] max-h-[680px]"
              >
                <div className={`h-[3px] w-full shrink-0 ${col.topBarClass}`} />
                <div className="px-4 py-3 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-bold text-[#64748B]">
                        0{idx + 1}
                      </span>
                      <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0B162C] truncate">
                        {col.title}
                      </h2>
                    </div>
                    <p className="text-[0.64rem] text-[#64748B] truncate mt-0.5">{col.subtitle}</p>
                  </div>
                  <span className={`font-display text-lg font-extrabold leading-none ${col.countClass}`}>
                    {col.isServerPaginated
                      ? (col.tabCount ?? col.items.length).toLocaleString('id-ID')
                      : col.items.length}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/40">
                  {col.isServerPaginated && kanbanClosedLoading && col.items.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#64748B] flex flex-col items-center gap-2">
                      <Loader2 className="w-5 h-5 animate-spin text-[#059669]" />
                      <span>Memuat 33 project Close…</span>
                    </div>
                  ) : visibleCards.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#64748B]">Kosong</div>
                  ) : (
                    visibleCards.map(({ project: p, cells }) => (
                      <article
                        key={p.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setDetailProject(p)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDetailProject(p);
                          }
                        }}
                        className="rounded-lg border border-[#D8E2F0] bg-white hover:border-[#1D6BFF]/45 hover:bg-[#F8FAFD] transition-colors cursor-pointer p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono-tabular text-[0.62rem] font-extrabold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 rounded leading-none shrink-0">
                              #{p.no}
                            </span>
                            <span className="font-mono-tabular font-extrabold text-[#0B162C] truncate">
                              {p.newAssy}
                            </span>
                          </div>
                          <span
                            className={`text-[0.6rem] font-extrabold px-1.5 py-0.5 rounded border shrink-0 ${
                              p.requestType === 'RFP'
                                ? 'bg-orange-50 text-orange-700 border-orange-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {p.requestType}
                          </span>
                        </div>

                        <div className="text-[0.72rem] text-[#3B4B68] truncate">
                          <strong>{p.customer}</strong> • {p.model || '—'}
                        </div>

                        <div className="min-w-0 w-full pb-0.5">
                          <PipelineStrip cells={cells} compact highlightStage={stageFilter} />
                        </div>

                        <div className="pt-1.5 border-t border-[#E6EDF7] flex items-center justify-between gap-2">
                          <span className="text-[0.64rem] font-mono-tabular text-[#64748B]">
                            {p.plant} • {formatDateShort(p.orderDate)}
                          </span>
                          <ProjectStatusBadge status={p.status} compact />
                        </div>
                      </article>
                    ))
                  )}

                  {col.isServerPaginated && kanbanClosedHasMore && (
                    <button
                      type="button"
                      disabled={kanbanClosedLoading}
                      onClick={() => void loadKanbanClosedMore()}
                      className="w-full py-2 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#059669] cursor-pointer disabled:opacity-50"
                    >
                      {kanbanClosedLoading
                        ? 'Memuat +33 dari server…'
                        : `Muat +${SERVER_PAGE_SIZE} dari server`}
                    </button>
                  )}

                  {hasMoreClient && (
                    <button
                      type="button"
                      onClick={() => setKanbanOpenLimit((n) => n + SERVER_PAGE_SIZE)}
                      className="w-full py-2 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#1D6BFF] cursor-pointer"
                    >
                      Muat +{SERVER_PAGE_SIZE} lagi ({col.items.length - kanbanOpenLimit} tersisa)
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <ProjectDetailDrawer
        project={detailProject}
        onClose={() => setDetailProject(null)}
        onOpenLightbox={onOpenLightbox}
      />
    </div>
  );
}
