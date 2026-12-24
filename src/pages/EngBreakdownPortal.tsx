import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  Layers,
  Loader2,
  Save,
  Search,
  X,
} from 'lucide-react';
import {
  BeiSession,
  BreakdownInput,
  ENG_PROD_SECTIONS,
  EngProdSectionId,
  LightboxState,
  ProjectRecord,
} from '../types/bei';
import {
  compareProjectsByNearestDue,
  evaluateDueStatus,
  formatDateShort,
  formatDateTimeId,
  getTargetDateForQueue,
  todayIso,
} from '../utils/bei';
import {
  closeBreakdownProject,
  fetchFilteredProjectsCount,
  fetchWorkspaceStatusCounts,
  saveBreakdownProgress,
  SERVER_PAGE_SIZE,
  WorkspaceStatusCounts,
} from '../services/beiFirestoreService';
import { useServerPaginatedProjects } from '../hooks/useServerPaginatedProjects';
import { ServerPaginationBar } from '../components/ServerPaginationBar';
import { ProjectStatusBadge } from '../components/ProjectStatusBadge';
import { SectionProgressPills } from '../components/SectionProgressPills';
import { ProjectDetailDrawer } from '../components/ProjectDetailDrawer';
import { QueueViewMode, ViewModeToggle } from '../components/ViewModeToggle';
import { DateFieldMeta, InlineMonthCalendar } from '../components/InlineMonthCalendar';

type BreakdownModalMode = 'start_plan' | 'close_bd' | 'edit';

const BD_CALENDAR_FIELDS: {
  bdStartPlan: DateFieldMeta;
  bdFinishPlan: DateFieldMeta;
  bdStartAct: DateFieldMeta;
  bdFinishAct: DateFieldMeta;
} = {
  bdStartPlan: {
    key: 'bdStartPlan',
    label: 'Start Plan (Std)',
    purpose: 'Standar rencana mulai',
    colorDot: 'bg-sky-500',
    bannerGradient: 'bg-gradient-to-r from-[#0369A1] via-[#0284C7] to-[#0EA5E9] text-white',
    cardBorderClass: 'border-sky-300',
    ringClass: 'focus-within:border-sky-600 focus-within:ring-2 focus-within:ring-sky-500/25',
    dayBgClass: 'bg-sky-600 text-white hover:bg-sky-700',
  },
  bdFinishPlan: {
    key: 'bdFinishPlan',
    label: 'Finish Plan (Std)',
    purpose: 'Standar rencana selesai',
    colorDot: 'bg-teal-500',
    bannerGradient: 'bg-gradient-to-r from-[#0F766E] via-[#0D9488] to-[#14B8A6] text-white',
    cardBorderClass: 'border-teal-300',
    ringClass: 'focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-500/25',
    dayBgClass: 'bg-teal-600 text-white hover:bg-teal-700',
  },
  bdStartAct: {
    key: 'bdStartAct',
    label: 'Start Act (Aktual)',
    purpose: 'Realisasi mulai aktual',
    colorDot: 'bg-blue-700',
    bannerGradient: 'bg-gradient-to-r from-[#1E3A8A] via-[#1D4ED8] to-[#2563EB] text-white',
    cardBorderClass: 'border-blue-400',
    ringClass: 'focus-within:border-blue-700 focus-within:ring-2 focus-within:ring-blue-600/25',
    dayBgClass: 'bg-blue-700 text-white hover:bg-blue-800',
  },
  bdFinishAct: {
    key: 'bdFinishAct',
    label: 'Finish Act (Aktual)',
    purpose: 'Realisasi selesai aktual',
    colorDot: 'bg-emerald-700',
    bannerGradient: 'bg-gradient-to-r from-[#064E3B] via-[#065F46] to-[#059669] text-white',
    cardBorderClass: 'border-emerald-400',
    ringClass: 'focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-600/25',
    dayBgClass: 'bg-emerald-700 text-white hover:bg-emerald-800',
  },
};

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

interface EngBreakdownPortalProps {
  session: BeiSession;
  activeQueueProjects: ProjectRecord[];
  mutationVersion?: number;
  onDataMutated: () => void;
  onToast: (message: string, type?: 'success' | 'warning' | 'error') => void;
  onOpenLightbox: (state: LightboxState) => void;
}

export function EngBreakdownPortal({
  session,
  activeQueueProjects,
  mutationVersion = 0,
  onDataMutated,
  onToast,
  onOpenLightbox,
}: EngBreakdownPortalProps) {
  const [viewMode, setViewMode] = useState<QueueViewMode>('list');
  const [search, setSearch] = useState('');
  const [reqFilter, setReqFilter] = useState<'ALL' | 'RFP' | 'RFQ'>('ALL');
  const [filterMode, setFilterMode] = useState<'active' | 'close_bd' | 'sent_prod' | 'all'>('active');
  const [modalProject, setModalProject] = useState<ProjectRecord | null>(null);
  const [modalMode, setModalMode] = useState<BreakdownModalMode>('start_plan');
  const [detailProject, setDetailProject] = useState<ProjectRecord | null>(null);
  const [bdForm, setBdForm] = useState<BreakdownInput>({
    bdStartPlan: '',
    bdStartAct: '',
    bdFinishPlan: '',
    bdFinishAct: '',
    engComment: '',
    beeComment: '',
    sectionStartPlans: {},
  });
  const [saving, setSaving] = useState(false);
  const [clientPage, setClientPage] = useState(1);
  const [statusCounts, setStatusCounts] = useState<WorkspaceStatusCounts | null>(null);
  const [scopedCloseCount, setScopedCloseCount] = useState<number | null>(null);

  const startPlanRef = useRef<HTMLInputElement>(null);
  const finishPlanRef = useRef<HTMLInputElement>(null);
  const startActRef = useRef<HTMLInputElement>(null);
  const finishActRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!session.workspaceId) return;
    let cancelled = false;
    void fetchWorkspaceStatusCounts(session.workspaceId)
      .then((counts) => {
        if (!cancelled) setStatusCounts(counts);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [session.workspaceId, mutationVersion]);

  useEffect(() => {
    if (!session.workspaceId) return;
    if (reqFilter === 'ALL') {
      setScopedCloseCount(statusCounts?.close ?? null);
      return;
    }
    let cancelled = false;
    void fetchFilteredProjectsCount(session.workspaceId, {
      requestType: reqFilter,
      status: 'close',
    })
      .then((count) => {
        if (!cancelled) setScopedCloseCount(count);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [session.workspaceId, reqFilter, statusCounts, mutationVersion]);

  const isReadyToCloseBreakdown = (p: ProjectRecord) =>
    p.status === 'open' || p.status === 'in_progress';

  const hasInitialPlan = (p: ProjectRecord) =>
    Boolean(p.bdStartPlan || p.bdFinishPlan || p.bdStartAct);

  const activeReqScoped = useMemo(() => {
    if (reqFilter === 'ALL') return activeQueueProjects;
    return activeQueueProjects.filter((p) => p.requestType === reqFilter);
  }, [activeQueueProjects, reqFilter]);

  const stats = useMemo(() => {
    const active = activeReqScoped.filter(
      (p) => p.status === 'open' || p.status === 'in_progress'
    ).length;
    const overdue = activeReqScoped.filter((p) => {
      if (p.status !== 'open' && p.status !== 'in_progress') return false;
      const target = getTargetDateForQueue(p, 'breakdown');
      return evaluateDueStatus(target.iso, false).status === 'overdue';
    }).length;
    const closeBd = activeReqScoped.filter((p) => p.status === 'close_breakdown').length;
    const sentProd = activeReqScoped.filter((p) => p.status === 'sent_to_mkt').length;
    const totalClose = scopedCloseCount ?? 0;
    return {
      total: active + closeBd + sentProd + totalClose,
      active,
      overdue,
      closeBd,
      sentProd,
      totalClose,
    };
  }, [activeReqScoped, scopedCloseCount]);

  const q = search.trim().toLowerCase();

  const activeSearchFiltered = useMemo(
    () => activeReqScoped.filter((p) => matchesSearchText(p, q)),
    [activeReqScoped, q]
  );

  const openList = useMemo(
    () =>
      activeSearchFiltered
        .filter((p) => p.status === 'open' || p.status === 'in_progress')
        .sort((a, b) => compareProjectsByNearestDue(a, b, 'breakdown')),
    [activeSearchFiltered]
  );

  const clientListFiltered = useMemo(() => {
    if (filterMode === 'active') return openList;
    if (filterMode === 'close_bd') {
      return activeSearchFiltered
        .filter((p) => p.status === 'close_breakdown')
        .sort((a, b) => compareProjectsByNearestDue(a, b, 'marketing'));
    }
    if (filterMode === 'sent_prod') {
      return activeSearchFiltered
        .filter((p) => p.status === 'sent_to_mkt')
        .sort((a, b) => compareProjectsByNearestDue(a, b, 'monitoring'));
    }
    return [];
  }, [activeSearchFiltered, openList, filterMode]);

  useEffect(() => {
    setClientPage(1);
  }, [reqFilter, filterMode, search, viewMode]);

  const activeSourceList = viewMode === 'grid' ? openList : clientListFiltered;
  const clientTotalPages = Math.max(1, Math.ceil(activeSourceList.length / SERVER_PAGE_SIZE));
  const pagedClientList = useMemo(() => {
    const start = (clientPage - 1) * SERVER_PAGE_SIZE;
    return activeSourceList.slice(start, start + SERVER_PAGE_SIZE);
  }, [activeSourceList, clientPage]);

  // Server-side 33/page pagination for "Semua" tab
  const allServerPaginated = useServerPaginatedProjects({
    workspaceId: session.workspaceId,
    enabled: viewMode === 'list' && filterMode === 'all',
    pageSize: SERVER_PAGE_SIZE,
    requestType: reqFilter,
    searchQuery: search,
    refreshKey: mutationVersion,
  });

  // Server-side 33/page pagination for Kanban Right Column (Close BD + Antri Prod + Close Total)
  const kanbanClosedServer = useServerPaginatedProjects({
    workspaceId: session.workspaceId,
    enabled: viewMode === 'grid',
    pageSize: SERVER_PAGE_SIZE,
    requestType: reqFilter,
    statusIn: ['close_breakdown', 'sent_to_mkt', 'close'],
    searchQuery: search,
    refreshKey: mutationVersion,
  });

  const openModal = (p: ProjectRecord, mode: BreakdownModalMode) => {
    setModalMode(mode);
    setModalProject(p);
    const sectionStartPlans: Partial<Record<EngProdSectionId, string>> = {};
    ENG_PROD_SECTIONS.forEach((sec) => {
      sectionStartPlans[sec] = p.engProdSections[sec]?.startPlanDate || '';
    });
    setBdForm({
      bdStartPlan: p.bdStartPlan,
      bdStartAct: p.bdStartAct,
      bdFinishPlan: p.bdFinishPlan,
      bdFinishAct: mode === 'close_bd' ? p.bdFinishAct || todayIso() : p.bdFinishAct,
      engComment: p.engComment,
      beeComment: p.beeComment,
      sectionStartPlans,
    });
  };

  const applyAllSectionStartPlans = (iso: string) => {
    if (!iso) return;
    setBdForm((prev) => {
      const next: Partial<Record<EngProdSectionId, string>> = {};
      ENG_PROD_SECTIONS.forEach((sec) => {
        next[sec] = iso;
      });
      return { ...prev, sectionStartPlans: next };
    });
  };

  useEffect(() => {
    if (!modalProject) return;
    const timer = window.setTimeout(() => {
      if (modalMode === 'close_bd') {
        finishActRef.current?.focus();
        finishActRef.current?.select();
      } else {
        startPlanRef.current?.focus();
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [modalProject, modalMode]);

  useEffect(() => {
    if (!modalProject) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        setModalProject(null);
        return;
      }
      if (
        e.key === 'Enter' &&
        !saving &&
        modalMode === 'close_bd' &&
        isReadyToCloseBreakdown(modalProject)
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag !== 'input' && tag !== 'select' && tag !== 'textarea' && tag !== 'button') {
          e.preventDefault();
          void handleCloseBreakdown();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleSaveProgress = async () => {
    if (!modalProject) return;
    setSaving(true);
    try {
      await saveBreakdownProgress(session, modalProject, bdForm);
      onToast(
        modalMode === 'start_plan'
          ? `Start Plan #${modalProject.no} berhasil disimpan.`
          : `Jadwal breakdown #${modalProject.no} disimpan.`,
        'success'
      );
      setModalProject(null);
      onDataMutated();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menyimpan jadwal.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCloseBreakdown = async () => {
    if (!modalProject) return;
    setSaving(true);
    try {
      await closeBreakdownProject(
        session,
        modalProject,
        bdForm,
        session.displayName || 'ENG Breakdown'
      );
      onToast(
        `Project #${modalProject.no} berstatus CLOSE BREAKDOWN dan diteruskan ke Send PL to Marketing.`,
        'success'
      );
      setModalProject(null);
      onDataMutated();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menutup breakdown.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const renderRowActions = (p: ProjectRecord, alignColumns = false) => {
    const planFilled = hasInitialPlan(p);
    const canEditSchedule = p.status === 'close_breakdown' || p.status === 'sent_to_mkt';

    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => setDetailProject(p)}
          className="w-[78px] h-8 px-2 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 shrink-0" />
          <span>Detail</span>
        </button>

        {(p.status === 'open' || p.status === 'in_progress') && (
          <>
            <button
              type="button"
              onClick={() => openModal(p, 'start_plan')}
              title="Atur Start Plan BD & 6 section ENG Production"
              className={`w-[112px] h-8 px-2 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                planFilled
                  ? 'border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800'
                  : 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5 shrink-0" />
              <span>{planFilled ? 'Start Plan ✓' : 'Start Plan'}</span>
            </button>

            <button
              type="button"
              onClick={() => openModal(p, 'close_bd')}
              title="Close Breakdown & teruskan ke Send PL to Marketing"
              className="w-[120px] h-8 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Close BD</span>
            </button>
          </>
        )}

        {canEditSchedule && (
          <>
            {alignColumns && <span className="w-[112px] shrink-0" aria-hidden="true" />}
            <button
              type="button"
              onClick={() => openModal(p, 'edit')}
              className="w-[120px] h-8 px-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarClock className="w-3.5 h-3.5 shrink-0" />
              <span>Edit Jadwal</span>
            </button>
          </>
        )}
      </div>
    );
  };

  const listDisplayItems = filterMode === 'all' ? allServerPaginated.items : pagedClientList;
  const isAllLoading = filterMode === 'all' && allServerPaginated.loading;

  return (
    <div className="w-full px-4 sm:px-6 py-5 space-y-5">
      <div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-indigo-200 bg-indigo-50 text-[0.68rem] font-extrabold uppercase tracking-wider text-indigo-700 mb-1.5">
          <Layers className="w-3.5 h-3.5" />
          ENG Breakdown Monitoring
        </div>
        <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#0B162C] tracking-tight">
          Portal ENG Breakdown — Proses Breakdown
        </h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Filter antrian dari NPD, atur <strong>Start Plan</strong> Breakdown &amp; 6 section ENG Production, lalu klik <strong>Close BD</strong> untuk meneruskan ke <strong>Send PL to Marketing</strong>. Diurutkan dari jadwal terdekat / lewat deadline.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Antrian BD', value: stats.active, color: 'text-[#0B162C]' },
          { label: 'Lewat Deadline', value: stats.overdue, color: stats.overdue > 0 ? 'text-rose-600' : 'text-[#64748B]' },
          { label: 'Antri PL MKT', value: stats.closeBd, color: 'text-indigo-600' },
          { label: 'Antri ENG Prod', value: stats.sentProd, color: 'text-cyan-700' },
          { label: 'Close Total', value: stats.totalClose, color: 'text-emerald-600' },
        ].map((k) => (
          <div key={k.label} className="glass-card rounded-xl p-3.5">
            <div className="text-[0.66rem] font-extrabold uppercase tracking-wider text-[#64748B]">
              {k.label}
            </div>
            <div className={`font-display font-extrabold text-2xl font-mono-tabular mt-1 ${k.color}`}>
              {k.value.toLocaleString('id-ID')}
            </div>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="glass-card rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
        {viewMode === 'list' ? (
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EEF3FA] border border-[#D8E2F0]">
            {[
              { id: 'active' as const, label: `Antrian BD (${stats.active})` },
              { id: 'close_bd' as const, label: `Antri PL MKT (${stats.closeBd})` },
              { id: 'sent_prod' as const, label: `Antri Prod (${stats.sentProd})` },
              { id: 'all' as const, label: `Semua (${stats.total.toLocaleString('id-ID')})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterMode(t.id)}
                className={`h-8 px-3 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                  filterMode === t.id
                    ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
                    : 'text-[#3B4B68] hover:text-[#0B162C]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="text-xs font-semibold text-[#3B4B68] flex flex-wrap items-center gap-2 px-1">
            <span>Perbandingan Status ENG Breakdown:</span>
            <span className="font-mono-tabular font-bold text-indigo-700">
              {openList.length} Antrian BD
            </span>
            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
            <span className="font-mono-tabular font-bold text-emerald-700">
              {(kanbanClosedServer.totalCount ?? stats.closeBd + stats.sentProd + stats.totalClose).toLocaleString('id-ID')} Closed BD
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
          <div className="relative flex-1 max-w-xs min-w-[180px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari No, Assy, Customer, Model…"
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] focus:bg-white focus:border-[#1D6BFF] outline-none text-xs text-[#0B162C]"
            />
          </div>

          <select
            aria-label="Filter RFP atau RFQ"
            value={reqFilter}
            onChange={(e) => setReqFilter(e.target.value as 'ALL' | 'RFP' | 'RFQ')}
            className="h-9 px-3 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] focus:bg-white focus:border-[#1D6BFF] text-xs font-bold text-[#3B4B68] outline-none cursor-pointer"
          >
            <option value="ALL">Semua RFP/RFQ</option>
            <option value="RFP">RFP Saja</option>
            <option value="RFQ">RFQ Saja</option>
          </select>

          <ViewModeToggle value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {/* Main Content */}
      {viewMode === 'list' ? (
        <div className="glass-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1080px]">
              <thead>
                <tr className="bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.66rem] font-extrabold uppercase tracking-wider text-[#64748B]">
                  <th className="px-3 py-2.5">No</th>
                  <th className="px-3 py-2.5">Assy / Customer</th>
                  <th className="px-3 py-2.5">Tipe</th>
                  <th className="px-3 py-2.5">Target / Start Plan</th>
                  <th className="px-3 py-2.5">Plan / Act Breakdown</th>
                  <th className="px-3 py-2.5">Progress 6 Section</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EDF7] text-xs">
                {isAllLoading && listDisplayItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-[#64748B]">
                      <div className="inline-flex items-center gap-2 font-semibold">
                        <Loader2 className="w-4 h-4 animate-spin text-[#1D6BFF]" />
                        Memuat 33 project dari server…
                      </div>
                    </td>
                  </tr>
                ) : listDisplayItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-[#64748B]">
                      Tidak ada project pada tampilan ini.
                    </td>
                  </tr>
                ) : (
                  listDisplayItems.map((p) => {
                    const isBdDone =
                      p.status === 'close_breakdown' ||
                      p.status === 'sent_to_mkt' ||
                      p.status === 'close';
                    const target = getTargetDateForQueue(p, 'breakdown');
                    const due = evaluateDueStatus(target.iso, isBdDone);

                    return (
                      <tr
                        key={p.id}
                        onClick={() => setDetailProject(p)}
                        className={`cursor-pointer transition-colors ${
                          due.rowClass || 'hover:bg-[#F4F8FF]'
                        }`}
                      >
                        <td className="px-3 py-3 font-mono-tabular font-extrabold text-[#1D6BFF] whitespace-nowrap">
                          <span>#{p.no}</span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-mono-tabular font-bold text-[#0B162C]">
                            {p.newAssy}
                          </div>
                          <div className="text-[0.68rem] text-[#64748B]">
                            {p.customer} · {p.model || '—'} · {p.plant}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[0.65rem] font-extrabold ${
                              p.requestType === 'RFP'
                                ? 'bg-orange-50 border-orange-200 text-orange-700'
                                : 'bg-slate-100 border-slate-200 text-slate-700'
                            }`}
                          >
                            {p.requestType}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-mono-tabular text-[0.68rem] whitespace-nowrap">
                          {target.iso ? (
                            <div className="space-y-0.5">
                              <div className={`font-bold ${due.dateTextClass}`}>
                                {formatDateShort(target.iso)}
                              </div>
                              <div className="flex items-center gap-1 text-[0.62rem] text-[#64748B]">
                                <span>{target.label}</span>
                                {due.badgeText && (
                                  <span
                                    className={`px-1.5 py-0.2 rounded border text-[0.58rem] font-extrabold ${due.badgeClass}`}
                                  >
                                    {due.badgeText}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[#94A3B8]">Belum diatur</span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono-tabular text-[0.68rem] whitespace-nowrap">
                          <div>
                            Start: {formatDateShort(p.bdStartPlan)} / {formatDateShort(p.bdStartAct)}
                          </div>
                          <div className="text-[#64748B]">
                            Fin: {formatDateShort(p.bdFinishPlan)} / {formatDateShort(p.bdFinishAct)}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <SectionProgressPills
                            requestType={p.requestType}
                            sections={p.engProdSections}
                            compact
                          />
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <ProjectStatusBadge status={p.status} compact />
                          {p.breakdownClosedAtMs && (
                            <div className="text-[0.62rem] font-mono-tabular text-[#64748B] mt-0.5">
                              {formatDateTimeId(p.breakdownClosedAtMs)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {renderRowActions(p, true)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filterMode === 'all' ? (
            <ServerPaginationBar
              page={allServerPaginated.page}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={allServerPaginated.items.length}
              totalCount={allServerPaginated.totalCount}
              totalPages={allServerPaginated.totalPages}
              hasPrev={allServerPaginated.hasPrev}
              hasMore={allServerPaginated.hasMore}
              loading={allServerPaginated.loading}
              isSearchMode={allServerPaginated.isSearchMode}
              label="project"
              onFirst={allServerPaginated.goFirst}
              onPrev={allServerPaginated.goPrev}
              onNext={allServerPaginated.goNext}
              onRefresh={allServerPaginated.refresh}
            />
          ) : (
            <ServerPaginationBar
              page={clientPage}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={pagedClientList.length}
              totalCount={activeSourceList.length}
              totalPages={clientTotalPages}
              hasPrev={clientPage > 1}
              hasMore={clientPage < clientTotalPages}
              isSearchMode={Boolean(q)}
              label="project"
              onFirst={() => setClientPage(1)}
              onPrev={() => setClientPage((p) => Math.max(1, p - 1))}
              onNext={() => setClientPage((p) => Math.min(clientTotalPages, p + 1))}
            />
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* Kolom Kiri: OPEN Breakdown */}
          <div className="glass-card rounded-xl overflow-hidden border border-indigo-200/90 flex flex-col">
            <div className="px-4 py-3 bg-indigo-50/90 border-b border-indigo-200/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                <div>
                  <h2 className="font-display font-extrabold text-sm text-indigo-950">
                    OPEN — Antrian Filter ENG Breakdown
                  </h2>
                  <p className="text-[0.68rem] text-indigo-800/80">
                    Diurutkan dari jadwal Start Plan / Due Date terdekat
                  </p>
                </div>
              </div>
              <span className="font-mono-tabular font-extrabold text-lg text-indigo-700 px-2.5 py-0.5 rounded-lg bg-white border border-indigo-200">
                {openList.length}
              </span>
            </div>

            {pagedClientList.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#64748B]">
                Semua pekerjaan ENG Breakdown sudah di-close.
              </div>
            ) : (
              <div className="divide-y divide-[#E6EDF7] max-h-[64vh] overflow-y-auto">
                {pagedClientList.map((p) => {
                  const target = getTargetDateForQueue(p, 'breakdown');
                  const due = evaluateDueStatus(target.iso, false);
                  return (
                    <div
                      key={p.id}
                      onClick={() => setDetailProject(p)}
                      className={`px-4 py-3 cursor-pointer transition-colors space-y-2 ${
                        due.rowClass || 'hover:bg-[#F8FAFD]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-tabular font-extrabold text-[#1D6BFF]">
                              #{p.no}
                            </span>
                            <span className="text-[0.68rem] font-bold text-[#3B4B68]">
                              {p.plant} · {p.requestType}
                            </span>
                            <ProjectStatusBadge status={p.status} compact />
                            {due.badgeText && (
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[0.6rem] font-extrabold ${due.badgeClass}`}
                              >
                                {due.badgeText}
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tabular font-bold text-sm text-[#0B162C] mt-0.5 truncate">
                            {p.newAssy}
                          </div>
                          <div className="text-[0.68rem] text-[#64748B]">
                            {p.customer} · {p.model || '—'} ·{' '}
                            <span className={`font-mono-tabular ${due.dateTextClass}`}>
                              {target.label ? `${target.label}: ${formatDateShort(target.iso)}` : 'Belum ada Start Plan'}
                            </span>
                          </div>
                        </div>

                        <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                          {renderRowActions(p)}
                        </div>
                      </div>

                      <SectionProgressPills
                        requestType={p.requestType}
                        sections={p.engProdSections}
                        compact
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <ServerPaginationBar
              page={clientPage}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={pagedClientList.length}
              totalCount={openList.length}
              totalPages={clientTotalPages}
              hasPrev={clientPage > 1}
              hasMore={clientPage < clientTotalPages}
              isSearchMode={Boolean(q)}
              label="open"
              onFirst={() => setClientPage(1)}
              onPrev={() => setClientPage((p) => Math.max(1, p - 1))}
              onNext={() => setClientPage((p) => Math.min(clientTotalPages, p + 1))}
            />
          </div>

          {/* Kolom Kanan: CLOSED Breakdown (Server-side 33/hal) */}
          <div className="glass-card rounded-xl overflow-hidden border border-emerald-200/90 flex flex-col">
            <div className="px-4 py-3 bg-emerald-50/90 border-b border-emerald-200/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <h2 className="font-display font-extrabold text-sm text-emerald-950">
                    CLOSED — Sudah Close Breakdown
                  </h2>
                  <p className="text-[0.68rem] text-emerald-800/80">
                    Termasuk Antri PL MKT, Antri ENG Prod &amp; Close Total
                  </p>
                </div>
              </div>
              <span className="font-mono-tabular font-extrabold text-lg text-emerald-700 px-2.5 py-0.5 rounded-lg bg-white border border-emerald-200">
                {(kanbanClosedServer.totalCount ?? stats.closeBd + stats.sentProd + stats.totalClose).toLocaleString('id-ID')}
              </span>
            </div>

            {kanbanClosedServer.loading && kanbanClosedServer.items.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#64748B] flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                <span>Memuat 33 project closed BD dari server…</span>
              </div>
            ) : kanbanClosedServer.items.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#64748B]">
                Belum ada pekerjaan yang berstatus Close Breakdown.
              </div>
            ) : (
              <div className="divide-y divide-[#E6EDF7] max-h-[64vh] overflow-y-auto">
                {kanbanClosedServer.items.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => setDetailProject(p)}
                    className="px-4 py-3 hover:bg-[#F8FAFD] cursor-pointer transition-colors space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono-tabular font-extrabold text-[#1D6BFF]">
                            #{p.no}
                          </span>
                          <span className="text-[0.68rem] font-bold text-[#3B4B68]">
                            {p.plant} · {p.requestType}
                          </span>
                          <ProjectStatusBadge status={p.status} compact />
                        </div>
                        <div className="font-mono-tabular font-bold text-sm text-[#0B162C] mt-0.5 truncate">
                          {p.newAssy}
                        </div>
                        <div className="text-[0.68rem] text-[#64748B]">
                          {p.customer} · {p.model || '—'} · Act: <span className="font-mono-tabular">{formatDateShort(p.bdStartAct)} → {formatDateShort(p.bdFinishAct)}</span>
                        </div>
                      </div>

                      <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                        {renderRowActions(p)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[0.68rem] text-emerald-800 bg-emerald-50/50 border border-emerald-200/80 rounded-lg px-2.5 py-1.5">
                      <span>
                        Diclose oleh: <strong>{p.breakdownClosedBy || 'ENG Breakdown'}</strong>
                      </span>
                      <span className="font-mono-tabular">{formatDateTimeId(p.breakdownClosedAtMs)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <ServerPaginationBar
              page={kanbanClosedServer.page}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={kanbanClosedServer.items.length}
              totalCount={kanbanClosedServer.totalCount}
              totalPages={kanbanClosedServer.totalPages}
              hasPrev={kanbanClosedServer.hasPrev}
              hasMore={kanbanClosedServer.hasMore}
              loading={kanbanClosedServer.loading}
              isSearchMode={kanbanClosedServer.isSearchMode}
              label="closed BD"
              onFirst={kanbanClosedServer.goFirst}
              onPrev={kanbanClosedServer.goPrev}
              onNext={kanbanClosedServer.goNext}
              onRefresh={kanbanClosedServer.refresh}
            />
          </div>
        </div>
      )}

      {/* Large Floating Breakdown Modal */}
      {modalProject && (
        <div
          className="fixed inset-0 z-100 bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setModalProject(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full max-h-[96vh] flex flex-col gap-3 animate-modal-enter"
          >
            {/* Top Header Card */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xl shrink-0">
              <div
                className={`px-5 py-2.5 text-white flex items-center justify-between gap-3 ${
                  modalMode === 'start_plan'
                    ? 'bg-gradient-to-r from-[#0B162C] via-[#0369A1] to-[#0284C7]'
                    : 'bg-gradient-to-r from-[#0B162C] via-[#3730A3] to-[#4F46E5]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[0.65rem] font-extrabold uppercase tracking-wider text-white/85">
                    {modalMode === 'start_plan'
                      ? 'Start Plan (3 Tanggal Awal)'
                      : modalMode === 'close_bd'
                        ? 'Close Breakdown (Finish Act Hari Ini)'
                        : 'Edit Jadwal Breakdown'}{' '}
                    · Project #{modalProject.no} · {modalProject.requestType} · {modalProject.plant}
                  </div>
                  <h2 className="font-display font-extrabold text-base text-white truncate">
                    {modalProject.newAssy} — {modalProject.customer}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setModalProject(null)}
                  aria-label="Tutup"
                  className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {modalMode === 'start_plan' && (
                <div className="px-4 py-1.5 bg-sky-50 border-t border-sky-200 text-[11.5px] text-sky-950 font-semibold flex items-center justify-between gap-2">
                  <span>
                    Isi <strong>3 tanggal awal</strong> (<strong>Start Plan</strong>, <strong>Start Act</strong>, <strong>Finish Plan</strong>). Tekan <strong>Enter</strong> untuk lanjut mengikuti panah ke bawah.
                  </span>
                  <span className="text-[10.5px] font-mono-tabular text-sky-700 whitespace-nowrap shrink-0">
                    Finish Act diisi saat Close BD
                  </span>
                </div>
              )}

              {modalMode === 'close_bd' && (
                <div className="px-4 py-1.5 bg-indigo-50 border-t border-indigo-200 text-[11.5px] text-indigo-950 font-semibold flex items-center justify-between gap-2">
                  <span>
                    <strong>Finish Act</strong> otomatis terisi hari ini (<span className="font-mono-tabular">{todayIso()}</span>). Tekan <strong>Enter</strong> untuk langsung Close BD, atau ubah tanggal lain bila belum terisi.
                  </span>
                  <kbd className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-[10px] font-mono-tabular font-bold text-indigo-700 whitespace-nowrap shrink-0">
                    Enter ↵ Langsung Close BD
                  </kbd>
                </div>
              )}
            </div>

            {/* Middle Area: TWO SEPARATE FLOATING CARDS */}
            <div className="flex-1 min-h-0 overflow-y-auto px-0.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 items-start">
                <div className="bg-gradient-to-b from-white via-sky-50/75 to-blue-50/90 border-2 border-sky-300 rounded-2xl p-3.5 shadow-2xl flex flex-col">
                  <div className="flex items-center justify-between px-1 pb-2">
                    <span className="text-xs font-display font-extrabold uppercase tracking-wider text-sky-950">
                      Start Breakdown
                    </span>
                    <span className="text-[10px] font-mono-tabular font-extrabold text-sky-800 bg-white border border-sky-200 px-2 py-0.5 rounded-md">
                      START × START
                    </span>
                  </div>

                  <InlineMonthCalendar
                    compact
                    meta={BD_CALENDAR_FIELDS.bdStartPlan}
                    value={bdForm.bdStartPlan}
                    onChange={(iso) => setBdForm((prev) => ({ ...prev, bdStartPlan: iso }))}
                    inputRef={startPlanRef}
                    onEnterNext={() => startActRef.current?.focus()}
                    enterLabel="↓ Act"
                  />

                  <div className="flex justify-center py-1" aria-hidden="true">
                    <svg viewBox="0 0 36 28" className="w-8 h-6 text-sky-600 drop-shadow-xs">
                      <path d="M14.5 2H21.5V14.5H28.5L18 26L7.5 14.5H14.5V2Z" fill="currentColor" />
                    </svg>
                  </div>

                  <InlineMonthCalendar
                    compact
                    meta={BD_CALENDAR_FIELDS.bdStartAct}
                    value={bdForm.bdStartAct}
                    onChange={(iso) => setBdForm((prev) => ({ ...prev, bdStartAct: iso }))}
                    inputRef={startActRef}
                    onEnterNext={() => finishPlanRef.current?.focus()}
                    enterLabel="→ Finish"
                  />
                </div>

                <div className="bg-gradient-to-b from-white via-emerald-50/75 to-teal-50/90 border-2 border-emerald-300 rounded-2xl p-3.5 shadow-2xl flex flex-col">
                  <div className="flex items-center justify-between px-1 pb-2">
                    <span className="text-xs font-display font-extrabold uppercase tracking-wider text-emerald-950">
                      Finish Breakdown
                    </span>
                    <span className="text-[10px] font-mono-tabular font-extrabold text-emerald-800 bg-white border border-emerald-200 px-2 py-0.5 rounded-md">
                      FINISH × FINISH
                    </span>
                  </div>

                  <InlineMonthCalendar
                    compact
                    meta={BD_CALENDAR_FIELDS.bdFinishPlan}
                    value={bdForm.bdFinishPlan}
                    onChange={(iso) => setBdForm((prev) => ({ ...prev, bdFinishPlan: iso }))}
                    inputRef={finishPlanRef}
                    onEnterNext={() => {
                      if (modalMode === 'start_plan') {
                        void handleSaveProgress();
                      } else {
                        finishActRef.current?.focus();
                      }
                    }}
                    enterLabel={modalMode === 'start_plan' ? 'Simpan' : '↓ Act'}
                  />

                  <div className="flex justify-center py-1" aria-hidden="true">
                    <svg viewBox="0 0 36 28" className="w-8 h-6 text-emerald-600 drop-shadow-xs">
                      <path d="M14.5 2H21.5V14.5H28.5L18 26L7.5 14.5H14.5V2Z" fill="currentColor" />
                    </svg>
                  </div>

                  <div className={modalMode === 'start_plan' && !bdForm.bdFinishAct ? 'opacity-85' : ''}>
                    <InlineMonthCalendar
                      compact
                      meta={BD_CALENDAR_FIELDS.bdFinishAct}
                      value={bdForm.bdFinishAct}
                      onChange={(iso) => setBdForm((prev) => ({ ...prev, bdFinishAct: iso }))}
                      inputRef={finishActRef}
                      onEnterNext={() => {
                        if (modalMode === 'close_bd' && isReadyToCloseBreakdown(modalProject)) {
                          void handleCloseBreakdown();
                        } else {
                          void handleSaveProgress();
                        }
                      }}
                      enterLabel={modalMode === 'close_bd' ? 'Close BD' : 'Simpan'}
                    />
                  </div>
                </div>
              </div>

              {modalProject.requestType === 'RFP' && (
                <div className="mt-4 bg-white border-2 border-orange-200 rounded-2xl p-4 shadow-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-display font-extrabold uppercase tracking-wider text-orange-800">
                        Start Plan Date — 6 Section ENG Production (RFP)
                      </div>
                      <p className="text-[0.68rem] text-[#64748B]">
                        Tentukan target mulai untuk tiap section produksi. Dipakai untuk urutan antrian &amp; penanda lewat deadline.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!bdForm.bdStartPlan}
                        onClick={() => applyAllSectionStartPlans(bdForm.bdStartPlan)}
                        className="h-7 px-2.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-[0.68rem] font-bold text-sky-800 disabled:opacity-40 cursor-pointer"
                      >
                        Isi dari Start Plan BD
                      </button>
                      <button
                        type="button"
                        disabled={!bdForm.bdFinishPlan}
                        onClick={() => applyAllSectionStartPlans(bdForm.bdFinishPlan)}
                        className="h-7 px-2.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-[0.68rem] font-bold text-teal-800 disabled:opacity-40 cursor-pointer"
                      >
                        Isi dari Finish Plan BD
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {ENG_PROD_SECTIONS.map((sec) => (
                      <label
                        key={sec}
                        className="flex flex-col gap-1 p-2.5 rounded-xl border border-[#E6EDF7] bg-[#F8FAFD]"
                      >
                        <span className="text-[0.68rem] font-extrabold text-[#3B4B68]">
                          {sec}
                        </span>
                        <input
                          type="date"
                          value={bdForm.sectionStartPlans?.[sec] || ''}
                          onChange={(e) =>
                            setBdForm((prev) => ({
                              ...prev,
                              sectionStartPlans: {
                                ...(prev.sectionStartPlans || {}),
                                [sec]: e.target.value,
                              },
                            }))
                          }
                          className="h-8 px-2.5 rounded-lg border border-[#D8E2F0] bg-white focus:border-orange-500 outline-none font-mono-tabular text-xs text-[#0B162C]"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Action Footer Card */}
            <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3 shadow-2xl flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-[11px] font-mono-tabular text-[#64748B] flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Start: <strong className="text-[#0B162C]">{bdForm.bdStartPlan || '—'}</strong> →{' '}
                  <strong className="text-blue-700">{bdForm.bdStartAct || '—'}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Finish: <strong className="text-[#0B162C]">{bdForm.bdFinishPlan || '—'}</strong> →{' '}
                  <strong className="text-emerald-700">{bdForm.bdFinishAct || '—'}</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalProject(null)}
                  className="h-9 px-3.5 rounded-xl border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] cursor-pointer"
                >
                  Batal
                </button>

                {modalMode === 'start_plan' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveProgress()}
                    className="h-9 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-display font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Menyimpan…' : 'Simpan Start Plan'}
                  </button>
                )}

                {modalMode === 'edit' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveProgress()}
                    className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-display font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Menyimpan…' : 'Simpan Perubahan Jadwal'}
                  </button>
                )}

                {modalMode === 'close_bd' && (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveProgress()}
                      className="h-9 px-3.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Simpan Saja
                    </button>
                    <button
                      type="button"
                      disabled={saving || !isReadyToCloseBreakdown(modalProject)}
                      onClick={() => void handleCloseBreakdown()}
                      className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-display font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {saving ? 'Menutup BD…' : 'Close Breakdown'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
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
