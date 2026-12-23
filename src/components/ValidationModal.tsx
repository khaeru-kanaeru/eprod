import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Clock,
  MessageSquareWarning,
  Send,
  Tag,
  X,
} from 'lucide-react';
import { Role, Ticket, TicketPriority, ToastType } from '../types/ngflow';
import {
  compressImageFile,
  extractTagsFromText,
  FALLBACK_TAG,
  formatAgingDuration,
  formatDateTime,
  getDeptCategoryFlatList,
  PRIORITY_META,
  TAG_RULES,
} from '../utils/ngflow';
import { TicketStatusMarker } from './TicketStatusMarker';

interface ValidationModalProps {
  ticket: Ticket | null;
  role: Role;
  nowMs: number;
  engPics: string[];
  lastEngPic: string;
  photoCache: Record<string, string>;
  submitting: boolean;
  onEnsurePhoto: (photoId: string) => void;
  onClose: () => void;
  onSaveValidation: (payload: {
    ticketId: string;
    engPic: string;
    engSolution: string;
    tags: string[];
    engPhotoDataUrl: string | null;
    keepExistingEngPhoto: boolean;
  }) => Promise<void>;
  onRequestRevision: (payload: {
    ticketId: string;
    revisionRequestedBy: string;
    revisionNote: string;
  }) => Promise<void>;
  onSubmitClarification: (payload: {
    ticketId: string;
    rawText: string;
    revisionReply: string;
    priority: TicketPriority;
    tags: string[];
    newProdPhotoDataUrl: string | null;
    removeProdPhoto: boolean;
  }) => Promise<void>;
  onZoomImage: (src: string, caption: string) => void;
  onShowToast: (message: string, type?: ToastType) => void;
}

type EngActionMode = 'solve' | 'revision';

export function ValidationModal({
  ticket,
  role,
  nowMs,
  engPics,
  lastEngPic,
  photoCache,
  submitting,
  onEnsurePhoto,
  onClose,
  onSaveValidation,
  onRequestRevision,
  onSubmitClarification,
  onZoomImage,
  onShowToast,
}: ValidationModalProps) {
  // Engineering validation state
  const [engMode, setEngMode] = useState<EngActionMode>('solve');
  const [engPic, setEngPic] = useState('');
  const [engSolution, setEngSolution] = useState('');
  const [tags, setTags] = useState<string[]>([FALLBACK_TAG]);
  const [showTagEditor, setShowTagEditor] = useState(false);
  const [customTag, setCustomTag] = useState('');
  const [engPhotoPreview, setEngPhotoPreview] = useState<string | null>(null);
  const [engPhotoChanged, setEngPhotoChanged] = useState(false);

  // Engineering revision request state
  const [revisionNote, setRevisionNote] = useState('');

  // Production clarification state (for need_info tickets)
  const [clarifyReply, setClarifyReply] = useState('');
  const [clarifyRawText, setClarifyRawText] = useState('');
  const [clarifyPriority, setClarifyPriority] = useState<TicketPriority>('normal');
  const [clarifyNewPhoto, setClarifyNewPhoto] = useState<string | null>(null);
  const [clarifyRemovePhoto, setClarifyRemovePhoto] = useState(false);

  const solutionInputRef = useRef<HTMLTextAreaElement>(null);
  const engFileInputRef = useRef<HTMLInputElement>(null);
  const clarifyFileInputRef = useRef<HTMLInputElement>(null);

  const isProdClarification = Boolean(
    ticket && role === 'produksi' && ticket.status === 'need_info'
  );
  const isProdPendingReadOnly = Boolean(
    ticket && role === 'produksi' && ticket.status === 'pending'
  );
  const isProdSolvedReadOnly = Boolean(
    ticket && role === 'produksi' && ticket.status === 'solved'
  );

  const cachedProdPhoto =
    ticket && ticket.hasProdPhoto && ticket.prodPhotoId ? photoCache[ticket.prodPhotoId] || null : null;
  const cachedEngPhoto =
    ticket && ticket.hasEngPhoto && ticket.engPhotoId ? photoCache[ticket.engPhotoId] || null : null;

  useEffect(() => {
    if (!ticket) return;
    if (ticket.hasProdPhoto && ticket.prodPhotoId && !photoCache[ticket.prodPhotoId]) {
      onEnsurePhoto(ticket.prodPhotoId);
    }
    if (ticket.hasEngPhoto && ticket.engPhotoId && !photoCache[ticket.engPhotoId]) {
      onEnsurePhoto(ticket.engPhotoId);
    }
  }, [ticket, photoCache, onEnsurePhoto]);

  useEffect(() => {
    if (!ticket) return;
    setEngMode('solve');
    setShowTagEditor(false);
    const initialPic = ticket.engPic || ticket.revisionRequestedBy || lastEngPic || '';
    setEngPic(initialPic);
    setEngSolution(ticket.engSolution || '');
    setCustomTag('');
    setTags(
      ticket.tags && ticket.tags.length > 0
        ? [...ticket.tags]
        : extractTagsFromText(ticket.rawText, ticket.prodDept)
    );
    setEngPhotoPreview(cachedEngPhoto);
    setEngPhotoChanged(false);
    setRevisionNote(ticket.revisionNote || '');

    setClarifyReply('');
    setClarifyRawText(ticket.rawText);
    setClarifyPriority(ticket.priority);
    setClarifyNewPhoto(null);
    setClarifyRemovePhoto(false);
  }, [ticket?.id]);

  // Sync loaded engPhoto when cache resolves and user hasn't modified it
  useEffect(() => {
    if (ticket && !engPhotoChanged && cachedEngPhoto && !engPhotoPreview) {
      setEngPhotoPreview(cachedEngPhoto);
    }
  }, [ticket, cachedEngPhoto, engPhotoChanged, engPhotoPreview]);

  useEffect(() => {
    if (!ticket || isProdPendingReadOnly || isProdSolvedReadOnly) return;

    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.includes('image')) {
          const file = items[i].getAsFile();
          if (!file) continue;
          try {
            const compressed = await compressImageFile(file);
            if (isProdClarification) {
              setClarifyNewPhoto(compressed);
              setClarifyRemovePhoto(false);
              onShowToast('Foto klarifikasi Customer siap dilampirkan.', 'success');
            } else if (role === 'engineering' && engMode === 'solve') {
              setEngPhotoPreview(compressed);
              setEngPhotoChanged(true);
              onShowToast('Foto validasi Engineering siap dilampirkan.', 'success');
            }
          } catch (err) {
            onShowToast(err instanceof Error ? err.message : 'Gagal memproses foto.', 'error');
          }
          break;
        }
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [
    ticket,
    role,
    engMode,
    isProdClarification,
    isProdPendingReadOnly,
    isProdSolvedReadOnly,
    onShowToast,
  ]);

  if (!ticket) return null;

  const displayTags = tags.length > 0 ? tags : [FALLBACK_TAG];
  const primaryTag = displayTags[0];
  const deptPresetTags = ticket.prodDept
    ? getDeptCategoryFlatList(ticket.prodDept).map((item) => item.value)
    : [];
  const allPresetTags = Array.from(
    new Set([...deptPresetTags, ...TAG_RULES.map((r) => r.tag), FALLBACK_TAG])
  );
  const availablePresets = allPresetTags.filter((t) => t !== FALLBACK_TAG && !displayTags.includes(t));
  const priorityInfo = PRIORITY_META[ticket.priority];
  const aging = formatAgingDuration(ticket.reportedAtMs, nowMs);

  const addTag = (rawTag: string) => {
    const clean = rawTag.trim().slice(0, 60);
    if (!clean) return;
    setTags((prev) => {
      let next = prev;
      if (prev.length === 1 && prev[0] === FALLBACK_TAG && clean !== FALLBACK_TAG) {
        next = [];
      }
      if (next.length >= 10 || next.some((t) => t.toLowerCase() === clean.toLowerCase())) {
        return next;
      }
      return [...next, clean];
    });
  };

  const removeTagAt = (idx: number) => {
    setTags((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      return next.length > 0 ? next : [FALLBACK_TAG];
    });
  };

  const handlePrimaryTagSelect = (selected: string) => {
    setTags((prev) => {
      const rest = prev.filter((t) => t !== selected && t !== FALLBACK_TAG && t !== prev[0]);
      return [selected, ...rest].slice(0, 10);
    });
  };

  const handleEngFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setEngPhotoPreview(compressed);
      setEngPhotoChanged(true);
      onShowToast('Foto validasi dikompres & siap dilampirkan.', 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal memproses foto.', 'error');
    }
    e.target.value = '';
  };

  const handleClarifyFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setClarifyNewPhoto(compressed);
      setClarifyRemovePhoto(false);
      onShowToast('Foto bukti baru dikompres & siap dilampirkan.', 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal memproses foto.', 'error');
    }
    e.target.value = '';
  };

  const handleSolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPic = engPic.trim();
    const cleanSolution = engSolution.trim();
    if (!cleanPic || !cleanSolution) {
      onShowToast('Penjelasan/Solusi dan nama Admin ENG wajib diisi.', 'warning');
      return;
    }

    await onSaveValidation({
      ticketId: ticket.id,
      engPic: cleanPic.slice(0, 80),
      engSolution: cleanSolution.slice(0, 3000),
      tags: displayTags.slice(0, 10),
      engPhotoDataUrl: engPhotoChanged ? engPhotoPreview : null,
      keepExistingEngPhoto: !engPhotoChanged && Boolean(ticket.hasEngPhoto && engPhotoPreview),
    });
  };

  const handleRevisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPic = engPic.trim();
    const cleanNote = revisionNote.trim();
    if (!cleanPic || !cleanNote) {
      onShowToast('Nama Admin ENG dan catatan pertanyaan ke Customer wajib diisi.', 'warning');
      return;
    }

    await onRequestRevision({
      ticketId: ticket.id,
      revisionRequestedBy: cleanPic.slice(0, 80),
      revisionNote: cleanNote.slice(0, 1000),
    });
  };

  const handleClarificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanReply = clarifyReply.trim();
    const cleanRaw = clarifyRawText.trim();
    if (!cleanReply || !cleanRaw) {
      onShowToast('Balasan klarifikasi dan deskripsi keluhan wajib diisi.', 'warning');
      return;
    }

    const updatedTags = extractTagsFromText(`${cleanRaw} ${cleanReply}`, ticket.prodDept);
    await onSubmitClarification({
      ticketId: ticket.id,
      rawText: cleanRaw.slice(0, 2000),
      revisionReply: cleanReply.slice(0, 1500),
      priority: clarifyPriority,
      tags: updatedTags,
      newProdPhotoDataUrl: clarifyNewPhoto,
      removeProdPhoto: clarifyRemovePhoto,
    });
  };

  const modalHeading = isProdClarification
    ? 'Klarifikasi Revisi NG'
    : isProdPendingReadOnly || isProdSolvedReadOnly
      ? 'Detail Dokumen NG'
      : 'Validasi Pair-to-Pair';

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 z-110 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="valModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-[1000px] w-full overflow-hidden shadow-xl animate-modal-enter my-auto">
        {/* Context-Colored Floating Modal Header */}
        <div
          className={`px-5 py-3.5 text-white flex items-center justify-between gap-4 border-b ${
            ticket.status === 'solved'
              ? 'bg-gradient-to-r from-[#065F46] via-[#059669] to-[#10B981] border-[#047857]/30'
              : role === 'produksi'
                ? 'bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#F97316] border-[#C2410C]/30'
                : 'bg-gradient-to-r from-[#0B162C] via-[#153166] to-[#1D6BFF] border-[#0B162C]/30'
          }`}
        >
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 id="valModalTitle" className="text-base font-extrabold text-white">
              {modalHeading}
            </h2>
            <span className="bg-white/95 rounded-md px-1.5 py-0.5 inline-flex items-center shadow-2xs">
              <TicketStatusMarker status={ticket.status} compact />
            </span>
            <span className="font-mono-tabular text-xs sm:text-sm font-bold text-white/95">
              {ticket.assyNo} · {ticket.cctNo}
              {ticket.wpNo ? ` · WP ${ticket.wpNo}` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup"
            className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Focused Pair-to-Pair Body: Keluhan (+ Lampiran) vs Solusi (+ Lampiran) */}
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {/* Left Column: Keluhan Produksi (+ Lampiran) */}
          <div className="p-5 bg-slate-50/55 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-orange-700 uppercase tracking-wide">
                Keluhan Customer
              </span>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono-tabular">
                <span className={`font-bold ${priorityInfo.textClass}`}>
                  {priorityInfo.shortLabel}
                </span>
                {ticket.status !== 'solved' && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span
                      className={
                        aging.severity === 'overdue'
                          ? 'font-bold text-red-700'
                          : aging.severity === 'warning'
                            ? 'font-bold text-amber-700'
                            : 'text-slate-600'
                      }
                    >
                      Tunggu {aging.label}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Complaint Text */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 text-sm whitespace-pre-wrap text-slate-900 leading-relaxed">
              {ticket.rawText}
            </div>

            {/* Production Photo Attachment */}
            {ticket.hasProdPhoto && (
              <div>
                <div className="text-xs font-semibold text-slate-600 mb-1.5">
                  Lampiran Foto
                </div>
                {cachedProdPhoto ? (
                  <img
                    src={cachedProdPhoto}
                    referrerPolicy="no-referrer"
                    alt="Lampiran Foto Customer"
                    onClick={() =>
                      onZoomImage(cachedProdPhoto, `Lampiran Foto Customer (${ticket.assyNo})`)
                    }
                    className="max-w-full max-h-[260px] object-contain rounded-lg border border-slate-200 cursor-zoom-in bg-slate-950"
                  />
                ) : (
                  <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-500">
                    Memuat lampiran foto Customer...
                  </div>
                )}
              </div>
            )}

            {/* Revision / Clarification Context (Only if present) */}
            {(ticket.revisionNote || ticket.revisionReply) && (
              <div className="space-y-2 pt-1">
                {ticket.revisionNote && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs space-y-1">
                    <div className="font-bold text-amber-900 inline-flex items-center gap-1.5">
                      <MessageSquareWarning className="w-3.5 h-3.5 shrink-0" />
                      Permintaan Info ({ticket.revisionRequestedBy || 'Engineering'})
                    </div>
                    <p className="text-slate-800 whitespace-pre-wrap">{ticket.revisionNote}</p>
                  </div>
                )}

                {ticket.revisionReply && (
                  <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-1">
                    <div className="font-bold text-slate-900">Klarifikasi Customer</div>
                    <p className="text-slate-800 whitespace-pre-wrap">{ticket.revisionReply}</p>
                  </div>
                )}
              </div>
            )}

            {/* Quiet 1-line attribution footer */}
            <div className="mt-auto pt-3 border-t border-slate-200/80 text-xs text-slate-500 flex items-center justify-between gap-2 flex-wrap">
              <span>
                Pelapor: <strong className="text-slate-800">{ticket.prodPic}</strong>
              </span>
              <span className="font-mono-tabular">{formatDateTime(ticket.reportedAtMs)}</span>
            </div>
          </div>

          {/* Right Column: Solusi Engineering (+ Lampiran) */}
          <div className="p-5 bg-white flex flex-col">
            {isProdPendingReadOnly ? (
              <div className="flex flex-col justify-between h-full gap-4">
                <div className="space-y-3">
                  <div className="text-xs font-bold text-blue-700 uppercase tracking-wide">
                    Solusi Engineering
                  </div>
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
                      <Clock className="w-4 h-4 text-orange-600" />
                      Menunggu Pemeriksaan Engineering
                    </div>
                    <p className="text-xs text-slate-600">
                      Belum divalidasi oleh tim Engineering.
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-200"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            ) : isProdSolvedReadOnly ? (
              <div className="flex flex-col justify-between h-full gap-4">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-700 uppercase tracking-wide">
                      Solusi Engineering
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-emerald-700">
                      {ticket.engPic} · {formatDateTime(ticket.validatedAtMs)}
                    </span>
                  </div>

                  <div className="p-4 bg-emerald-50/35 border border-emerald-200 rounded-lg text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                    {ticket.engSolution}
                  </div>

                  {ticket.hasEngPhoto && cachedEngPhoto && (
                    <div>
                      <div className="text-xs font-semibold text-slate-600 mb-1.5">
                        Lampiran Foto
                      </div>
                      <img
                        src={cachedEngPhoto}
                        referrerPolicy="no-referrer"
                        alt="Lampiran Foto Engineering"
                        onClick={() =>
                          onZoomImage(cachedEngPhoto, `Foto Validasi Engineering (${ticket.assyNo})`)
                        }
                        className="max-w-full max-h-[260px] object-contain rounded-lg border border-slate-200 cursor-zoom-in bg-slate-950"
                      />
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-200"
                  >
                    Tutup Detail
                  </button>
                </div>
              </div>
            ) : isProdClarification ? (
              /* Production Clarification Form (need_info -> pending) */
              <form onSubmit={handleClarificationSubmit} className="space-y-3.5 flex-1 flex flex-col">
                <div className="text-xs font-bold text-amber-800 uppercase tracking-wide">
                  Klarifikasi Customer
                </div>

                <div>
                  <label
                    htmlFor="clarifyReplyInput"
                    className="block text-xs font-bold text-slate-900 mb-1"
                  >
                    Balasan / Informasi Tambahan <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id="clarifyReplyInput"
                    rows={4}
                    value={clarifyReply}
                    onChange={(e) => setClarifyReply(e.target.value)}
                    maxLength={1500}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-600/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="clarifyRawTextInput"
                    className="block text-xs font-bold text-slate-900 mb-1"
                  >
                    Perbarui Keluhan
                  </label>
                  <textarea
                    id="clarifyRawTextInput"
                    rows={2}
                    value={clarifyRawText}
                    onChange={(e) => setClarifyRawText(e.target.value)}
                    maxLength={2000}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">Prioritas</div>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                      {(['critical', 'high', 'normal'] as TicketPriority[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setClarifyPriority(p)}
                          className={`px-2 py-1 text-xs font-bold rounded-md cursor-pointer ${
                            clarifyPriority === p
                              ? p === 'critical'
                                ? 'bg-red-600 text-white'
                                : p === 'high'
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-slate-900 text-white'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          {PRIORITY_META[p].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      Lampiran Foto Baru
                    </div>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => clarifyFileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          clarifyFileInputRef.current?.click();
                        }
                      }}
                      className="border border-dashed border-slate-300 rounded-lg bg-slate-50 px-3 py-2 flex items-center justify-between gap-2 cursor-pointer hover:border-orange-600"
                    >
                      <span className="text-xs text-slate-700 inline-flex items-center gap-1.5">
                        <Camera className="w-4 h-4" />
                        <span>Upload / Ctrl+V</span>
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 bg-white border border-slate-200 rounded-md">
                        Pilih
                      </span>
                    </div>
                    <input
                      ref={clarifyFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleClarifyFileChange}
                      className="hidden"
                    />
                  </div>
                </div>

                {clarifyNewPhoto && (
                  <div className="relative inline-block self-start border border-slate-300 rounded-lg overflow-hidden bg-slate-950">
                    <img
                      src={clarifyNewPhoto}
                      alt="Foto Klarifikasi Baru"
                      referrerPolicy="no-referrer"
                      className="block max-h-[110px] max-w-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setClarifyNewPhoto(null)}
                      className="absolute top-1 right-1 bg-slate-900/90 text-white w-5 h-5 rounded-full text-xs cursor-pointer flex items-center justify-center"
                    >
                      &times;
                    </button>
                  </div>
                )}

                <div className="mt-auto pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-bold text-white bg-orange-600 rounded-lg cursor-pointer inline-flex items-center gap-1.5 hover:bg-orange-700 disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" />
                    {submitting ? 'Mengirim...' : 'Kirim Ulang'}
                  </button>
                </div>
              </form>
            ) : engMode === 'revision' && ticket.status === 'pending' ? (
              /* Focused Engineering Revision Request Form */
              <form onSubmit={handleRevisionSubmit} className="space-y-4 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-amber-800 uppercase tracking-wide">
                    Minta Info / Revisi ke Customer
                  </span>
                  <button
                    type="button"
                    onClick={() => setEngMode('solve')}
                    className="text-xs font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Kembali ke Solusi
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="revNoteInput"
                    className="block text-xs font-bold text-slate-900 mb-1"
                  >
                    Pertanyaan / Bukti yang Dibutuhkan <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id="revNoteInput"
                    rows={5}
                    value={revisionNote}
                    onChange={(e) => setRevisionNote(e.target.value)}
                    maxLength={1000}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-600/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="revEngPic"
                    className="block text-xs font-bold text-slate-900 mb-1"
                  >
                    Admin ENG <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="revEngPic"
                    type="text"
                    list="engPicAutocompleteList"
                    value={engPic}
                    onChange={(e) => setEngPic(e.target.value)}
                    maxLength={80}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-amber-600"
                  />
                  <datalist id="engPicAutocompleteList">
                    {engPics.slice(0, 15).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>

                <div className="mt-auto pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-bold text-white bg-amber-600 rounded-lg cursor-pointer inline-flex items-center gap-1.5 hover:bg-amber-700 disabled:opacity-60"
                  >
                    <MessageSquareWarning className="w-4 h-4" />
                    {submitting ? 'Menyimpan...' : 'Kirim Permintaan Info'}
                  </button>
                </div>
              </form>
            ) : (
              /* Focused Engineering Solution Form: Solusi (+ Lampiran) */
              <form
                onSubmit={handleSolveSubmit}
                autoComplete="off"
                className="space-y-4 flex-1 flex flex-col"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-blue-700 uppercase tracking-wide">
                    Solusi Engineering
                  </span>
                  {ticket.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => setEngMode('revision')}
                      className="text-xs font-semibold text-amber-700 hover:text-amber-900 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <MessageSquareWarning className="w-3.5 h-3.5" />
                      Minta Info / Revisi
                    </button>
                  )}
                </div>

                {/* Primary Field: Solusi Teknis */}
                <div>
                  <label
                    htmlFor="inputEngSolution"
                    className="block text-xs font-bold text-slate-900 mb-1.5"
                  >
                    Penjelasan Teknis / Solusi <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    ref={solutionInputRef}
                    id="inputEngSolution"
                    rows={5}
                    value={engSolution}
                    onChange={(e) => setEngSolution(e.target.value)}
                    maxLength={3000}
                    required
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 resize-y leading-relaxed focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                {/* Secondary Field: Lampiran Foto Solusi */}
                <div>
                  <div className="text-xs font-bold text-slate-900 mb-1.5">
                    Lampiran Foto
                  </div>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => engFileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        engFileInputRef.current?.click();
                      }
                    }}
                    className="border border-dashed border-slate-300 rounded-lg bg-slate-50/75 px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:border-blue-700 hover:bg-blue-50/40 transition-colors"
                  >
                    <span className="text-xs text-slate-700 inline-flex items-center gap-2">
                      <Camera className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>
                        <strong>Pilih foto</strong> atau tekan <strong>Ctrl+V</strong> tempel gambar
                      </span>
                    </span>
                    <span className="text-xs font-semibold text-slate-800 px-2.5 py-1 bg-white border border-slate-200 rounded-md">
                      Upload
                    </span>
                  </div>
                  <input
                    ref={engFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleEngFileChange}
                    className="hidden"
                  />

                  {engPhotoPreview && (
                    <div className="mt-2.5 relative inline-block border border-slate-200 rounded-lg overflow-hidden bg-slate-950">
                      <img
                        src={engPhotoPreview}
                        alt="Lampiran Foto Engineering"
                        referrerPolicy="no-referrer"
                        onClick={() =>
                          onZoomImage(engPhotoPreview, `Lampiran Solusi (${ticket.assyNo})`)
                        }
                        className="block max-h-[140px] max-w-full object-contain cursor-zoom-in"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setEngPhotoPreview(null);
                          setEngPhotoChanged(true);
                        }}
                        title="Hapus foto"
                        className="absolute top-1.5 right-1.5 bg-slate-900/90 text-white border border-white/25 w-5.5 h-5.5 rounded-full text-xs cursor-pointer flex items-center justify-center hover:bg-red-600"
                      >
                        &times;
                      </button>
                    </div>
                  )}
                </div>

                {/* Compact PIC & Category Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label
                      htmlFor="inputEngPic"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Admin ENG <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="inputEngPic"
                      type="text"
                      list="engPicAutocompleteList"
                      value={engPic}
                      onChange={(e) => setEngPic(e.target.value)}
                      maxLength={80}
                      required
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-700"
                    />
                    <datalist id="engPicAutocompleteList">
                      {engPics.slice(0, 15).map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="primaryTagSelect"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Kategori Arsip
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowTagEditor((v) => !v)}
                        className="text-[0.7rem] font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Tag className="w-3 h-3" />
                        {showTagEditor ? 'Sembunyikan' : `Multi-Tag (${displayTags.length})`}
                      </button>
                    </div>
                    <select
                      id="primaryTagSelect"
                      value={allPresetTags.includes(primaryTag) ? primaryTag : FALLBACK_TAG}
                      onChange={(e) => handlePrimaryTagSelect(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-700 cursor-pointer"
                    >
                      {allPresetTags.map((t) => (
                        <option key={t} value={t}>
                          #{t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Optional Collapsible Multi-Tag Editor */}
                {showTagEditor && (
                  <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50 space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {displayTags.map((tag, idx) => (
                        <span
                          key={`${tag}-${idx}`}
                          className="inline-flex items-center gap-1 bg-white text-blue-800 border border-blue-200 px-2 py-0.5 rounded-md text-xs font-semibold"
                        >
                          #{tag}
                          <button
                            type="button"
                            onClick={() => removeTagAt(idx)}
                            title="Hapus tag"
                            className="text-slate-400 hover:text-red-600 font-bold cursor-pointer leading-none"
                          >
                            &times;
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={customTag}
                        onChange={(e) => setCustomTag(e.target.value)}
                        maxLength={60}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTag(customTag);
                            setCustomTag('');
                          }
                        }}
                        className="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:border-blue-700"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          addTag(customTag);
                          setCustomTag('');
                        }}
                        className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md hover:border-blue-600 cursor-pointer"
                      >
                        + Tambah
                      </button>
                    </div>

                    {availablePresets.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {availablePresets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => addTag(preset)}
                            className="text-[0.7rem] font-medium px-2 py-0.5 bg-white border border-slate-200 rounded-md text-slate-600 hover:border-blue-600 hover:text-blue-700 cursor-pointer"
                          >
                            + {preset}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-auto pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-sm font-bold text-white bg-emerald-600 rounded-lg cursor-pointer inline-flex items-center gap-1.5 hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                  >
                    <Check className="w-4 h-4" />
                    {submitting
                      ? 'Menyimpan...'
                      : ticket.status === 'solved'
                        ? 'Perbarui Solusi'
                        : 'Simpan Solusi & Solve'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
