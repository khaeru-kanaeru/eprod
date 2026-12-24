import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Eye, Loader2, MessageSquare, Search, Send, X } from 'lucide-react';
import { BeiSession, LightboxState, ProjectRecord } from '../types/bei';
import {
  compareProjectsByNearestDue,
  evaluateDueStatus,
  formatDateShort,
  formatDateTimeId,
  getTargetDateForQueue,
} from '../utils/bei';
import {
  closeMarketingProject,
  fetchWorkspaceStatusCounts,
  SERVER_PAGE_SIZE,
  WorkspaceStatusCounts,
} from '../services/beiFirestoreService';
import { useServerPaginatedProjects } from '../hooks/useServerPaginatedProjects';
import { ServerPaginationBar } from '../components/ServerPaginationBar';
import { ProjectStatusBadge } from '../components/ProjectStatusBadge';
import { ProjectDetailDrawer } from '../components/ProjectDetailDrawer';
import { QueueViewMode, ViewModeToggle } from '../components/ViewModeToggle';

interface EngMarketingPortalProps {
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

export function EngMarketingPortal({
  session,
  activeQueueProjects,
  mutationVersion = 0,
  onDataMutated,
  onToast,
  onOpenLightbox,
}: EngMarketingPortalProps) {
  const [viewMode, setViewMode] = useState<QueueViewMode>('list');
  const [tab, setTab] = useState<'ready' | 'closed'>('ready');
  const [search, setSearch] = useState('');
  const [sendProject, setSendProject] = useState<ProjectRecord | null>(null);
  const [mktComment, setMktComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [detailProject, setDetailProject] = useState<ProjectRecord | null>(null);
  const [readyPage, setReadyPage] = useState(1);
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

  // CRITICAL RULE: Send PL to Marketing ONLY sees items already closed by ENG Breakdown!
  const readyInActive = useMemo(
    () => activeQueueProjects.filter((p) => p.status === 'close_breakdown'),
    [activeQueueProjects]
  );

  const sentInActiveCount = useMemo(
    () => activeQueueProjects.filter((p) => p.status === 'sent_to_mkt').length,
    [activeQueueProjects]
  );

  const q = search.trim().toLowerCase();
  const openList = useMemo(
    () =>
      readyInActive
        .filter((p) => matchesSearchText(p, q))
        .sort((a, b) => compareProjectsByNearestDue(a, b, 'marketing')),
    [readyInActive, q]
  );

  useEffect(() => {
    setReadyPage(1);
  }, [q, tab, viewMode]);

  const readyTotalPages = Math.max(1, Math.ceil(openList.length / SERVER_PAGE_SIZE));
  const pagedOpenList = useMemo(() => {
    const start = (readyPage - 1) * SERVER_PAGE_SIZE;
    return openList.slice(start, start + SERVER_PAGE_SIZE);
  }, [openList, readyPage]);

  // Server-side 33/page pagination for Sent PL (sent_to_mkt + close)
  const closedServerPaginated = useServerPaginatedProjects({
    workspaceId: session.workspaceId,
    enabled: (viewMode === 'list' && tab === 'closed') || viewMode === 'grid',
    pageSize: SERVER_PAGE_SIZE,
    statusIn: ['sent_to_mkt', 'close'],
    searchQuery: search,
    refreshKey: mutationVersion,
  });

  const stats = useMemo(() => {
    const ready = readyInActive.length;
    const overdue = readyInActive.filter(
      (p) => evaluateDueStatus(getTargetDateForQueue(p, 'marketing').iso, false).status === 'overdue'
    ).length;
    const closed = (statusCounts?.sentToMkt ?? sentInActiveCount) + (statusCounts?.close ?? 0);
    return { ready, overdue, closed, total: ready + closed };
  }, [readyInActive, sentInActiveCount, statusCounts]);

  const handleConfirmSend = async () => {
    if (!sendProject) return;
    setSaving(true);
    try {
      await closeMarketingProject(
        session,
        sendProject,
        mktComment,
        session.displayName || 'Send PL to Marketing'
      );
      const nextMsg =
        sendProject.requestType === 'RFQ'
          ? `Project #${sendProject.no} (RFQ) selesai Send PL to Marketing dan langsung CLOSE TOTAL.`
          : `Project #${sendProject.no} (RFP) selesai Send PL to Marketing dan diteruskan ke antrian ENG Production.`;
      onToast(nextMsg, 'success');
      setSendProject(null);
      setMktComment('');
      onDataMutated();
      closedServerPaginated.refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal menyelesaikan Send PL to Marketing.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const listItems = tab === 'ready' ? pagedOpenList : closedServerPaginated.items;
  const isClosedLoading = tab === 'closed' && closedServerPaginated.loading;

  return (
    <div className="w-full px-4 sm:px-6 py-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-[0.68rem] font-extrabold uppercase tracking-wider text-emerald-700 mb-1.5">
            <Send className="w-3.5 h-3.5" />
            Send PL to Marketing
          </div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#0B162C] tracking-tight">
            Portal Send PL to Marketing
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Hanya menampilkan item yang sudah <strong>CLOSE BREAKDOWN</strong>. Setelah dikirim: <strong>RFP</strong> diteruskan ke <strong>ENG Production (6 section)</strong>, sedangkan <strong>RFQ</strong> langsung <strong>CLOSE TOTAL</strong>. Diurutkan dari due date terdekat.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50">
            <div className="text-[0.62rem] font-extrabold uppercase text-indigo-700">Antri Send PL</div>
            <div className="font-display font-extrabold text-xl font-mono-tabular text-indigo-700 leading-none mt-0.5">
              {stats.ready.toLocaleString('id-ID')}
            </div>
          </div>
          {stats.overdue > 0 && (
            <div className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50">
              <div className="text-[0.62rem] font-extrabold uppercase text-rose-700">Lewat Deadline</div>
              <div className="font-display font-extrabold text-xl font-mono-tabular text-rose-700 leading-none mt-0.5">
                {stats.overdue.toLocaleString('id-ID')}
              </div>
            </div>
          )}
          <div className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50">
            <div className="text-[0.62rem] font-extrabold uppercase text-emerald-700">Sudah Dikirim</div>
            <div className="font-display font-extrabold text-xl font-mono-tabular text-emerald-700 leading-none mt-0.5">
              {stats.closed.toLocaleString('id-ID')}
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="glass-card rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
        {viewMode === 'list' ? (
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EEF3FA] border border-[#D8E2F0]">
            <button
              type="button"
              onClick={() => setTab('ready')}
              className={`h-8 px-3 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                tab === 'ready'
                  ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
                  : 'text-[#3B4B68] hover:text-[#0B162C]'
              }`}
            >
              Open · Siap Send PL ({stats.ready.toLocaleString('id-ID')})
            </button>
            <button
              type="button"
              onClick={() => setTab('closed')}
              className={`h-8 px-3 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                tab === 'closed'
                  ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
                  : 'text-[#3B4B68] hover:text-[#0B162C]'
              }`}
            >
              Terkirim ({stats.closed.toLocaleString('id-ID')})
            </button>
          </div>
        ) : (
          <div className="text-xs font-semibold text-[#3B4B68] flex flex-wrap items-center gap-2 px-1">
            <span>Perbandingan Status Send PL to Marketing:</span>
            <span className="font-mono-tabular font-bold text-indigo-700">
              {openList.length} Antri
            </span>
            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
            <span className="font-mono-tabular font-bold text-emerald-700">
              {(closedServerPaginated.totalCount ?? stats.closed).toLocaleString('id-ID')} Terkirim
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
            <table className="w-full text-left border-collapse min-w-[960px]">
              <thead>
                <tr className="bg-[#F8FAFD] border-b border-[#D8E2F0] text-[0.66rem] font-extrabold uppercase tracking-wider text-[#64748B]">
                  <th className="px-3 py-2.5">No</th>
                  <th className="px-3 py-2.5">Assy No &amp; Customer</th>
                  <th className="px-3 py-2.5">Tipe</th>
                  <th className="px-3 py-2.5">Due Date / ETD</th>
                  <th className="px-3 py-2.5">Close Breakdown</th>
                  <th className="px-3 py-2.5">Send PL to MKT</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EDF7] text-xs">
                {isClosedLoading && listItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-[#64748B]">
                      <div className="inline-flex items-center gap-2 font-semibold">
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                        Memuat 33 riwayat Send PL dari server…
                      </div>
                    </td>
                  </tr>
                ) : listItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-[#64748B]">
                      {tab === 'ready'
                        ? 'Belum ada item yang berstatus CLOSE BREAKDOWN untuk Send PL to Marketing.'
                        : 'Belum ada riwayat item yang sudah dikirim.'}
                    </td>
                  </tr>
                ) : (
                  listItems.map((p) => {
                    const isSent = p.status === 'sent_to_mkt' || p.status === 'close';
                    const target = getTargetDateForQueue(p, 'marketing');
                    const due = evaluateDueStatus(target.iso, isSent);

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
                        <td className="px-3 py-3">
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
                            <span className="text-[#94A3B8]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono-tabular text-[0.68rem] text-[#3B4B68] whitespace-nowrap">
                          <div>{formatDateTimeId(p.breakdownClosedAtMs)}</div>
                          <div className="text-[#64748B]">{p.breakdownClosedBy}</div>
                        </td>
                        <td className="px-3 py-3 font-mono-tabular text-[0.68rem] text-emerald-700 whitespace-nowrap">
                          {p.sentToMktAtMs ? (
                            <>
                              <div className="font-bold">{formatDateTimeId(p.sentToMktAtMs)}</div>
                              <div className="text-[#64748B]">{p.mktClosedBy}</div>
                            </>
                          ) : (
                            <span className="text-[#64748B]">Menunggu kirim</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <ProjectStatusBadge status={p.status} />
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
                            {p.status === 'close_breakdown' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSendProject(p);
                                  setMktComment(p.mktComment || '');
                                }}
                                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-display font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Send PL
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

          {tab === 'ready' ? (
            <ServerPaginationBar
              page={readyPage}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={pagedOpenList.length}
              totalCount={openList.length}
              totalPages={readyTotalPages}
              hasPrev={readyPage > 1}
              hasMore={readyPage < readyTotalPages}
              isSearchMode={Boolean(q)}
              label="siap Sent MKT"
              onFirst={() => setReadyPage(1)}
              onPrev={() => setReadyPage((p) => Math.max(1, p - 1))}
              onNext={() => setReadyPage((p) => Math.min(readyTotalPages, p + 1))}
            />
          ) : (
            <ServerPaginationBar
              page={closedServerPaginated.page}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={closedServerPaginated.items.length}
              totalCount={closedServerPaginated.totalCount}
              totalPages={closedServerPaginated.totalPages}
              hasPrev={closedServerPaginated.hasPrev}
              hasMore={closedServerPaginated.hasMore}
              loading={closedServerPaginated.loading}
              isSearchMode={closedServerPaginated.isSearchMode}
              label="closed total"
              onFirst={closedServerPaginated.goFirst}
              onPrev={closedServerPaginated.goPrev}
              onNext={closedServerPaginated.goNext}
              onRefresh={closedServerPaginated.refresh}
            />
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* Kolom Kiri: OPEN Marketing */}
          <div className="glass-card rounded-xl overflow-hidden border border-indigo-200/90 flex flex-col">
            <div className="px-4 py-3 bg-indigo-50/90 border-b border-indigo-200/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                <div>
                  <h2 className="font-display font-extrabold text-sm text-indigo-950">
                    OPEN — Siap Send PL to Marketing
                  </h2>
                  <p className="text-[0.68rem] text-indigo-800/80">
                    Diurutkan dari due date terdekat (RFP lanjut ENG Prod, RFQ Close Total)
                  </p>
                </div>
              </div>
              <span className="font-mono-tabular font-extrabold text-lg text-indigo-700 px-2.5 py-0.5 rounded-lg bg-white border border-indigo-200">
                {openList.length}
              </span>
            </div>

            {pagedOpenList.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#64748B]">
                Tidak ada antrian OPEN untuk Send PL to Marketing.
              </div>
            ) : (
              <div className="divide-y divide-[#E6EDF7] max-h-[64vh] overflow-y-auto">
                {pagedOpenList.map((p) => {
                  const target = getTargetDateForQueue(p, 'marketing');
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
                              {target.label ? `${target.label}: ${formatDateShort(target.iso)}` : '—'}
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
                          <button
                            type="button"
                            onClick={() => {
                              setSendProject(p);
                              setMktComment(p.mktComment || '');
                            }}
                            className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-display font-bold inline-flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Send PL
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <ServerPaginationBar
              page={readyPage}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={pagedOpenList.length}
              totalCount={openList.length}
              totalPages={readyTotalPages}
              hasPrev={readyPage > 1}
              hasMore={readyPage < readyTotalPages}
              isSearchMode={Boolean(q)}
              label="siap MKT"
              onFirst={() => setReadyPage(1)}
              onPrev={() => setReadyPage((p) => Math.max(1, p - 1))}
              onNext={() => setReadyPage((p) => Math.min(readyTotalPages, p + 1))}
            />
          </div>

          {/* Kolom Kanan: CLOSED Marketing (Server-side 33/hal) */}
          <div className="glass-card rounded-xl overflow-hidden border border-emerald-200/90 flex flex-col">
            <div className="px-4 py-3 bg-emerald-50/90 border-b border-emerald-200/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <h2 className="font-display font-extrabold text-sm text-emerald-950">
                    TERKIRIM — Sudah Send PL to Marketing
                  </h2>
                  <p className="text-[0.68rem] text-emerald-800/80">
                    Mencakup item Antri ENG Production (RFP) &amp; Close Total
                  </p>
                </div>
              </div>
              <span className="font-mono-tabular font-extrabold text-lg text-emerald-700 px-2.5 py-0.5 rounded-lg bg-white border border-emerald-200">
                {(closedServerPaginated.totalCount ?? stats.closed).toLocaleString('id-ID')}
              </span>
            </div>

            {closedServerPaginated.loading && closedServerPaginated.items.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#64748B] flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                <span>Memuat 33 project Close Total dari server…</span>
              </div>
            ) : closedServerPaginated.items.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-[#64748B]">
                Belum ada riwayat project yang CLOSE TOTAL.
              </div>
            ) : (
              <div className="divide-y divide-[#E6EDF7] max-h-[64vh] overflow-y-auto">
                {closedServerPaginated.items.map((p) => (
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
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[0.68rem] text-emerald-800 bg-emerald-50/50 border border-emerald-200/80 rounded-lg px-2.5 py-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <MessageSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">
                          <strong>{p.mktClosedBy || 'Send PL to Marketing'}</strong>
                          {p.mktComment ? `: ${p.mktComment}` : ' · PL terkirim'}
                        </span>
                      </div>
                      <span className="font-mono-tabular shrink-0">{formatDateTimeId(p.sentToMktAtMs)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <ServerPaginationBar
              page={closedServerPaginated.page}
              pageSize={SERVER_PAGE_SIZE}
              itemCountOnPage={closedServerPaginated.items.length}
              totalCount={closedServerPaginated.totalCount}
              totalPages={closedServerPaginated.totalPages}
              hasPrev={closedServerPaginated.hasPrev}
              hasMore={closedServerPaginated.hasMore}
              loading={closedServerPaginated.loading}
              isSearchMode={closedServerPaginated.isSearchMode}
              label="terkirim"
              onFirst={closedServerPaginated.goFirst}
              onPrev={closedServerPaginated.goPrev}
              onNext={closedServerPaginated.goNext}
              onRefresh={closedServerPaginated.refresh}
            />
          </div>
        </div>
      )}

      {/* Confirm Send PL to Marketing Modal */}
      {sendProject && (
        <div
          className="fixed inset-0 z-100 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden shadow-xl animate-modal-enter">
            <div className="px-5 py-3.5 bg-gradient-to-r from-[#065F46] via-[#059669] to-[#10B981] text-white border-b border-emerald-900/20 flex items-center justify-between gap-2">
              <div>
                <div className="text-[0.66rem] font-extrabold uppercase tracking-wider text-emerald-100">
                  {sendProject.requestType === 'RFP'
                    ? 'Teruskan ke ENG Production'
                    : 'Konfirmasi Close Total'}
                </div>
                <h2 className="font-display font-extrabold text-base text-white">
                  Send PL to Marketing — #{sendProject.no}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSendProject(null)}
                aria-label="Tutup"
                className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="p-3 rounded-lg bg-[#F8FAFD] border border-[#D8E2F0] text-xs">
                <div className="font-mono-tabular font-bold text-[#0B162C]">{sendProject.newAssy}</div>
                <div className="text-[#64748B] mt-0.5">
                  {sendProject.customer} • {sendProject.model || '—'} • {sendProject.requestType}
                </div>
              </div>
              <div>
                <label className="block text-[0.68rem] font-extrabold uppercase text-[#3B4B68] mb-1">
                  Catatan / Comment (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={mktComment}
                  onChange={(e) => setMktComment(e.target.value)}
                  placeholder="Catatan Send PL to Marketing…"
                  className="w-full p-2.5 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] focus:bg-white focus:border-[#1D6BFF] outline-none text-xs text-[#0B162C]"
                />
              </div>
              <p className="text-[0.68rem] text-[#64748B]">
                {sendProject.requestType === 'RFP' ? (
                  <>
                    Tanggal &amp; jam dicatat otomatis. Karena tipe <strong>RFP</strong>, item akan masuk ke antrian <strong>ENG Production (6 section)</strong>.
                  </>
                ) : (
                  <>
                    Tanggal &amp; jam dicatat otomatis. Karena tipe <strong>RFQ</strong>, status project langsung menjadi <strong>CLOSE TOTAL</strong>.
                  </>
                )}
              </p>
            </div>
            <div className="px-5 py-3.5 border-t border-[#D8E2F0] bg-[#F8FAFD] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSendProject(null)}
                className="h-9 px-3.5 rounded-xl border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmSend()}
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-display font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {saving
                  ? 'Menyimpan…'
                  : sendProject.requestType === 'RFP'
                    ? 'Kirim PL → ENG Prod'
                    : 'Kirim PL & Close Total'}
              </button>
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
