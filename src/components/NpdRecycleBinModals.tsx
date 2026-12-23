import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  Loader2,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ProjectRecord } from '../types/bei';
import { formatDateShort, formatDateTimeId } from '../utils/bei';
import { SERVER_PAGE_SIZE } from '../services/beiFirestoreService';
import { useServerPaginatedProjects } from '../hooks/useServerPaginatedProjects';
import { ServerPaginationBar } from './ServerPaginationBar';
import { ProjectStatusBadge } from './ProjectStatusBadge';

interface ConfirmDeleteProjectModalProps {
  project: ProjectRecord | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: (project: ProjectRecord) => void;
}

export function ConfirmDeleteProjectModal({
  project,
  deleting,
  onCancel,
  onConfirm,
}: ConfirmDeleteProjectModalProps) {
  useEffect(() => {
    if (!project) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [project, deleting, onCancel]);

  if (!project) return null;

  return (
    <div
      className="fixed inset-0 z-120 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirmDeleteProjectTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onCancel();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl animate-modal-enter my-auto">
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#7F1D1D] via-[#B91C1C] to-[#DC2626] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-100 shrink-0" />
            <h2
              id="confirmDeleteProjectTitle"
              className="font-display font-extrabold text-sm sm:text-base text-white truncate"
            >
              Pindahkan ke Recycle Bin?
            </h2>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            aria-label="Tutup"
            className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-[#3B4B68] leading-relaxed">
            Project berikut akan dipindahkan ke <strong className="text-[#0B162C]">Recycle Bin</strong> dan disembunyikan dari seluruh antrian aktif, Monitoring, serta Dashboard. Anda masih bisa memulihkannya kapan saja atau menghapusnya permanen dari Recycle Bin.
          </p>

          <div className="p-3.5 rounded-xl bg-[#F8FAFD] border border-[#D8E2F0] space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular font-extrabold text-sm text-[#1D6BFF]">
                  #{project.no}
                </span>
                <span className="text-xs font-bold text-[#3B4B68]">
                  {project.plant} · {project.requestType}
                </span>
              </div>
              <ProjectStatusBadge status={project.status} compact />
            </div>

            <div>
              <div className="font-mono-tabular font-extrabold text-sm text-[#0B162C]">
                {project.newAssy}
              </div>
              {project.oldAssy && (
                <div className="text-[0.68rem] font-mono-tabular text-[#64748B]">
                  Old Assy: {project.oldAssy}
                </div>
              )}
            </div>

            <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-1 border-t border-[#E6EDF7]">
              <span className="font-semibold text-[#0B162C]">{project.customer}</span>
              <span>·</span>
              <span>{project.model || '—'}</span>
              <span>·</span>
              <span className="font-mono-tabular">Order: {formatDateShort(project.orderDate)}</span>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#D8E2F0] bg-[#F8FAFD] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="h-9 px-4 rounded-xl border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => onConfirm(project)}
            className="h-9 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-display font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>{deleting ? 'Memindahkan…' : 'Pindahkan ke Recycle Bin'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface RecycleBinModalProps {
  open: boolean;
  workspaceId: string;
  deletedCount: number;
  refreshKey?: number | string;
  busyId: string | null;
  emptying: boolean;
  onClose: () => void;
  onRestore: (project: ProjectRecord) => Promise<void> | void;
  onPermanentDelete: (project: ProjectRecord) => Promise<void> | void;
  onEmptyBin: (visibleIds: string[]) => Promise<void> | void;
}

export function RecycleBinModal({
  open,
  workspaceId,
  deletedCount,
  refreshKey = 0,
  busyId,
  emptying,
  onClose,
  onRestore,
  onPermanentDelete,
  onEmptyBin,
}: RecycleBinModalProps) {
  const [search, setSearch] = useState('');
  const [confirmPermanentId, setConfirmPermanentId] = useState<string | null>(null);
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false);

  const paginatedDeleted = useServerPaginatedProjects({
    workspaceId,
    enabled: open,
    isDeleted: true,
    sortBy: 'deleted_desc',
    pageSize: SERVER_PAGE_SIZE,
    searchQuery: '',
    refreshKey,
  });

  useEffect(() => {
    if (!open) {
      setSearch('');
      setConfirmPermanentId(null);
      setConfirmEmptyOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyId && !emptying) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busyId, emptying, onClose]);

  const q = search.trim().toLowerCase();
  const filtered = q
    ? paginatedDeleted.items.filter(
        (p) =>
          String(p.no).includes(q) ||
          p.newAssy.toLowerCase().includes(q) ||
          p.oldAssy.toLowerCase().includes(q) ||
          p.customer.toLowerCase().includes(q) ||
          p.model.toLowerCase().includes(q) ||
          p.pic.toLowerCase().includes(q)
      )
    : paginatedDeleted.items;

  if (!open) return null;

  const effectiveTotal = paginatedDeleted.totalCount ?? deletedCount;

  return (
    <div
      className="fixed inset-0 z-110 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recycleBinModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyId && !emptying) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden shadow-2xl flex flex-col animate-modal-enter my-auto">
        <div className="px-5 py-4 bg-gradient-to-r from-[#0B162C] via-[#1E293B] to-[#334155] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4 text-red-300" />
            </div>
            <div className="min-w-0">
              <h2
                id="recycleBinModalTitle"
                className="font-display font-extrabold text-base sm:text-lg text-white truncate"
              >
                Recycle Bin ({effectiveTotal})
              </h2>
              <p className="text-[0.7rem] text-slate-300 truncate">
                Dimuat bertahap 33 item/halaman dari server — pulihkan atau hapus permanen
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={Boolean(busyId) || emptying}
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-5 py-3 bg-[#F8FAFD] border-b border-[#D8E2F0] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="relative flex-1 min-w-[210px] max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter halaman ini: No, Assy, Customer, Model…"
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D8E2F0] bg-white focus:border-[#1D6BFF] outline-none text-xs text-[#0B162C]"
            />
          </div>

          {effectiveTotal > 0 && (
            <div className="flex items-center gap-2">
              {confirmEmptyOpen ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-red-200 bg-red-50">
                  <span className="text-xs font-bold text-red-900 whitespace-nowrap">
                    Hapus permanen semua ({effectiveTotal})?
                  </span>
                  <button
                    type="button"
                    disabled={emptying}
                    onClick={() => {
                      setConfirmEmptyOpen(false);
                      void onEmptyBin(paginatedDeleted.items.map((item) => item.id));
                    }}
                    className="h-7 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {emptying ? 'Menghapus…' : 'Ya, Kosongkan'}
                  </button>
                  <button
                    type="button"
                    disabled={emptying}
                    onClick={() => setConfirmEmptyOpen(false)}
                    className="h-7 px-2.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-slate-100 text-xs font-bold text-[#3B4B68] cursor-pointer whitespace-nowrap"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(busyId) || emptying}
                  onClick={() => {
                    setConfirmPermanentId(null);
                    setConfirmEmptyOpen(true);
                  }}
                  className="h-9 px-3 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-xs font-bold text-red-600 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Kosongkan Recycle Bin</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-white">
          {paginatedDeleted.loading && paginatedDeleted.items.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#1D6BFF] mx-auto" />
              <p className="text-xs font-semibold text-[#64748B]">Memuat data Recycle Bin…</p>
            </div>
          ) : effectiveTotal === 0 && paginatedDeleted.items.length === 0 ? (
            <div className="py-12 text-center space-y-2.5">
              <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
                <ArchiveRestore className="w-5 h-5" />
              </div>
              <div className="font-display font-bold text-base text-[#0B162C]">
                Recycle Bin Kosong
              </div>
              <p className="text-xs text-[#64748B] max-w-sm mx-auto">
                Tidak ada project yang dihapus saat ini. Project yang Anda hapus dari antrian akan muncul di sini sebelum dihapus permanen.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              Tidak ada project terhapus di halaman ini yang cocok dengan &ldquo;{search}&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-[#E6EDF7] border border-[#D8E2F0] rounded-xl overflow-hidden">
              {filtered.map((p) => {
                const isBusy = busyId === p.id || emptying;
                const isConfirming = confirmPermanentId === p.id;
                return (
                  <div
                    key={p.id}
                    className="p-3.5 sm:px-4 bg-white hover:bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-extrabold text-[#1D6BFF]">
                          #{p.no}
                        </span>
                        <span className="font-bold text-[#3B4B68]">
                          {p.plant} · {p.requestType}
                        </span>
                        <ProjectStatusBadge status={p.status} compact />
                        <span className="text-[0.68rem] font-mono-tabular text-[#64748B]">
                          Dihapus {formatDateTimeId(p.deletedAtMs)}
                        </span>
                      </div>

                      <div className="font-mono-tabular font-bold text-sm text-[#0B162C] truncate">
                        {p.newAssy}
                        {p.oldAssy ? (
                          <span className="text-xs font-normal text-[#64748B] ml-2">
                            (Old: {p.oldAssy})
                          </span>
                        ) : null}
                      </div>

                      <div className="text-[0.7rem] text-[#64748B] truncate">
                        <strong className="text-[#0B162C]">{p.customer}</strong>
                        {p.model ? ` · ${p.model}` : ''}
                        {p.pic ? ` · PIC: ${p.pic}` : ''}
                        {p.orderDate ? ` · Order ${formatDateShort(p.orderDate)}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isConfirming ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-red-200 bg-red-50">
                          <span className="text-[0.7rem] font-bold text-red-900 whitespace-nowrap">
                            Yakin hapus permanen?
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setConfirmPermanentId(null);
                              void onPermanentDelete(p);
                            }}
                            className="h-7 px-2.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmPermanentId(null)}
                            className="h-7 px-2 rounded-md border border-[#D8E2F0] bg-white hover:bg-slate-100 text-xs font-bold text-[#3B4B68] cursor-pointer whitespace-nowrap"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void onRestore(p)}
                            className="h-8 px-3 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                            <span>{busyId === p.id ? 'Memulihkan…' : 'Pulihkan'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setConfirmEmptyOpen(false);
                              setConfirmPermanentId(p.id);
                            }}
                            className="h-8 px-3 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Hapus Permanen</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {(effectiveTotal > 0 || paginatedDeleted.items.length > 0) && (
          <ServerPaginationBar
            page={paginatedDeleted.page}
            pageSize={SERVER_PAGE_SIZE}
            itemCountOnPage={paginatedDeleted.items.length}
            totalCount={paginatedDeleted.totalCount}
            totalPages={paginatedDeleted.totalPages}
            hasPrev={paginatedDeleted.hasPrev}
            hasMore={paginatedDeleted.hasMore}
            loading={paginatedDeleted.loading}
            label="item terhapus"
            onFirst={paginatedDeleted.goFirst}
            onPrev={paginatedDeleted.goPrev}
            onNext={paginatedDeleted.goNext}
            onRefresh={paginatedDeleted.refresh}
          />
        )}

        <div className="px-5 py-3 border-t border-[#D8E2F0] bg-[#F8FAFD] flex items-center justify-between gap-3 shrink-0">
          <span className="text-[0.7rem] text-[#64748B]">
            Penghapusan permanen tidak dapat dibatalkan.
          </span>
          <button
            type="button"
            disabled={Boolean(busyId) || emptying}
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
