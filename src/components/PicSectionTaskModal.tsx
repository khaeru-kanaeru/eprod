import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Lock,
  Paperclip,
  PauseCircle,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  EngSectionId,
  PicEngUser,
  SectionTaskStatus,
  Ticket,
  ToastType,
} from '../types/ngflow';
import {
  compressImageFile,
  ENG_SECTION_META,
  evaluateSectionPicAssignment,
  formatCanonicalMpName,
  formatDateTime,
  formatPhaseDateTime,
  getPicUserSections,
  getTicketSectionState,
  normalizeMpNameKey,
  PRIORITY_META,
  summarizeComplaintTitle,
} from '../utils/ngflow';

interface PicSectionTaskModalProps {
  open: boolean;
  ticket: Ticket | null;
  sectionId: EngSectionId | null;
  defaultPicName: string;
  defaultPicUserId?: string;
  loggedInPicUser?: PicEngUser | null;
  knownPicNames?: string[];
  picUsers?: PicEngUser[];
  photoCache: Record<string, string>;
  submitting: boolean;
  onClose: () => void;
  onEnsurePhoto: (photoId: string) => void;
  onZoomImage: (src: string, caption: string) => void;
  onSaveTask: (
    ticket: Ticket,
    sectionId: EngSectionId,
    payload: {
      status: SectionTaskStatus;
      picName: string;
      picUserId?: string;
      note: string;
      pendingReason: string;
      evidencePhotoDataUrl: string | null;
      keepExistingEvidence: boolean;
    }
  ) => Promise<void>;
  onShowToast: (message: string, type: ToastType) => void;
}

export function PicSectionTaskModal({
  open,
  ticket,
  sectionId,
  defaultPicName,
  defaultPicUserId = '',
  loggedInPicUser = null,
  knownPicNames = [],
  picUsers = [],
  photoCache,
  submitting,
  onClose,
  onEnsurePhoto,
  onZoomImage,
  onSaveTask,
  onShowToast,
}: PicSectionTaskModalProps) {
  const [picName, setPicName] = useState('');
  const [selectedPicUserId, setSelectedPicUserId] = useState('');
  const [picQuery, setPicQuery] = useState('');
  const [picDropdownOpen, setPicDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [note, setNote] = useState('');
  const [pendingMode, setPendingMode] = useState(false);
  const [pendingReason, setPendingReason] = useState('');
  const [evidencePreview, setEvidencePreview] = useState<string | null>(null);
  const [keepExistingEvidence, setKeepExistingEvidence] = useState(true);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const picInputRef = useRef<HTMLInputElement>(null);
  const picComboboxRef = useRef<HTMLDivElement>(null);
  const picComboboxInputRef = useRef<HTMLInputElement>(null);
  const noteInputRef = useRef<HTMLTextAreaElement>(null);
  const pendingReasonInputRef = useRef<HTMLInputElement>(null);
  const closeConfirmBtnRef = useRef<HTMLButtonElement>(null);
  const confirmCloseActionRef = useRef<() => void>(() => {});

  const activePicUsers = useMemo(
    () =>
      picUsers
        .filter((u) => u.active)
        .sort((a, b) => a.name.localeCompare(b.name, 'id')),
    [picUsers]
  );

  const hasRegisteredPicUsers = activePicUsers.length > 0;

  const modalAssignmentEval = useMemo(() => {
    if (!ticket || !sectionId) {
      return evaluateSectionPicAssignment(null, loggedInPicUser);
    }
    return evaluateSectionPicAssignment(getTicketSectionState(ticket, sectionId), loggedInPicUser);
  }, [ticket, sectionId, loggedInPicUser]);

  const isIgnoredLocked = modalAssignmentEval.isIgnoredForCurrentPic;
  const isAssignedSpecificallyToMe = modalAssignmentEval.isAssignedToMe;

  const hasHydratedPicUserRef = useRef(false);

  useEffect(() => {
    if (!open || !ticket || !sectionId) {
      hasHydratedPicUserRef.current = false;
      return;
    }
    const state = getTicketSectionState(ticket, sectionId);
    setPicName(
      formatCanonicalMpName(
        loggedInPicUser?.name || state.picName || state.assignedPicName || defaultPicName || ''
      ) ||
        loggedInPicUser?.name ||
        state.picName ||
        state.assignedPicName ||
        defaultPicName ||
        ''
    );

    if (loggedInPicUser && loggedInPicUser.active) {
      setSelectedPicUserId(loggedInPicUser.id);
      setPicQuery(loggedInPicUser.name);
      hasHydratedPicUserRef.current = true;
    } else {
      const stateNameKey = normalizeMpNameKey(state.picName);
      const assignedNameKey = normalizeMpNameKey(state.assignedPicName || '');
      const defaultNameKey = normalizeMpNameKey(defaultPicName);
      const matchedUser =
        (state.picUserId ? activePicUsers.find((u) => u.id === state.picUserId) : undefined) ||
        (stateNameKey
          ? activePicUsers.find(
              (u) => (u.nameKey || normalizeMpNameKey(u.name)) === stateNameKey
            )
          : undefined) ||
        (state.assignedPicUserId
          ? activePicUsers.find((u) => u.id === state.assignedPicUserId)
          : undefined) ||
        (assignedNameKey
          ? activePicUsers.find(
              (u) => (u.nameKey || normalizeMpNameKey(u.name)) === assignedNameKey
            )
          : undefined) ||
        (defaultPicUserId ? activePicUsers.find((u) => u.id === defaultPicUserId) : undefined) ||
        (defaultNameKey
          ? activePicUsers.find(
              (u) => (u.nameKey || normalizeMpNameKey(u.name)) === defaultNameKey
            )
          : undefined);
      setSelectedPicUserId(matchedUser?.id || '');
      setPicQuery(matchedUser?.name || '');
      hasHydratedPicUserRef.current = Boolean(matchedUser) || activePicUsers.length > 0;
    }
    setPicDropdownOpen(false);
    setHighlightedIdx(0);
    setNote(state.note || '');
    setPendingMode(state.status === 'pending');
    setPendingReason(state.pendingReason || '');
    setEvidencePreview(null);
    setKeepExistingEvidence(Boolean(state.hasEvidence && state.evidencePhotoId));
    setCloseConfirmOpen(false);

    if (ticket.hasProdPhoto && ticket.prodPhotoId && !(ticket.prodPhotoId in photoCache)) {
      onEnsurePhoto(ticket.prodPhotoId);
    }
    if (state.hasEvidence && state.evidencePhotoId && !(state.evidencePhotoId in photoCache)) {
      onEnsurePhoto(state.evidencePhotoId);
    }

    const raf = window.requestAnimationFrame(() => {
      noteInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, ticket?.id, sectionId, loggedInPicUser?.id, defaultPicName, defaultPicUserId]);

  // Auto-fill remembered PIC user once if activePicUsers finishes loading after modal opens
  useEffect(() => {
    if (!open || !ticket || !sectionId || loggedInPicUser?.active) return;
    if (hasHydratedPicUserRef.current || activePicUsers.length === 0) return;
    hasHydratedPicUserRef.current = true;
    if (selectedPicUserId || picQuery.trim()) return;

    const state = getTicketSectionState(ticket, sectionId);
    const stateNameKey = normalizeMpNameKey(state.picName);
    const assignedNameKey = normalizeMpNameKey(state.assignedPicName || '');
    const defaultNameKey = normalizeMpNameKey(defaultPicName);
    const matchedUser =
      (state.picUserId ? activePicUsers.find((u) => u.id === state.picUserId) : undefined) ||
      (stateNameKey
        ? activePicUsers.find((u) => (u.nameKey || normalizeMpNameKey(u.name)) === stateNameKey)
        : undefined) ||
      (state.assignedPicUserId
        ? activePicUsers.find((u) => u.id === state.assignedPicUserId)
        : undefined) ||
      (assignedNameKey
        ? activePicUsers.find(
            (u) => (u.nameKey || normalizeMpNameKey(u.name)) === assignedNameKey
          )
        : undefined) ||
      (defaultPicUserId ? activePicUsers.find((u) => u.id === defaultPicUserId) : undefined) ||
      (defaultNameKey
        ? activePicUsers.find((u) => (u.nameKey || normalizeMpNameKey(u.name)) === defaultNameKey)
        : undefined);

    if (matchedUser) {
      setSelectedPicUserId(matchedUser.id);
      setPicQuery(matchedUser.name);
    }
  }, [
    open,
    ticket,
    sectionId,
    loggedInPicUser?.active,
    activePicUsers,
    selectedPicUserId,
    picQuery,
    defaultPicUserId,
    defaultPicName,
  ]);

  // Close searchable dropdown when clicking outside
  useEffect(() => {
    if (!picDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (picComboboxRef.current && !picComboboxRef.current.contains(e.target as Node)) {
        setPicDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [picDropdownOpen]);

  useEffect(() => {
    if (!open || !ticket || !sectionId) return;
    const state = getTicketSectionState(ticket, sectionId);
    if (ticket.hasProdPhoto && ticket.prodPhotoId && !(ticket.prodPhotoId in photoCache)) {
      onEnsurePhoto(ticket.prodPhotoId);
    }
    if (state.hasEvidence && state.evidencePhotoId && !(state.evidencePhotoId in photoCache)) {
      onEnsurePhoto(state.evidencePhotoId);
    }
  }, [open, ticket, sectionId, photoCache, onEnsurePhoto]);

  // Esc key to close (close confirmation modal first, then dropdown, deferring to Lightbox)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        if (document.querySelector('[data-lightbox-open="true"]')) return;
        if (closeConfirmOpen) {
          e.preventDefault();
          e.stopPropagation();
          setCloseConfirmOpen(false);
          return;
        }
        if (picDropdownOpen) {
          e.stopPropagation();
          setPicDropdownOpen(false);
          return;
        }
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, submitting, closeConfirmOpen, picDropdownOpen, onClose]);

  // Second Enter inside confirmation modal executes the Close Section save
  useEffect(() => {
    if (!open || !closeConfirmOpen) return;
    const raf = window.requestAnimationFrame(() => {
      closeConfirmBtnRef.current?.focus();
    });
    const onConfirmKey = (e: KeyboardEvent) => {
      if (submitting) return;
      if (e.key === 'Enter' && !e.shiftKey && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        confirmCloseActionRef.current();
      }
    };
    window.addEventListener('keydown', onConfirmKey, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onConfirmKey, true);
    };
  }, [open, closeConfirmOpen, submitting]);

  // Ctrl+V paste support for evidence photo (disabled when ignored/locked)
  useEffect(() => {
    if (!open || isIgnoredLocked) return;
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            try {
              const compressed = await compressImageFile(file);
              setEvidencePreview(compressed);
              setKeepExistingEvidence(false);
              onShowToast('Foto evidence berhasil ditempel.', 'success');
            } catch (err) {
              onShowToast(
                err instanceof Error ? err.message : 'Gagal memproses gambar.',
                'error'
              );
            }
          }
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, isIgnoredLocked, onShowToast]);

  if (!open || !ticket || !sectionId) return null;

  const sectionMeta = ENG_SECTION_META[sectionId];
  const currentState = getTicketSectionState(ticket, sectionId);
  const pMeta = PRIORITY_META[ticket.priority];
  const prodPhotoSrc =
    ticket.hasProdPhoto && ticket.prodPhotoId ? photoCache[ticket.prodPhotoId] || null : null;
  const savedEvidenceSrc =
    keepExistingEvidence && currentState.hasEvidence && currentState.evidencePhotoId
      ? photoCache[currentState.evidencePhotoId] || null
      : null;
  const effectiveEvidenceSrc = evidencePreview || savedEvidenceSrc;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setEvidencePreview(compressed);
      setKeepExistingEvidence(false);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Gagal memproses gambar evidence.', 'error');
    }
  };

  const selectedRegisteredUser =
    activePicUsers.find((u) => u.id === selectedPicUserId) || null;

  const trimmedPicQuery = picQuery.trim();
  const normalizedPicQuery = trimmedPicQuery.toLowerCase();
  const digitsOnlyPicQuery = trimmedPicQuery.replace(/\D/g, '');

  const filteredPicUsers = (() => {
    if (!trimmedPicQuery) return activePicUsers;
    // If query exactly matches currently selected user's display name, show all users so switching is easy when reopening dropdown
    if (selectedRegisteredUser && selectedRegisteredUser.name.toLowerCase() === normalizedPicQuery) {
      return activePicUsers;
    }
    return activePicUsers.filter((u) => {
      const nameMatch = u.name.toLowerCase().includes(normalizedPicQuery);
      const codeMatch =
        u.userCode.includes(trimmedPicQuery) ||
        `00${u.userCode}`.includes(trimmedPicQuery) ||
        (digitsOnlyPicQuery.length > 0 &&
          (u.userCode.includes(digitsOnlyPicQuery) ||
            `00${u.userCode}`.includes(digitsOnlyPicQuery)));
      const userSections = getPicUserSections(u);
      const sectionMatch = userSections.some(
        (secId) =>
          ENG_SECTION_META[secId].label.toLowerCase().includes(normalizedPicQuery) ||
          ENG_SECTION_META[secId].shortTag.toLowerCase().includes(normalizedPicQuery)
      );
      return nameMatch || codeMatch || sectionMatch;
    });
  })();

  const resolvedQueryUser = (() => {
    if (selectedRegisteredUser) return selectedRegisteredUser;
    if (!trimmedPicQuery) return null;
    if (/^(?:00)?[0-9]{4}$/.test(trimmedPicQuery)) {
      const code4 = trimmedPicQuery.slice(-4);
      const byCode = activePicUsers.find((u) => u.userCode === code4);
      if (byCode) return byCode;
    }
    const key = normalizeMpNameKey(trimmedPicQuery);
    const byName = activePicUsers.find((u) => (u.nameKey || normalizeMpNameKey(u.name)) === key);
    if (byName) return byName;
    if (filteredPicUsers.length === 1 && trimmedPicQuery.length >= 2) {
      return filteredPicUsers[0];
    }
    return null;
  })();

  const handleSelectPicUser = (user: PicEngUser) => {
    setSelectedPicUserId(user.id);
    setPicQuery(user.name);
    setPicDropdownOpen(false);
    setHighlightedIdx(0);
  };

  const handlePicQueryChange = (rawValue: string) => {
    setPicQuery(rawValue);
    setPicDropdownOpen(true);
    setHighlightedIdx(0);

    const trimmed = rawValue.trim();
    if (!trimmed) {
      setSelectedPicUserId('');
      return;
    }
    // Auto-match exact 4-digit code, 00+4-digit code, or exact registered name
    if (/^(?:00)?[0-9]{4}$/.test(trimmed)) {
      const code4 = trimmed.slice(-4);
      const exactCodeUser = activePicUsers.find((u) => u.userCode === code4);
      if (exactCodeUser) {
        setSelectedPicUserId(exactCodeUser.id);
        return;
      }
    }
    const key = normalizeMpNameKey(trimmed);
    const exactNameUser = activePicUsers.find(
      (u) => (u.nameKey || normalizeMpNameKey(u.name)) === key
    );
    setSelectedPicUserId(exactNameUser?.id || '');
  };

  const validateAndPreparePayload = (
    targetStatus: 'pending' | 'close'
  ): {
    status: 'pending' | 'close';
    picName: string;
    picUserId?: string;
    note: string;
    pendingReason: string;
  } | null => {
    const cleanNote = note.trim();
    const cleanPendingReason = pendingReason.trim();

    if (targetStatus === 'close' && !cleanNote) {
      onShowToast('Isi laporan tindakan penyelesaian untuk Admin ENG sebelum Close.', 'error');
      noteInputRef.current?.focus();
      return null;
    }

    let finalPicName = '';
    let finalPicUserId: string | undefined;

    if (hasRegisteredPicUsers) {
      if (!resolvedQueryUser) {
        onShowToast('Pilih atau ketik nama / kode User PIC ENG yang terdaftar.', 'error');
        setPicDropdownOpen(true);
        picComboboxInputRef.current?.focus();
        return null;
      }
      finalPicName = resolvedQueryUser.name;
      finalPicUserId = resolvedQueryUser.id;
    } else {
      const rawTrimmedPic = picName.trim();
      const canonicalPic = formatCanonicalMpName(rawTrimmedPic);
      finalPicName = canonicalPic || rawTrimmedPic;
      if (!finalPicName) {
        onShowToast('Nama PIC Section wajib diisi.', 'error');
        picInputRef.current?.focus();
        return null;
      }
    }

    if (targetStatus === 'pending' && !cleanPendingReason) {
      setPendingMode(true);
      onShowToast('Isi alasan / perlakuan khusus Pending terlebih dahulu.', 'error');
      window.requestAnimationFrame(() => pendingReasonInputRef.current?.focus());
      return null;
    }

    return {
      status: targetStatus,
      picName: finalPicName,
      picUserId: finalPicUserId,
      note: cleanNote,
      pendingReason: targetStatus === 'pending' ? cleanPendingReason : '',
    };
  };

  const submitWithStatus = async (targetStatus: 'pending' | 'close') => {
    if (submitting || isIgnoredLocked) return;
    const validated = validateAndPreparePayload(targetStatus);
    if (!validated) {
      setCloseConfirmOpen(false);
      return;
    }

    const retainExisting =
      !evidencePreview &&
      keepExistingEvidence &&
      Boolean(currentState.hasEvidence && currentState.evidencePhotoId);

    await onSaveTask(ticket, sectionId, {
      status: validated.status,
      picName: validated.picName,
      picUserId: validated.picUserId,
      note: validated.note,
      pendingReason: validated.pendingReason,
      evidencePhotoDataUrl: evidencePreview,
      keepExistingEvidence: retainExisting,
    });
    setCloseConfirmOpen(false);
    onClose();
  };

  confirmCloseActionRef.current = () => {
    void submitWithStatus('close');
  };

  const requestCloseConfirmation = () => {
    if (submitting || isIgnoredLocked) return;
    const validated = validateAndPreparePayload('close');
    if (!validated) return;
    setPicDropdownOpen(false);
    setCloseConfirmOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isIgnoredLocked) return;
    if (closeConfirmOpen) {
      void submitWithStatus('close');
      return;
    }
    requestCloseConfirmation();
  };

  const handlePendingButtonClick = () => {
    if (submitting || isIgnoredLocked) return;
    if (!pendingMode) {
      setPendingMode(true);
      window.requestAnimationFrame(() => pendingReasonInputRef.current?.focus());
      return;
    }
    void submitWithStatus('pending');
  };

  const canonicalPreview = formatCanonicalMpName(picName);
  const currentPicKey = normalizeMpNameKey(picName);
  const matchedExistingMp = currentPicKey
    ? knownPicNames.find((name) => normalizeMpNameKey(name) === currentPicKey) || null
    : null;
  const effectiveNormalizedPreview = matchedExistingMp || canonicalPreview;
  const showNormalizedHint =
    Boolean(picName.trim()) &&
    Boolean(effectiveNormalizedPreview) &&
    picName.trim() !== effectiveNormalizedPreview;

  return (
    <div
      className="fixed inset-0 z-80 bg-[#0B162C]/55 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-5 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Section ${sectionMeta.label} · ${ticket.assyNo}`}
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] bg-white rounded-xl overflow-hidden endoc-modal-frame flex flex-col animate-modal-enter"
      >
        {/* Rich Colored Top Modal Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#0B162C] via-[#153166] to-[#1D6BFF] text-white border-b border-[#0B162C]/30 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 text-[0.7rem] font-extrabold uppercase tracking-wider rounded-md bg-white/15 border border-white/25 text-white">
                Section: {sectionMeta.label}
              </span>
              <span className="font-mono-tabular text-[0.68rem] font-extrabold text-[#E0F2FE] bg-white/12 border border-white/20 px-1.5 py-0.5 rounded leading-none">
                Dept {ticket.prodDept}
              </span>
              <span className="font-mono-tabular text-sm sm:text-base font-extrabold text-white">
                {ticket.assyNo} · {ticket.cctNo}
                {ticket.wpNo ? ` · ${ticket.wpNo}` : ''}
              </span>
              {isIgnoredLocked ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.68rem] font-extrabold uppercase tracking-wide border bg-slate-500/35 border-slate-200/40 text-slate-100">
                  <EyeOff className="w-3 h-3" />
                  <span>Ignored · Khusus {modalAssignmentEval.assignedPicName}</span>
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.68rem] font-extrabold uppercase tracking-wide border ${
                    currentState.status === 'close'
                      ? 'bg-emerald-500/25 border-emerald-300/40 text-emerald-100'
                      : currentState.status === 'pending'
                        ? 'bg-amber-400/25 border-amber-200/45 text-amber-100'
                        : 'bg-orange-500/30 border-orange-300/45 text-orange-100'
                  }`}
                >
                  {currentState.status === 'close' ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : currentState.status === 'pending' ? (
                    <PauseCircle className="w-3 h-3" />
                  ) : (
                    <Clock className="w-3 h-3" />
                  )}
                  <span>
                    {currentState.status === 'close'
                      ? 'Close'
                      : currentState.status === 'pending'
                        ? 'Pending'
                        : 'Open'}
                  </span>
                </span>
              )}
              <span className="font-mono-tabular text-xs font-bold uppercase text-white/85">
                · {pMeta.shortLabel}
              </span>
            </div>
            <p className="text-xs font-medium text-blue-100/90 line-clamp-1">
              {summarizeComplaintTitle(ticket.rawText, ticket.tags[0])}
            </p>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Tutup detail task (Esc)"
            className="h-9 px-2.5 text-xs font-semibold text-white bg-white/12 border border-white/25 rounded-lg hover:bg-white hover:text-[#0B162C] cursor-pointer inline-flex items-center gap-1.5 transition-colors shrink-0"
          >
            <kbd className="px-1 py-0.5 text-[0.6rem] font-mono-tabular bg-white/15 border border-white/25 rounded text-white/90">
              Esc
            </kbd>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Side-by-Side Body */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#D8E2F0]">
            {/* LEFT: READ-ONLY QUEUE DETAIL FROM ADMIN ENG (NO PRODUKSI CHAT) */}
            <div className="p-4 sm:p-5 space-y-4 bg-[#F8FAFD]">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 flex-wrap">
                  <span>
                    Filter dari: <strong className="text-blue-800">{ticket.affectedSectionsBy || 'Admin ENG'}</strong>
                  </span>
                  <span className="font-mono-tabular">
                    Masuk: {formatDateTime(ticket.affectedSectionsUpdatedAtMs || ticket.reportedAtMs)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 pb-2.5 border-b border-slate-100 text-xs">
                    <div>
                      <div className="text-[0.65rem] font-semibold text-slate-400 uppercase">No. Assy</div>
                      <div className="font-mono-tabular font-extrabold text-slate-900">{ticket.assyNo}</div>
                    </div>
                    <div>
                      <div className="text-[0.65rem] font-semibold text-slate-400 uppercase">No. CCT</div>
                      <div className="font-mono-tabular font-extrabold text-slate-900">{ticket.cctNo}</div>
                    </div>
                    <div>
                      <div className="text-[0.65rem] font-semibold text-slate-400 uppercase">WP</div>
                      <div className="font-mono-tabular font-extrabold text-slate-900">{ticket.wpNo || '-'}</div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[0.7rem] font-bold text-slate-500">Masalah Document NG:</div>
                    <p className="text-sm text-slate-900 whitespace-pre-wrap leading-relaxed break-words">
                      {ticket.rawText}
                    </p>
                  </div>

                  {ticket.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {ticket.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 text-[0.68rem] font-semibold bg-slate-100 text-slate-700 rounded-md"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Production Evidence Photo (Read-only reference) */}
              {ticket.hasProdPhoto && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                    <span>Foto Temuan Lapangan</span>
                  </div>
                  {prodPhotoSrc ? (
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-slate-200/80">
                      <img
                        src={prodPhotoSrc}
                        alt={`Foto temuan ${ticket.assyNo}`}
                        onClick={() => onZoomImage(prodPhotoSrc, `Foto Temuan ${ticket.assyNo}`)}
                        className="h-20 w-28 object-cover rounded-lg cursor-zoom-in bg-slate-950 shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => onZoomImage(prodPhotoSrc, `Foto Temuan ${ticket.assyNo}`)}
                        className="text-xs font-bold text-blue-700 hover:underline cursor-pointer inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Perbesar Foto Temuan</span>
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">
                      {ticket.prodPhotoId in photoCache && !photoCache[ticket.prodPhotoId]
                        ? 'Foto temuan tidak tersedia.'
                        : 'Memuat foto temuan...'}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT: IGNORED READ-ONLY LOCK OR EDITABLE WORKFLOW */}
            {isIgnoredLocked ? (
              <div className="p-4 sm:p-5 space-y-4 bg-white flex flex-col">
                <div className="p-4 rounded-xl bg-[#F8FAFD] border border-[#CBD5E1] space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B162C]">
                    <Lock className="w-4 h-4 text-[#64748B] shrink-0" />
                    <span>Status Ignored — Tugas Khusus PIC Terpilih</span>
                  </div>
                  <p className="text-xs text-[#3B4B68] leading-relaxed">
                    Problem ini ditugaskan secara spesifik oleh Admin ENG kepada{' '}
                    <strong className="text-[#0B162C]">
                      {modalAssignmentEval.assignedPicName}
                    </strong>
                    . Notifikasi dan aksi pengerjaan (Pending / Close Section) hanya aktif pada
                    lisensi login PIC tersebut.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-white border border-[#D8E2F0] space-y-3 text-xs flex-1">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E6EDF7] flex-wrap">
                    <span className="font-bold text-[#64748B]">Progres Aktual PIC Terpilih</span>
                    <span
                      className={`font-extrabold uppercase tracking-wider ${
                        currentState.status === 'close'
                          ? 'text-[#059669]'
                          : currentState.status === 'pending'
                            ? 'text-[#D97706]'
                            : 'text-[#EA580C]'
                      }`}
                    >
                      {currentState.status === 'close'
                        ? 'Close'
                        : currentState.status === 'pending'
                          ? 'Pending'
                          : 'Open'}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[0.68rem] font-bold uppercase tracking-wider text-[#64748B]">
                      PIC Penanggung Jawab
                    </div>
                    <div className="font-semibold text-[#0B162C] inline-flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#1D6BFF] shrink-0" />
                      <span>{currentState.picName || modalAssignmentEval.assignedPicName}</span>
                    </div>
                  </div>

                  {currentState.pendingReason && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-[#92400E]">
                      <strong>Catatan Pending:</strong> {currentState.pendingReason}
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="text-[0.68rem] font-bold uppercase tracking-wider text-[#64748B]">
                      Laporan Tindakan / Remarks
                    </div>
                    {currentState.note ? (
                      <p className="text-xs sm:text-sm text-[#0B162C] whitespace-pre-wrap leading-relaxed">
                        {currentState.note}
                      </p>
                    ) : (
                      <p className="text-xs text-[#64748B] italic">
                        Belum ada laporan tindakan dari {modalAssignmentEval.assignedPicName}.
                      </p>
                    )}
                  </div>

                  {savedEvidenceSrc && (
                    <div className="pt-2 border-t border-[#E6EDF7] space-y-1.5">
                      <div className="text-[0.68rem] font-bold uppercase tracking-wider text-[#64748B]">
                        Foto Evidence
                      </div>
                      <div className="flex items-center gap-3 p-2 rounded-xl bg-[#F8FAFD] border border-[#D8E2F0]">
                        <img
                          src={savedEvidenceSrc}
                          alt={`Evidence ${sectionMeta.label}`}
                          onClick={() =>
                            onZoomImage(
                              savedEvidenceSrc,
                              `Evidence ${sectionMeta.label} · ${ticket.assyNo}`
                            )
                          }
                          className="h-16 w-24 object-cover rounded-lg cursor-zoom-in bg-slate-950 shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onZoomImage(
                              savedEvidenceSrc,
                              `Evidence ${sectionMeta.label} · ${ticket.assyNo}`
                            )
                          }
                          className="font-bold text-[#1D6BFF] hover:underline cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat Foto Evidence</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
            <div className="p-4 sm:p-5 space-y-4 bg-white flex flex-col">
              {isAssignedSpecificallyToMe && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs font-semibold text-emerald-800">
                  <UserCheck className="w-4 h-4 text-[#059669] shrink-0" />
                  <span>
                    Tugas khusus ini ditugaskan oleh Admin ENG kepada{' '}
                    <strong>{modalAssignmentEval.assignedPicName}</strong>.
                  </span>
                </div>
              )}

              {/* 1. Note / Action Report to Admin ENG */}
              <div className="space-y-1.5 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label htmlFor="picSectionNote" className="text-xs font-extrabold text-[#0B162C]">
                    1. Laporan Tindakan / Catatan ke Admin ENG <span className="text-red-600">*</span>
                  </label>
                  <span className="text-[0.66rem] text-[#64748B] inline-flex items-center gap-1.5">
                    {currentState.closedAtMs ? (
                      <span className="font-mono-tabular text-emerald-700 font-semibold">
                        Closed {formatPhaseDateTime(currentState.closedAtMs)}
                      </span>
                    ) : (
                      <>
                        <kbd className="px-1 py-0.5 font-mono-tabular font-semibold bg-[#EEF3FA] border border-[#D8E2F0] rounded text-[#3B4B68]">
                          Enter ↵
                        </kbd>
                        <span>Lanjut ke PIC · Shift+Enter baris baru</span>
                      </>
                    )}
                  </span>
                </div>
                <textarea
                  ref={noteInputRef}
                  id="picSectionNote"
                  rows={4}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      requestCloseConfirmation();
                      return;
                    }
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (hasRegisteredPicUsers) {
                        if (!resolvedQueryUser) setPicDropdownOpen(true);
                        picComboboxInputRef.current?.focus();
                      } else {
                        picInputRef.current?.focus();
                      }
                    }
                  }}
                  maxLength={1500}
                  placeholder="Tuliskan hasil perbaikan/revisi dokumen atau catatan laporan untuk Admin ENG..."
                  className="w-full flex-1 min-h-[120px] px-3 py-2.5 text-xs sm:text-sm border border-[#CBD8EC] rounded-xl bg-white text-[#0B162C] leading-relaxed focus:outline-none focus:border-[#1D6BFF] focus:ring-2 focus:ring-[#1D6BFF]/15"
                />
              </div>

              {/* 2. PIC Identity: Single Searchable Filter Dropdown (Name or Code) */}
              {hasRegisteredPicUsers ? (
                <div ref={picComboboxRef} className="space-y-1.5 relative">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label
                      htmlFor="picUserCombobox"
                      className="text-xs font-extrabold text-[#0B162C] block"
                    >
                      2. User PIC ENG <span className="text-red-600">*</span>
                    </label>
                    <span className="text-[0.66rem] text-[#64748B] inline-flex items-center gap-1">
                      <kbd className="px-1 py-0.5 font-mono-tabular font-semibold bg-[#ECFDF5] border border-[#A7F3D0] rounded text-[#047857]">
                        Enter ↵
                      </kbd>
                      <span>{resolvedQueryUser ? 'Konfirmasi Close' : 'Pilih PIC · Konfirmasi'}</span>
                    </span>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-[#64748B] pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      ref={picComboboxInputRef}
                      id="picUserCombobox"
                      type="text"
                      role="combobox"
                      aria-expanded={picDropdownOpen}
                      aria-controls="picUserComboboxList"
                      aria-autocomplete="list"
                      autoComplete="off"
                      readOnly={isAssignedSpecificallyToMe}
                      value={picQuery}
                      onFocus={() => {
                        if (!isAssignedSpecificallyToMe) setPicDropdownOpen(true);
                      }}
                      onChange={(e) => {
                        if (!isAssignedSpecificallyToMe) handlePicQueryChange(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setPicDropdownOpen(true);
                          setHighlightedIdx((prev) =>
                            filteredPicUsers.length > 0 ? (prev + 1) % filteredPicUsers.length : 0
                          );
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setPicDropdownOpen(true);
                          setHighlightedIdx((prev) =>
                            filteredPicUsers.length > 0
                              ? (prev - 1 + filteredPicUsers.length) % filteredPicUsers.length
                              : 0
                          );
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          if (picDropdownOpen && filteredPicUsers.length > 0 && !resolvedQueryUser) {
                            const target =
                              filteredPicUsers[
                                Math.min(highlightedIdx, filteredPicUsers.length - 1)
                              ];
                            if (target) {
                              handleSelectPicUser(target);
                              return;
                            }
                          }
                          if (resolvedQueryUser) {
                            setPicDropdownOpen(false);
                            requestCloseConfirmation();
                            return;
                          }
                          if (filteredPicUsers.length > 0) {
                            const target =
                              filteredPicUsers[
                                Math.min(highlightedIdx, filteredPicUsers.length - 1)
                              ];
                            if (target) handleSelectPicUser(target);
                          } else {
                            requestCloseConfirmation();
                          }
                        }
                      }}
                      placeholder="Ketik nama MP atau kode PIC ENG..."
                      className={`w-full pl-9 pr-14 py-2.5 text-xs sm:text-sm font-semibold border rounded-xl bg-white text-[#0B162C] placeholder:text-[#94A3B8] focus:outline-none transition-colors ${
                        resolvedQueryUser
                          ? 'border-[#059669] focus:border-[#059669] ring-1 ring-[#059669]/15'
                          : 'border-[#CBD8EC] focus:border-[#1D6BFF] focus:ring-2 focus:ring-[#1D6BFF]/15'
                      }`}
                    />

                    {!isAssignedSpecificallyToMe && (
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                      {picQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setPicQuery('');
                            setSelectedPicUserId('');
                            setPicDropdownOpen(true);
                            setHighlightedIdx(0);
                            picComboboxInputRef.current?.focus();
                          }}
                          aria-label="Hapus pencarian PIC ENG"
                          className="p-1 text-[#64748B] hover:text-[#DC2626] rounded cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPicDropdownOpen((prev) => !prev);
                          picComboboxInputRef.current?.focus();
                        }}
                        aria-label="Buka daftar User PIC ENG"
                        className="p-1 text-[#64748B] hover:text-[#0B162C] rounded cursor-pointer"
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${
                            picDropdownOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>
                    )}

                    {picDropdownOpen && (
                      <div
                        id="picUserComboboxList"
                        role="listbox"
                        className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-56 overflow-y-auto rounded-xl bg-white border border-[#D8E2F0] shadow-[0_14px_32px_rgba(11,22,44,0.16)] py-1"
                      >
                        {filteredPicUsers.length === 0 ? (
                          <div className="px-3.5 py-3 text-xs text-[#64748B] text-center">
                            User PIC ENG dengan nama atau kode “{trimmedPicQuery}” tidak ditemukan.
                          </div>
                        ) : (
                          filteredPicUsers.map((user, idx) => {
                            const isSelected = resolvedQueryUser?.id === user.id;
                            const isHighlighted = idx === highlightedIdx;
                            return (
                              <button
                                key={user.id}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onMouseEnter={() => setHighlightedIdx(idx)}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleSelectPicUser(user);
                                }}
                                className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-2 text-xs sm:text-[0.8125rem] cursor-pointer transition-colors ${
                                  isSelected
                                    ? 'bg-[#EFF6FF] text-[#0B162C] font-bold'
                                    : isHighlighted
                                      ? 'bg-[#F8FAFD] text-[#0B162C]'
                                      : 'text-[#3B4B68] hover:bg-[#F8FAFD]'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="truncate font-semibold text-[#0B162C]">
                                    {user.name}
                                  </span>
                                  {getPicUserSections(user).map((secId) => (
                                    <span
                                      key={secId}
                                      className="text-[0.66rem] font-semibold text-[#64748B] bg-[#EEF3FA] px-1.5 py-0.5 rounded shrink-0"
                                    >
                                      {ENG_SECTION_META[secId].shortTag}
                                    </span>
                                  ))}
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono-tabular text-[0.7rem] font-bold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 rounded">
                                    {user.userCode}
                                  </span>
                                  {isSelected && (
                                    <Check className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                                  )}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {resolvedQueryUser ? (
                    <div className="flex items-center gap-1.5 text-[0.72rem] font-semibold text-[#059669]">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        Terpilih: <strong>{resolvedQueryUser.name}</strong> (kode{' '}
                        <span className="font-mono-tabular">{resolvedQueryUser.userCode}</span>) —
                        tekan Enter 2× untuk konfirmasi &amp; Close.
                      </span>
                    </div>
                  ) : (
                    <p className="text-[0.68rem] text-[#64748B]">
                      Ketik nama atau 4 digit kode PIC ENG untuk memfilter lalu pilih dari dropdown.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <label htmlFor="picSectionInput" className="text-xs font-extrabold text-slate-800">
                    2. Nama MP / PIC Section <span className="text-red-600">*</span>
                  </label>
                  <input
                    ref={picInputRef}
                    id="picSectionInput"
                    list="pic-eng-mp-suggestions"
                    type="text"
                    value={picName}
                    onChange={(e) => setPicName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        requestCloseConfirmation();
                      }
                    }}
                    maxLength={80}
                    autoComplete="off"
                    className="w-full px-3 py-2 text-xs sm:text-sm font-semibold border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-[#1D6BFF]"
                  />
                  {knownPicNames.length > 0 && (
                    <datalist id="pic-eng-mp-suggestions">
                      {knownPicNames.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  )}
                  {showNormalizedHint ? (
                    <p className="text-[0.68rem] text-[#1D6BFF] font-medium">
                      Akan diseragamkan sebagai{' '}
                      <strong className="font-bold">{effectiveNormalizedPreview}</strong> agar
                      tercatat sebagai 1 MP unik.
                    </p>
                  ) : (
                    <p className="text-[0.68rem] text-slate-400">
                      Belum ada User PIC terdaftar di Admin ENG. Ketik nama MP untuk sementara.
                    </p>
                  )}
                </div>
              )}

              {/* Conditional Pending Reason Panel (appears when user clicks Pending in bottom bar) */}
              {pendingMode && (
                <div className="p-3 rounded-xl bg-amber-50/85 border border-amber-300 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="picSectionPendingReason"
                      className="text-xs font-extrabold text-amber-900 inline-flex items-center gap-1.5"
                    >
                      <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                      <span>Alasan / Perlakuan Khusus Pending</span>
                      <span className="text-red-600">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setPendingMode(false)}
                      className="text-[0.68rem] font-semibold text-amber-800 hover:underline cursor-pointer"
                    >
                      Batal Pending
                    </button>
                  </div>
                  <input
                    ref={pendingReasonInputRef}
                    id="picSectionPendingReason"
                    type="text"
                    value={pendingReason}
                    onChange={(e) => setPendingReason(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void submitWithStatus('pending');
                      }
                    }}
                    maxLength={500}
                    placeholder="Jelaskan kendala khusus mengapa item ini ditetapkan Pending..."
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-amber-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-amber-600"
                  />
                </div>
              )}

              {/* 3. Evidence Upload / Paste */}
              <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-slate-800 inline-flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-[#1D6BFF]" />
                    <span>Foto Evidence Penyelesaian</span>
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-bold text-[#1D6BFF] hover:text-[#0B162C] cursor-pointer inline-flex items-center gap-1"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>{effectiveEvidenceSrc ? 'Ganti Evidence' : 'Upload / Paste (Ctrl+V)'}</span>
                    </button>
                    {effectiveEvidenceSrc && (
                      <button
                        type="button"
                        onClick={() => {
                          setEvidencePreview(null);
                          setKeepExistingEvidence(false);
                        }}
                        className="text-xs font-bold text-red-600 hover:underline cursor-pointer inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {effectiveEvidenceSrc ? (
                  <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-50 border border-slate-200/80">
                    <img
                      src={effectiveEvidenceSrc}
                      alt={`Evidence ${sectionMeta.label}`}
                      onClick={() =>
                        onZoomImage(
                          effectiveEvidenceSrc,
                          `Evidence ${sectionMeta.label} · ${ticket.assyNo}`
                        )
                      }
                      className="h-16 w-24 object-cover rounded-lg cursor-zoom-in bg-slate-950 shrink-0"
                    />
                    <div className="space-y-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          onZoomImage(
                            effectiveEvidenceSrc,
                            `Evidence ${sectionMeta.label} · ${ticket.assyNo}`
                          )
                        }
                        className="font-bold text-[#1D6BFF] hover:underline cursor-pointer inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Lihat Foto Evidence</span>
                      </button>
                      <p className="text-[0.68rem] text-slate-500">
                        {evidencePreview
                          ? 'Foto evidence baru siap dilaporkan ke Admin ENG.'
                          : 'Foto evidence tersimpan.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-[0.72rem] text-slate-400">
                    Opsional — lampirkan screenshot / foto evidence hasil perbaikan untuk dilihat Admin ENG.
                  </p>
                )}
              </div>
            </div>
            )}
          </div>

          {/* Bottom Footer Action Bar */}
          <div className="px-5 py-3 bg-[#F4F7FC] border-t border-[#D8E2F0] flex items-center justify-between gap-3 flex-wrap shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-[#3B4B68] bg-white border border-[#CFDCEE] rounded-lg hover:bg-[#EEF3FA] hover:text-[#0B162C] cursor-pointer inline-flex items-center gap-2 transition-colors"
            >
              <span>{isIgnoredLocked ? 'Tutup' : 'Batal'}</span>
              <kbd className="px-1.5 py-0.5 text-[0.62rem] font-mono-tabular font-bold text-[#64748B] bg-[#EEF3FA] border border-[#D8E2F0] rounded leading-none">
                Esc
              </kbd>
            </button>

            {isIgnoredLocked ? (
              <span className="text-xs font-semibold text-[#64748B] inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Hanya {modalAssignmentEval.assignedPicName} yang dapat mengerjakan</span>
              </span>
            ) : (
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                disabled={submitting}
                onClick={handlePendingButtonClick}
                className={`px-4 py-2 text-xs font-extrabold rounded-lg cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 transition-all shadow-xs ${
                  pendingMode
                    ? 'bg-gradient-to-b from-[#F59E0B] to-[#D97706] text-white border border-[#B45309] hover:brightness-105'
                    : 'bg-[#FFFBEB] text-[#B45309] border border-[#F59E0B] hover:bg-[#FEF3C7]'
                }`}
              >
                <PauseCircle className="w-4 h-4 shrink-0" />
                <span>
                  {submitting
                    ? 'Menyimpan...'
                    : pendingMode
                      ? 'Simpan Pending'
                      : 'Pending'}
                </span>
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-xs font-extrabold text-white bg-gradient-to-b from-[#10B981] via-[#059669] to-[#047857] border border-[#047857] hover:brightness-105 rounded-lg cursor-pointer inline-flex items-center gap-2 disabled:opacity-50 transition-all shadow-[0_2px_8px_-1px_rgba(5,150,105,0.4)]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Menyimpan...' : 'Close Section'}</span>
                <kbd className="hidden sm:inline-flex px-1.5 py-0.5 text-[0.62rem] font-mono-tabular font-bold text-emerald-50 bg-white/18 border border-white/25 rounded leading-none">
                  Enter ↵
                </kbd>
              </button>
            </div>
            )}
          </div>
        </form>
      </div>

      {/* Confirmation Modal Before Closing Section (Enter #2 confirms & saves) */}
      {closeConfirmOpen && (
        <div
          className="fixed inset-0 z-100 bg-[#0B162C]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="picCloseConfirmTitle"
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget && !submitting) {
              setCloseConfirmOpen(false);
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-xl overflow-hidden endoc-modal-frame animate-modal-enter"
          >
            <div className="px-5 py-3.5 bg-gradient-to-r from-[#065F46] via-[#059669] to-[#10B981] text-white border-b border-[#047857]/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
                <h3
                  id="picCloseConfirmTitle"
                  className="text-sm sm:text-base font-extrabold text-white truncate"
                >
                  Konfirmasi Close Section
                </h3>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setCloseConfirmOpen(false)}
                aria-label="Batal konfirmasi Close"
                className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#065F46] rounded-lg cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 bg-white">
              <p className="text-xs sm:text-sm text-[#3B4B68] leading-relaxed">
                Pastikan hasil pengerjaan section <strong className="text-[#0B162C]">{sectionMeta.label}</strong> sudah
                sesuai sebelum dilaporkan sebagai <strong className="text-[#059669]">Close</strong> ke Admin ENG.
              </p>

              <div className="p-3.5 rounded-xl bg-[#F8FAFD] border border-[#D8E2F0] space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-mono-tabular font-extrabold text-[#0B162C]">
                    {ticket.assyNo} · {ticket.cctNo}
                    {ticket.wpNo ? ` · ${ticket.wpNo}` : ''}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[0.68rem]">
                    {sectionMeta.label}
                  </span>
                </div>

                <div className="text-[#3B4B68]">
                  PIC ENG:{' '}
                  <strong className="text-[#0B162C]">
                    {hasRegisteredPicUsers
                      ? `${resolvedQueryUser?.name || '-'} (${resolvedQueryUser?.userCode || '-'})`
                      : formatCanonicalMpName(picName) || picName}
                  </strong>
                </div>

                <div className="pt-1.5 border-t border-[#E6EDF7] text-[#3B4B68]">
                  <span className="text-[0.68rem] font-bold uppercase tracking-wider text-[#64748B] block mb-0.5">
                    Laporan Tindakan
                  </span>
                  <p className="text-xs text-[#0B162C] font-medium line-clamp-3 whitespace-pre-wrap">
                    {note.trim()}
                  </p>
                </div>

                {effectiveEvidenceSrc && (
                  <div className="text-[0.7rem] font-semibold text-[#059669] inline-flex items-center gap-1 pt-0.5">
                    <Paperclip className="w-3.5 h-3.5 shrink-0" />
                    <span>Foto evidence terlampir</span>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-[#F4F7FC] border-t border-[#D8E2F0] flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setCloseConfirmOpen(false)}
                className="px-4 py-2 text-xs font-bold text-[#3B4B68] bg-white border border-[#CFDCEE] rounded-lg hover:bg-[#EEF3FA] hover:text-[#0B162C] cursor-pointer inline-flex items-center gap-2 transition-colors"
              >
                <span>Periksa Ulang</span>
                <kbd className="px-1.5 py-0.5 text-[0.62rem] font-mono-tabular font-bold text-[#64748B] bg-[#EEF3FA] border border-[#D8E2F0] rounded leading-none">
                  Esc
                </kbd>
              </button>

              <button
                ref={closeConfirmBtnRef}
                type="button"
                disabled={submitting}
                onClick={() => void submitWithStatus('close')}
                className="px-5 py-2 text-xs font-extrabold text-white bg-gradient-to-b from-[#10B981] via-[#059669] to-[#047857] border border-[#047857] hover:brightness-105 rounded-lg cursor-pointer inline-flex items-center gap-2 disabled:opacity-50 transition-all shadow-[0_2px_8px_-1px_rgba(5,150,105,0.4)]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Menyimpan...' : 'Ya, Close Section'}</span>
                <kbd className="px-1.5 py-0.5 text-[0.62rem] font-mono-tabular font-bold text-emerald-50 bg-white/18 border border-white/25 rounded leading-none">
                  Enter ↵
                </kbd>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
