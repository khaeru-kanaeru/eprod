import { AlertTriangle, Trash2, X } from 'lucide-react';
import { DraftItem, Ticket } from '../types/ngflow';

export type DeleteConfirmRequest =
  | { kind: 'trash'; ticket: Ticket }
  | { kind: 'permanent'; ticket: Ticket }
  | { kind: 'empty_trash'; count: number }
  | { kind: 'clear_sample'; count: number; ticketIds: string[] }
  | { kind: 'draft'; draft: DraftItem };

interface ConfirmDeleteModalProps {
  request: DeleteConfirmRequest | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({
  request,
  deleting,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  if (!request) return null;

  let title = 'Hapus Pesan?';
  let description = '';
  let confirmLabel = 'Ya, Hapus';
  let busyLabel = 'Menghapus...';
  let previewHeader = '';
  let previewBody = '';

  if (request.kind === 'trash') {
    const { ticket } = request;
    title = 'Pindahkan ke Kotak Sampah?';
    description =
      'Pesan NG ini akan dihapus dari Kotak Masuk / Kotak Keluar dan dipindahkan ke Kotak Sampah. Anda masih bisa memulihkannya nanti.';
    confirmLabel = 'Ya, Hapus ke Sampah';
    busyLabel = 'Memindahkan...';
    previewHeader = `${ticket.assyNo} · ${ticket.cctNo}${ticket.wpNo ? ` · WP ${ticket.wpNo}` : ''}`;
    previewBody = ticket.rawText;
  } else if (request.kind === 'permanent') {
    const { ticket } = request;
    title = 'Hapus Pesan Permanen?';
    description =
      'Pesan NG berikut akan dihapus secara permanen dari Kotak Sampah dan tidak akan muncul lagi di ruang kerja tim.';
    confirmLabel = 'Ya, Hapus Permanen';
    busyLabel = 'Menghapus...';
    previewHeader = `${ticket.assyNo} · ${ticket.cctNo}${ticket.wpNo ? ` · WP ${ticket.wpNo}` : ''}`;
    previewBody = ticket.rawText;
  } else if (request.kind === 'empty_trash') {
    title = 'Kosongkan Kotak Sampah?';
    description = `Seluruh ${request.count} pesan di dalam Kotak Sampah akan dihapus secara permanen dari ruang kerja tim.`;
    confirmLabel = 'Ya, Kosongkan Sampah';
    busyLabel = 'Mengosongkan...';
  } else if (request.kind === 'clear_sample') {
    title = 'Hapus Semua Data Contoh?';
    description = `Seluruh ${request.count} pesan data contoh di ruang kerja ini (termasuk di kotak masuk, selesai, maupun sampah) akan dihapus secara permanen.`;
    confirmLabel = 'Ya, Hapus Semua Data Contoh';
    busyLabel = 'Menghapus...';
  } else {
    const { draft } = request;
    title = 'Hapus Draf Pesan?';
    description = 'Draf laporan NG ini akan dihapus permanen dari daftar draf di perangkat Anda.';
    confirmLabel = 'Ya, Hapus Draf';
    busyLabel = 'Menghapus...';
    previewHeader = `${draft.assyNo || '(No. Assy)'} · ${draft.cctNo || '(CCT)'}${draft.wpNo ? ` · WP ${draft.wpNo}` : ''}`;
    previewBody = draft.rawText.trim() || 'Belum ada isi keluhan...';
  }

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 z-120 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirmDeleteTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onCancel();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden shadow-xl animate-modal-enter">
        <div className="px-5 py-4 bg-gradient-to-r from-[#991B1B] via-[#DC2626] to-[#EF4444] text-white border-b border-red-800/30 flex items-center justify-between gap-3">
          <h2
            id="confirmDeleteTitle"
            className="text-base font-extrabold text-white inline-flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-white shrink-0" />
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            aria-label="Batal"
            className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#991B1B] rounded-lg cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-sm text-slate-700 leading-relaxed">{description}</p>
          {previewHeader && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="font-mono-tabular text-xs font-semibold text-slate-900">
                {previewHeader}
              </div>
              <p className="text-xs text-slate-600 line-clamp-2">{previewBody}</p>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg cursor-pointer inline-flex items-center gap-1.5 hover:bg-red-700 disabled:opacity-60 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            {deleting ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
