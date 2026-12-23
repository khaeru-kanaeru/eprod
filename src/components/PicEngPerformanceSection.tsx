import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Paperclip,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DateRangeFilter,
  ENG_SECTION_IDS,
  EngSectionId,
  PicEngUser,
  SectionTaskState,
  SectionTaskStatus,
  Ticket,
} from '../types/ngflow';
import {
  ENG_SECTION_META,
  formatCanonicalMpName,
  formatPhaseDateTime,
  formatPhaseDelta,
  getTicketSectionState,
  matchesDateRange,
  normalizeMpNameKey,
  summarizeComplaintTitle,
} from '../utils/ngflow';
import { GeneralSearchBar } from './GeneralSearchBar';
import { StatusFilterBar } from './StatusFilterBar';

type MpSortBy = 'closed_desc' | 'total_desc' | 'rate_desc' | 'speed_asc' | 'name_asc';

interface MpTaskItem {
  ticket: Ticket;
  sectionId: EngSectionId;
  state: SectionTaskState;
  activityMs: number;
  durationMs: number | null;
  rawPicName: string;
}

interface MpPerformanceRecord {
  key: string;
  displayName: string;
  rawVariants: string[];
  sections: { sectionId: EngSectionId; count: number }[];
  total: number;
  closed: number;
  pending: number;
  open: number;
  closeRate: number;
  evidenceCount: number;
  evidenceRate: number;
  avgCloseMs: number | null;
  avgCloseLabel: string;
  lastActivityAtMs: number;
  tasks: MpTaskItem[];
}

interface PicEngPerformanceSectionProps {
  tickets: Ticket[];
  picUsers?: PicEngUser[];
  nowMs: number;
  dateRangeFilter: DateRangeFilter;
  onDateRangeFilterChange: (range: DateRangeFilter) => void;
  onOpenTicket?: (ticketId: string) => void;
}

function formatDurationMs(ms: number | null): string {
  if (ms === null || ms < 0) return '-';
  const label = formatPhaseDelta(0, Math.round(ms));
  return label ? label.replace(/^\+/, '') : '<1m';
}

export function PicEngPerformanceSection({
  tickets,
  picUsers = [],
  nowMs,
  dateRangeFilter,
  onDateRangeFilterChange,
  onOpenTicket,
}: PicEngPerformanceSectionProps) {
  const [selectedSection, setSelectedSection] = useState<'ALL' | EngSectionId>('ALL');
  const [sortBy, setSortBy] = useState<MpSortBy>('closed_desc');
  const [mpQuery, setMpQuery] = useState('');
  const [selectedMpKey, setSelectedMpKey] = useState<string | null>(null);
  const [modalStatusFilter, setModalStatusFilter] = useState<'all' | SectionTaskStatus>('all');

  const analytics = useMemo(() => {
    const mpAccumulator = new Map<
      string,
      {
        key: string;
        canonicalNameCounts: Map<string, number>;
        rawVariants: Set<string>;
        sectionCounts: Map<EngSectionId, number>;
        total: number;
        closed: number;
        pending: number;
        open: number;
        evidenceCount: number;
        closeDurationSumMs: number;
        closeDurationCount: number;
        lastActivityAtMs: number;
        tasks: MpTaskItem[];
      }
    >();

    const sectionStatsMap = new Map<
      EngSectionId,
      {
        sectionId: EngSectionId;
        total: number;
        closed: number;
        pending: number;
        open: number;
        claimed: number;
        unassigned: number;
      }
    >();

    for (const secId of ENG_SECTION_IDS) {
      sectionStatsMap.set(secId, {
        sectionId: secId,
        total: 0,
        closed: 0,
        pending: 0,
        open: 0,
        claimed: 0,
        unassigned: 0,
      });
    }

    let totalClaimedSlots = 0;
    let totalClosedSlots = 0;
    let totalPendingSlots = 0;
    let totalOpenSlots = 0;
    let totalUnassignedSlots = 0;
    let totalEvidenceSlots = 0;
    let globalCloseDurationSumMs = 0;
    let globalCloseDurationCount = 0;

    const picUserById = new Map<string, PicEngUser>();
    const picUserByKey = new Map<string, PicEngUser>();
    for (const u of picUsers) {
      picUserById.set(u.id, u);
      const uKey = u.nameKey || normalizeMpNameKey(u.name);
      if (uKey) picUserByKey.set(uKey, u);
    }

    for (const ticket of tickets) {
      const affected = ticket.affectedSections || [];
      if (affected.length === 0) continue;

      for (const secId of affected) {
        const state = getTicketSectionState(ticket, secId);
        const activityMs =
          state.closedAtMs ||
          state.updatedAtMs ||
          ticket.affectedSectionsUpdatedAtMs ||
          ticket.reportedAtMs;

        if (!matchesDateRange(activityMs, dateRangeFilter, nowMs)) continue;

        const linkedUser =
          (state.picUserId ? picUserById.get(state.picUserId) : undefined) ||
          picUserByKey.get(normalizeMpNameKey(state.picName));
        const mpKey = linkedUser
          ? linkedUser.nameKey || normalizeMpNameKey(linkedUser.name)
          : normalizeMpNameKey(state.picName);

        const secEntry = sectionStatsMap.get(secId);
        if (secEntry) {
          secEntry.total += 1;
          if (state.status === 'close') secEntry.closed += 1;
          else if (state.status === 'pending') secEntry.pending += 1;
          else secEntry.open += 1;
          if (mpKey) secEntry.claimed += 1;
          else secEntry.unassigned += 1;
        }

        if (selectedSection !== 'ALL' && secId !== selectedSection) continue;

        if (!mpKey) {
          totalUnassignedSlots += 1;
          continue;
        }

        totalClaimedSlots += 1;
        const canonicalName = linkedUser
          ? linkedUser.name
          : formatCanonicalMpName(state.picName);
        const trimmedRaw = state.picName.trim();

        let entry = mpAccumulator.get(mpKey);
        if (!entry) {
          entry = {
            key: mpKey,
            canonicalNameCounts: new Map<string, number>(),
            rawVariants: new Set<string>(),
            sectionCounts: new Map<EngSectionId, number>(),
            total: 0,
            closed: 0,
            pending: 0,
            open: 0,
            evidenceCount: 0,
            closeDurationSumMs: 0,
            closeDurationCount: 0,
            lastActivityAtMs: 0,
            tasks: [],
          };
          mpAccumulator.set(mpKey, entry);
        }

        entry.canonicalNameCounts.set(
          canonicalName,
          (entry.canonicalNameCounts.get(canonicalName) || 0) + 1
        );
        if (trimmedRaw) {
          entry.rawVariants.add(trimmedRaw);
        }
        entry.sectionCounts.set(secId, (entry.sectionCounts.get(secId) || 0) + 1);

        entry.total += 1;
        if (state.status === 'close') {
          entry.closed += 1;
          totalClosedSlots += 1;
        } else if (state.status === 'pending') {
          entry.pending += 1;
          totalPendingSlots += 1;
        } else {
          entry.open += 1;
          totalOpenSlots += 1;
        }

        if (state.hasEvidence) {
          entry.evidenceCount += 1;
          totalEvidenceSlots += 1;
        }

        let durationMs: number | null = null;
        if (state.status === 'close' && state.closedAtMs) {
          const startMs = ticket.affectedSectionsUpdatedAtMs || ticket.reportedAtMs;
          if (state.closedAtMs >= startMs) {
            durationMs = state.closedAtMs - startMs;
            entry.closeDurationSumMs += durationMs;
            entry.closeDurationCount += 1;
            globalCloseDurationSumMs += durationMs;
            globalCloseDurationCount += 1;
          }
        }

        if (activityMs > entry.lastActivityAtMs) {
          entry.lastActivityAtMs = activityMs;
        }

        entry.tasks.push({
          ticket,
          sectionId: secId,
          state,
          activityMs,
          durationMs,
          rawPicName: trimmedRaw,
        });
      }
    }

    let mergedVariantCount = 0;
    let mergedUsersCount = 0;

    const mpList: MpPerformanceRecord[] = Array.from(mpAccumulator.values()).map((entry) => {
      // Pick the most frequent canonical display name (tie-break by length to keep initial dots like "M. Rizki")
      const bestDisplayName =
        Array.from(entry.canonicalNameCounts.entries()).sort(
          (a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0], 'id')
        )[0]?.[0] || entry.key;

      const rawVariants = Array.from(entry.rawVariants).sort((a, b) => a.localeCompare(b, 'id'));
      if (rawVariants.length > 1) {
        mergedUsersCount += 1;
        mergedVariantCount += rawVariants.length - 1;
      }

      const sections = Array.from(entry.sectionCounts.entries())
        .map(([sectionId, count]) => ({ sectionId, count }))
        .sort((a, b) => b.count - a.count || a.sectionId.localeCompare(b.sectionId));

      const avgCloseMs =
        entry.closeDurationCount > 0
          ? Math.round(entry.closeDurationSumMs / entry.closeDurationCount)
          : null;

      const closeRate = entry.total > 0 ? Math.round((entry.closed / entry.total) * 100) : 0;
      const evidenceRate =
        entry.total > 0 ? Math.round((entry.evidenceCount / entry.total) * 100) : 0;

      const sortedTasks = [...entry.tasks].sort((a, b) => b.activityMs - a.activityMs);

      return {
        key: entry.key,
        displayName: bestDisplayName,
        rawVariants,
        sections,
        total: entry.total,
        closed: entry.closed,
        pending: entry.pending,
        open: entry.open,
        closeRate,
        evidenceCount: entry.evidenceCount,
        evidenceRate,
        avgCloseMs,
        avgCloseLabel: formatDurationMs(avgCloseMs),
        lastActivityAtMs: entry.lastActivityAtMs,
        tasks: sortedTasks,
      };
    });

    const sectionSummary = Array.from(sectionStatsMap.values()).filter((s) => s.total > 0);
    sectionSummary.sort((a, b) => b.total - a.total || a.sectionId.localeCompare(b.sectionId));

    const globalCloseRate =
      totalClaimedSlots > 0 ? Math.round((totalClosedSlots / totalClaimedSlots) * 100) : 0;
    const globalEvidenceRate =
      totalClaimedSlots > 0 ? Math.round((totalEvidenceSlots / totalClaimedSlots) * 100) : 0;
    const globalAvgCloseMs =
      globalCloseDurationCount > 0
        ? Math.round(globalCloseDurationSumMs / globalCloseDurationCount)
        : null;

    return {
      mpList,
      sectionSummary,
      totalMpCount: mpList.length,
      totalClaimedSlots,
      totalClosedSlots,
      totalPendingSlots,
      totalOpenSlots,
      totalUnassignedSlots,
      totalEvidenceSlots,
      globalCloseRate,
      globalEvidenceRate,
      globalAvgCloseLabel: formatDurationMs(globalAvgCloseMs),
      mergedUsersCount,
      mergedVariantCount,
    };
  }, [tickets, picUsers, dateRangeFilter, nowMs, selectedSection]);

  const filteredAndSortedMps = useMemo(() => {
    const qKey = normalizeMpNameKey(mpQuery);
    const qRaw = mpQuery.trim().toLowerCase();

    const list = analytics.mpList.filter((mp) => {
      if (!qRaw && !qKey) return true;
      if (qKey && mp.key.includes(qKey)) return true;
      if (mp.displayName.toLowerCase().includes(qRaw)) return true;
      if (mp.rawVariants.some((v) => v.toLowerCase().includes(qRaw))) return true;
      if (
        mp.sections.some((s) =>
          ENG_SECTION_META[s.sectionId].label.toLowerCase().includes(qRaw)
        )
      ) {
        return true;
      }
      return false;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'closed_desc') {
        return b.closed - a.closed || b.closeRate - a.closeRate || b.total - a.total || a.displayName.localeCompare(b.displayName, 'id');
      }
      if (sortBy === 'total_desc') {
        return b.total - a.total || b.closed - a.closed || a.displayName.localeCompare(b.displayName, 'id');
      }
      if (sortBy === 'rate_desc') {
        return b.closeRate - a.closeRate || b.closed - a.closed || a.displayName.localeCompare(b.displayName, 'id');
      }
      if (sortBy === 'speed_asc') {
        const aVal = a.avgCloseMs === null ? Number.MAX_SAFE_INTEGER : a.avgCloseMs;
        const bVal = b.avgCloseMs === null ? Number.MAX_SAFE_INTEGER : b.avgCloseMs;
        return aVal - bVal || b.closed - a.closed || a.displayName.localeCompare(b.displayName, 'id');
      }
      return a.displayName.localeCompare(b.displayName, 'id');
    });
  }, [analytics.mpList, mpQuery, sortBy]);

  const chartData = useMemo(() => {
    return filteredAndSortedMps.slice(0, 8).map((mp) => ({
      key: mp.key,
      name: mp.displayName.length > 16 ? `${mp.displayName.slice(0, 15)}…` : mp.displayName,
      fullName: mp.displayName,
      Close: mp.closed,
      Pending: mp.pending,
      Open: mp.open,
      total: mp.total,
    }));
  }, [filteredAndSortedMps]);

  const selectedMp = useMemo(() => {
    if (!selectedMpKey) return null;
    return analytics.mpList.find((m) => m.key === selectedMpKey) || null;
  }, [analytics.mpList, selectedMpKey]);

  const modalTasks = useMemo(() => {
    if (!selectedMp) return [];
    if (modalStatusFilter === 'all') return selectedMp.tasks;
    return selectedMp.tasks.filter((item) => item.state.status === modalStatusFilter);
  }, [selectedMp, modalStatusFilter]);

  useEffect(() => {
    if (!selectedMp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setSelectedMpKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [selectedMp]);

  const hasFilters = selectedSection !== 'ALL' || mpQuery.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* 4-COLUMN KPI STRIP */}
      <section
        aria-label="Ringkasan Performa PIC ENG"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 glass-panel rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#E6EDF7] overflow-hidden"
      >
        <div className="p-5 space-y-2">
          <div className="font-mono-tabular text-[0.68rem] font-semibold tracking-wider text-[#64748B]">
            01 · MP PIC ENG AKTIF
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-4xl sm:text-[2.6rem] font-bold text-[#0B162C] leading-none tabular-nums">
              {analytics.totalMpCount}
            </span>
            <span className="text-xs font-medium text-[#64748B]">orang unik</span>
          </div>
          <div className="text-xs text-[#64748B] font-mono-tabular pt-1">
            {analytics.mergedVariantCount > 0 ? (
              <span className="text-[#1D6BFF] font-semibold">
                {analytics.mergedVariantCount} variasi nama disatukan
              </span>
            ) : (
              <span>{analytics.totalClaimedSlots} tugas section tercatat</span>
            )}
          </div>
        </div>

        <div className="p-5 space-y-2">
          <div className="font-mono-tabular text-[0.68rem] font-semibold tracking-wider text-[#64748B]">
            02 · SECTION CLOSE
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-4xl sm:text-[2.6rem] font-bold text-[#059669] leading-none tabular-nums">
              {analytics.totalClosedSlots}
            </span>
            <span className="font-mono-tabular text-base font-bold text-[#059669]">
              {analytics.globalCloseRate}%
            </span>
          </div>
          <div className="text-xs text-[#64748B] font-mono-tabular pt-1">
            Dari {analytics.totalClaimedSlots} tugas yang diambil MP
          </div>
        </div>

        <div className="p-5 space-y-2">
          <div className="font-mono-tabular text-[0.68rem] font-semibold tracking-wider text-[#64748B]">
            03 · OPEN &amp; PENDING MP
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-4xl sm:text-[2.6rem] font-bold text-[#EA580C] leading-none tabular-nums">
              {analytics.totalOpenSlots + analytics.totalPendingSlots}
            </span>
            <span className="text-xs font-medium text-[#64748B]">aktif</span>
          </div>
          <div className="text-xs text-[#64748B] font-mono-tabular pt-1">
            <span className="text-[#EA580C] font-semibold">{analytics.totalOpenSlots} Open</span>
            {' · '}
            <span className="text-[#D97706] font-semibold">{analytics.totalPendingSlots} Pending</span>
            {analytics.totalUnassignedSlots > 0 && (
              <>
                {' · '}
                <span>{analytics.totalUnassignedSlots} belum diambil</span>
              </>
            )}
          </div>
        </div>

        <div className="p-5 space-y-2">
          <div className="font-mono-tabular text-[0.68rem] font-semibold tracking-wider text-[#64748B]">
            04 · RATA-RATA CLOSE PIC
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-4xl sm:text-[2.6rem] font-bold text-[#1D6BFF] leading-none tabular-nums">
              {analytics.globalAvgCloseLabel}
            </span>
            <span className="text-xs font-medium text-[#64748B]">/ section</span>
          </div>
          <div className="text-xs text-[#64748B] font-mono-tabular pt-1">
            Evidence foto:{' '}
            <span className="text-[#0B162C] font-bold">
              {analytics.totalEvidenceSlots} ({analytics.globalEvidenceRate}%)
            </span>
          </div>
        </div>
      </section>

      {analytics.totalMpCount === 0 ? (
        <section className="glass-panel rounded-xl p-12 text-center space-y-3 bg-white">
          <div className="max-w-md mx-auto space-y-2">
            <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D6BFF] flex items-center justify-center mx-auto">
              <Users className="w-5 h-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#0B162C]">
              Belum ada aktivitas PIC ENG pada filter ini
            </h2>
            <p className="text-xs text-[#64748B] leading-relaxed">
              {analytics.totalUnassignedSlots > 0
                ? `Terdapat ${analytics.totalUnassignedSlots} tugas section yang sudah diteruskan Admin ENG, namun belum ada MP PIC ENG yang mengisi nama dan memperbarui statusnya.`
                : dateRangeFilter !== 'all' || selectedSection !== 'ALL'
                  ? 'Tidak ditemukan catatan pengerjaan PIC ENG pada periode atau section yang dipilih.'
                  : 'Performa per nama MP akan otomatis muncul setelah PIC ENG mulai memperbarui atau menutup tugas section.'}
            </p>
            {(dateRangeFilter !== 'all' || selectedSection !== 'ALL') && (
              <div className="pt-2 flex items-center justify-center gap-2">
                {selectedSection !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedSection('ALL')}
                    className="px-4 py-2 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer transition-colors"
                  >
                    Semua Section
                  </button>
                )}
                {dateRangeFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => onDateRangeFilterChange('all')}
                    className="px-4 py-2 text-xs font-bold text-white endoc-gradient hover:brightness-105 rounded-lg cursor-pointer transition-all"
                  >
                    Tampilkan Semua Periode
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* CHART + SECTION DISTRIBUTION */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* LEFT: TOP MP BAR CHART */}
            <section className="lg:col-span-7 glass-panel rounded-xl flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0B162C]">
                    Perbandingan Output per Nama MP
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Menampilkan hingga 8 MP teratas sesuai urutan &amp; filter aktif.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[0.7rem] font-semibold shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-[#0B162C]">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#059669]" />
                    Close
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#0B162C]">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706]" />
                    Pending
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#0B162C]">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#EA580C]" />
                    Open
                  </span>
                </div>
              </div>

              <div className="h-[260px] w-full p-4 bg-white">
                {chartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                    Tidak ada MP yang cocok dengan pencarian.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                      barSize={16}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E6EDF7" horizontal={false} />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={116}
                        tick={{ fontSize: 11, fill: '#0B162C', fontWeight: 600 }}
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
                        labelFormatter={(_label, payload) => {
                          const row = payload?.[0]?.payload as { fullName?: string } | undefined;
                          return row?.fullName || '';
                        }}
                      />
                      <Bar dataKey="Close" stackId="mp" fill="#059669" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="Pending" stackId="mp" fill="#D97706" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="Open" stackId="mp" fill="#EA580C" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>

            {/* RIGHT: WORKLOAD BY SECTION (CLICKABLE FILTER) */}
            <section className="lg:col-span-5 glass-panel rounded-xl flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0B162C]">
                    Distribusi per Section
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Klik section untuk menyaring performa MP.
                  </p>
                </div>
                {selectedSection !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedSection('ALL')}
                    className="text-xs font-semibold text-[#1D6BFF] hover:underline cursor-pointer shrink-0"
                  >
                    Semua
                  </button>
                )}
              </div>

              <div className="p-4 bg-white flex-1 divide-y divide-[#E6EDF7] overflow-y-auto max-h-[260px]">
                {analytics.sectionSummary.map((sec) => {
                  const isActive = selectedSection === sec.sectionId;
                  const rate = sec.total > 0 ? Math.round((sec.closed / sec.total) * 100) : 0;
                  return (
                    <button
                      key={sec.sectionId}
                      type="button"
                      onClick={() =>
                        setSelectedSection(isActive ? 'ALL' : sec.sectionId)
                      }
                      className={`w-full text-left py-2.5 px-2.5 -mx-2.5 rounded-lg transition-colors cursor-pointer space-y-1.5 ${
                        isActive ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFD]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-bold truncate ${
                            isActive ? 'text-[#1D6BFF]' : 'text-[#0B162C]'
                          }`}
                        >
                          {ENG_SECTION_META[sec.sectionId].label}
                        </span>
                        <span className="font-mono-tabular text-[0.72rem] text-[#64748B] shrink-0">
                          <span className="font-bold text-[#059669]">{sec.closed}</span>/{sec.total}{' '}
                          <span className="text-[#0B162C] font-semibold">({rate}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#E6EDF7] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#059669] transition-all"
                          style={{ width: `${rate}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* FULL-WIDTH GOOGLE-STYLE GENERAL SEARCH BAR ABOVE MP TABLE */}
          <GeneralSearchBar
            value={mpQuery}
            onChange={setMpQuery}
            placeholder="Cari umum nama MP (PIC ENG) atau nama section..."
            ariaLabel="Pencarian umum Performa PIC ENG"
            accent="blue"
            resultHint={mpQuery.trim() ? `${filteredAndSortedMps.length} MP` : undefined}
          />

          {/* PER-MP PERFORMANCE TABLE */}
          <section className="glass-panel rounded-xl overflow-hidden">
            {/* Toolbar */}
            <div className="px-4 py-3 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="font-display text-sm font-bold text-[#0B162C]">
                  Peringkat &amp; Detail Performa per MP
                </h2>
                <span className="font-mono-tabular text-xs font-semibold text-[#64748B]">
                  {filteredAndSortedMps.length} MP
                </span>
              </div>

              <div className="flex items-center gap-2 justify-end flex-wrap">
                <select
                  aria-label="Filter Section PIC ENG"
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value as 'ALL' | EngSectionId)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
                >
                  <option value="ALL">Semua Section</option>
                  {ENG_SECTION_IDS.map((secId) => (
                    <option key={secId} value={secId}>
                      {ENG_SECTION_META[secId].label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Urutkan Performa MP"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as MpSortBy)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-[#0B162C] bg-white border border-[#D8E2F0] rounded-lg focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
                >
                  <option value="closed_desc">Close Terbanyak</option>
                  <option value="total_desc">Total Tugas Terbanyak</option>
                  <option value="rate_desc">Penyelesaian (%) Tertinggi</option>
                  <option value="speed_asc">Rata-rata Close Tercepat</option>
                  <option value="name_asc">Nama MP (A–Z)</option>
                </select>

                {hasFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSection('ALL');
                      setMpQuery('');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D6BFF] rounded-lg hover:bg-[#1557D0] cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Automatic Name Normalization Info Strip */}
            <div className="px-4 py-2 bg-[#EFF6FF]/75 border-b border-[#D8E2F0] flex items-center justify-between gap-3 flex-wrap text-[0.72rem] text-[#3B4B68]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#1D6BFF] shrink-0" />
                <span>
                  Penulisan nama yang berbeda huruf kapital, spasi, atau akhiran section otomatis digabung menjadi{' '}
                  <strong className="text-[#0B162C]">1 MP unik</strong>.
                  {analytics.mergedUsersCount > 0 && (
                    <strong className="text-[#1D6BFF] ml-1">
                      ({analytics.mergedUsersCount} MP terdeteksi memiliki variasi penulisan dan sudah disatukan)
                    </strong>
                  )}
                </span>
              </span>
              {analytics.totalUnassignedSlots > 0 && (
                <span className="font-mono-tabular text-[#64748B] shrink-0">
                  {analytics.totalUnassignedSlots} tugas belum diisi nama PIC
                </span>
              )}
            </div>

            {filteredAndSortedMps.length === 0 ? (
              <div className="p-10 text-center space-y-1.5 bg-white">
                <p className="font-display text-lg font-bold text-[#0B162C]">
                  Nama MP tidak ditemukan
                </p>
                <p className="text-xs text-[#64748B]">
                  Coba ubah kata kunci pencarian atau pilih Semua Section.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto bg-white">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0B162C] text-white text-[0.68rem] font-semibold tracking-wider">
                      <th className="py-3 px-4 whitespace-nowrap w-12">#</th>
                      <th className="py-3 px-3 whitespace-nowrap min-w-[190px]">NAMA MP (PIC ENG)</th>
                      <th className="py-3 px-3 min-w-[180px]">SECTION DITANGANI</th>
                      <th className="py-3 px-3 whitespace-nowrap text-right">TOTAL</th>
                      <th className="py-3 px-3 whitespace-nowrap text-right">CLOSE</th>
                      <th className="py-3 px-3 whitespace-nowrap text-right">PENDING / OPEN</th>
                      <th className="py-3 px-3 whitespace-nowrap min-w-[140px]">PENYELESAIAN</th>
                      <th className="py-3 px-3 whitespace-nowrap text-right">RATA-RATA CLOSE</th>
                      <th className="py-3 px-3 whitespace-nowrap text-right">EVIDENCE</th>
                      <th className="py-3 px-4 whitespace-nowrap text-right">AKSI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EDF7] text-xs">
                    {filteredAndSortedMps.map((mp, idx) => (
                      <tr
                        key={mp.key}
                        onClick={() => {
                          setModalStatusFilter('all');
                          setSelectedMpKey(mp.key);
                        }}
                        className="cursor-pointer transition-colors bg-white hover:bg-[#F4F8FF] align-middle"
                      >
                        <td className="py-3.5 px-4 font-mono-tabular font-bold text-[#64748B]">
                          {String(idx + 1).padStart(2, '0')}
                        </td>

                        <td className="py-3.5 px-3">
                          <div className="font-bold text-[#0B162C] text-[0.82rem]">
                            {mp.displayName}
                          </div>
                          {mp.rawVariants.length > 1 ? (
                            <div
                              className="text-[0.68rem] text-[#1D6BFF] mt-0.5 truncate max-w-[240px]"
                              title={`Digabung dari: ${mp.rawVariants.join(', ')}`}
                            >
                              Digabung: {mp.rawVariants.join(', ')}
                            </div>
                          ) : (
                            <div className="font-mono-tabular text-[0.68rem] text-[#64748B] mt-0.5">
                              Update {formatPhaseDateTime(mp.lastActivityAtMs)}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-[#3B4B68]">
                          <div className="leading-snug">
                            {mp.sections
                              .map(
                                (s) =>
                                  `${ENG_SECTION_META[s.sectionId].shortTag} (${s.count})`
                              )
                              .join(' · ')}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-tabular font-bold text-[#0B162C]">
                          {mp.total}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-tabular font-bold text-[#059669]">
                          {mp.closed}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                          <span
                            className={
                              mp.pending > 0
                                ? 'font-bold text-[#D97706]'
                                : 'text-[#94A3B8]'
                            }
                          >
                            {mp.pending}
                          </span>
                          <span className="text-[#CBD5E1] mx-1">/</span>
                          <span
                            className={
                              mp.open > 0
                                ? 'font-bold text-[#EA580C]'
                                : 'text-[#94A3B8]'
                            }
                          >
                            {mp.open}
                          </span>
                        </td>

                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full bg-[#E6EDF7] overflow-hidden min-w-[68px]">
                              <div
                                className="h-full rounded-full bg-[#059669]"
                                style={{ width: `${mp.closeRate}%` }}
                              />
                            </div>
                            <span className="font-mono-tabular font-bold text-[#0B162C] w-9 text-right">
                              {mp.closeRate}%
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-tabular font-semibold text-[#1D6BFF] whitespace-nowrap">
                          {mp.avgCloseLabel}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                          <span className="font-semibold text-[#0B162C]">{mp.evidenceCount}</span>
                          <span className="text-[#64748B] ml-1">({mp.evidenceRate}%)</span>
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setModalStatusFilter('all');
                              setSelectedMpKey(mp.key);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] rounded-md hover:bg-[#1D6BFF] hover:text-white cursor-pointer inline-flex items-center gap-1 transition-colors"
                          >
                            <span>Detail</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* MP DRILL-DOWN MODAL */}
      {selectedMp && (
        <div
          className="fixed inset-0 z-80 bg-[#0B162C]/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Detail Performa MP ${selectedMp.displayName}`}
          onClick={() => setSelectedMpKey(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[88vh] bg-white rounded-xl overflow-hidden endoc-modal-frame flex flex-col animate-modal-enter"
          >
            {/* Colored Teal-Emerald Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#064E3B] via-[#047857] to-[#0D9488] text-white border-b border-emerald-900/30 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <p className="font-mono-tabular text-[0.68rem] font-bold tracking-wider text-emerald-100">
                  DETAIL PERFORMA MP · PIC ENG
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight truncate">
                  {selectedMp.displayName}
                </h2>
                {selectedMp.rawVariants.length > 1 && (
                  <p className="text-xs text-emerald-100/90">
                    Variasi penulisan yang digabung:{' '}
                    <span className="font-semibold text-white">
                      {selectedMp.rawVariants.join(' · ')}
                    </span>
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedMpKey(null)}
                aria-label="Tutup detail MP (Esc)"
                className="h-9 px-2.5 text-xs font-semibold text-white bg-white/15 border border-white/25 rounded-lg hover:bg-white hover:text-[#064E3B] cursor-pointer inline-flex items-center gap-1.5 transition-colors shrink-0"
              >
                <kbd className="px-1 py-0.5 text-[0.6rem] font-mono-tabular bg-white/15 border border-white/25 rounded text-white/95">
                  Esc
                </kbd>
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Compact KPI Row */}
            <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#E6EDF7] border-b border-[#D8E2F0] bg-white shrink-0">
              <div className="px-4 py-3">
                <div className="text-[0.65rem] font-mono-tabular font-semibold text-[#64748B]">
                  TOTAL TUGAS
                </div>
                <div className="font-display text-2xl font-bold text-[#0B162C] tabular-nums">
                  {selectedMp.total}
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[0.65rem] font-mono-tabular font-semibold text-[#64748B]">
                  CLOSE
                </div>
                <div className="font-display text-2xl font-bold text-[#059669] tabular-nums">
                  {selectedMp.closed}{' '}
                  <span className="text-xs font-mono-tabular">({selectedMp.closeRate}%)</span>
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[0.65rem] font-mono-tabular font-semibold text-[#64748B]">
                  PENDING / OPEN
                </div>
                <div className="font-display text-2xl font-bold tabular-nums">
                  <span className="text-[#D97706]">{selectedMp.pending}</span>
                  <span className="text-[#CBD5E1] text-base mx-1">/</span>
                  <span className="text-[#EA580C]">{selectedMp.open}</span>
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[0.65rem] font-mono-tabular font-semibold text-[#64748B]">
                  RATA-RATA CLOSE
                </div>
                <div className="font-display text-2xl font-bold text-[#1D6BFF] tabular-nums">
                  {selectedMp.avgCloseLabel}
                </div>
              </div>
              <div className="px-4 py-3 col-span-2 sm:col-span-1">
                <div className="text-[0.65rem] font-mono-tabular font-semibold text-[#64748B]">
                  EVIDENCE
                </div>
                <div className="font-display text-2xl font-bold text-[#0B162C] tabular-nums">
                  {selectedMp.evidenceCount}{' '}
                  <span className="text-xs font-mono-tabular text-[#64748B]">
                    ({selectedMp.evidenceRate}%)
                  </span>
                </div>
              </div>
            </div>

            {/* Tactile Color-Coded Filter Bar */}
            <div className="px-5 py-2.5 bg-[#F8FAFD] border-b border-[#D8E2F0] flex items-center justify-between gap-2 flex-wrap shrink-0">
              <StatusFilterBar
                ariaLabel="Filter Status Tugas MP"
                compact
                value={modalStatusFilter}
                onChange={setModalStatusFilter}
                options={[
                  { value: 'all', label: 'Semua', count: selectedMp.total, tone: 'all' },
                  { value: 'open', label: 'Open', count: selectedMp.open, tone: 'open' },
                  { value: 'pending', label: 'Pending', count: selectedMp.pending, tone: 'pending' },
                  { value: 'close', label: 'Close', count: selectedMp.closed, tone: 'close' },
                ]}
              />
              <span className="font-mono-tabular text-xs text-[#64748B]">
                {modalTasks.length} tugas ditampilkan
              </span>
            </div>

            {/* Tasks List */}
            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#E6EDF7] bg-white">
              {modalTasks.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#64748B]">
                  Tidak ada tugas pada status ini.
                </div>
              ) : (
                modalTasks.map((item) => {
                  const statusLabel =
                    item.state.status === 'close'
                      ? 'Close'
                      : item.state.status === 'pending'
                        ? 'Pending'
                        : 'Open';
                  const statusTone =
                    item.state.status === 'close'
                      ? 'text-[#059669]'
                      : item.state.status === 'pending'
                        ? 'text-[#D97706]'
                        : 'text-[#EA580C]';

                  return (
                    <div
                      key={`${item.ticket.id}-${item.sectionId}`}
                      className="px-5 py-3.5 hover:bg-[#F4F8FF] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <span className="font-mono-tabular font-bold text-[#0B162C]">
                            {item.ticket.assyNo} · {item.ticket.cctNo}
                          </span>
                          <span className="text-[#CBD5E1]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-bold text-[#1D6BFF]">
                            {ENG_SECTION_META[item.sectionId].label}
                          </span>
                          <span className="text-[#CBD5E1]" aria-hidden="true">
                            ·
                          </span>
                          <span className={`font-bold ${statusTone}`}>{statusLabel}</span>
                          {item.state.hasEvidence && (
                            <span className="inline-flex items-center gap-0.5 text-[#059669] font-semibold">
                              <Paperclip className="w-3 h-3" />
                              Evidence
                            </span>
                          )}
                        </div>

                        <p className="text-xs font-semibold text-[#0B162C] line-clamp-1">
                          {summarizeComplaintTitle(item.ticket.rawText, item.ticket.tags[0])}
                        </p>

                        {item.state.status === 'pending' && item.state.pendingReason ? (
                          <p className="text-xs text-[#D97706] line-clamp-1">
                            Pending: {item.state.pendingReason}
                          </p>
                        ) : item.state.note ? (
                          <p className="text-xs text-[#059669] line-clamp-1 inline-flex items-center gap-1 max-w-full">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span className="truncate">{item.state.note}</span>
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="text-left sm:text-right font-mono-tabular">
                          <div className="text-xs font-semibold text-[#0B162C]">
                            {formatPhaseDateTime(item.activityMs)}
                          </div>
                          {item.durationMs !== null && (
                            <div className="text-[0.68rem] text-[#059669] font-semibold">
                              Durasi {formatDurationMs(item.durationMs)}
                            </div>
                          )}
                        </div>

                        {onOpenTicket && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMpKey(null);
                              onOpenTicket(item.ticket.id);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] rounded-md hover:bg-[#1D6BFF] hover:text-white cursor-pointer inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <span>Buka Pesan</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
