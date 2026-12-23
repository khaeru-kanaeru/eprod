import { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  FileEdit,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  BeiSession,
  LightboxState,
  NpdProjectInput,
  ProjectRecord,
  ProjectStatus,
} from '../types/bei';
import { formatDateShort } from '../utils/bei';
import {
  BeiProjectDraft,
  deleteBeiDraft,
  DraftAutoReason,
  loadBeiDrafts,
  saveBeiDraft,
} from '../utils/beiDrafts';
import {
  clearAllSampleProjects,
  createBeiProject,
  createBeiProjectsBatch,
  emptyRecycleBin,
  fetchProjectsServerPage,
  fetchWorkspaceStatusCounts,
  permanentDeleteProject,
  restoreDeletedProject,
  SERVER_PAGE_SIZE,
  softDeleteProject,
  updateNpdProject,
  WorkspaceStatusCounts,
} from '../services/beiFirestoreService';
import { useServerPaginatedProjects } from '../hooks/useServerPaginatedProjects';
import { ServerPaginationBar } from '../components/ServerPaginationBar';
import { ProjectStatusBadge } from '../components/ProjectStatusBadge';
import { SectionProgressPills } from '../components/SectionProgressPills';
import { NpdProjectFormModal } from '../components/NpdProjectFormModal';
import { NpdProjectEdgeDock } from '../components/NpdProjectEdgeDock';
import { ProjectDetailDrawer } from '../components/ProjectDetailDrawer';
import {
  ConfirmDeleteProjectModal,
  RecycleBinModal,
} from '../components/NpdRecycleBinModals';

interface NpdPortalProps {
  session: BeiSession;
  activeQueueProjects: ProjectRecord[];
  mutationVersion?: number;
  onDataMutated: () => void;
  onToast: (message: string, type?: 'success' | 'warning' | 'error') => void;
  onOpenLightbox: (state: LightboxState) => void;
}

export function NpdPortal({
  session,
  activeQueueProjects,
  mutationVersion = 0,
  onDataMutated,
  onToast,
  onOpenLightbox,
}: NpdPortalProps) {
  const [search, setSearch] = useState('');
  const [reqFilter, setReqFilter] = useState<'ALL' | 'RFP' | 'RFQ'>('ALL');
  const [plantFilter, setPlantFilter] = useState<'ALL' | 'HE-EXP' | 'HE-DOM'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ProjectStatus>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [formDraftListOpen, setFormDraftListOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectRecord | null>(null);
  const [drafts, setDrafts] = useState<BeiProjectDraft[]>(() =>
    loadBeiDrafts(session.workspaceId)
  );
  const [activeDraft, setActiveDraft] = useState<BeiProjectDraft | null>(null);
  const [detailProject, setDetailProject] = useState<ProjectRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState<ProjectRecord | null>(null);
  const [recycleBinOpen, setRecycleBinOpen] = useState(false);
  const [recycleBusyId, setRecycleBusyId] = useState<string | null>(null);
  const [emptyingBin, setEmptyingBin] = useState(false);
  const [statusCounts, setStatusCounts] = useState<WorkspaceStatusCounts | null>(null);

  useEffect(() => {
    setDrafts(loadBeiDrafts(session.workspaceId));
    // Silently purge any leftover legacy sample-* records once per browser per workspace
    const purgedKey = `eprod_sample_purged_${session.workspaceId}`;
    try {
      if (window.localStorage.getItem(purgedKey) === '1') return;
    } catch {
      // ignore storage errors
    }
    void clearAllSampleProjects(session)
      .then(() => {
        try {
          window.localStorage.setItem(purgedKey, '1');
        } catch {
          // ignore storage errors
        }
      })
      .catch(() => undefined);
  }, [session.workspaceId]);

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

  const paginated = useServerPaginatedProjects({
    workspaceId: session.workspaceId,
    pageSize: SERVER_PAGE_SIZE,
    plant: plantFilter,
    requestType: reqFilter,
    status: statusFilter,
    searchQuery: search,
    refreshKey: mutationVersion,
  });

  const handleSaveDraft = (payload: {
    id?: string;
    mode: 'single' | 'batch';
    form: NpdProjectInput;
    batchRows: BeiProjectDraft['batchRows'];
    reason: DraftAutoReason;
  }): BeiProjectDraft => {
    const res = saveBeiDraft(session.workspaceId, payload);
    setDrafts(res.drafts);
    return res.saved;
  };

  const handleDeleteDraft = (draftId: string) => {
    const next = deleteBeiDraft(session.workspaceId, draftId);
    setDrafts(next);
    if (activeDraft?.id === draftId) {
      setActiveDraft(null);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'q' || e.key === 'Q')) {
        e.preventDefault();
        setEditing(null);
        setActiveDraft(null);
        setFormDraftListOpen(false);
        setFormOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const stats = useMemo(() => {
    if (statusCounts) {
      return {
        total: statusCounts.total,
        rfp: statusCounts.rfp,
        rfq: statusCounts.rfq,
        closeBd: statusCounts.closeBreakdown,
        closed: statusCounts.close,
        deleted: statusCounts.deleted,
      };
    }
    return {
      total: activeQueueProjects.length,
      rfp: activeQueueProjects.filter((p) => p.requestType === 'RFP').length,
      rfq: activeQueueProjects.filter((p) => p.requestType === 'RFQ').length,
      closeBd: activeQueueProjects.filter((p) => p.status === 'close_breakdown').length,
      closed: 0,
      deleted: 0,
    };
  }, [statusCounts, activeQueueProjects]);

  const formSuggestProjects = useMemo(() => {
    const map = new Map<string, ProjectRecord>();
    paginated.items.forEach((p) => map.set(p.id, p));
    activeQueueProjects.forEach((p) => {
      if (!map.has(p.id)) map.set(p.id, p);
    });
    return Array.from(map.values());
  }, [paginated.items, activeQueueProjects]);

  const handleSave = async (input: NpdProjectInput) => {
    if (editing) {
      await updateNpdProject(session, editing.id, input);
      onToast(`Project #${editing.no} berhasil diperbarui.`, 'success');
    } else {
      await createBeiProject(session, input);
      onToast(
        input.requestType === 'RFP'
          ? 'Project RFP ditambahkan ke antrian ENG Production (6 section OPEN).'
          : 'Project RFQ ditambahkan langsung ke antrian ENG Breakdown.',
        'success'
      );
    }
    setEditing(null);
    onDataMutated();
    paginated.refresh();
  };

  const handleSaveBatch = async (inputs: NpdProjectInput[]): Promise<number> => {
    const count = await createBeiProjectsBatch(session, inputs);
    onToast(`${count} project berhasil ditambahkan ke antrian.`, 'success');
    onDataMutated();
    paginated.refresh();
    return count;
  };

  const handleConfirmSoftDelete = async (p: ProjectRecord) => {
    setDeletingId(p.id);
    try {
      await softDeleteProject(session, p.id);
      setConfirmDeleteProject(null);
      if (detailProject?.id === p.id) {
        setDetailProject(null);
      }
      onDataMutated();
      paginated.refresh();
      onToast(`Project #${p.no} dipindahkan ke Recycle Bin.`, 'warning');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menghapus project.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleRestoreProject = async (p: ProjectRecord) => {
    setRecycleBusyId(p.id);
    try {
      await restoreDeletedProject(session, p.id);
      onDataMutated();
      paginated.refresh();
      onToast(`Project #${p.no} berhasil dipulihkan ke antrian.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memulihkan project.', 'error');
    } finally {
      setRecycleBusyId(null);
    }
  };

  const handlePermanentDeleteProject = async (p: ProjectRecord) => {
    setRecycleBusyId(p.id);
    try {
      await permanentDeleteProject(session, p.id);
      onDataMutated();
      onToast(`Project #${p.no} dihapus permanen.`, 'warning');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menghapus permanen.', 'error');
    } finally {
      setRecycleBusyId(null);
    }
  };

  const handleEmptyRecycleBin = async (visibleIds: string[]) => {
    setEmptyingBin(true);
    try {
      let totalDeleted = 0;
      if (visibleIds.length > 0) {
        for (let guard = 0; guard < 30; guard += 1) {
          const page = await fetchProjectsServerPage(session.workspaceId, {
            isDeleted: true,
            sortBy: 'deleted_desc',
            pageSize: SERVER_PAGE_SIZE,
          });
          if (page.items.length === 0) break;
          totalDeleted += await emptyRecycleBin(
            session,
            page.items.map((item) => item.id)
          );
          if (!page.hasMore) break;
        }
      }
      onDataMutated();
      onToast(`${totalDeleted} project di Recycle Bin dihapus permanen.`, 'warning');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mengosongkan Recycle Bin.', 'error');
    } finally {
      setEmptyingBin(false);
    }
  };

  const dockVisible =
    !formOpen && !detailProject && !confirmDeleteProject && !recycleBinOpen;

  return (
    <div className="w-full pl-4 sm:pl-6 pr-[76px] sm:pr-[86px] py-5 space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#0B162C] tracking-tight">
            Portal NPD — Antrian Input Project
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Input detail project &amp; jadwal request drawing. Item RFP otomatis membuka 6 section ENG Production.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRecycleBinOpen(true)}
            className={`h-10 px-3.5 rounded-lg border font-display font-bold text-xs inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              stats.deleted > 0
                ? 'border-red-200 bg-red-50 hover:bg-red-100 text-red-800'
                : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
            }`}
            title="Lihat & pulihkan project yang dipindahkan ke Recycle Bin"
          >
            <Trash2 className="w-4 h-4 text-red-600" />
            <span>Recycle Bin ({stats.deleted})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setActiveDraft(null);
              setFormDraftListOpen(true);
              setFormOpen(true);
            }}
            className={`h-10 px-3.5 rounded-lg border font-display font-bold text-xs inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              drafts.length > 0
                ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900'
                : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
            }`}
            title="Buka folder Draf & pemulihan otomatis saat koneksi terputus"
          >
            <FileEdit className="w-4 h-4 text-amber-600" />
            <span>Draf ({drafts.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setActiveDraft(null);
              setFormDraftListOpen(false);
              setFormOpen(true);
            }}
            className="h-10 px-4 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-display font-bold text-xs inline-flex items-center gap-2 shadow-sm cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            Input Project Baru
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Antrian', value: stats.total, color: 'text-[#0B162C]' },
          { label: 'Status RFP', value: stats.rfp, color: 'text-orange-600' },
          { label: 'Status RFQ', value: stats.rfq, color: 'text-slate-600' },
          { label: 'Close Breakdown', value: stats.closeBd, color: 'text-indigo-600' },
          { label: 'Close Total', value: stats.closed, color: 'text-emerald-600' },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-card rounded-xl p-3.5">
            <div className="text-[0.66rem] font-extrabold uppercase tracking-wider text-[#64748B]">
              {kpi.label}
            </div>
            <div className={`font-display font-extrabold text-2xl font-mono-tabular mt-1 ${kpi.color}`}>
              {kpi.value.toLocaleString('id-ID')}
            </div>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="glass-card rounded-xl p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari No (contoh: 1448), Assy No, Customer, Model, PIC, RFQ No…"
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] focus:bg-white focus:border-[#1D6BFF] outline-none text-xs text-[#0B162C]"
          />
        </div>
        <select
          value={reqFilter}
          onChange={(e) => setReqFilter(e.target.value as 'ALL' | 'RFP' | 'RFQ')}
          className="h-9 px-3 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-bold text-[#3B4B68] outline-none"
        >
          <option value="ALL">Semua RFP/RFQ</option>
          <option value="RFP">RFP Saja</option>
          <option value="RFQ">RFQ Saja</option>
        </select>
        <select
          value={plantFilter}
          onChange={(e) => setPlantFilter(e.target.value as 'ALL' | 'HE-EXP' | 'HE-DOM')}
          className="h-9 px-3 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-bold text-[#3B4B68] outline-none"
        >
          <option value="ALL">Semua Plant</option>
          <option value="HE-EXP">HE-EXP</option>
          <option value="HE-DOM">HE-DOM</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ProjectStatus)}
          className="h-9 px-3 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] text-xs font-bold text-[#3B4B68] outline-none"
        >
          <option value="ALL">Semua Status</option>
          <option value="open">OPEN</option>
          <option value="in_progress">IN PROGRESS</option>
          <option value="close_breakdown">CLOSE BREAKDOWN</option>
          <option value="close">CLOSE TOTAL</option>
        </select>
      </div>

      {/* Table */}
      <div className="glass-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1060px]">
            <thead>
              <tr className="bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.66rem] font-extrabold uppercase tracking-wider text-[#64748B]">
                <th className="px-3 py-2.5">No</th>
                <th className="px-3 py-2.5">Plant</th>
                <th className="px-3 py-2.5">Assy No (Old / New)</th>
                <th className="px-3 py-2.5">Customer &amp; Model</th>
                <th className="px-3 py-2.5">CCT / Vol</th>
                <th className="px-3 py-2.5">Status Assy</th>
                <th className="px-3 py-2.5">Tanggal</th>
                <th className="px-3 py-2.5">Progress ENG Prod (6 Sec)</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EDF7] text-xs">
              {paginated.loading && paginated.items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-[#64748B]">
                    <div className="inline-flex items-center gap-2 font-semibold">
                      <Loader2 className="w-4 h-4 animate-spin text-[#1D6BFF]" />
                      Memuat 33 project dari server…
                    </div>
                  </td>
                </tr>
              ) : paginated.items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-[#64748B]">
                    {stats.total === 0 ? (
                      <div className="space-y-3">
                        <p>
                          Belum ada project dalam antrian. Klik <strong>Input Project Baru</strong> untuk menambahkan project pertama.
                        </p>
                      </div>
                    ) : (
                      'Tidak ada project yang cocok dengan filter pencarian.'
                    )}
                  </td>
                </tr>
              ) : (
                paginated.items.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setDetailProject(p)}
                    className="hover:bg-[#F4F8FF] cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-3 font-mono-tabular font-extrabold text-[#1D6BFF] whitespace-nowrap">
                      <span>#{p.no}</span>
                    </td>
                    <td className="px-3 py-3 font-bold text-[#3B4B68] whitespace-nowrap">
                      {p.plant}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono-tabular font-bold text-[#0B162C]">
                        {p.newAssy}
                      </div>
                      {p.oldAssy && (
                        <div className="text-[0.66rem] font-mono-tabular text-[#64748B]">
                          Old: {p.oldAssy}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-bold text-[#0B162C]">{p.customer}</div>
                      <div className="text-[0.68rem] text-[#64748B]">
                        {p.model || '—'} {p.pic ? `• PIC: ${p.pic}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono-tabular">
                      <div className="font-bold text-[#0B162C]">{p.cct || '—'}</div>
                      <div className="text-[0.66rem] text-[#64748B]">{p.volume || '—'}</div>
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
                      <div className="text-[0.66rem] text-[#64748B] mt-0.5">
                        {p.changeType} {p.rfqNo ? `• ${p.rfqNo}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono-tabular text-[0.68rem] text-[#3B4B68] whitespace-nowrap">
                      <div>Ord: {formatDateShort(p.orderDate)}</div>
                      <div className="text-[#64748B]">Dwg: {formatDateShort(p.dwgReceived)}</div>
                    </td>
                    <td className="px-3 py-3">
                      <SectionProgressPills
                        requestType={p.requestType}
                        sections={p.engProdSections}
                        compact
                      />
                    </td>
                    <td className="px-3 py-3">
                      <ProjectStatusBadge status={p.status} compact />
                    </td>
                    <td className="px-3 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailProject(p)}
                          title="Lihat detail"
                          className="p-1.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-[#3B4B68] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {p.status !== 'close' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(p);
                                setFormOpen(true);
                              }}
                              title="Edit project"
                              className="p-1.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-blue-50 text-[#1D6BFF] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === p.id}
                              onClick={() => setConfirmDeleteProject(p)}
                              title="Pindahkan ke Recycle Bin"
                              className="p-1.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-red-50 text-red-600 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <ServerPaginationBar
          page={paginated.page}
          pageSize={SERVER_PAGE_SIZE}
          itemCountOnPage={paginated.items.length}
          totalCount={paginated.totalCount}
          totalPages={paginated.totalPages}
          hasPrev={paginated.hasPrev}
          hasMore={paginated.hasMore}
          loading={paginated.loading}
          isSearchMode={paginated.isSearchMode}
          label="project"
          onFirst={paginated.goFirst}
          onPrev={paginated.goPrev}
          onNext={paginated.goNext}
          onRefresh={paginated.refresh}
        />
      </div>

      <NpdProjectFormModal
        open={formOpen}
        workspaceId={session.workspaceId}
        defaultPicName={session.displayName}
        projects={formSuggestProjects}
        editingProject={editing}
        drafts={drafts}
        activeDraft={activeDraft}
        initialDraftListOpen={formDraftListOpen}
        onSelectDraft={(draft) => setActiveDraft(draft)}
        onSaveDraft={handleSaveDraft}
        onDeleteDraft={handleDeleteDraft}
        onToast={onToast}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
          setActiveDraft(null);
          setFormDraftListOpen(false);
        }}
        onSubmit={handleSave}
        onSubmitBatch={handleSaveBatch}
      />

      <ProjectDetailDrawer
        project={detailProject}
        onClose={() => setDetailProject(null)}
        onOpenLightbox={onOpenLightbox}
      />

      <ConfirmDeleteProjectModal
        project={confirmDeleteProject}
        deleting={Boolean(confirmDeleteProject && deletingId === confirmDeleteProject.id)}
        onCancel={() => setConfirmDeleteProject(null)}
        onConfirm={(proj) => void handleConfirmSoftDelete(proj)}
      />

      <RecycleBinModal
        open={recycleBinOpen}
        workspaceId={session.workspaceId}
        deletedCount={stats.deleted}
        refreshKey={mutationVersion}
        busyId={recycleBusyId}
        emptying={emptyingBin}
        onClose={() => setRecycleBinOpen(false)}
        onRestore={(proj) => handleRestoreProject(proj)}
        onPermanentDelete={(proj) => handlePermanentDeleteProject(proj)}
        onEmptyBin={(visibleIds) => handleEmptyRecycleBin(visibleIds)}
      />

      {dockVisible && (
        <NpdProjectEdgeDock
          onOpen={() => {
            setEditing(null);
            setActiveDraft(null);
            setFormDraftListOpen(false);
            setFormOpen(true);
          }}
        />
      )}
    </div>
  );
}
