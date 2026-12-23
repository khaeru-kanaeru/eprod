import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Layers,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DateRangeFilter,
  PicEngUser,
  PROD_DEPTS,
  ProdDept,
  SlaConfig,
  Ticket,
  TicketPriority,
  TicketStatus,
  ToastType,
} from '../types/ngflow';
import {
  FALLBACK_TAG,
  formatPhaseDateTime,
  formatPhaseDelta,
  getTicketSectionState,
  matchesDateRange,
  matchesSmartQuery,
  normalizeMpNameKey,
  PRIORITY_META,
  PRIORITY_ORDER,
  PROD_DEPT_META,
} from '../utils/ngflow';
import {
  DEFAULT_SLA_CONFIG,
  evaluateTicketSla,
  exportFilteredTicketsToCsv,
} from '../utils/slaAndExport';
import { MessageDeliveryBadge } from './MessageDeliveryBadge';
import { PicEngPerformanceSection } from './PicEngPerformanceSection';
import { StatusFilterBar, StatusFilterTone } from './StatusFilterBar';
import { TicketStatusMarker } from './TicketStatusMarker';

type DashboardMode = 'problem_ng' | 'pic_performance';
type DashboardStatusTab = 'all' | 'unsolved' | 'overdue' | 'pending' | 'need_info' | 'solved';

interface EngineeringDashboardViewProps {
  workspaceName: string;
  tickets: Ticket[];
  allDeptTickets?: Ticket[];
  picUsers?: PicEngUser[];
  nowMs: number;
  slaConfig?: SlaConfig;
  readOnly?: boolean;
  dateRangeFilter: DateRangeFilter;
  prodDeptFilter?: 'all' | ProdDept;
  deptCounts?: Record<ProdDept, number>;
  onProdDeptFilterChange?: (dept: 'all' | ProdDept) => void;
  onDateRangeFilterChange: (range: DateRangeFilter) => void;
  onOpenSlaConfig?: () => void;
  onShowToast?: (message: string, type: ToastType) => void;
  onOpenTicket?: (ticketId: string) => void;
  onOpenEnderModal?: (ticket: Ticket) => void;
  onOpenGlobalSearch?: (initialQuery?: string) => void;
  onBackToMail?: () => void;
}

function formatAverageMs(totalMs: number, count: number): string {
  if (count <= 0) return '-';
  const avgMs = Math.round(totalMs / count);
  const label = formatPhaseDelta(0, avgMs);
  return label ? label.replace(/^\+/, '') : '<1m';
}

function toDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDayLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
}

export function EngineeringDashboardView({
  workspaceName,
  tickets,
  allDeptTickets,
  picUsers = [],
  nowMs,
  slaConfig,
  readOnly = false,
  dateRangeFilter,
  prodDeptFilter = 'all',
  deptCounts,
  onProdDeptFilterChange,
  onDateRangeFilterChange,
  onOpenSlaConfig,
  onShowToast,
  onOpenTicket,
  onOpenEnderModal,
  onOpenGlobalSearch,
  onBackToMail,
}: EngineeringDashboardViewProps) {
  const effectiveSlaConfig = slaConfig || DEFAULT_SLA_CONFIG;
  const [dashboardMode, setDashboardMode] = useState<DashboardMode>('problem_ng');
  const [statusTab, setStatusTab] = useState<DashboardStatusTab>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [selectedPriority, setSelectedPriority] = useState<'all' | TicketPriority>('all');
  const [tableQuery, setTableQuery] = useState('');

  const rangeTickets = useMemo(() => {
    return tickets.filter((t) => matchesDateRange(t.reportedAtMs, dateRangeFilter, nowMs));
  }, [tickets, dateRangeFilter, nowMs]);

  const deptResumeList = useMemo(() => {
    const source = allDeptTickets || tickets;
    const inRange = source.filter((t) => matchesDateRange(t.reportedAtMs, dateRangeFilter, nowMs));

    return PROD_DEPTS.map((dept) => {
      const deptTickets = inRange.filter((t) => t.prodDept === dept);
      let solved = 0;
      let open = 0;
      let critical = 0;
      const catMap = new Map<string, { tag: string; total: number; solved: number; open: number }>();

      for (const t of deptTickets) {
        const isSolved = t.status === 'solved';
        if (isSolved) solved += 1;
        else open += 1;
        if (t.priority === 'critical') critical += 1;

        const tags = t.tags && t.tags.length > 0 ? t.tags : [FALLBACK_TAG];
        for (const tag of tags) {
          const entry = catMap.get(tag) || { tag, total: 0, solved: 0, open: 0 };
          entry.total += 1;
          if (isSolved) entry.solved += 1;
          else entry.open += 1;
          catMap.set(tag, entry);
        }
      }

      const topCategories = Array.from(catMap.values())
        .sort((a, b) => b.total - a.total || b.open - a.open || a.tag.localeCompare(b.tag))
        .slice(0, 2);

      const total = deptTickets.length;
      const solveRate = total > 0 ? Math.round((solved / total) * 100) : 0;

      return {
        dept,
        meta: PROD_DEPT_META[dept],
        total,
        solved,
        open,
        critical,
        solveRate,
        topCategories,
      };
    });
  }, [allDeptTickets, tickets, dateRangeFilter, nowMs]);

  const uniqueActiveMpCount = useMemo(() => {
    const keys = new Set<string>();
    for (const ticket of tickets) {
      const affected = ticket.affectedSections || [];
      for (const secId of affected) {
        const state = getTicketSectionState(ticket, secId);
        const activityMs =
          state.closedAtMs ||
          state.updatedAtMs ||
          ticket.affectedSectionsUpdatedAtMs ||
          ticket.reportedAtMs;
        if (!matchesDateRange(activityMs, dateRangeFilter, nowMs)) continue;
        const mpKey = normalizeMpNameKey(state.picName);
        if (mpKey) keys.add(mpKey);
      }
    }
    return keys.size;
  }, [tickets, dateRangeFilter, nowMs]);

  const analytics = useMemo(() => {
    let solvedCount = 0;
    let slaMetSolvedCount = 0;
    let pendingCount = 0;
    let needInfoCount = 0;
    let overdueCount = 0;
    let criticalCount = 0;
    let highCount = 0;
    let normalCount = 0;
    let totalSolveRounds = 0;
    let openSectionSlots = 0;
    let closedSectionSlots = 0;

    let viewDurationSum = 0;
    let viewDurationCount = 0;
    let solveDurationSum = 0;
    let solveDurationCount = 0;

    const categoryMap = new Map<
      string,
      { tag: string; total: number; solved: number; pending: number; needInfo: number; open: number }
    >();

    const assyMap = new Map<
      string,
      { assyNo: string; prodDept: ProdDept; total: number; solved: number; open: number; latestAtMs: number }
    >();

    const dailyMap = new Map<string, { dayKey: string; label: string; masuk: number; solved: number }>();

    const ensureDay = (dayKey: string) => {
      let item = dailyMap.get(dayKey);
      if (!item) {
        item = { dayKey, label: formatShortDayLabel(dayKey), masuk: 0, solved: 0 };
        dailyMap.set(dayKey, item);
      }
      return item;
    };

    const seedDays = dateRangeFilter === '30d' ? 14 : 7;
    for (let i = seedDays - 1; i >= 0; i--) {
      const d = new Date(nowMs - i * 86400000);
      ensureDay(toDayKey(d.getTime()));
    }

    for (const t of rangeTickets) {
      const isSolved = t.status === 'solved';
      const sla = evaluateTicketSla(t, effectiveSlaConfig, nowMs);
      if (isSolved) {
        solvedCount += 1;
        if (sla.state === 'met') slaMetSolvedCount += 1;
        totalSolveRounds += Math.max(1, t.solveCount || 1);
      } else {
        if (t.status === 'need_info') needInfoCount += 1;
        else pendingCount += 1;

        if (sla.isActiveOverdue) {
          overdueCount += 1;
        }
      }

      if (t.priority === 'critical') criticalCount += 1;
      else if (t.priority === 'high') highCount += 1;
      else normalCount += 1;

      (t.affectedSections || []).forEach((secId) => {
        const st = getTicketSectionState(t, secId);
        if (st.status === 'close') closedSectionSlots += 1;
        else openSectionSlots += 1;
      });

      ensureDay(toDayKey(t.reportedAtMs)).masuk += 1;
      if (isSolved && t.validatedAtMs) {
        ensureDay(toDayKey(t.validatedAtMs)).solved += 1;
      }

      if (t.engViewedAtMs && t.engViewedAtMs >= t.reportedAtMs) {
        viewDurationSum += t.engViewedAtMs - t.reportedAtMs;
        viewDurationCount += 1;
      }
      if (isSolved && t.validatedAtMs && t.validatedAtMs >= t.reportedAtMs) {
        solveDurationSum += t.validatedAtMs - t.reportedAtMs;
        solveDurationCount += 1;
      }

      const tags = t.tags && t.tags.length > 0 ? t.tags : [FALLBACK_TAG];
      for (const tag of tags) {
        const entry = categoryMap.get(tag) || {
          tag,
          total: 0,
          solved: 0,
          pending: 0,
          needInfo: 0,
          open: 0,
        };
        entry.total += 1;
        if (isSolved) entry.solved += 1;
        else if (t.status === 'need_info') {
          entry.needInfo += 1;
          entry.open += 1;
        } else {
          entry.pending += 1;
          entry.open += 1;
        }
        categoryMap.set(tag, entry);
      }

      const assyKey = t.assyNo.trim().toUpperCase();
      if (assyKey) {
        const assyEntry = assyMap.get(assyKey) || {
          assyNo: t.assyNo,
          prodDept: t.prodDept,
          total: 0,
          solved: 0,
          open: 0,
          latestAtMs: 0,
        };
        assyEntry.total += 1;
        if (isSolved) assyEntry.solved += 1;
        else assyEntry.open += 1;
        if (t.lastMessageAtMs > assyEntry.latestAtMs) {
          assyEntry.latestAtMs = t.lastMessageAtMs;
        }
        assyMap.set(assyKey, assyEntry);
      }
    }

    const totalCount = rangeTickets.length;
    const openCount = pendingCount + needInfoCount;
    const solveRate = totalCount > 0 ? Math.round((solvedCount / totalCount) * 100) : 0;
    const slaComplianceRate =
      solvedCount > 0 ? Math.round((slaMetSolvedCount / solvedCount) * 100) : 100;

    const categories = Array.from(categoryMap.values()).sort(
      (a, b) => b.total - a.total || b.open - a.open || a.tag.localeCompare(b.tag)
    );

    const maxCategoryTotal = categories.reduce((max, c) => (c.total > max ? c.total : max), 1);

    const dailyTrend = Array.from(dailyMap.values())
      .sort((a, b) => a.dayKey.localeCompare(b.dayKey))
      .slice(-14);

    const topAssyList = Array.from(assyMap.values())
      .sort((a, b) => b.open - a.open || b.total - a.total || b.latestAtMs - a.latestAtMs)
      .slice(0, 5);

    return {
      totalCount,
      solvedCount,
      slaMetSolvedCount,
      slaComplianceRate,
      openCount,
      pendingCount,
      needInfoCount,
      overdueCount,
      criticalCount,
      highCount,
      normalCount,
      totalSolveRounds,
      openSectionSlots,
      closedSectionSlots,
      solveRate,
      avgViewLabel: formatAverageMs(viewDurationSum, viewDurationCount),
      avgSolveLabel: formatAverageMs(solveDurationSum, solveDurationCount),
      categories,
      maxCategoryTotal,
      dailyTrend,
      topAssyList,
    };
  }, [rangeTickets, dateRangeFilter, nowMs, effectiveSlaConfig]);

  const effectiveCategory =
    selectedCategory !== 'ALL' && analytics.categories.some((c) => c.tag === selectedCategory)
      ? selectedCategory
      : 'ALL';

  const filteredRows = useMemo(() => {
    return rangeTickets
      .filter((t) => {
        if (statusTab === 'unsolved' && t.status === 'solved') return false;
        if (statusTab === 'overdue') {
          if (t.status === 'solved') return false;
          if (!evaluateTicketSla(t, effectiveSlaConfig, nowMs).isActiveOverdue) return false;
        }
        if (statusTab === 'pending' && t.status !== 'pending') return false;
        if (statusTab === 'need_info' && t.status !== 'need_info') return false;
        if (statusTab === 'solved' && t.status !== 'solved') return false;

        if (effectiveCategory !== 'ALL') {
          const tags = t.tags && t.tags.length > 0 ? t.tags : [FALLBACK_TAG];
          if (!tags.includes(effectiveCategory)) return false;
        }

        if (selectedPriority !== 'all' && t.priority !== selectedPriority) return false;

        return matchesSmartQuery(t, tableQuery);
      })
      .sort((a, b) => {
        const aSolved = a.status === 'solved' ? 1 : 0;
        const bSolved = b.status === 'solved' ? 1 : 0;
        if (aSolved !== bSolved) return aSolved - bSolved;
        if (aSolved === 0 && bSolved === 0) {
          const slaA = evaluateTicketSla(a, effectiveSlaConfig, nowMs);
          const slaB = evaluateTicketSla(b, effectiveSlaConfig, nowMs);
          if (slaA.urgencyRank !== slaB.urgencyRank) return slaB.urgencyRank - slaA.urgencyRank;
          const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
          if (pDiff !== 0) return pDiff;
        }
        return (b.lastMessageAtMs || b.reportedAtMs) - (a.lastMessageAtMs || a.reportedAtMs);
      });
  }, [
    rangeTickets,
    statusTab,
    effectiveCategory,
    selectedPriority,
    tableQuery,
    effectiveSlaConfig,
    nowMs,
  ]);

  const handleExportDashboardCsv = () => {
    if (filteredRows.length === 0) {
      onShowToast?.('Tidak ada data laporan terfilter untuk diekspor.', 'warning');
      return;
    }
    const { rowCount } = exportFilteredTicketsToCsv(filteredRows, effectiveSlaConfig, nowMs, {
      workspaceName,
      scopeLabel: `dashboard-${prodDeptFilter}-${dateRangeFilter}-${statusTab}`,
    });
    onShowToast?.(`Berhasil mengekspor ${rowCount} laporan NG ke CSV Excel.`, 'success');
  };

  const hasTableFilters = Boolean(
    statusTab !== 'all' ||
      effectiveCategory !== 'ALL' ||
      selectedPriority !== 'all' ||
      tableQuery.trim() ||
      prodDeptFilter !== 'all'
  );

  const resetTableFilters = () => {
    setStatusTab('all');
    setSelectedCategory('ALL');
    setSelectedPriority('all');
    setTableQuery('');
    if (prodDeptFilter !== 'all' && onProdDeptFilterChange) {
      onProdDeptFilterChange('all');
    }
  };

  const dateRanges: { value: DateRangeFilter; label: string }[] = [
    { value: 'all', label: 'Semua' },
    { value: 'today', label: 'Hari Ini' },
    { value: '7d', label: '7 Hari' },
    { value: '30d', label: '30 Hari' },
  ];

  const activeDateLabel =
    dateRanges.find((d) => d.value === dateRangeFilter)?.label || 'Semua';

  const activeDeptLabel =
    prodDeptFilter === 'all'
      ? 'Semua Departemen (PP, HA, VCFP, Proto, HE-DOM)'
      : `Dept ${prodDeptFilter} · ${PROD_DEPT_META[prodDeptFilter].fullName}`;

  const statusTabs: { value: DashboardStatusTab; label: string; count: number }[] = [
    { value: 'all', label: 'Semua', count: analytics.totalCount },
    { value: 'unsolved', label: 'Aktif', count: analytics.openCount },
    { value: 'overdue', label: 'Overdue SLA', count: analytics.overdueCount },
    { value: 'pending', label: 'Menunggu', count: analytics.pendingCount },
    { value: 'need_info', label: 'Perlu Info', count: analytics.needInfoCount },
    { value: 'solved', label: 'Solved', count: analytics.solvedCount },
  ];

  const visibleCategories = showAllCategories
    ? analytics.categories
    : analytics.categories.slice(0, 6);

  return (
    <div className="space-y-5 pb-8">
      {/* CLEAN WORKSPACE HEADER */}
      <div className="flex items-end justify-between gap-4 flex-wrap pb-4 border-b border-[#D8E2F0]">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B162C] leading-tight">
              {dashboardMode === 'pic_performance' ? (
                <>
                  Performa <span className="endoc-gradient-text">PIC ENG</span>
                </>
              ) : (
                <>
                  Dashboard <span className="endoc-gradient-text">Problem NG</span>
                </>
              )}
            </h1>
            {readOnly && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.62rem] font-extrabold uppercase tracking-wider bg-[#EEF3FA] text-[#3B4B68] border border-[#D8E2F0]">
                <Eye className="w-3 h-3 shrink-0" />
                <span>Read-Only</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-[#64748B] flex-wrap">
            <span className="font-semibold text-[#0B162C]">{workspaceName}</span>
            <span aria-hidden="true">·</span>
            <span>{activeDeptLabel}</span>
            <span aria-hidden="true">·</span>
            <span>Periode {activeDateLabel}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div
            className="inline-flex items-center p-0.5 rounded-lg border border-[#D8E2F0] bg-[#EEF3FA]/80 gap-0.5"
            role="tablist"
            aria-label="Mode Dashboard Admin ENG"
          >
            <button
              type="button"
              role="tab"
              aria-selected={dashboardMode === 'problem_ng'}
              onClick={() => setDashboardMode('problem_ng')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                dashboardMode === 'problem_ng'
                  ? 'bg-[#0B162C] text-white shadow-xs'
                  : 'text-[#3B4B68] hover:text-[#0B162C]'
              }`}
            >
              Problem NG
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={dashboardMode === 'pic_performance'}
              onClick={() => setDashboardMode('pic_performance')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                dashboardMode === 'pic_performance'
                  ? 'bg-[#0B162C] text-white shadow-xs'
                  : 'text-[#3B4B68] hover:text-[#0B162C]'
              }`}
            >
              <span>Performa PIC ENG</span>
              <span className="font-mono-tabular text-[0.68rem] opacity-80">
                {uniqueActiveMpCount} MP
              </span>
            </button>
          </div>

          <div
            className="inline-flex items-center p-0.5 rounded-lg border border-[#D8E2F0] bg-[#EEF3FA]/80 gap-0.5"
            role="tablist"
            aria-label="Rentang waktu dashboard"
          >
            {dateRanges.map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={dateRangeFilter === item.value}
                onClick={() => onDateRangeFilterChange(item.value)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  dateRangeFilter === item.value
                    ? 'bg-[#0B162C] text-white shadow-xs'
                    : 'text-[#3B4B68] hover:text-[#0B162C]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {onOpenSlaConfig && (
            <button
              type="button"
              onClick={onOpenSlaConfig}
              className="px-3 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#1D6BFF]" />
              <span>Atur SLA</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportDashboardCsv}
            title="Ekspor daftar laporan terfilter ke CSV Excel"
            className="px-3 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#059669]" />
            <span>Export CSV</span>
          </button>

          {onOpenGlobalSearch && (
            <button
              type="button"
              onClick={() => onOpenGlobalSearch('')}
              className="px-3.5 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-[#1D6BFF]" />
              <span>Cari Solusi</span>
            </button>
          )}
        </div>
      </div>

      {dashboardMode === 'pic_performance' ? (
        <PicEngPerformanceSection
          tickets={tickets}
          picUsers={picUsers}
          nowMs={nowMs}
          dateRangeFilter={dateRangeFilter}
          onDateRangeFilterChange={onDateRangeFilterChange}
          onOpenTicket={onOpenTicket}
        />
      ) : (
        <>
          {/* TIER 1: EXECUTIVE HEALTH METRICS (4-COLUMN SINGLE STRIP) */}
          <section
            aria-label="Ringkasan Metrik Utama"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 glass-panel rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#E6EDF7] overflow-hidden"
          >
            <div className="p-5 space-y-1.5">
              <div className="text-xs font-semibold text-[#64748B]">Total Laporan NG</div>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-4xl font-bold text-[#0B162C] leading-none tabular-nums">
                  {analytics.totalCount}
                </span>
                <span className="text-xs text-[#64748B]">dokumen</span>
              </div>
              <div className="text-xs text-[#64748B] font-mono-tabular pt-1">
                <span className="text-[#DC2626] font-bold">{analytics.criticalCount} Kritis</span>
                {' · '}
                <span className="text-[#D97706] font-semibold">{analytics.highCount} Tinggi</span>
                {' · '}
                <span>{analytics.normalCount} Normal</span>
              </div>
            </div>

            <div className="p-5 space-y-1.5">
              <div className="text-xs font-semibold text-[#64748B]">Tingkat Penyelesaian</div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-4xl font-bold text-[#059669] leading-none tabular-nums">
                  {analytics.solveRate}%
                </span>
                <span className="font-mono-tabular text-xs font-semibold text-[#059669]">
                  {analytics.solvedCount}/{analytics.totalCount} Solved
                </span>
              </div>
              <div className="text-xs text-[#64748B] font-mono-tabular pt-1">
                {analytics.totalSolveRounds} putaran validasi selesai
              </div>
            </div>

            <div className="p-5 space-y-1.5">
              <div className="text-xs font-semibold text-[#64748B]">Antrean Aktif &amp; SLA</div>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-4xl font-bold text-[#EA580C] leading-none tabular-nums">
                  {analytics.openCount}
                </span>
                {analytics.overdueCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setStatusTab('overdue')}
                    className="font-mono-tabular text-xs font-bold text-[#DC2626] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{analytics.overdueCount} Overdue SLA</span>
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-[#059669]">0 Overdue SLA</span>
                )}
              </div>
              <div className="text-xs text-[#64748B] font-mono-tabular pt-1">
                <span className="text-[#EA580C] font-semibold">{analytics.pendingCount} Menunggu</span>
                {' · '}
                <span className="text-[#D97706] font-semibold">{analytics.needInfoCount} Perlu Info</span>
              </div>
            </div>

            <div className="p-5 space-y-1.5">
              <div className="text-xs font-semibold text-[#64748B]">Kecepatan &amp; Kepatuhan SLA</div>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-4xl font-bold text-[#1D6BFF] leading-none tabular-nums">
                  {analytics.avgSolveLabel}
                </span>
                <span className="text-xs text-[#64748B]">rata-rata solve</span>
              </div>
              <div className="text-xs text-[#64748B] font-mono-tabular pt-1">
                Respon: <span className="text-[#0B162C] font-bold">{analytics.avgViewLabel}</span>
                {' · '}
                SLA Met:{' '}
                <span
                  className={`font-bold ${
                    analytics.slaComplianceRate >= 80 ? 'text-[#059669]' : 'text-[#D97706]'
                  }`}
                >
                  {analytics.solvedCount > 0 ? `${analytics.slaComplianceRate}%` : '-'}
                </span>
              </div>
            </div>
          </section>

          {/* TIER 2: FOCUSED ANALYTICAL WORKSPACE (DEPT FOCUS + ASSY + TREND + TOP CATEGORIES) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* LEFT COLUMN (5 COLS): DEPT COMPARISON & TOP RECURRING ASSY */}
            <section
              aria-label="Ringkasan Departemen dan Assy Sering NG"
              className="lg:col-span-5 glass-panel rounded-xl overflow-hidden flex flex-col bg-white"
            >
              <div className="px-5 py-3.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0B162C]">
                    Ringkasan per Departemen
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Klik departemen atau kategori untuk memfokuskan data.
                  </p>
                </div>

                {onProdDeptFilterChange && (
                  <div
                    className="inline-flex items-center p-0.5 rounded-lg border border-[#D8E2F0] bg-white gap-0.5"
                    role="tablist"
                    aria-label="Filter Departemen Customer"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={prodDeptFilter === 'all'}
                      onClick={() => onProdDeptFilterChange('all')}
                      className={`px-2 py-1 text-[0.7rem] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        prodDeptFilter === 'all'
                          ? 'bg-[#0B162C] text-white'
                          : 'text-[#3B4B68] hover:text-[#0B162C]'
                      }`}
                    >
                      Semua
                    </button>
                    {PROD_DEPTS.map((dept) => (
                      <button
                        key={dept}
                        type="button"
                        role="tab"
                        aria-selected={prodDeptFilter === dept}
                        onClick={() => onProdDeptFilterChange(dept)}
                        className={`px-2 py-1 text-[0.7rem] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                          prodDeptFilter === dept
                            ? 'bg-[#1D6BFF] text-white'
                            : 'text-[#3B4B68] hover:text-[#0B162C]'
                        }`}
                      >
                        <span>{dept}</span>
                        {deptCounts && (
                          <span className="font-mono-tabular opacity-75">
                            {deptCounts[dept] || 0}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 3 CLEAN DEPARTMENT ROWS (NO NESTED CARDS) */}
              <div className="divide-y divide-[#E6EDF7] flex-1">
                {deptResumeList.map((item) => {
                  const isActiveDept = prodDeptFilter === item.dept;
                  const solvedBarPct = item.total > 0 ? (item.solved / item.total) * 100 : 0;
                  const openBarPct = item.total > 0 ? (item.open / item.total) * 100 : 0;

                  return (
                    <div
                      key={item.dept}
                      className={`p-4 sm:px-5 space-y-2.5 transition-colors ${
                        isActiveDept ? 'bg-[#F4F8FF]' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            onProdDeptFilterChange?.(isActiveDept ? 'all' : item.dept)
                          }
                          className="text-left group cursor-pointer min-w-0"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono-tabular text-xs font-extrabold ${item.meta.accentClass}`}
                            >
                              {item.dept}
                            </span>
                            <span className="text-sm font-bold text-[#0B162C] group-hover:text-[#1D6BFF] transition-colors truncate">
                              {item.meta.fullName}
                            </span>
                            {isActiveDept && (
                              <span className="font-mono-tabular text-[0.68rem] font-bold text-[#1D6BFF] whitespace-nowrap">
                                · Fokus
                              </span>
                            )}
                          </div>
                        </button>

                        <div className="font-mono-tabular text-xs shrink-0 whitespace-nowrap flex items-center gap-2.5">
                          <span className="font-extrabold text-[#0B162C]">
                            {item.total} NG
                          </span>
                          <span className="text-[#059669] font-semibold">
                            {item.solveRate}% solved
                          </span>
                          {item.open > 0 && (
                            <span className="text-[#EA580C] font-bold">{item.open} aktif</span>
                          )}
                          {item.critical > 0 && (
                            <span className="text-[#DC2626] font-bold">
                              {item.critical} kritis
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Thin Ratio Bar */}
                      <div className="w-full h-1.5 rounded-full bg-[#E6EDF7] overflow-hidden">
                        <svg
                          className="w-full h-1.5 block"
                          aria-hidden="true"
                          preserveAspectRatio="none"
                        >
                          {openBarPct > 0 && (
                            <rect
                              x="0%"
                              y="0"
                              width={`${openBarPct}%`}
                              height="6"
                              fill="#EA580C"
                            />
                          )}
                          {solvedBarPct > 0 && (
                            <rect
                              x={`${openBarPct}%`}
                              y="0"
                              width={`${solvedBarPct}%`}
                              height="6"
                              fill="#059669"
                            />
                          )}
                        </svg>
                      </div>

                      {/* Top Categories Inline List */}
                      {item.topCategories.length === 0 ? (
                        <p className="text-xs text-[#94A3B8]">
                          Belum ada laporan NG pada periode ini.
                        </p>
                      ) : (
                        <div className="space-y-1 pt-0.5">
                          {item.topCategories.map((cat, idx) => (
                            <button
                              key={cat.tag}
                              type="button"
                              onClick={() => {
                                if (onProdDeptFilterChange && prodDeptFilter !== item.dept) {
                                  onProdDeptFilterChange(item.dept);
                                }
                                setSelectedCategory(cat.tag);
                              }}
                              className="w-full text-left py-1 px-2 -mx-2 rounded-md hover:bg-[#EEF3FA] transition-colors cursor-pointer flex items-start justify-between gap-2 text-xs"
                            >
                              <span className="text-[#3B4B68] font-medium break-words leading-snug">
                                <span className="font-mono-tabular font-bold text-[#1D6BFF] mr-1.5">
                                  #{idx + 1}
                                </span>
                                {cat.tag}
                              </span>
                              <span className="font-mono-tabular text-[0.72rem] shrink-0 whitespace-nowrap text-[#0B162C] font-bold">
                                {cat.total}x
                                {cat.open > 0 && (
                                  <span className="text-[#EA580C] ml-1">
                                    ({cat.open} aktif)
                                  </span>
                                )}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* BOTTOM OF LEFT PANEL: TOP ASSY SERING NG */}
              <div className="border-t border-[#D8E2F0] bg-[#F8FAFD] px-5 py-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#0B162C]">
                    Assy Sering NG
                  </h3>
                  <span className="text-[0.7rem] text-[#64748B]">
                    Klik untuk menyaring tabel
                  </span>
                </div>

                {analytics.topAssyList.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">Belum ada data Assy pada periode ini.</p>
                ) : (
                  <div className="divide-y divide-[#E6EDF7] bg-white border border-[#E6EDF7] rounded-lg overflow-hidden">
                    {analytics.topAssyList.map((item) => {
                      const isSelectedAssy =
                        tableQuery.trim().toLowerCase() === item.assyNo.toLowerCase();
                      return (
                        <button
                          key={item.assyNo}
                          type="button"
                          onClick={() => setTableQuery(isSelectedAssy ? '' : item.assyNo)}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSelectedAssy
                              ? 'bg-[#0B162C] text-white'
                              : 'hover:bg-[#F4F8FF] text-[#0B162C]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-mono-tabular text-[0.7rem] font-extrabold ${
                                isSelectedAssy ? 'text-[#7DD3FC]' : 'text-[#1D6BFF]'
                              }`}
                            >
                              {item.prodDept}
                            </span>
                            <span className="font-mono-tabular font-bold truncate">
                              {item.assyNo}
                            </span>
                          </div>
                          <div className="font-mono-tabular text-[0.72rem] shrink-0 whitespace-nowrap flex items-center gap-2">
                            <span className="font-bold">{item.total}x</span>
                            {item.open > 0 ? (
                              <span
                                className={
                                  isSelectedAssy
                                    ? 'text-[#FDBA74] font-bold'
                                    : 'text-[#EA580C] font-bold'
                                }
                              >
                                {item.open} aktif
                              </span>
                            ) : (
                              <span
                                className={
                                  isSelectedAssy
                                    ? 'text-[#6EE7B7] font-semibold'
                                    : 'text-[#059669] font-semibold'
                                }
                              >
                                Solved
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* RIGHT COLUMN (7 COLS): DAILY TREND + FULL-READABLE TOP CATEGORIES */}
            <section
              aria-label="Tren Harian dan Kategori Masalah Terbanyak"
              className="lg:col-span-7 glass-panel rounded-xl overflow-hidden flex flex-col bg-white"
            >
              {/* TOP PART: DAILY TREND CHART */}
              <div className="px-5 py-3.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0B162C]">
                    Tren Harian NG vs Solved
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Volume laporan masuk harian dibanding penyelesaian.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[0.72rem] font-semibold shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-[#0B162C]">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#1D6BFF]" />
                    Masuk
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#0B162C]">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#059669]" />
                    Solved
                  </span>
                </div>
              </div>

              {analytics.totalCount === 0 ? (
                <div className="flex-1 p-10 flex flex-col items-center justify-center text-center space-y-2.5">
                  <h3 className="font-display text-lg font-bold text-[#0B162C]">
                    Belum ada data pada filter ini
                  </h3>
                  <p className="text-xs text-[#64748B] max-w-md leading-relaxed">
                    {dateRangeFilter !== 'all' || prodDeptFilter !== 'all'
                      ? 'Tidak ada laporan NG yang cocok dengan departemen atau rentang waktu yang dipilih.'
                      : 'Laporan NG yang masuk dari Customer akan otomatis terangkum di sini.'}
                  </p>
                  <div className="pt-1 flex items-center gap-2 flex-wrap justify-center">
                    {(dateRangeFilter !== 'all' || prodDeptFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          onDateRangeFilterChange('all');
                          onProdDeptFilterChange?.('all');
                        }}
                        className="px-4 py-2 text-xs font-bold text-white endoc-gradient hover:brightness-105 rounded-lg cursor-pointer transition-all"
                      >
                        Reset Filter
                      </button>
                    )}
                    {onBackToMail && (
                      <button
                        type="button"
                        onClick={onBackToMail}
                        className="px-4 py-2 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer transition-colors"
                      >
                        Ke Kotak Masuk
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div className="h-[195px] w-full px-4 pt-4 pb-2 bg-white">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={analytics.dailyTrend}
                        margin={{ top: 6, right: 10, left: -20, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="gradInputNg" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#1D6BFF" stopOpacity={0.22} />
                            <stop offset="95%" stopColor="#00C6FF" stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id="gradSolvedNg" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                            <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E6EDF7" vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={{ stroke: '#D8E2F0' }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0B162C',
                            border: '1px solid #1E335A',
                            borderRadius: '8px',
                            color: '#FFFFFF',
                            fontSize: '12px',
                          }}
                          itemStyle={{ fontWeight: 700 }}
                          labelStyle={{ color: '#94A3B8', marginBottom: '4px', fontWeight: 500 }}
                        />
                        <Area
                          type="monotone"
                          dataKey="masuk"
                          name="Masuk"
                          stroke="#1D6BFF"
                          strokeWidth={2.25}
                          fill="url(#gradInputNg)"
                          activeDot={{ r: 4 }}
                        />
                        <Area
                          type="monotone"
                          dataKey="solved"
                          name="Solved"
                          stroke="#059669"
                          strokeWidth={2.25}
                          fill="url(#gradSolvedNg)"
                          activeDot={{ r: 4 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  {/* BOTTOM PART: TOP CATEGORIES (FULL NAMES, CLEAN HAIRLINE ROWS) */}
                  <div className="border-t border-[#D8E2F0] flex-1 flex flex-col">
                    <div className="px-5 py-3 bg-[#F8FAFD] border-b border-[#E6EDF7] flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#0B162C]">
                          Kategori Masalah Terbanyak
                        </h3>
                        <p className="text-[0.72rem] text-[#64748B]">
                          Klik baris kategori untuk menyaring daftar laporan di bawah.
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[0.7rem] font-semibold shrink-0">
                        <span className="inline-flex items-center gap-1.5 text-[#0B162C]">
                          <span className="w-2.5 h-2.5 rounded-xs bg-[#EA580C]" />
                          Belum Solved
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[#0B162C]">
                          <span className="w-2.5 h-2.5 rounded-xs bg-[#1D6BFF]" />
                          Solved
                        </span>
                        {effectiveCategory !== 'ALL' && (
                          <button
                            type="button"
                            onClick={() => setSelectedCategory('ALL')}
                            className="text-xs font-semibold text-[#1D6BFF] hover:underline cursor-pointer"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="divide-y divide-[#EEF3FA] flex-1">
                      {visibleCategories.map((cat, idx) => {
                        const isActive = effectiveCategory === cat.tag;
                        const maxTotal = Math.max(1, analytics.maxCategoryTotal);
                        const openPct = (cat.open / maxTotal) * 100;
                        const solvedPct = (cat.solved / maxTotal) * 100;

                        return (
                          <button
                            key={cat.tag}
                            type="button"
                            onClick={() => setSelectedCategory(isActive ? 'ALL' : cat.tag)}
                            title={`${cat.tag} — Belum Solved: ${cat.open}, Solved: ${cat.solved}, Total: ${cat.total}`}
                            className={`w-full text-left px-5 py-3 transition-colors cursor-pointer space-y-1.5 ${
                              isActive ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFD]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <span
                                className={`text-xs font-bold leading-snug break-words ${
                                  isActive ? 'text-[#1D6BFF]' : 'text-[#0B162C]'
                                }`}
                              >
                                <span className="font-mono-tabular text-[#64748B] mr-2">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                {cat.tag}
                              </span>
                              <span className="font-mono-tabular text-[0.72rem] shrink-0 whitespace-nowrap">
                                {cat.open > 0 && (
                                  <span className="text-[#EA580C] font-bold mr-2">
                                    {cat.open} aktif
                                  </span>
                                )}
                                {cat.solved > 0 && (
                                  <span className="text-[#1D6BFF] font-bold mr-2">
                                    {cat.solved} solved
                                  </span>
                                )}
                                <span className="font-extrabold text-[#0B162C]">
                                  {cat.total} total
                                </span>
                              </span>
                            </div>

                            <div className="w-full h-1.5 rounded-full bg-[#E6EDF7] overflow-hidden">
                              <svg
                                className="w-full h-1.5 block"
                                aria-hidden="true"
                                preserveAspectRatio="none"
                              >
                                {openPct > 0 && (
                                  <rect
                                    x="0%"
                                    y="0"
                                    width={`${openPct}%`}
                                    height="6"
                                    fill="#EA580C"
                                  />
                                )}
                                {solvedPct > 0 && (
                                  <rect
                                    x={`${openPct}%`}
                                    y="0"
                                    width={`${solvedPct}%`}
                                    height="6"
                                    fill="#1D6BFF"
                                  />
                                )}
                              </svg>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {analytics.categories.length > 6 && (
                      <div className="px-5 py-2.5 bg-[#F8FAFD] border-t border-[#E6EDF7] flex justify-end">
                        <button
                          type="button"
                          onClick={() => setShowAllCategories((prev) => !prev)}
                          className="text-xs font-semibold text-[#1D6BFF] hover:underline cursor-pointer"
                        >
                          {showAllCategories
                            ? 'Tampilkan Top 6'
                            : `Lihat Semua (${analytics.categories.length} Kategori)`}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>

          {/* TIER 3: ACTIONABLE PROBLEM NG INVENTORY TABLE */}
          {analytics.totalCount > 0 && (
            <section
              aria-label="Daftar Laporan NG"
              className="glass-panel rounded-xl overflow-hidden bg-white"
            >
              {/* Integrated Title + Search Header */}
              <div className="px-5 py-3.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-4 flex-wrap">
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold text-[#0B162C]">
                    Daftar Laporan NG
                  </h2>
                  <p className="text-xs text-[#64748B] font-mono-tabular">
                    Menampilkan {filteredRows.length} dari {rangeTickets.length} laporan
                    {analytics.openSectionSlots + analytics.closedSectionSlots > 0 && (
                      <>
                        {' · '}
                        {analytics.openSectionSlots} slot section masih open
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 flex-1 sm:flex-initial sm:min-w-[340px] max-w-md">
                  <div className="relative flex-1">
                    <Search
                      className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={tableQuery}
                      onChange={(e) => setTableQuery(e.target.value)}
                      placeholder="Cari Assy, CCT, WP, kategori, PIC, solusi..."
                      aria-label="Pencarian tabel laporan NG"
                      className="w-full h-9 pl-9 pr-8 text-xs text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg placeholder:text-[#64748B] focus:outline-none focus:border-[#1D6BFF] focus:ring-2 focus:ring-[#1D6BFF]/15 transition-all"
                    />
                    {tableQuery && (
                      <button
                        type="button"
                        onClick={() => setTableQuery('')}
                        aria-label="Hapus pencarian"
                        className="p-1 text-[#64748B] hover:text-[#0B162C] absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Filter Toolbar */}
              <div className="px-4 py-2.5 bg-white border-b border-[#E6EDF7] flex items-center justify-between gap-3 flex-wrap">
                <StatusFilterBar
                  ariaLabel="Filter Status Laporan NG"
                  compact
                  value={statusTab}
                  onChange={setStatusTab}
                  options={statusTabs.map((tab) => ({
                    value: tab.value,
                    label: tab.label,
                    count: tab.count,
                    tone: (tab.value === 'all'
                      ? 'all'
                      : tab.value === 'unsolved' || tab.value === 'overdue'
                        ? 'open'
                        : tab.value === 'pending'
                          ? 'pending'
                          : tab.value === 'need_info'
                            ? 'info'
                            : 'close') as StatusFilterTone,
                  }))}
                />

                <div className="flex items-center gap-2 justify-end flex-wrap">
                  <select
                    aria-label="Filter prioritas"
                    value={selectedPriority}
                    onChange={(e) => setSelectedPriority(e.target.value as 'all' | TicketPriority)}
                    className="h-8 px-2.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
                  >
                    <option value="all">Semua Prioritas</option>
                    <option value="critical">Kritis ({analytics.criticalCount})</option>
                    <option value="high">Tinggi ({analytics.highCount})</option>
                    <option value="normal">Normal ({analytics.normalCount})</option>
                  </select>

                  <button
                    type="button"
                    onClick={handleExportDashboardCsv}
                    className="h-8 px-3 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-[#059669]" />
                    <span>Export CSV ({filteredRows.length})</span>
                  </button>

                  {hasTableFilters && (
                    <button
                      type="button"
                      onClick={resetTableFilters}
                      className="h-8 px-3 text-xs font-semibold text-white bg-[#1D6BFF] rounded-lg hover:bg-[#1557D0] cursor-pointer whitespace-nowrap transition-colors"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>
              </div>

              {/* Active Filter Context Strip */}
              {(prodDeptFilter !== 'all' ||
                effectiveCategory !== 'ALL' ||
                selectedPriority !== 'all') && (
                <div className="px-5 py-2 bg-[#EFF6FF] border-b border-[#D8E2F0] flex items-center gap-3 text-xs text-[#0B162C] flex-wrap">
                  <span className="font-semibold text-[#3B4B68]">Filter aktif:</span>
                  {prodDeptFilter !== 'all' && onProdDeptFilterChange && (
                    <button
                      type="button"
                      onClick={() => onProdDeptFilterChange('all')}
                      className="inline-flex items-center gap-1 font-bold text-[#1D6BFF] hover:underline cursor-pointer"
                    >
                      <span>Dept {prodDeptFilter}</span>
                      <X className="w-3 h-3" />
                    </button>
                  )}
                  {effectiveCategory !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('ALL')}
                      className="inline-flex items-center gap-1 font-bold text-[#0B162C] hover:text-[#1D6BFF] cursor-pointer"
                    >
                      <Layers className="w-3 h-3 text-[#1D6BFF]" />
                      <span>{effectiveCategory}</span>
                      <X className="w-3 h-3" />
                    </button>
                  )}
                  {selectedPriority !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedPriority('all')}
                      className="inline-flex items-center gap-1 font-bold text-[#0B162C] hover:text-[#1D6BFF] cursor-pointer"
                    >
                      <AlertTriangle className="w-3 h-3 text-[#EA580C]" />
                      <span>Prioritas {PRIORITY_META[selectedPriority].shortLabel}</span>
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {/* High-Density Data Table */}
              {filteredRows.length === 0 ? (
                <div className="p-10 text-center space-y-1.5 bg-white">
                  <p className="font-display text-lg font-bold text-[#0B162C]">
                    Tidak ada laporan yang cocok
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Coba ubah kata kunci pencarian atau reset filter di atas.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto bg-white">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#0B162C] text-white text-[0.68rem] font-semibold tracking-wider">
                        <th className="py-3 px-4 whitespace-nowrap">ASSY · CCT · WP</th>
                        <th className="py-3 px-3 whitespace-nowrap">KATEGORI</th>
                        <th className="py-3 px-3 min-w-[240px]">KELUHAN &amp; SOLUSI</th>
                        <th className="py-3 px-3 whitespace-nowrap">PIC &amp; SECTION</th>
                        <th className="py-3 px-3 whitespace-nowrap">STATUS</th>
                        <th className="py-3 px-3 whitespace-nowrap text-right">WAKTU</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">AKSI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6EDF7] text-xs">
                      {filteredRows.map((ticket) => {
                        const pMeta = PRIORITY_META[ticket.priority];
                        const primaryTag = ticket.tags[0] || FALLBACK_TAG;
                        const isSolved = ticket.status === 'solved';
                        const sla = evaluateTicketSla(ticket, effectiveSlaConfig, nowMs);
                        const affectedCount = ticket.affectedSections?.length || 0;
                        const closedSecCount = (ticket.affectedSections || []).filter(
                          (secId) => getTicketSectionState(ticket, secId).status === 'close'
                        ).length;

                        return (
                          <tr
                            key={ticket.id}
                            onClick={() => {
                              if (onOpenTicket) onOpenTicket(ticket.id);
                              else if (onOpenEnderModal) onOpenEnderModal(ticket);
                            }}
                            className={`${
                              onOpenTicket || onOpenEnderModal ? 'cursor-pointer hover:bg-[#F4F8FF]' : ''
                            } transition-colors align-top bg-white`}
                          >
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-1.5 font-mono-tabular">
                                <span className="font-extrabold text-[#1D6BFF]">
                                  {ticket.prodDept}
                                </span>
                                <span className="text-[#CBD5E1]" aria-hidden="true">
                                  ·
                                </span>
                                <span className="font-bold text-[#0B162C]">{ticket.assyNo}</span>
                              </div>
                              <div className="font-mono-tabular text-[0.7rem] text-[#64748B] mt-0.5">
                                {ticket.cctNo}
                                {ticket.wpNo ? ` · WP ${ticket.wpNo}` : ''}
                                {ticket.priority !== 'normal' && (
                                  <span className={`ml-1.5 font-bold ${pMeta.textClass}`}>
                                    · {pMeta.shortLabel}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5 px-3 min-w-[180px] max-w-[260px]">
                              <div className="font-semibold text-[#0B162C] break-words leading-snug">
                                {primaryTag}
                              </div>
                              {ticket.tags.length > 1 && (
                                <div className="text-[0.68rem] text-[#64748B] font-mono-tabular mt-0.5">
                                  +{ticket.tags.length - 1} kategori lain
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-3 max-w-[380px] space-y-1">
                              <p className="text-[#0B162C] line-clamp-1 font-semibold">
                                {ticket.rawText}
                              </p>
                              {ticket.engSolution ? (
                                <p className="text-[#059669] line-clamp-1 inline-flex items-center gap-1 max-w-full font-medium">
                                  <CheckCircle2 className="w-3 h-3 text-[#059669] shrink-0" />
                                  <span className="truncate">{ticket.engSolution}</span>
                                </p>
                              ) : ticket.revisionNote ? (
                                <p className="text-[#D97706] line-clamp-1 text-[0.72rem] font-medium">
                                  Info diminta: {ticket.revisionNote}
                                </p>
                              ) : (
                                <p className="text-[#64748B] text-[0.72rem]">
                                  Menunggu solusi Engineering
                                </p>
                              )}
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap text-[#64748B]">
                              <div className="font-semibold text-[#0B162C]">{ticket.prodPic}</div>
                              <div className="text-[0.68rem] mt-0.5 space-x-1.5">
                                {ticket.engPic && <span>Eng: {ticket.engPic}</span>}
                                {affectedCount > 0 && (
                                  <span
                                    className={`font-mono-tabular font-semibold ${
                                      closedSecCount === affectedCount
                                        ? 'text-[#059669]'
                                        : 'text-[#1D6BFF]'
                                    }`}
                                  >
                                    {ticket.engPic ? '· ' : ''}
                                    {closedSecCount}/{affectedCount} Sec
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <div className="flex flex-col items-start gap-1">
                                <TicketStatusMarker status={ticket.status as TicketStatus} />
                                <MessageDeliveryBadge
                                  ticket={ticket}
                                  role="engineering"
                                  variant="compact"
                                />
                              </div>
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap text-right font-mono-tabular">
                              <div className="text-[#0B162C] font-semibold">
                                {formatPhaseDateTime(ticket.reportedAtMs)}
                              </div>
                              <div className="text-[0.68rem] text-[#64748B] mt-0.5 inline-flex items-center justify-end gap-1">
                                {isSolved ? (
                                  <span
                                    title={`Target SLA Solve: ${sla.targetResolveMinutes} menit`}
                                    className={`font-semibold ${
                                      sla.state === 'overdue' ? 'text-[#D97706]' : 'text-[#059669]'
                                    }`}
                                  >
                                    Solve {formatPhaseDelta(ticket.reportedAtMs, ticket.validatedAtMs) || ''} · {sla.shortLabel}
                                  </span>
                                ) : (
                                  <span
                                    title={`Target SLA Solve: ${sla.targetResolveMinutes} menit`}
                                    className={`inline-flex items-center gap-1 ${
                                      sla.state === 'overdue'
                                        ? 'text-[#DC2626] font-bold'
                                        : sla.state === 'warning'
                                          ? 'text-[#D97706] font-semibold'
                                          : 'text-[#64748B]'
                                    }`}
                                  >
                                    {sla.state === 'overdue' ? (
                                      <AlertTriangle className="w-3 h-3 shrink-0" />
                                    ) : (
                                      <Clock className="w-2.5 h-2.5 shrink-0" />
                                    )}
                                    <span>{sla.shortLabel}</span>
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {onOpenEnderModal && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenEnderModal(ticket);
                                    }}
                                    title="Pratinjau & Unduh Dokumen ENDER (PDF)"
                                    className="px-2.5 py-1 text-xs font-bold text-[#0B162C] bg-[#F8FAFD] border border-[#D8E2F0] rounded-md hover:bg-[#0B162C] hover:text-white cursor-pointer inline-flex items-center gap-1 transition-colors"
                                  >
                                    <FileText className="w-3 h-3" />
                                    <span>ENDER</span>
                                  </button>
                                )}
                                {onOpenTicket && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenTicket(ticket.id);
                                    }}
                                    className="px-2.5 py-1 text-xs font-semibold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] rounded-md hover:bg-[#1D6BFF] hover:text-white cursor-pointer inline-flex items-center gap-1 transition-colors"
                                  >
                                    <span>Buka</span>
                                    <ArrowUpRight className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
