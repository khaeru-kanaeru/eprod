import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileText, Loader2, Paperclip, X } from 'lucide-react';
import { PicEngUser, ThreadMessage, Ticket, ToastType } from '../types/ngflow';
import { fetchTicketMessages, fetchTicketPhoto } from '../services/firestoreService';
import {
  ENG_SECTION_META,
  formatDateTime,
  formatPhaseDateTime,
  getTicketSectionState,
  groupMessagesIntoRounds,
  PRIORITY_META,
  PROD_DEPT_META,
} from '../utils/ngflow';
import {
  buildEnderStampColumns,
  downloadEnderReportPdf,
  EnderStampColumn,
  resolvePicUserMatch,
} from '../utils/pdfReports';

interface EnderReportModalProps {
  open: boolean;
  workspaceId: string;
  workspaceName: string;
  workspaceEngCode?: string;
  ticket: Ticket | null;
  initialMessages?: ThreadMessage[];
  picUsers: PicEngUser[];
  photoCache: Record<string, string>;
  onClose: () => void;
  onZoomImage: (src: string, caption: string) => void;
  onShowToast: (message: string, type: ToastType) => void;
}

function JapaneseOkStamp({ col }: { col: EnderStampColumn }) {
  if (col.isOk) {
    const shortDate = col.stampDateText.split(' ')[0] || '-';
    return (
      <div
        className="w-[78px] h-[78px] rounded-full border-[2.5px] border-[#C62828] p-[3px] flex items-center justify-center bg-white/95 mx-auto select-none"
        aria-label={`Stempel OK ${col.personName}`}
      >
        <div className="w-full h-full rounded-full border border-[#C62828] flex flex-col items-center justify-between py-1.5 px-1 text-[#C62828]">
          <span className="font-mono-tabular text-[0.52rem] font-extrabold leading-none tracking-wider">
            {col.roleTitle === 'ADMIN ENG' ? 'ADMIN ENG' : 'PIC ENG'}
          </span>
          <div className="w-full border-y border-[#C62828] py-0.5 text-center font-display text-lg font-black leading-none tracking-wider">
            OK
          </div>
          <span className="font-mono-tabular text-[0.5rem] font-bold leading-none">
            {shortDate}
          </span>
        </div>
      </div>
    );
  }

  if (col.statusText === 'PENDING') {
    return (
      <div className="w-[82px] py-2 border-2 border-dashed border-[#D97706] rounded text-center mx-auto text-[#B45309] font-mono-tabular text-xs font-extrabold tracking-wider">
        PENDING
      </div>
    );
  }

  return (
    <div className="w-[78px] py-2 border border-dashed border-[#94A3B8] rounded text-center mx-auto text-[#64748B] font-mono-tabular text-xs font-bold tracking-wider">
      OPEN
    </div>
  );
}

export function EnderReportModal({
  open,
  workspaceId,
  workspaceName,
  workspaceEngCode,
  ticket,
  initialMessages,
  picUsers,
  photoCache,
  onClose,
  onZoomImage,
  onShowToast,
}: EnderReportModalProps) {
  const [hydratedMessages, setHydratedMessages] = useState<ThreadMessage[]>([]);
  const [localPhotos, setLocalPhotos] = useState<Record<string, string>>({});
  const [hydrating, setHydrating] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-lightbox-open="true"]')) return;
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  // Hydrate full thread messages & all attachment photos whenever modal opens for a ticket
  useEffect(() => {
    if (!open || !ticket || !workspaceId) return;
    let cancelled = false;

    const runHydration = async () => {
      setHydrating(true);
      try {
        let msgs =
          initialMessages && initialMessages.length > 0
            ? initialMessages
            : await fetchTicketMessages(workspaceId, ticket.id);
        if (cancelled) return;
        setHydratedMessages(msgs);

        const photoIds = new Set<string>();
        if (ticket.hasProdPhoto && ticket.prodPhotoId) photoIds.add(ticket.prodPhotoId);
        if (ticket.hasEngPhoto && ticket.engPhotoId) photoIds.add(ticket.engPhotoId);
        msgs.forEach((m) => {
          if (m.hasPhoto && m.photoId) photoIds.add(m.photoId);
        });
        (ticket.affectedSections || []).forEach((secId) => {
          const st = getTicketSectionState(ticket, secId);
          if (st.hasEvidence && st.evidencePhotoId) photoIds.add(st.evidencePhotoId);
        });

        const missingIds = Array.from(photoIds).filter(
          (pid) => !(pid in photoCache) && !(pid in localPhotos)
        );
        if (missingIds.length > 0) {
          const entries = await Promise.all(
            missingIds.map(async (pid) => {
              try {
                const url = await fetchTicketPhoto(workspaceId, pid);
                return [pid, url || ''] as const;
              } catch {
                return [pid, ''] as const;
              }
            })
          );
          if (cancelled) return;
          setLocalPhotos((prev) => {
            const next = { ...prev };
            entries.forEach(([k, v]) => {
              next[k] = v;
            });
            return next;
          });
        }
      } finally {
        if (!cancelled) setHydrating(false);
      }
    };

    void runHydration();
    return () => {
      cancelled = true;
    };
  }, [open, workspaceId, ticket?.id]);

  const mergedPhotoCache = useMemo(
    () => ({ ...photoCache, ...localPhotos }),
    [photoCache, localPhotos]
  );

  const effectiveMessages = useMemo(() => {
    if (initialMessages && initialMessages.length > 0) return initialMessages;
    return hydratedMessages;
  }, [initialMessages, hydratedMessages]);

  const rounds = useMemo(() => {
    if (!ticket) return [];
    return groupMessagesIntoRounds(ticket, effectiveMessages);
  }, [ticket, effectiveMessages]);

  const stampColumns = useMemo(() => {
    if (!ticket) return [];
    return buildEnderStampColumns({
      ticket,
      picUsers,
      workspaceEngCode,
    });
  }, [ticket, picUsers, workspaceEngCode]);

  if (!open || !ticket) return null;

  const docNo = `ENDER-${ticket.prodDept}-${ticket.assyNo.replace(/[^a-zA-Z0-9_-]/g, '')}-${ticket.id.slice(-6).toUpperCase()}`;
  const statusLabel =
    ticket.status === 'solved'
      ? 'SOLVED'
      : ticket.status === 'need_info'
        ? 'PERLU INFO'
        : 'MENUNGGU VALIDASI';

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadEnderReportPdf({
        workspaceName,
        workspaceEngCode,
        ticket,
        messages: effectiveMessages,
        picUsers,
        photoCache: mergedPhotoCache,
      });
      onShowToast(`Dokumen ${docNo}.pdf berhasil diunduh.`, 'success');
    } catch {
      onShowToast('Gagal membuat dokumen PDF ENDER.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      data-ender-open="true"
      className="fixed inset-0 z-75 bg-[#0B162C]/70 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau Dokumen ENDER ${ticket.assyNo}`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[94vh] bg-[#E2E8F0] rounded-xl overflow-hidden endoc-modal-frame flex flex-col animate-modal-enter"
      >
        {/* MODAL ACTION BAR */}
        <div className="px-5 py-3.5 bg-[#0B162C] text-white border-b border-[#1E335A] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#1D6BFF] text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-sm sm:text-base font-bold text-white leading-tight truncate">
                  Engineering NG Document Report (ENDER)
                </h2>
                <span className="font-mono-tabular text-[0.68rem] font-bold text-[#7DD3FC]">
                  {docNo}
                </span>
              </div>
              <p className="text-[0.72rem] text-[#94A3B8] truncate">
                Pratinjau dokumen formal standar manufaktur Jepang · Khusus Admin ENG
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {hydrating && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7DD3FC]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Memuat lampiran...</span>
              </span>
            )}

            <button
              type="button"
              disabled={downloading || hydrating}
              onClick={handleDownloadPdf}
              className="h-9 px-4 text-xs font-bold text-white bg-[#1D6BFF] hover:bg-[#1557D0] rounded-lg cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap transition-colors shadow-xs"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{downloading ? 'Menyusun PDF Multi-Page...' : 'Unduh PDF (A4)'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau ENDER (Esc)"
              className="h-9 px-2.5 text-xs font-semibold text-white bg-white/12 border border-white/20 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer inline-flex items-center gap-1 transition-colors"
            >
              <kbd className="hidden sm:inline px-1 py-0.5 text-[0.6rem] font-mono-tabular bg-white/15 rounded">
                Esc
              </kbd>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* DOCUMENT SHEET PREVIEW AREA */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6">
          <div className="ender-paper-sheet max-w-[920px] mx-auto bg-white border border-[#64748B] shadow-lg p-5 sm:p-8 space-y-5 text-[#0F172A]">
            {/* CONTROLLED JAPANESE QUALITY HEADER GRID */}
            <div className="border-2 border-[#0F172A] grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-8 border-b md:border-b-0 md:border-r border-[#0F172A] flex flex-col justify-between">
                <div className="h-2 w-full bg-[#0F172A]" aria-hidden="true" />
                <div className="p-4 space-y-1">
                  <div className="font-mono-tabular text-[0.65rem] font-bold tracking-[0.16em] text-[#1D6BFF]">
                    QUALITY ASSURANCE &amp; ENGINEERING CONTROLLED DOCUMENT
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#0B162C] tracking-tight">
                    ENGINEERING NG DOCUMENT REPORT (ENDER)
                  </h3>
                  <p className="text-xs text-[#475569]">
                    Laporan Analisis Ketidaksesuaian Produksi, Validasi Engineering &amp; Verifikasi Lintas Section ·{' '}
                    <strong className="text-[#0B162C]">{workspaceName}</strong>
                  </p>
                </div>
              </div>

              <div className="md:col-span-4 divide-y divide-[#0F172A] text-[0.72rem]">
                <div className="grid grid-cols-12">
                  <div className="col-span-4 px-2.5 py-1.5 font-bold text-[#475569] bg-[#F1F5F9] border-r border-[#0F172A]">
                    DOC NO.
                  </div>
                  <div className="col-span-8 px-2.5 py-1.5 font-mono-tabular font-bold text-[#0B162C] break-all">
                    {docNo}
                  </div>
                </div>
                <div className="grid grid-cols-12">
                  <div className="col-span-4 px-2.5 py-1.5 font-bold text-[#475569] bg-[#F1F5F9] border-r border-[#0F172A]">
                    DEPT / ASSY
                  </div>
                  <div className="col-span-8 px-2.5 py-1.5 font-mono-tabular font-bold text-[#0B162C]">
                    {ticket.prodDept} / {ticket.assyNo}
                  </div>
                </div>
                <div className="grid grid-cols-12">
                  <div className="col-span-4 px-2.5 py-1.5 font-bold text-[#475569] bg-[#F1F5F9] border-r border-[#0F172A]">
                    STATUS
                  </div>
                  <div
                    className={`col-span-8 px-2.5 py-1.5 font-bold ${
                      ticket.status === 'solved'
                        ? 'text-[#059669]'
                        : ticket.status === 'need_info'
                          ? 'text-[#D97706]'
                          : 'text-[#EA580C]'
                    }`}
                  >
                    {statusLabel}
                  </div>
                </div>
                <div className="grid grid-cols-12">
                  <div className="col-span-4 px-2.5 py-1.5 font-bold text-[#475569] bg-[#F1F5F9] border-r border-[#0F172A]">
                    TGL CETAK
                  </div>
                  <div className="col-span-8 px-2.5 py-1.5 font-mono-tabular text-[#0B162C]">
                    {formatDateTime(Date.now())}
                  </div>
                </div>
              </div>
            </div>

            {/* PART & TIMELINE METADATA TABLE */}
            <div className="border border-[#0F172A] divide-y divide-[#94A3B8] text-xs">
              <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#94A3B8]">
                <div className="md:col-span-2 px-2.5 py-2 font-bold text-[0.68rem] text-[#475569] bg-[#F1F5F9]">
                  DEPT. PELAPOR
                </div>
                <div className="md:col-span-4 px-2.5 py-2 font-bold text-[#0B162C]">
                  {PROD_DEPT_META[ticket.prodDept]?.fullName || ticket.prodDept}
                </div>
                <div className="md:col-span-2 px-2.5 py-2 font-bold text-[0.68rem] text-[#475569] bg-[#F1F5F9]">
                  ASSY / CCT / WP
                </div>
                <div className="md:col-span-4 px-2.5 py-2 font-mono-tabular font-bold text-[#0B162C]">
                  {ticket.assyNo} / {ticket.cctNo}
                  {ticket.wpNo ? ` / WP ${ticket.wpNo}` : ''}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#94A3B8]">
                <div className="md:col-span-2 px-2.5 py-2 font-bold text-[0.68rem] text-[#475569] bg-[#F1F5F9]">
                  PELAPOR (PROD)
                </div>
                <div className="md:col-span-4 px-2.5 py-2 font-bold text-[#0B162C]">
                  {ticket.prodPic || '-'}
                </div>
                <div className="md:col-span-2 px-2.5 py-2 font-bold text-[0.68rem] text-[#475569] bg-[#F1F5F9]">
                  TGL. PENGAJUAN
                </div>
                <div className="md:col-span-4 px-2.5 py-2 font-mono-tabular font-semibold text-[#0B162C]">
                  {formatDateTime(ticket.reportedAtMs)}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#94A3B8]">
                <div className="md:col-span-2 px-2.5 py-2 font-bold text-[0.68rem] text-[#475569] bg-[#F1F5F9]">
                  ADMIN ENG
                </div>
                <div className="md:col-span-4 px-2.5 py-2 font-bold text-[#0B162C]">
                  {ticket.engPic || ticket.revisionRequestedBy || ticket.affectedSectionsBy || '-'}
                </div>
                <div className="md:col-span-2 px-2.5 py-2 font-bold text-[0.68rem] text-[#475569] bg-[#F1F5F9]">
                  TGL. VALIDASI
                </div>
                <div className="md:col-span-4 px-2.5 py-2 font-mono-tabular font-semibold text-[#0B162C]">
                  {ticket.validatedAtMs
                    ? formatDateTime(ticket.validatedAtMs)
                    : ticket.revisionRequestedAtMs
                      ? `${formatDateTime(ticket.revisionRequestedAtMs)} (Permintaan Klarifikasi)`
                      : 'Belum Divalidasi'}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#94A3B8]">
                <div className="md:col-span-2 px-2.5 py-2 font-bold text-[0.68rem] text-[#475569] bg-[#F1F5F9]">
                  TINGKAT PRIORITAS
                </div>
                <div className={`md:col-span-4 px-2.5 py-2 font-bold ${PRIORITY_META[ticket.priority].textClass}`}>
                  {PRIORITY_META[ticket.priority].fullLabel}
                </div>
                <div className="md:col-span-2 px-2.5 py-2 font-bold text-[0.68rem] text-[#475569] bg-[#F1F5F9]">
                  KATEGORI MASALAH
                </div>
                <div className="md:col-span-4 px-2.5 py-2 font-semibold text-[#0B162C]">
                  {ticket.tags.join(', ') || '-'}
                </div>
              </div>
            </div>

            {/* BAB I: KRONOLOGI KELUHAN PRODUKSI VS VALIDASI TEKNIS ENGINEERING */}
            <section className="space-y-3">
              <div className="px-3 py-2 bg-[#E2E8F0] border border-[#0F172A] flex items-center justify-between gap-2 flex-wrap">
                <h4 className="font-display text-xs sm:text-sm font-extrabold text-[#0B162C] tracking-wide">
                  I. KRONOLOGI KELUHAN PRODUKSI VS VALIDASI TEKNIS ENGINEERING
                </h4>
                <span className="font-mono-tabular text-[0.7rem] text-[#475569]">
                  {rounds.length} Putaran Verifikasi
                </span>
              </div>

              <div className="border border-[#0F172A] grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#0F172A] items-stretch bg-white">
                {/* LEFT CONTAINER: CUSTOMER COMPLAINT */}
                <div className="flex flex-col h-full">
                  <div className="px-3 py-2 bg-[#FFF7ED] border-b border-[#0F172A] text-xs font-extrabold text-[#C2410C]">
                    A. URAIAN KETIDAKSESUAIAN &amp; LAMPIRAN (DEPT {ticket.prodDept})
                  </div>

                  <div className="p-3.5 space-y-4 flex-1">
                    {rounds.map((round) => (
                      <div key={`prod-round-${round.roundNumber}`} className="space-y-2.5">
                        {rounds.length > 1 && (
                          <div className="px-2.5 py-1 bg-[#F8FAFD] border border-[#CBD5E1] flex items-center justify-between text-[0.7rem]">
                            <span className="font-mono-tabular font-extrabold text-[#0B162C]">
                              PUTARAN #{round.roundNumber}
                            </span>
                            <span
                              className={`font-bold ${
                                round.isSolved ? 'text-[#059669]' : 'text-[#EA580C]'
                              }`}
                            >
                              {round.isSolved ? 'SOLVED' : 'DALAM PROSES'}
                            </span>
                          </div>
                        )}

                        {round.prodMessages.length === 0 ? (
                          <p className="text-xs italic text-[#64748B]">
                            Tidak ada catatan keluhan tercatat.
                          </p>
                        ) : (
                          round.prodMessages.map((msg, idx) => {
                            const photoSrc =
                              msg.hasPhoto && msg.photoId ? mergedPhotoCache[msg.photoId] : null;
                            const tag = msg.isRevision
                              ? 'Revisi Keluhan'
                              : idx === 0 && round.roundNumber === 1
                                ? 'Keluhan Awal'
                                : 'Klarifikasi Lanjutan';
                            return (
                              <div
                                key={msg.id}
                                className="pb-3 last:pb-0 border-b last:border-b-0 border-[#E2E8F0] space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2 flex-wrap text-[0.72rem]">
                                  <span className="font-bold text-[#C2410C]">
                                    [{tag}] · {msg.senderName}
                                  </span>
                                  <span className="font-mono-tabular text-[#64748B]">
                                    {formatDateTime(msg.sentAtMs)}
                                  </span>
                                </div>
                                <p className="text-xs sm:text-[0.8125rem] text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                                  {msg.body}
                                </p>
                                {msg.hasPhoto &&
                                  (photoSrc ? (
                                    <div className="space-y-1">
                                      <img
                                        src={photoSrc}
                                        referrerPolicy="no-referrer"
                                        alt={`Lampiran Customer ${ticket.assyNo}`}
                                        onClick={() =>
                                          onZoomImage(
                                            photoSrc,
                                            `Lampiran Produksi #${round.roundNumber} · ${ticket.assyNo}`
                                          )
                                        }
                                        className="max-h-[190px] w-auto object-contain border border-[#CBD5E1] cursor-zoom-in bg-slate-950"
                                      />
                                      <div className="inline-flex items-center gap-1 text-[0.68rem] text-[#64748B]">
                                        <Paperclip className="w-3 h-3" />
                                        <span>Lampiran Produksi (klik untuk perbesar)</span>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-[0.72rem] text-[#64748B]">
                                      {hydrating
                                        ? 'Memuat foto lampiran...'
                                        : 'Foto lampiran tidak tersedia.'}
                                    </div>
                                  ))}
                              </div>
                            );
                          })
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* RIGHT CONTAINER: ENGINEERING VALIDATION */}
                <div className="flex flex-col h-full">
                  <div className="px-3 py-2 bg-[#EFF6FF] border-b border-[#0F172A] text-xs font-extrabold text-[#1D4ED8]">
                    B. HASIL ANALISIS, VALIDASI &amp; TINDAKAN KOREKTIF (ADMIN ENG)
                  </div>

                  <div className="p-3.5 space-y-4 flex-1">
                    {rounds.map((round) => (
                      <div key={`eng-round-${round.roundNumber}`} className="space-y-2.5">
                        {rounds.length > 1 && (
                          <div className="px-2.5 py-1 bg-[#F8FAFD] border border-[#CBD5E1] flex items-center justify-between text-[0.7rem]">
                            <span className="font-mono-tabular font-extrabold text-[#0B162C]">
                              PUTARAN #{round.roundNumber}
                            </span>
                            <span
                              className={`font-bold ${
                                round.isSolved ? 'text-[#059669]' : 'text-[#EA580C]'
                              }`}
                            >
                              {round.isSolved ? 'SOLVED' : 'DALAM PROSES'}
                            </span>
                          </div>
                        )}

                        {round.engMessages.length === 0 ? (
                          <p className="text-xs italic text-[#64748B]">
                            Belum ada tanggapan validasi dari Admin ENG pada putaran ini.
                          </p>
                        ) : (
                          round.engMessages.map((msg) => {
                            const photoSrc =
                              msg.hasPhoto && msg.photoId ? mergedPhotoCache[msg.photoId] : null;
                            const isSol = msg.kind === 'solution';
                            const kindLabel = isSol
                              ? msg.isRevision
                                ? 'Solusi Final (Revisi)'
                                : 'Solusi Validasi'
                              : msg.isRevision
                                ? 'Permintaan Klarifikasi (Revisi)'
                                : 'Permintaan Klarifikasi';

                            return (
                              <div
                                key={msg.id}
                                className="pb-3 last:pb-0 border-b last:border-b-0 border-[#E2E8F0] space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2 flex-wrap text-[0.72rem]">
                                  <span
                                    className={`font-bold ${
                                      isSol ? 'text-[#059669]' : 'text-[#B45309]'
                                    }`}
                                  >
                                    [{kindLabel}] · {msg.senderName}
                                  </span>
                                  <span className="font-mono-tabular text-[#64748B]">
                                    {formatDateTime(msg.sentAtMs)}
                                  </span>
                                </div>
                                <p className="text-xs sm:text-[0.8125rem] text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                                  {msg.body}
                                </p>
                                {msg.hasPhoto &&
                                  (photoSrc ? (
                                    <div className="space-y-1">
                                      <img
                                        src={photoSrc}
                                        referrerPolicy="no-referrer"
                                        alt={`Lampiran Validasi Engineering ${ticket.assyNo}`}
                                        onClick={() =>
                                          onZoomImage(
                                            photoSrc,
                                            `Lampiran Validasi Engineering #${round.roundNumber} · ${ticket.assyNo}`
                                          )
                                        }
                                        className="max-h-[190px] w-auto object-contain border border-[#CBD5E1] cursor-zoom-in bg-slate-950"
                                      />
                                      <div className="inline-flex items-center gap-1 text-[0.68rem] text-[#64748B]">
                                        <Paperclip className="w-3 h-3" />
                                        <span>Lampiran Engineering (klik untuk perbesar)</span>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-[0.72rem] text-[#64748B]">
                                      {hydrating
                                        ? 'Memuat foto lampiran...'
                                        : 'Foto lampiran tidak tersedia.'}
                                    </div>
                                  ))}
                              </div>
                            );
                          })
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* BAB II: PENETAPAN SECTION TERDAMPAK & STATUS PENYELESAIAN TINDAKAN (PIC ENG) */}
            <section className="space-y-2.5 pt-1">
              <div className="space-y-1">
                <div className="px-3 py-2 bg-[#E2E8F0] border border-[#0F172A] flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="font-display text-xs sm:text-sm font-extrabold text-[#0B162C] tracking-wide">
                    II. PENETAPAN SECTION TERDAMPAK &amp; STATUS PENYELESAIAN TINDAKAN (PIC ENG)
                  </h4>
                  <span className="font-mono-tabular text-[0.7rem] text-[#475569]">
                    {ticket.affectedSections.length} Section Terdampak
                  </span>
                </div>
                <div className="font-mono-tabular text-[0.68rem] text-[#475569] px-0.5">
                  {ticket.affectedSections.length > 0
                    ? `Ditetapkan oleh: ${ticket.affectedSectionsBy || '-'} (${formatPhaseDateTime(ticket.affectedSectionsUpdatedAtMs)})`
                    : 'Belum ada section yang ditetapkan Admin ENG'}
                </div>
              </div>

              {ticket.adminSectionMonitoringPending && (
                <div className="px-3 py-2 border border-[#D97706] bg-[#FEF3C7] text-xs font-bold text-[#92400E]">
                  Status Pending Admin ENG:{' '}
                  {ticket.adminSectionPendingNote || 'Ditandai Pending oleh Admin ENG'}
                </div>
              )}

              {ticket.affectedSections.length === 0 ? (
                <div className="p-4 border border-dashed border-[#94A3B8] text-xs italic text-[#64748B] bg-white">
                  Belum ada section Engineering yang ditetapkan terdampak pada dokumen ini.
                </div>
              ) : (
                <div className="overflow-x-auto border border-[#0F172A] bg-white">
                  <table className="w-full border-collapse text-xs min-w-[680px]">
                    <thead>
                      <tr className="bg-[#0F172A] text-white text-[0.68rem] font-bold tracking-wider text-left">
                        <th className="px-2.5 py-2 border-r border-[#334155] text-center w-[6%]">
                          NO
                        </th>
                        <th className="px-2.5 py-2 border-r border-[#334155] w-[20%]">
                          SECTION TERDAMPAK
                        </th>
                        <th className="px-2.5 py-2 border-r border-[#334155] text-center w-[11%]">
                          STATUS
                        </th>
                        <th className="px-2.5 py-2 border-r border-[#334155] w-[19%]">
                          PIC PENANGGUNG JAWAB
                        </th>
                        <th className="px-2.5 py-2 border-r border-[#334155] w-[16%]">
                          WAKTU PENYELESAIAN
                        </th>
                        <th className="px-2.5 py-2 w-[28%]">
                          TINDAKAN PERBAIKAN &amp; BUKTI
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#CBD5E1]">
                      {ticket.affectedSections.map((secId, idx) => {
                        const st = getTicketSectionState(ticket, secId);
                        const matched = resolvePicUserMatch(st, picUsers);
                        const statusText =
                          st.status === 'close'
                            ? 'CLOSED'
                            : st.status === 'pending'
                              ? 'PENDING'
                              : 'OPEN';
                        const evSrc =
                          st.hasEvidence && st.evidencePhotoId
                            ? mergedPhotoCache[st.evidencePhotoId]
                            : null;

                        return (
                          <tr
                            key={secId}
                            className={`align-top ${idx % 2 === 1 ? 'bg-[#F8FAFD]' : 'bg-white'}`}
                          >
                            <td className="px-2.5 py-2.5 border-r border-[#CBD5E1] text-center font-mono-tabular font-bold text-[#475569]">
                              {String(idx + 1).padStart(2, '0')}
                            </td>
                            <td className="px-2.5 py-2.5 border-r border-[#CBD5E1]">
                              <div className="font-bold text-[#0B162C]">
                                {ENG_SECTION_META[secId].label}
                              </div>
                              <div className="text-[0.68rem] text-[#64748B]">
                                {ENG_SECTION_META[secId].shortTag}
                              </div>
                            </td>
                            <td className="px-2.5 py-2.5 border-r border-[#CBD5E1] text-center">
                              <span
                                className={`font-mono-tabular font-extrabold text-[0.72rem] ${
                                  st.status === 'close'
                                    ? 'text-[#059669]'
                                    : st.status === 'pending'
                                      ? 'text-[#D97706]'
                                      : 'text-[#EA580C]'
                                }`}
                              >
                                {statusText}
                              </span>
                            </td>
                            <td className="px-2.5 py-2.5 border-r border-[#CBD5E1]">
                              <div className="font-bold text-[#0B162C]">
                                {st.picName || matched?.name || 'Belum Diambil PIC'}
                              </div>
                              {matched?.userCode && (
                                <div className="font-mono-tabular text-[0.68rem] font-bold text-[#1D6BFF] mt-0.5">
                                  Kode: {matched.userCode} (00{matched.userCode})
                                </div>
                              )}
                            </td>
                            <td className="px-2.5 py-2.5 border-r border-[#CBD5E1] font-mono-tabular text-[0.72rem]">
                              <div className="text-[0.65rem] text-[#64748B]">
                                {st.status === 'close' ? 'Closed:' : 'Update:'}
                              </div>
                              <div className="font-semibold text-[#0F172A]">
                                {st.status === 'close'
                                  ? formatDateTime(st.closedAtMs || st.updatedAtMs)
                                  : st.picName
                                    ? formatPhaseDateTime(st.updatedAtMs)
                                    : '-'}
                              </div>
                            </td>
                            <td className="px-2.5 py-2.5 space-y-1.5">
                              <div className="text-[0.74rem] text-[#334155] whitespace-pre-wrap leading-snug">
                                {st.status === 'pending' && st.pendingReason ? (
                                  <span className="text-[#B45309] font-semibold">
                                    Pending: {st.pendingReason}
                                    {st.note ? ` — ${st.note}` : ''}
                                  </span>
                                ) : (
                                  st.note ||
                                  (st.status === 'open' ? 'Menunggu tindakan PIC section' : '-')
                                )}
                              </div>
                              {st.hasEvidence &&
                                (evSrc ? (
                                  <div className="space-y-0.5">
                                    <img
                                      src={evSrc}
                                      referrerPolicy="no-referrer"
                                      alt={`Evidence ${ENG_SECTION_META[secId].label}`}
                                      onClick={() =>
                                        onZoomImage(
                                          evSrc,
                                          `Bukti Tindakan ${ENG_SECTION_META[secId].label} · ${ticket.assyNo}`
                                        )
                                      }
                                      className="max-h-[96px] w-auto object-contain border border-[#CBD5E1] cursor-zoom-in bg-slate-950"
                                    />
                                    <div className="inline-flex items-center gap-1 text-[0.65rem] text-[#64748B]">
                                      <Paperclip className="w-3 h-3" />
                                      <span>Bukti {ENG_SECTION_META[secId].label}</span>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="text-[0.68rem] text-[#64748B]">
                                    {hydrating
                                      ? 'Memuat foto bukti...'
                                      : 'Foto bukti tidak tersedia.'}
                                  </div>
                                ))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* BAB III: LEMBAR PENGESAHAN & STEMPEL VALIDASI (OK HANKO STAMP) */}
            <section className="space-y-2.5 pt-1">
              <div className="px-3 py-2 bg-[#E2E8F0] border border-[#0F172A] flex items-center justify-between gap-2 flex-wrap">
                <h4 className="font-display text-xs sm:text-sm font-extrabold text-[#0B162C] tracking-wide">
                  III. LEMBAR PENGESAHAN &amp; STEMPEL VALIDASI (OK HANKO STAMP)
                </h4>
                <span className="font-mono-tabular text-[0.7rem] text-[#475569]">
                  Otorisasi Admin ENG &amp; Seluruh PIC Section Terkait
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 border-t border-l border-[#0F172A] bg-white">
                {stampColumns.map((col) => (
                  <div
                    key={col.id}
                    className="border-b border-r border-[#0F172A] flex flex-col justify-between min-h-[172px]"
                  >
                    <div className="px-2.5 py-2 bg-[#F1F5F9] border-b border-[#0F172A] text-center">
                      <div className="text-[0.68rem] font-extrabold tracking-wider text-[#0B162C]">
                        {col.roleTitle}
                      </div>
                      <div className="text-[0.65rem] text-[#475569] truncate">
                        {col.sectionLabel}
                      </div>
                    </div>

                    <div className="p-3 flex-1 flex items-center justify-center">
                      <JapaneseOkStamp col={col} />
                    </div>

                    <div className="px-2.5 py-2 border-t border-[#CBD5E1] text-center space-y-0.5 bg-[#FAFCFF]">
                      <div className="text-xs font-bold text-[#0B162C] truncate">
                        {col.personName}
                      </div>
                      <div className="font-mono-tabular text-[0.68rem] font-bold text-[#1D6BFF]">
                        {col.userCodeLabel}
                      </div>
                      {col.stampDateText !== '-' && (
                        <div className="font-mono-tabular text-[0.62rem] text-[#64748B]">
                          {col.stampDateText}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* DOCUMENT FOOTER */}
            <div className="pt-2 border-t border-[#CBD5E1] flex items-center justify-between text-[0.7rem] text-[#64748B] font-mono-tabular flex-wrap gap-2">
              <span>
                ENDOC · Engineering NG Document Report (ENDER) · {docNo}
              </span>
              <span>Dokumen Terkendali · Siap Cetak A4 Multi-Halaman</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
