import { ClipboardEvent, ChangeEvent, useEffect, useState } from 'react';
import { CheckCircle2, ImagePlus, Trash2, Upload, X } from 'lucide-react';
import { BeiSession, EngProdSectionId, LightboxState, ProjectRecord } from '../types/bei';
import { compressImageToDataUrl, formatDateShort } from '../utils/bei';
import {
  closeEngProdSection,
  fetchProjectPhoto,
  updateEngProdSectionRemarks,
  uploadProjectPhoto,
} from '../services/beiFirestoreService';

interface PendingPhoto {
  id?: string;
  dataUrl: string;
  caption: string;
}

interface SectionCloseModalProps {
  open: boolean;
  session: BeiSession;
  project: ProjectRecord | null;
  sectionId: EngProdSectionId;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onOpenLightbox: (state: LightboxState) => void;
}

export function SectionCloseModal({
  open,
  session,
  project,
  sectionId,
  onClose,
  onSuccess,
  onOpenLightbox,
}: SectionCloseModalProps) {
  const [remarks, setRemarks] = useState('');
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [processingImg, setProcessingImg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entry = project ? project.engProdSections[sectionId] : null;
  const isAlreadyClosed = entry?.status === 'close';

  useEffect(() => {
    if (!open || !project) return;
    setError(null);
    const secEntry = project.engProdSections[sectionId];
    setRemarks(secEntry?.remarks || '');
    setPhotos([]);

    if (secEntry?.photoIds?.length) {
      setLoadingPhotos(true);
      void Promise.all(
        secEntry.photoIds.map((pid) => fetchProjectPhoto(session.workspaceId, pid))
      )
        .then((res) => {
          setPhotos(
            res
              .filter((p): p is NonNullable<typeof p> => Boolean(p))
              .map((p) => ({ id: p.id, dataUrl: p.dataUrl, caption: p.caption }))
          );
        })
        .catch(() => {
          setError('Sebagian lampiran gambar gagal dimuat.');
        })
        .finally(() => setLoadingPhotos(false));
    }
  }, [open, project, sectionId, session.workspaceId]);

  if (!open || !project) return null;

  const addImageBlob = async (blob: Blob) => {
    if (photos.length >= 5) {
      setError('Maksimal 5 lampiran gambar per section.');
      return;
    }
    setProcessingImg(true);
    setError(null);
    try {
      const dataUrl = await compressImageToDataUrl(blob);
      setPhotos((prev) => [
        ...prev,
        { dataUrl, caption: `${sectionId} — ${project.newAssy}` },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    } finally {
      setProcessingImg(false);
    }
  };

  const handlePaste = (e: ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].type.startsWith('image/')) {
        const blob = items[i].getAsFile();
        if (blob) {
          e.preventDefault();
          void addImageBlob(blob);
        }
      }
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach((f) => {
      if (f.type.startsWith('image/')) {
        void addImageBlob(f);
      }
    });
    e.target.value = '';
  };

  const handleRemovePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const finalPhotoIds: string[] = [];
      for (const p of photos) {
        if (p.id) {
          finalPhotoIds.push(p.id);
        } else {
          const newId = await uploadProjectPhoto(
            session,
            project.id,
            sectionId,
            p.dataUrl,
            p.caption
          );
          finalPhotoIds.push(newId);
        }
      }

      if (isAlreadyClosed) {
        await updateEngProdSectionRemarks(session, project, sectionId, remarks, finalPhotoIds);
        onSuccess(`Remarks section ${sectionId} diperbarui untuk #${project.no}.`);
      } else {
        await closeEngProdSection(
          session,
          project,
          sectionId,
          remarks,
          finalPhotoIds,
          session.displayName || sectionId
        );
        onSuccess(`Section ${sectionId} berhasil CLOSE untuk #${project.no} (${project.newAssy}).`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan status section.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-100 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onPaste={handlePaste}
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[92vh] overflow-hidden shadow-xl flex flex-col animate-modal-enter">
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#0B162C] via-[#1D6BFF] to-[#00A8E8] text-white border-b border-blue-900/20 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[0.66rem] font-extrabold uppercase tracking-wider text-sky-200">
              {sectionId} • Project #{project.no}
            </div>
            <h2 className="font-display font-extrabold text-base text-white truncate">
              {isAlreadyClosed ? 'Perbarui Remarks & Lampiran' : 'Close Section'} — {project.newAssy}
            </h2>
            <div className="text-[0.7rem] text-white/85 truncate">
              {project.customer} • {project.model || '—'} • {project.plant}
              {entry?.startPlanDate ? ` • Start Plan: ${formatDateShort(entry.startPlanDate)}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-xs font-bold text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-[0.7rem] font-extrabold uppercase tracking-wider text-[#3B4B68] mb-1.5">
              Remarks / Catatan (Opsional)
            </label>
            <textarea
              rows={4}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Tulis catatan hasil drawing, revisi, atau keterangan lain… Anda juga dapat langsung menekan Ctrl+V untuk menempel gambar."
              className="w-full p-3 rounded-xl border border-[#D8E2F0] bg-[#F8FAFD] focus:bg-white focus:border-[#1D6BFF] focus:ring-2 focus:ring-blue-500/20 outline-none text-sm text-[#0B162C] resize-y"
            />
          </div>

          {/* Ctrl+V Image Drop Zone */}
          <div className="rounded-xl border-2 border-dashed border-[#B9C9E0] bg-[#F8FAFD] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#3B4B68]">
                <ImagePlus className="w-4 h-4 text-[#1D6BFF]" />
                <span>Lampiran Gambar — Tekan Ctrl+V atau Upload ({photos.length}/5)</span>
              </div>
              <label className="h-8 px-3 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#0B162C] inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-[#1D6BFF]" />
                Pilih File
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleFileChange}
                />
              </label>
            </div>

            {processingImg && (
              <div className="text-xs font-semibold text-[#1D6BFF]">
                Mengompresi & menyiapkan gambar…
              </div>
            )}

            {loadingPhotos && (
              <div className="text-xs font-semibold text-[#64748B]">Memuat lampiran tersimpan…</div>
            )}

            {photos.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {photos.map((photo, idx) => (
                  <div
                    key={photo.id || `new-${idx}`}
                    className="relative group rounded-lg overflow-hidden border border-[#D8E2F0] bg-white aspect-video"
                  >
                    <img
                      src={photo.dataUrl}
                      alt={photo.caption}
                      onClick={() =>
                        onOpenLightbox({
                          src: photo.dataUrl,
                          caption: `${sectionId} — ${project.newAssy}`,
                        })
                      }
                      className="w-full h-full object-cover cursor-zoom-in"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(idx)}
                      title="Hapus gambar"
                      className="absolute top-1.5 right-1.5 p-1 rounded-md bg-slate-900/75 text-white hover:bg-red-600 cursor-pointer opacity-90 group-hover:opacity-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-4 text-xs text-[#64748B]">
                Belum ada gambar. Screenshot lalu tekan{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#D8E2F0] font-mono-tabular font-bold text-[#0B162C]">
                  Ctrl + V
                </kbd>{' '}
                di mana saja pada dialog ini.
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#D8E2F0] bg-[#F8FAFD] flex items-center justify-between gap-3">
          <div className="text-[0.68rem] text-[#64748B]">
            Tanggal & jam {isAlreadyClosed ? 'update' : 'close'} dicatat otomatis.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-xl border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving || processingImg}
              onClick={() => void handleSave()}
              className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-display font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving
                ? 'Menyimpan…'
                : isAlreadyClosed
                  ? 'Simpan Remarks'
                  : 'Close Section Sekarang'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
