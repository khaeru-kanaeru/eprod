import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Search,
  Wrench,
} from 'lucide-react';
import {
  BeiSession,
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
} from '../utils/bei';
import {
  fetchWorkspaceStatusCounts,
  SERVER_PAGE_SIZE,
  WorkspaceStatusCounts,
} from '../services/beiFirestoreService';
import { useServerPaginatedProjects } from '../hooks/useServerPaginatedProjects';
import { ServerPaginationBar } from '../components/ServerPaginationBar';
import { ProjectStatusBadge } from '../components/ProjectStatusBadge';
import { SectionProgressPills } from '../components/SectionProgressPills';
import { SectionCloseModal } from '../components/SectionCloseModal';
import { ProjectDetailDrawer } from '../components/ProjectDetailDrawer';
import { QueueViewMode, ViewModeToggle } from '../components/ViewModeToggle';

interface EngProductionPortalProps {
  session: BeiSession;
  activeQueueProjects: ProjectRecord[];
  mutationVersion?: number;
  onDataMutated: () => void;
  onToast: (message: string, type?: 'success' | 'warning' | 'error') => void;
  onOpenLightbox: (state: LightboxState) => void;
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

export function EngProductionPortal({
  session,
  activeQueueProjects,
  mutationVersion = 0,
  onDataMutated,
  onToast,
  onOpenLightbox,
}: EngProductionPortalProps) {
  const sectionId = session.sectionId as EngProdSectionId;
  const [viewMode, setViewMode] = useState<QueueViewMode>('list');
  const [tab, setTab] = useState<'open' | 'close' | 'all'>('open');
  const [search, setSearch] = useState('');
  const [activeCloseProject, setActiveCloseProject] = useState<ProjectRecord | null>(null);
  const [detailProject, setDetailProject] = useState<ProjectRecord | null>(null);
  const [openPage, setOpenPage] = useState(1);
  const [statusCounts, setStatusCounts] = useState<WorkspaceStatusCounts | null>(null);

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

  // CRITICAL RULE: Only RFP items that already completed Send PL to Marketing enter ENG Production queue!
  const activeRfpQueued = useMemo(
    () =>
      activeQueueProjects.filter(
        (p) => p.requestType === 'RFP' && p.status === 'sent_to_mkt'
      ),
    [activeQueueProjects]
  );

  const waitingUpstreamCount = useMemo(
    () =>
      activeQueueProjects.filter(
        (p) =>
          p.requestType === 'RFP' &&
          (p.status === 'open' || p.status === 'in_progress' || p.status === 'close_breakdown')
      ).length,
    [activeQueueProjects]
  );

  const openAllRfp = useMemo(
    () =>
      activeRfpQueued
        .filter((p) => p.engProdSections[sectionId]?.status !== 'close')
        .sort((a, b) => compareProjectsByNearestDue(a, b, 'production', sectionId)),
    [activeRfpQueued, sectionId]
  );

  const closedInActive = useMemo(
    () => activeRfpQueued.filter((p) => p.engProdSections[sectionId]?.status === 'close'),
    [activeRfpQueued, sectionId]
  );

  const stats = useMemo(() => {
    const openCount = openAllRfp.length;
    const overdueCount = openAllRfp.filter(
      (p) =>
        evaluateDueStatus(getTargetDateForQueue(p, 'production', sectionId).iso, false).status ===
        'overdue'
    ).length;
    const total = statusCounts?.rfp ?? activeRfpQueued.length + waitingUpstreamCount;
    const closedCount = Math.max(
      closedInActive.length,
      total - openCount - waitingUpstreamCount
    );
    return { total, openCount, overdueCount, closedCount, waitingUpstreamCount };
  }, [statusCounts, activeRfpQueued.length, openAllRfp, closedInActive.length, waitingUpstreamCount, sectionId]);

  const q = search.trim().toLowerCase();

  const openList = useMemo(
    () => openAllRfp.filter((p) => matchesSearchText(p, q)),
    [openAllRfp, q]
  );

  const closedInActiveFiltered = useMemo(
    () => closedInActive.filter((p) => matchesSearchText(p, q)),
    [closedInActive, q]
  );

  useEffect(() => {
    setOpenPage(1);
  }, [q, tab, viewMode]);

  const openTotalPages = Math.max(1, Math.ceil(openList.length / SERVER_PAGE_SIZE));
  const pagedOpenList = useMemo(() => {
    const start = (openPage - 1) * SERVER_PAGE_SIZE;
    return openList.slice(start, start + SERVER_PAGE_SIZE);
  }, [openList, openPage]);

  // Server pagination (33 items/page) for historically closed RFP items (status === 'close')
  const closedServerPaginated = useServerPaginatedProjects({
    workspaceId: session.workspaceId,
    enabled: (viewMode === 'list' && tab === 'close') || viewMode === 'grid',
    pageSize: SERVER_PAGE_SIZE,
    requestType: 'RFP',
    status: 'close',
    searchQuery: search,
    refreshKey: mutationVersion,
  });

  // Server pagination (33 items/page) for Semua RFP
  const allServerPaginated = useServerPaginatedProjects({
    workspaceId: session.workspaceId,
    enabled: viewMode === 'list' && tab === 'all',
    pageSize: SERVER_PAGE_SIZE,
    requestType: 'RFP',
    searchQuery: search,
    refreshKey: mutationVersion,
  });

  // Combine sent_to_mkt closed items on Page 1 with server-paginated close items
  const closedDisplayItems = useMemo(() => {
    if (closedServerPaginated.page === 1 && closedInActiveFiltered.length > 0) {
      return [...closedInActiveFiltered, ...closedServerPaginated.items].slice(0, SERVER_PAGE_SIZE);
    }
    return closedServerPaginated.items;
  }, [closedServerPaginated.page, closedServerPaginated.items, closedInActiveFiltered]);

  const listItems = useMemo(() => {
    if (tab === 'open') return pagedOpenList;
    if (tab === 'close') return closedDisplayItems;
    return allServerPaginated.items;
  }, [tab, pagedOpenList, closedDisplayItems, allServerPaginated.items]);

  const isListLoading =
    (tab === 'close' && closedServerPaginated.loading) ||
    (tab === 'all' && allServerPaginated.loading);

  return (
    <div className="w-full px-4 sm:px-6 py-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-orange-200 bg-orange-50 text-[0.68rem] font-extrabold uppercase tracking-wider text-orange-700 mb-1.5">
            <Wrench className="w-3.5 h-3.5" />
            Lisensi Section: {sectionId}
          </div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#0B162C] tracking-tight">
            Portal ENG Production — {sectionId}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Antrian khusus item <strong>RFP</strong> yang sudah selesai <strong>Send PL to Marketing</strong>. Diurutkan dari <strong>Start Plan Date</strong> section terdekat. Saat semua 6/6 section CLOSE, project otomatis <strong>CLOSE TOTAL</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="px-3.5 py-2 rounded-xl border border-orange-200 bg-orange-50">
            <div className="text-[0.62rem] font-extrabold uppercase text-orange-700">Open {sectionId}</div>
            <div className="font-display font-extrabold text-xl font-mono-tabular text-orange-700 leading-none mt-0.5">
              {stats.openCount.toLocaleString('id-ID')}
            </div>
          </div>
          {stats.overdueCount > 0 && (
            <div className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50">
              <div className="text-[0.62rem] font-extrabold uppercase text-rose-700">Lewat Deadline</div>
              <div className="font-display font-extrabold text-xl font-mono-tabular text-rose-700 leading-none mt-0.5">
                {stats.overdueCount.toLocaleString('id-ID')}
              </div>
            </div>
          )}
          {stats.waitingUpstreamCount > 0 && (
            <div className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50">
              <div className="text-[0.62rem] font-extrabold uppercase text-slate-600">Antri BD/PL</div>
              <div className="font-display font-extrabold text-xl font-mono-tabular text-slate-700 leading-none mt-0.5">
                {stats.waitingUpstreamCount.toLocaleString('id-ID')}
              </div>
            </div>
          )}
          <div className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50">
            <div className="text-[0.62rem] font-extrabold uppercase text-emerald-700">Closed {sectionId}</div>
            <div className="font-display font-extrabold text-xl font-mono-tabular text-emerald-700 leading-none mt-0.5">
              {stats.closedCount.toLocaleString('id-ID')}
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="glass-card rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
        {viewMode === 'list' ? (
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EEF3FA] border border-[#D8E2F0]">
            {[
              { id: 'open' as const, label: `Open (${stats.openCount.toLocaleString('id-ID')})` },
              { id: 'close' as const, label: `Closed (${stats.closedCount.toLocaleString('id-ID')})` },
              { id: 'all' as const, label: `Semua RFP (${stats.total.toLocaleString('id-ID')})` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-8 px-3 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                  tab === item.id
                    ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
                    : 'text-[#3B4B68] hover:text-[#0B162C]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="text-xs font-semibold text-[#3B4B68] flex flex-wrap items-center gap-2 px-1">
            <span>Perbandingan Status Section {sectionId}:</span>
            <span className="font-mono-tabular font-bold text-orange-700">
              {openList.length} Open
            </span>
            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
            <span className="font-mono-tabular font-bold text-emerald-700">
              {(closedServerPaginated.totalCount ?? stats.closedCount).toLocaleString('id-ID')} Closed
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-end">
          <div className="relative flex-1 max-w-sm min-w-[200px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari No, Assy, Customer, Model…"
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] focus:bg-white focus:border-[#1D6BFF] outline-none text-xs text-[#0B162C]"
            />
          </div>

          <ViewModeToggle value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {/* Main Content */}
      {viewMode === 'list' ? (
        <div className="glass-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1040px]">
              <thead>
                <tr className="bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.66rem] font-extrabold uppercase tracking-wider text-[#64748B]">
                  <th className="px-3 py-2.5">No</th>
                  <th className="px-3 py-2.5">Plant</th>
                  <th className="px-3 py-2.5">Assy No &amp; Customer</th>
                  <th className="px-3 py-2.5">Start Plan / Target</th>
                  <th className="px-3 py-2.5">Progress 6 Section ENG Prod</th>
                  <th className="px-3 py-2.5">Status {sectionId}</th>
                  <th className="px-3 py-2.5">Status Project</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EDF7] text-xs">
                {isListLoading && listItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-[#64748B]">
                      <div className="inline-flex items-center gap-2 font-semibold">
                        <Loader2 className="w-4 h-4 animate-spin text-[#1D6BFF]" />
                        Memuat 33 project RFP dari server…
                      </div>
                    </td>
                  </tr>
                ) : listItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-[#64748B]">
                      Tidak ada item RFP {tab === 'open' ? 'yang siap dikerjakan (setelah Send PL to Marketing)' : tab === 'close' ? 'yang sudah CLOSED' : ''} untuk section <strong>{sectionId}</strong>.
                    </td>
                  </tr>
                ) : (
                  listItems.map((p) => {
                    const secEntry = p.engProdSections[sectionId];
                    const isClosed = secEntry?.status === 'close';
                    const canEdit = p.status === 'sent_to_mkt';
                    const target = getTargetDateForQueue(p, 'production', sectionId);
                    const due = evaluateDueStatus(target.iso, isClosed || !canEdit);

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
                        <td className="px-3 py-3 font-bold text-[#3B4B68] whitespace-nowrap">
                          <div>{p.plant}</div>
                          <div className="text-[0.64rem] font-extrabold text-orange-700">RFP</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-mono-tabular font-bold text-[#0B162C]">
                            {p.newAssy}
                          </div>
                          <div className="text-[0.68rem] text-[#64748B]">
                            {p.customer} · {p.model || '—'} {p.pic ? `· PIC: ${p.pic}` : ''}
                          </div>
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
                        <td className="px-3 py-3">
                          <SectionProgressPills
                            requestType={p.requestType}
                            sections={p.engProdSections}
                            highlightSection={sectionId}
                            compact
                          />
                        </td>
                        <td className="px-3 py-3 max-w-[230px]">
                          {isClosed ? (
                            <div className="space-y-0.5">
                              <div className="inline-flex items-center gap-1 font-bold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>CLOSED</span>
                              </div>
                              <div className="text-[0.66rem] text-[#64748B] font-mono-tabular">
                                {secEntry.closedBy || sectionId} · {formatDateTimeId(secEntry.closedAtMs)}
                              </div>
                              {secEntry.remarks && (
                                <div className="text-[0.68rem] text-[#0B162C] truncate" title={secEntry.remarks}>
                                  {secEntry.remarks}
                                </div>
                              )}
                              {secEntry.photoIds.length > 0 && (
                                <div className="inline-flex items-center gap-1 text-[0.64rem] font-semibold text-emerald-700">
                                  <ImageIcon className="w-3 h-3" />
                                  {secEntry.photoIds.length} foto
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-bold text-orange-700">
                              <Clock className="w-3.5 h-3.5" />
                              {canEdit ? 'OPEN' : 'ANTRI BD/PL'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <ProjectStatusBadge status={p.status} compact />
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailProject(p)}
                              className="h-8 px-2.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Detail
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setActiveCloseProject(p)}
                                className={`h-8 px-3 rounded-lg text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  isClosed
                                    ? 'border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {isClosed ? 'Edit Remarks' : `Close ${sectionId}`}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {tab === 'open' ? (
            <ServerPaginationBar
              page={openPage}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={pagedOpenList.length}
              totalCount={openList.length}
              totalPages={openTotalPages}
              hasPrev={openPage > 1}
              hasMore={openPage < openTotalPages}
              isSearchMode={Boolean(q)}
              label="project open"
              onFirst={() => setOpenPage(1)}
              onPrev={() => setOpenPage((p) => Math.max(1, p - 1))}
              onNext={() => setOpenPage((p) => Math.min(openTotalPages, p + 1))}
            />
          ) : tab === 'close' ? (
            <ServerPaginationBar
              page={closedServerPaginated.page}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={closedDisplayItems.length}
              totalCount={
                closedServerPaginated.totalCount !== null
                  ? closedServerPaginated.totalCount +
                    (closedServerPaginated.page === 1 ? closedInActiveFiltered.length : 0)
                  : null
              }
              totalPages={closedServerPaginated.totalPages}
              hasPrev={closedServerPaginated.hasPrev}
              hasMore={closedServerPaginated.hasMore}
              loading={closedServerPaginated.loading}
              isSearchMode={closedServerPaginated.isSearchMode}
              label="project closed"
              onFirst={closedServerPaginated.goFirst}
              onPrev={closedServerPaginated.goPrev}
              onNext={closedServerPaginated.goNext}
              onRefresh={closedServerPaginated.refresh}
            />
          ) : (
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
              label="project RFP"
              onFirst={allServerPaginated.goFirst}
              onPrev={allServerPaginated.goPrev}
              onNext={allServerPaginated.goNext}
              onRefresh={allServerPaginated.refresh}
            />
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* Kolom Kiri: OPEN Section */}
          <div className="glass-card rounded-xl overflow-hidden border border-orange-200/90 flex flex-col">
            <div className="px-4 py-3 bg-orange-50/90 border-b border-orange-200/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-orange-600 shrink-0" />
                <div>
                  <h2 className="font-display font-extrabold text-sm text-orange-950">
                    OPEN — Masih Dalam Antrian ({sectionId})
                  </h2>
                  <p className="text-[0.68rem] text-orange-800/80">
                    Pekerjaan yang belum di-close oleh section {sectionId}
                  </p>
                </div>
              </div>
              <span className="font-mono-tabular font-extrabold text-lg text-orange-700 px-2.5 py-0.5 rounded-lg bg-white border border-orange-200">
                {openList.length}
              </span>
            </div>

            {pagedOpenList.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#64748B]">
                Semua pekerjaan RFP untuk section <strong>{sectionId}</strong> sudah berstatus CLOSED.
              </div>
            ) : (
              <div className="divide-y divide-[#E6EDF7] max-h-[64vh] overflow-y-auto">
                {pagedOpenList.map((p) => {
                  const canEdit = p.status === 'sent_to_mkt';
                  const target = getTargetDateForQueue(p, 'production', sectionId);
                  const due = evaluateDueStatus(target.iso, false);
                  return (
                    <div
                      key={p.id}
                      onClick={() => setDetailProject(p)}
                      className={`px-4 py-3 cursor-pointer transition-colors space-y-2 ${
                        due.rowClass || 'hover:bg-[#F8FAFD]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-tabular font-extrabold text-[#1D6BFF]">
                              #{p.no}
                            </span>
                            <span className="text-[0.68rem] font-bold text-[#3B4B68]">
                              {p.plant} · RFP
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

                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setDetailProject(p)}
                            className="h-8 px-2.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Detail
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setActiveCloseProject(p)}
                              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-display font-bold inline-flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Close {sectionId}
                            </button>
                          )}
                        </div>
                      </div>

                      <SectionProgressPills
                        requestType={p.requestType}
                        sections={p.engProdSections}
                        highlightSection={sectionId}
                        compact
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <ServerPaginationBar
              page={openPage}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={pagedOpenList.length}
              totalCount={openList.length}
              totalPages={openTotalPages}
              hasPrev={openPage > 1}
              hasMore={openPage < openTotalPages}
              isSearchMode={Boolean(q)}
              label="open"
              onFirst={() => setOpenPage(1)}
              onPrev={() => setOpenPage((p) => Math.max(1, p - 1))}
              onNext={() => setOpenPage((p) => Math.min(openTotalPages, p + 1))}
            />
          </div>

          {/* Kolom Kanan: CLOSED Section (Server-side 33/hal) */}
          <div className="glass-card rounded-xl overflow-hidden border border-emerald-200/90 flex flex-col">
            <div className="px-4 py-3 bg-emerald-50/90 border-b border-emerald-200/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <h2 className="font-display font-extrabold text-sm text-emerald-950">
                    CLOSED — Sudah Selesai ({sectionId})
                  </h2>
                  <p className="text-[0.68rem] text-emerald-800/80">
                    Pekerjaan yang sudah selesai di section {sectionId}
                  </p>
                </div>
              </div>
              <span className="font-mono-tabular font-extrabold text-lg text-emerald-700 px-2.5 py-0.5 rounded-lg bg-white border border-emerald-200">
                {(closedServerPaginated.totalCount ?? stats.closedCount).toLocaleString('id-ID')}
              </span>
            </div>

            {closedServerPaginated.loading && closedDisplayItems.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#64748B] flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                <span>Memuat 33 project closed dari server…</span>
              </div>
            ) : closedDisplayItems.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#64748B]">
                Belum ada item yang berstatus CLOSED di section <strong>{sectionId}</strong>.
              </div>
            ) : (
              <div className="divide-y divide-[#E6EDF7] max-h-[64vh] overflow-y-auto">
                {closedDisplayItems.map((p) => {
                  const secEntry = p.engProdSections[sectionId];
                  const canEdit = p.status === 'sent_to_mkt';
                  return (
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
                              {p.plant} · RFP
                            </span>
                            <ProjectStatusBadge status={p.status} compact />
                          </div>
                          <div className="font-mono-tabular font-bold text-sm text-[#0B162C] mt-0.5 truncate">
                            {p.newAssy}
                          </div>
                          <div className="text-[0.68rem] text-[#64748B]">
                            {p.customer} · {p.model || '—'} · CCT {p.cct || '—'}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setDetailProject(p)}
                            className="h-8 px-2.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Detail
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setActiveCloseProject(p)}
                              className="h-8 px-2.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Edit Remarks
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[0.68rem] text-emerald-800 bg-emerald-50/50 border border-emerald-200/80 rounded-lg px-2.5 py-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">
                            <strong>{secEntry.closedBy || sectionId}</strong>
                            {secEntry.remarks ? `: ${secEntry.remarks}` : ' (tanpa catatan)'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                          {secEntry.photoIds.length > 0 && (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                              <ImageIcon className="w-3 h-3" />
                              {secEntry.photoIds.length}
                            </span>
                          )}
                          <span>{formatDateTimeId(secEntry.closedAtMs)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <ServerPaginationBar
              page={closedServerPaginated.page}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={closedDisplayItems.length}
              totalCount={closedServerPaginated.totalCount}
              totalPages={closedServerPaginated.totalPages}
              hasPrev={closedServerPaginated.hasPrev}
              hasMore={closedServerPaginated.hasMore}
              loading={closedServerPaginated.loading}
              isSearchMode={closedServerPaginated.isSearchMode}
              label="closed"
              onFirst={closedServerPaginated.goFirst}
              onPrev={closedServerPaginated.goPrev}
              onNext={closedServerPaginated.goNext}
              onRefresh={closedServerPaginated.refresh}
            />
          </div>
        </div>
      )}

      <SectionCloseModal
        open={Boolean(activeCloseProject)}
        session={session}
        project={activeCloseProject}
        sectionId={sectionId}
        onClose={() => setActiveCloseProject(null)}
        onSuccess={(msg) => {
          onToast(msg, 'success');
          onDataMutated();
        }}
        onOpenLightbox={onOpenLightbox}
      />

      <ProjectDetailDrawer
        project={detailProject}
        onClose={() => setDetailProject(null)}
        onOpenLightbox={onOpenLightbox}
      />
    </div>
  );
}
