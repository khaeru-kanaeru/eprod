import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  ExternalLink,
  FileEdit,
  Paperclip,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { DraftItem, ProdDept, Ticket, TicketPriority, ToastType } from '../types/ngflow';
import {
  compressImageFile,
  extractTagsFromText,
  FALLBACK_TAG,
  findDuplicateTickets,
  formatAgingDuration,
  getTicketSectionProgress,
  partitionDuplicateTickets,
  PRIORITY_META,
  PROD_DEPT_META,
  PROD_DEPT_NG_CATEGORIES,
} from '../utils/ngflow';
import { HistoryFilterInput } from './HistoryFilterInput';
import { TicketStatusMarker } from './TicketStatusMarker';

export interface InlineComposePanelHandle {
  requestClose: (afterClose: () => void) => void;
  hasUnsavedInput: () => boolean;
}

interface InlineComposePanelProps {
  prodDept: ProdDept;
  activeDraft: DraftItem | null;
  draftsCount: number;
  existingTickets: Ticket[];
  assyHistory: string[];
  cctHistory: string[];
  wpHistory: string[];
  prodPicHistory: string[];
  defaultProdPic: string;
  submitting: boolean;
  onCancel: () => void;
  onOpenDraftsFolder: () => void;
  onSaveDraft: (
    draftPayload: {
      id?: string;
      assyNo: string;
      cctNo: string;
      wpNo: string;
      priority: TicketPriority;
      prodPic: string;
      rawText: string;
      tags: string[];
      prodPhotoDataUrl: string | null;
    },
    options?: { openDraftsFolder?: boolean }
  ) => void;
  onDeleteDraft?: (draftId: string) => void;
  onInspectDuplicate: (ticketId: string) => void;
  onSubmitTicket: (
    payload: {
      assyNo: string;
      cctNo: string;
      wpNo: string;
      priority: TicketPriority;
      prodPic: string;
      rawText: string;
      tags: string[];
      prodPhotoDataUrl: string | null;
    },
    sourceDraftId?: string
  ) => Promise<void>;
  onShowToast: (message: string, type?: ToastType) => void;
}

const PRIORITIES: TicketPriority[] = ['critical', 'high', 'normal'];

export const InlineComposePanel = forwardRef<InlineComposePanelHandle, InlineComposePanelProps>(
  function InlineComposePanel(
    {
      prodDept,
      activeDraft,
      draftsCount,
      existingTickets,
      assyHistory,
      cctHistory,
      wpHistory,
      prodPicHistory,
      defaultProdPic,
      submitting,
      onCancel,
      onOpenDraftsFolder,
      onSaveDraft,
      onDeleteDraft,
      onInspectDuplicate,
      onSubmitTicket,
      onShowToast,
    },
    ref
  ) {
    const [assyNo, setAssyNo] = useState(activeDraft?.assyNo || '');
    const [cctNo, setCctNo] = useState(activeDraft?.cctNo || '');
    const [wpNo, setWpNo] = useState(activeDraft?.wpNo || '');
    const [priority, setPriority] = useState<TicketPriority>(activeDraft?.priority || 'normal');
    const [prodPic, setProdPic] = useState(activeDraft?.prodPic || defaultProdPic);
    const [rawText, setRawText] = useState(activeDraft?.rawText || '');
    const [manualTag, setManualTag] = useState<string>(activeDraft?.tags?.[0] || '');
    const [prodPhoto, setProdPhoto] = useState<string | null>(
      activeDraft?.prodPhotoDataUrl || null
    );

    // Unsaved-changes confirmation modal state
    const [draftConfirmOpen, setDraftConfirmOpen] = useState(false);
    const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);
    const pendingAfterCloseRef = useRef<(() => void) | null>(null);

    const assyInputRef = useRef<HTMLInputElement>(null);
    const cctInputRef = useRef<HTMLInputElement>(null);
    const wpInputRef = useRef<HTMLInputElement>(null);
    const prodPicInputRef = useRef<HTMLInputElement>(null);
    const tagSelectRef = useRef<HTMLSelectElement>(null);
    const rawTextareaRef = useRef<HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
      setAssyNo(activeDraft?.assyNo || '');
      setCctNo(activeDraft?.cctNo || '');
      setWpNo(activeDraft?.wpNo || '');
      setPriority(activeDraft?.priority || 'normal');
      setProdPic(activeDraft?.prodPic || defaultProdPic);
      setRawText(activeDraft?.rawText || '');
      setManualTag(activeDraft?.tags?.[0] || '');
      setProdPhoto(activeDraft?.prodPhotoDataUrl || null);
      setDraftConfirmOpen(false);
      pendingAfterCloseRef.current = null;

      const timer = window.setTimeout(() => {
        assyInputRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(timer);
    }, [activeDraft]);

    useEffect(() => {
      if (!activeDraft?.prodPic && defaultProdPic) {
        setProdPic((prev) => (prev.trim() ? prev : defaultProdPic));
      }
    }, [activeDraft?.prodPic, defaultProdPic]);

    useEffect(() => {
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
              onShowToast('Foto bukti Customer dikompres & dilampirkan.', 'success');
            } catch (err) {
              onShowToast(err instanceof Error ? err.message : 'Gagal memproses foto.', 'error');
            }
            break;
          }
        }
      };

      document.addEventListener('paste', handlePaste);
      return () => document.removeEventListener('paste', handlePaste);
    }, [onShowToast]);

    const deptMeta = PROD_DEPT_META[prodDept];
    const deptCategoryGroups = useMemo(() => PROD_DEPT_NG_CATEGORIES[prodDept], [prodDept]);

    const computedTags = useMemo(() => {
      const auto = rawText.trim() ? extractTagsFromText(rawText, prodDept) : [];
      if (manualTag) {
        const rest = auto.filter((t) => t !== manualTag && t !== FALLBACK_TAG);
        return [manualTag, ...rest].slice(0, 10);
      }
      return auto.length > 0 ? auto : [FALLBACK_TAG];
    }, [rawText, manualTag, prodDept]);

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

    // Detect if user has entered or modified even a small amount of data
    const hasUnsavedInput = useMemo(() => {
      if (activeDraft) {
        return (
          assyNo.trim() !== (activeDraft.assyNo || '').trim() ||
          cctNo.trim() !== (activeDraft.cctNo || '').trim() ||
          wpNo.trim() !== (activeDraft.wpNo || '').trim() ||
          rawText.trim() !== (activeDraft.rawText || '').trim() ||
          priority !== activeDraft.priority ||
          prodPic.trim() !== (activeDraft.prodPic || '').trim() ||
          manualTag !== (activeDraft.tags?.[0] || '') ||
          prodPhoto !== (activeDraft.prodPhotoDataUrl || null)
        );
      }
      const picChangedFromDefault =
        prodPic.trim() !== '' && prodPic.trim() !== defaultProdPic.trim();
      return Boolean(
        assyNo.trim() ||
          cctNo.trim() ||
          wpNo.trim() ||
          rawText.trim() ||
          prodPhoto ||
          manualTag ||
          priority !== 'normal' ||
          picChangedFromDefault
      );
    }, [
      activeDraft,
      assyNo,
      cctNo,
      wpNo,
      rawText,
      priority,
      prodPic,
      defaultProdPic,
      manualTag,
      prodPhoto,
    ]);

    const buildDraftPayload = useCallback(
      () => ({
        id: activeDraft?.id,
        assyNo: assyNo.trim().slice(0, 60),
        cctNo: cctNo.trim().slice(0, 60),
        wpNo: wpNo.trim().slice(0, 40),
        priority,
        prodPic: prodPic.trim().slice(0, 80),
        rawText: rawText.trim().slice(0, 2000),
        tags: computedTags,
        prodPhotoDataUrl: prodPhoto,
      }),
      [activeDraft?.id, assyNo, cctNo, wpNo, priority, prodPic, rawText, computedTags, prodPhoto]
    );

    const requestClose = useCallback(
      (afterClose: () => void) => {
        if (submitting) return;
        if (!hasUnsavedInput) {
          afterClose();
          return;
        }
        pendingAfterCloseRef.current = afterClose;
        setDraftConfirmOpen(true);
      },
      [submitting, hasUnsavedInput]
    );

    useImperativeHandle(
      ref,
      () => ({
        requestClose,
        hasUnsavedInput: () => hasUnsavedInput,
      }),
      [requestClose, hasUnsavedInput]
    );

    const handleConfirmSaveToDraftAndClose = () => {
      onSaveDraft(buildDraftPayload(), { openDraftsFolder: false });
      setDraftConfirmOpen(false);
      const next = pendingAfterCloseRef.current;
      pendingAfterCloseRef.current = null;
      if (next) next();
      else onCancel();
    };

    const handleConfirmDiscardAndClose = () => {
      setDraftConfirmOpen(false);
      const next = pendingAfterCloseRef.current;
      pendingAfterCloseRef.current = null;
      if (next) next();
      else onCancel();
    };

    const handleCancelDraftConfirm = () => {
      setDraftConfirmOpen(false);
      pendingAfterCloseRef.current = null;
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const compressed = await compressImageFile(file);
        setProdPhoto(compressed);
        onShowToast('Foto bukti Customer dikompres & dilampirkan.', 'success');
      } catch (err) {
        onShowToast(err instanceof Error ? err.message : 'Gagal memproses foto.', 'error');
      }
      e.target.value = '';
    };

    const handleClickSaveDraft = () => {
      if (!assyNo.trim() && !cctNo.trim() && !wpNo.trim() && !rawText.trim() && !prodPhoto) {
        onShowToast('Isi minimal satu kolom sebelum menyimpan ke Draf.', 'warning');
        return;
      }
      onSaveDraft(buildDraftPayload(), { openDraftsFolder: true });
    };

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const cleanAssy = assyNo.trim();
      const cleanCct = cctNo.trim();
      const cleanWp = wpNo.trim();
      const cleanPic = prodPic.trim();
      const cleanText = rawText.trim();

      if (!cleanAssy || !cleanCct || !cleanWp) {
        onShowToast('No. Assy, No. CCT, dan WP wajib diisi.', 'warning');
        return;
      }
      if (!cleanPic || !cleanText) {
        onShowToast('PIC Pelapor dan Isi Pesan NG wajib diisi.', 'warning');
        return;
      }
      if (openMatches.length > 0 && !duplicateConfirmed) {
        onShowToast(
          'Centang konfirmasi duplikat terlebih dahulu atau buka thread aktif Assy & CCT yang sama.',
          'warning'
        );
        return;
      }

      await onSubmitTicket(
        {
          assyNo: cleanAssy.slice(0, 60),
          cctNo: cleanCct.slice(0, 60),
          wpNo: cleanWp.slice(0, 40),
          priority,
          prodPic: cleanPic.slice(0, 80),
          rawText: cleanText.slice(0, 2000),
          tags: computedTags,
          prodPhotoDataUrl: prodPhoto,
        },
        activeDraft?.id
      );
    };

    return (
      <div className="h-full flex flex-col bg-white relative">
        {/* Colored Customer Composer Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#F97316] text-white border-b border-[#C2410C]/30 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => requestClose(onCancel)}
              disabled={submitting}
              title="Kembali ke daftar pesan (Esc)"
              aria-label="Kembali ke daftar pesan (Esc)"
              className="h-9 px-2.5 sm:px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-white/15 border border-white/25 rounded-lg hover:bg-white hover:text-[#0B162C] cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Kembali</span>
              <kbd
                aria-hidden="true"
                className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[0.6rem] font-mono-tabular font-bold text-white/95 bg-white/15 border border-white/25 rounded leading-none select-none"
              >
                Esc
              </kbd>
            </button>
            <span className="font-display text-base sm:text-xl font-extrabold text-white">
              {activeDraft ? 'Lanjutkan Draf' : 'Report NG Document Baru'}
            </span>
            <span className="font-mono-tabular text-xs font-extrabold text-white bg-white/18 border border-white/25 px-2 py-0.5 rounded-md">
              Dept {deptMeta.code}
            </span>
            <span className="text-xs font-medium text-orange-100/95 hidden md:inline">
              · Assy, CCT, dan WP wajib diisi
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => requestClose(onOpenDraftsFolder)}
              className="px-3 py-1.5 text-xs font-bold text-white bg-white/15 border border-white/25 rounded-lg hover:bg-white hover:text-[#0B162C] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <FileEdit className="w-3.5 h-3.5" />
              <span>Draf ({draftsCount})</span>
            </button>
          </div>
        </div>

        {/* Scrollable Email Composer Body */}
        <form
          onSubmit={handleSubmit}
          autoComplete="off"
          className="flex-1 overflow-y-auto p-5 space-y-4 flex flex-col bg-white"
        >
          {/* Mandatory Subject Codes: ASSY, CCT, WP */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="inlineAssyNo" className="text-xs font-bold text-slate-900">
                  No. Assy <span className="text-red-600">*</span>
                </label>
                <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400">
                  <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
                    Enter ↵
                  </kbd>
                  <span>Lanjut</span>
                </span>
              </div>
              <HistoryFilterInput
                ref={assyInputRef}
                id="inlineAssyNo"
                value={assyNo}
                onChange={setAssyNo}
                options={assyHistory}
                maxLength={60}
                required
                mono
                onAfterSelect={() => cctInputRef.current?.focus()}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="inlineCctNo" className="text-xs font-bold text-slate-900">
                  No. CCT <span className="text-red-600">*</span>
                </label>
                <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400">
                  <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
                    Enter ↵
                  </kbd>
                  <span>Lanjut</span>
                </span>
              </div>
              <HistoryFilterInput
                ref={cctInputRef}
                id="inlineCctNo"
                value={cctNo}
                onChange={setCctNo}
                options={cctHistory}
                maxLength={60}
                required
                mono
                onAfterSelect={() => wpInputRef.current?.focus()}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="inlineWpNo" className="text-xs font-bold text-slate-900">
                  WP <span className="text-red-600">*</span>
                </label>
                <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400">
                  <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
                    Enter ↵
                  </kbd>
                  <span>Lanjut</span>
                </span>
              </div>
              <HistoryFilterInput
                ref={wpInputRef}
                id="inlineWpNo"
                value={wpNo}
                onChange={setWpNo}
                options={wpHistory}
                maxLength={40}
                required
                mono
                onAfterSelect={() => prodPicInputRef.current?.focus()}
              />
            </div>
          </div>

          {/* Duplicate Warning */}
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
                        CCT ini masih berjalan
                      </div>
                      <p className="text-[11px] font-normal text-red-800/90 mt-0.5">
                        Cek thread aktif di bawah terlebih dahulu agar tidak terjadi input ganda
                        pada Assy &amp; CCT yang sama.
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
                            onClick={() => requestClose(() => onInspectDuplicate(dup.id))}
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
                      Saya sudah memeriksa tiket aktif di atas dan mengonfirmasi masalah ini berbeda
                      sehingga tetap perlu membuat laporan NG baru.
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
                        onClick={() => requestClose(() => onInspectDuplicate(dup.id))}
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

          {/* Meta Row: PIC Pelapor, Tag Judul, Prioritas */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="inlineProdPic" className="text-xs font-bold text-slate-900">
                  PIC Pelapor <span className="text-red-600">*</span>
                </label>
                <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400">
                  <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
                    Enter ↵
                  </kbd>
                  <span>Lanjut</span>
                </span>
              </div>
              <HistoryFilterInput
                ref={prodPicInputRef}
                id="inlineProdPic"
                value={prodPic}
                onChange={setProdPic}
                options={defaultProdPic ? [defaultProdPic, ...prodPicHistory] : prodPicHistory}
                maxLength={80}
                required
                onAfterSelect={() => tagSelectRef.current?.focus()}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="inlineTagSelect" className="text-xs font-bold text-slate-900">
                  Kategori NG ({deptMeta.code})
                </label>
                <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400">
                  <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
                    Enter ↵
                  </kbd>
                  <span>Lanjut</span>
                </span>
              </div>
              <select
                ref={tagSelectRef}
                id="inlineTagSelect"
                value={manualTag}
                onChange={(e) => setManualTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    rawTextareaRef.current?.focus();
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600"
              >
                <option value="">Otomatis ({computedTags[0]})</option>
                {deptCategoryGroups.map((group) => (
                  <optgroup key={group.group} label={`${deptMeta.code} — ${group.group}`}>
                    {group.items.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <optgroup label="Lainnya">
                  <option value={FALLBACK_TAG}>{FALLBACK_TAG}</option>
                </optgroup>
              </select>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-900 mb-1">Prioritas</div>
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
          </div>

          {/* Email Body: Isi Pesan NG */}
          <div className="flex-1 flex flex-col min-h-[150px]">
            <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <label htmlFor="inlineRawText" className="text-xs font-bold text-slate-900">
                Isi Pesan / Keluhan NG <span className="text-red-600">*</span>
              </label>
              <div className="flex items-center gap-3">
                <span className="text-[0.72rem] font-semibold text-slate-500 truncate max-w-[260px]">
                  Tag: {computedTags.join(' · ')}
                </span>
                <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400 shrink-0">
                  <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
                    Ctrl+Enter
                  </kbd>
                  <span>Kirim</span>
                </span>
              </div>
            </div>
            <textarea
              ref={rawTextareaRef}
              id="inlineRawText"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              maxLength={2000}
              required
              className="w-full flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 leading-relaxed resize-y focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-600/20"
            />
          </div>

          {/* Attachment Zone */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-bold text-slate-900">Lampiran Bukti Foto</span>
              {prodPhoto && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <Paperclip className="w-3.5 h-3.5" />+ 1 lampiran siap dikirim
                </span>
              )}
            </div>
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
              className="border border-dashed border-slate-300 rounded-lg bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:border-orange-600 hover:bg-orange-50/40 transition-colors"
            >
              <span className="text-xs text-slate-700 inline-flex items-center gap-2">
                <Camera className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Pilih foto bukti atau tempel langsung (Ctrl+V)</span>
              </span>
              <span className="text-xs font-semibold text-slate-800 px-2.5 py-1 bg-white border border-slate-200 rounded-md">
                Lampirkan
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
              <div className="mt-2.5 relative inline-block border border-slate-300 rounded-lg overflow-hidden bg-slate-950">
                <img
                  src={prodPhoto}
                  alt="Preview Lampiran Bukti"
                  referrerPolicy="no-referrer"
                  className="block max-h-[140px] max-w-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => setProdPhoto(null)}
                  title="Hapus lampiran"
                  className="absolute top-1.5 right-1.5 bg-slate-900/90 text-white border border-white/25 w-5.5 h-5.5 rounded-full text-xs cursor-pointer flex items-center justify-center hover:bg-red-600"
                >
                  &times;
                </button>
              </div>
            )}
          </div>

          {/* Footer Action Bar */}
          <div className="pt-3 border-t border-[#D8E2F0] flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClickSaveDraft}
                disabled={submitting}
                className="px-3.5 py-2 text-xs font-semibold text-[#0B162C] bg-[#F8FAFD] border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <FileEdit className="w-4 h-4 text-[#D97706]" />
                <span>{activeDraft ? 'Perbarui Draf' : 'Simpan ke Draf'}</span>
              </button>

              {activeDraft && onDeleteDraft && (
                <button
                  type="button"
                  onClick={() => onDeleteDraft(activeDraft.id)}
                  disabled={submitting}
                  className="px-3 py-2 text-xs font-semibold text-[#DC2626] hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Draf
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => requestClose(onCancel)}
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-[#3B4B68] bg-white border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-bold text-white bg-[#EA580C] rounded-lg hover:bg-[#C2410C] disabled:opacity-60 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shadow-xs"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Mengirim...' : 'Kirim Pesan NG'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* SAVE-TO-DRAFT CONFIRMATION MODAL WHEN CLOSING WITH UNSAVED INPUT */}
        {draftConfirmOpen && (
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px] z-120 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="saveDraftConfirmTitle"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleCancelDraftConfirm();
            }}
          >
            <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full shadow-2xl overflow-hidden animate-modal-enter">
              <div className="px-5 py-4 bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#F59E0B] text-white border-b border-amber-700/30 flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white/18 border border-white/25 text-white flex items-center justify-center shrink-0">
                  <Save className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="saveDraftConfirmTitle"
                    className="text-sm sm:text-base font-extrabold text-white"
                  >
                    Simpan Pesan ke Draf?
                  </h3>
                  <p className="text-xs text-amber-50/95 mt-0.5 leading-relaxed">
                    Anda sudah mengisi sebagian form Report NG Document namun belum mengirim atau menyimpannya.
                    Ingin menyimpan perubahan ini ke folder <strong>Draf</strong> terlebih dahulu?
                  </p>
                </div>
              </div>

              {(assyNo.trim() || cctNo.trim() || wpNo.trim() || rawText.trim()) && (
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 text-xs space-y-1">
                  {(assyNo.trim() || cctNo.trim() || wpNo.trim()) && (
                    <div className="font-mono-tabular font-bold text-slate-800">
                      {assyNo.trim() || '(Assy kosong)'} · {cctNo.trim() || '(CCT kosong)'}
                      {wpNo.trim() ? ` · WP ${wpNo.trim()}` : ''}
                    </div>
                  )}
                  {rawText.trim() && (
                    <p className="text-slate-600 line-clamp-2">{rawText.trim()}</p>
                  )}
                </div>
              )}

              <div className="px-5 py-3.5 bg-white flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleConfirmDiscardAndClose}
                  className="px-3 py-2 text-xs font-bold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer whitespace-nowrap"
                >
                  Buang Perubahan
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCancelDraftConfirm}
                    className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                  >
                    Lanjut Menulis
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmSaveToDraftAndClose}
                    className="px-3.5 py-2 text-xs font-bold text-white bg-amber-600 rounded-lg hover:bg-amber-700 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
                  >
                    <FileEdit className="w-3.5 h-3.5" />
                    <span>Simpan ke Draf</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
