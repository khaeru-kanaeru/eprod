import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Camera, ExternalLink, Plus, X } from 'lucide-react';
import { Ticket, TicketPriority, ToastType } from '../types/ngflow';
import {
  compressImageFile,
  extractTagsFromText,
  findDuplicateTickets,
  formatAgingDuration,
  getTicketSectionProgress,
  partitionDuplicateTickets,
  PRIORITY_META,
} from '../utils/ngflow';
import { TicketStatusMarker } from './TicketStatusMarker';

interface CreateTicketModalProps {
  open: boolean;
  existingTickets: Ticket[];
  assyHistory: string[];
  cctHistory: string[];
  prodPicHistory: string[];
  defaultProdPic: string;
  submitting: boolean;
  onClose: () => void;
  onInspectDuplicate: (ticketId: string) => void;
  onCreateTicket: (payload: {
    assyNo: string;
    cctNo: string;
    wpNo: string;
    priority: TicketPriority;
    prodPic: string;
    rawText: string;
    tags: string[];
    prodPhotoDataUrl: string | null;
  }) => Promise<void>;
  onShowToast: (message: string, type?: ToastType) => void;
}

const PRIORITIES: TicketPriority[] = ['critical', 'high', 'normal'];

export function CreateTicketModal({
  open,
  existingTickets,
  assyHistory,
  cctHistory,
  prodPicHistory,
  defaultProdPic,
  submitting,
  onClose,
  onInspectDuplicate,
  onCreateTicket,
  onShowToast,
}: CreateTicketModalProps) {
  const [assyNo, setAssyNo] = useState('');
  const [cctNo, setCctNo] = useState('');
  const [wpNo, setWpNo] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('normal');
  const [prodPic, setProdPic] = useState(defaultProdPic);
  const [rawText, setRawText] = useState('');
  const [prodPhoto, setProdPhoto] = useState<string | null>(null);
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);

  const assyInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setProdPic((prev) => prev || defaultProdPic);
    const timer = window.setTimeout(() => {
      assyInputRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [open, defaultProdPic]);

  useEffect(() => {
    if (!open) return;

    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.includes('image')) {
          const file = items[i].getAsFile();
          if (!file) continue;
          try {
            const compressed = await compressImageFile(file);
            setProdPhoto(compressed);
            onShowToast('Foto bukti Customer dikompres & siap dilampirkan.', 'success');
          } catch (err) {
            onShowToast(err instanceof Error ? err.message : 'Gagal memproses foto.', 'error');
          }
          break;
        }
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [open, onShowToast]);

  const liveTags = useMemo(() => {
    if (!rawText.trim()) return [];
    return extractTagsFromText(rawText);
  }, [rawText]);

  const duplicateMatches = useMemo(
    () => findDuplicateTickets(existingTickets, assyNo, cctNo),
    [existingTickets, assyNo, cctNo]
  );

  const { openMatches, solvedMatches } = useMemo(
    () => partitionDuplicateTickets(duplicateMatches),
    [duplicateMatches]
  );

  const openMatchesKey = useMemo(
    () => openMatches.map((m) => m.id).join('|'),
    [openMatches]
  );

  useEffect(() => {
    setDuplicateConfirmed(false);
  }, [assyNo, cctNo, openMatchesKey]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setProdPhoto(compressed);
      onShowToast('Foto bukti Customer dikompres & siap dilampirkan.', 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal memproses foto.', 'error');
    }
    e.target.value = '';
  };

  const resetForm = () => {
    setAssyNo('');
    setCctNo('');
    setWpNo('');
    setPriority('normal');
    setRawText('');
    setProdPhoto(null);
    setDuplicateConfirmed(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAssy = assyNo.trim();
    const cleanCct = cctNo.trim();
    const cleanWp = wpNo.trim();
    const cleanPic = prodPic.trim();
    const cleanText = rawText.trim();

    if (!cleanAssy || !cleanCct || !cleanPic || !cleanText) {
      onShowToast('No. Assy, No. CCT, PIC Input, dan Deskripsi NG wajib diisi.', 'warning');
      return;
    }

    if (openMatches.length > 0 && !duplicateConfirmed) {
      onShowToast(
        'Centang konfirmasi duplikat terlebih dahulu atau buka thread aktif Assy & CCT yang sama.',
        'warning'
      );
      return;
    }

    const extracted = extractTagsFromText(cleanText);
    await onCreateTicket({
      assyNo: cleanAssy.slice(0, 60),
      cctNo: cleanCct.slice(0, 60),
      wpNo: cleanWp.slice(0, 40),
      priority,
      prodPic: cleanPic.slice(0, 80),
      rawText: cleanText.slice(0, 2000),
      tags: extracted,
      prodPhotoDataUrl: prodPhoto,
    });
    resetForm();
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 z-110 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="createTicketTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full overflow-hidden shadow-xl animate-modal-enter my-auto">
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#F97316] text-white border-b border-[#C2410C]/30 flex items-center justify-between gap-4">
          <h2 id="createTicketTitle" className="text-base font-extrabold text-white">
            Input Laporan NG
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup"
            className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="p-5 space-y-4">
          {/* 1. Code Row: ASSY, CCT, WP */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="createAssyNo"
                className="block text-xs font-bold text-slate-900 mb-1"
              >
                No. Assy <span className="text-red-600">*</span>
              </label>
              <input
                ref={assyInputRef}
                id="createAssyNo"
                type="text"
                list="assyHistoryList"
                value={assyNo}
                onChange={(e) => setAssyNo(e.target.value)}
                maxLength={60}
                required
                className="w-full px-3 py-2 font-mono-tabular text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-600/20"
              />
              <datalist id="assyHistoryList">
                {assyHistory.slice(0, 20).map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="createCctNo"
                className="block text-xs font-bold text-slate-900 mb-1"
              >
                No. CCT <span className="text-red-600">*</span>
              </label>
              <input
                id="createCctNo"
                type="text"
                list="cctHistoryList"
                value={cctNo}
                onChange={(e) => setCctNo(e.target.value)}
                maxLength={60}
                required
                className="w-full px-3 py-2 font-mono-tabular text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-600/20"
              />
              <datalist id="cctHistoryList">
                {cctHistory.slice(0, 20).map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="createWpNo" className="block text-xs font-bold text-slate-900 mb-1">
                Work Point (WP)
              </label>
              <input
                id="createWpNo"
                type="text"
                value={wpNo}
                onChange={(e) => setWpNo(e.target.value)}
                maxLength={40}
                className="w-full px-3 py-2 font-mono-tabular text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-600/20"
              />
            </div>
          </div>

          {/* Automatic Duplicate Detection Banner */}
          {duplicateMatches.length > 0 && (
            <div
              className={`p-3 rounded-lg space-y-2.5 border ${
                openMatches.length > 0
                  ? 'bg-red-50/80 border-red-300'
                  : 'bg-amber-50 border-amber-300'
              }`}
            >
              {openMatches.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-start gap-2 text-xs font-bold text-red-900">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <div>
                        Peringatan Duplikat Aktif: {openMatches.length} tiket Open untuk Assy &amp;
                        CCT ini masih diproses
                      </div>
                      <p className="text-[11px] font-normal text-red-800/90 mt-0.5">
                        Periksa thread aktif di bawah agar tidak terjadi laporan ganda pada line
                        yang sama.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {openMatches.slice(0, 3).map((dup) => {
                      const prog = getTicketSectionProgress(dup);
                      const age = formatAgingDuration(dup.reportedAtMs);
                      return (
                        <div
                          key={dup.id}
                          className="flex items-center justify-between gap-3 bg-white border border-red-200 rounded-lg px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <TicketStatusMarker status={dup.status} compact />
                              <span className="font-mono-tabular font-bold text-slate-800">
                                {dup.prodDept}
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="text-slate-600">{dup.prodPic}</span>
                              <span className="text-slate-300">·</span>
                              <span className="font-mono-tabular text-slate-500">{age.label}</span>
                              {prog.total > 0 && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="font-mono-tabular font-semibold text-blue-700">
                                    {prog.closed}/{prog.total} section close
                                  </span>
                                </>
                              )}
                            </div>
                            <p className="text-slate-700 truncate">{dup.rawText}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onInspectDuplicate(dup.id);
                            }}
                            className="shrink-0 text-blue-700 hover:text-blue-900 font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            Buka Thread Aktif
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <label className="flex items-start gap-2 pt-1 text-[11.5px] font-semibold text-red-950 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={duplicateConfirmed}
                      onChange={(e) => setDuplicateConfirmed(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-red-400 text-red-600 focus:ring-red-500"
                    />
                    <span>
                      Saya sudah mengecek tiket aktif di atas dan mengonfirmasi masalah ini berbeda
                      sehingga perlu membuat laporan baru.
                    </span>
                  </label>
                </div>
              )}

              {solvedMatches.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-amber-900">
                    Riwayat Solved Sebelumnya ({solvedMatches.length} tiket Assy &amp; CCT sama)
                  </div>
                  {solvedMatches.slice(0, 2).map((dup) => (
                    <div
                      key={dup.id}
                      className="flex items-center justify-between gap-3 bg-white border border-amber-200 rounded-lg px-3 py-1.5 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <TicketStatusMarker status={dup.status} compact />
                        <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0">
                          {dup.prodDept}
                        </span>
                        <span className="text-slate-700 truncate">{dup.rawText}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onInspectDuplicate(dup.id);
                        }}
                        className="shrink-0 text-blue-700 hover:text-blue-900 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        Lihat Riwayat
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. Keluhan NG */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="createRawText" className="text-xs font-bold text-slate-900">
                Keluhan NG <span className="text-red-600">*</span>
              </label>
              {liveTags.length > 0 && (
                <span className="font-mono-tabular text-[0.72rem] font-medium text-slate-500 truncate max-w-[340px]">
                  {liveTags.map((t) => `#${t}`).join(' · ')}
                </span>
              )}
            </div>
            <textarea
              id="createRawText"
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              maxLength={2000}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 resize-y focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-600/20"
            />
          </div>

          {/* 3. Lampiran Foto */}
          <div>
            <div className="text-xs font-bold text-slate-900 mb-1">Lampiran Foto</div>
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className="border border-dashed border-slate-300 rounded-lg bg-slate-50 px-3.5 py-2 flex items-center justify-between gap-2 cursor-pointer hover:border-orange-600 hover:bg-orange-50/40 transition-colors"
            >
              <span className="text-xs text-slate-700 inline-flex items-center gap-2">
                <Camera className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Pilih foto atau tempel (Ctrl+V)</span>
              </span>
              <span className="text-xs font-semibold text-slate-800 px-2.5 py-1 bg-white border border-slate-200 rounded-md">
                Upload
              </span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />

            {prodPhoto && (
              <div className="mt-2 relative inline-block border border-slate-300 rounded-lg overflow-hidden bg-slate-950">
                <img
                  src={prodPhoto}
                  alt="Preview Foto Bukti Customer"
                  referrerPolicy="no-referrer"
                  className="block max-h-[110px] max-w-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => setProdPhoto(null)}
                  title="Hapus foto"
                  className="absolute top-1.5 right-1.5 bg-slate-900/90 text-white border border-white/25 w-5.5 h-5.5 rounded-full text-xs cursor-pointer flex items-center justify-center hover:bg-red-600"
                >
                  &times;
                </button>
              </div>
            )}
          </div>

          {/* 4. Prioritas + PIC Input */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-bold text-slate-900 mb-1">
                Prioritas <span className="text-red-600">*</span>
              </div>
              <div
                className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg"
                role="radiogroup"
                aria-label="Prioritas"
              >
                {PRIORITIES.map((p) => {
                  const active = priority === p;
                  const activeStyle =
                    p === 'critical'
                      ? 'bg-red-600 text-white'
                      : p === 'high'
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-900 text-white';
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={`px-2 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                        active ? activeStyle : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      {PRIORITY_META[p].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="createProdPic"
                className="block text-xs font-bold text-slate-900 mb-1"
              >
                PIC Pelapor <span className="text-red-600">*</span>
              </label>
              <input
                id="createProdPic"
                type="text"
                list="prodPicHistoryList"
                value={prodPic}
                onChange={(e) => setProdPic(e.target.value)}
                maxLength={80}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-600/20"
              />
              <datalist id="prodPicHistoryList">
                {prodPicHistory.slice(0, 15).map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-bold text-white bg-orange-600 rounded-lg cursor-pointer inline-flex items-center gap-1.5 hover:bg-orange-700 disabled:opacity-60 transition-colors"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Mengirim...' : 'Kirim Laporan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
