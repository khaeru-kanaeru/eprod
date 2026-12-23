import { FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  FileEdit,
  FileSpreadsheet,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Ticket as TicketIcon,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  ChangeType,
  ENG_PROD_SECTIONS,
  NpdProjectInput,
  PlantCode,
  ProjectRecord,
  RequestType,
} from '../types/bei';
import { formatDateShort, formatDateTimeId, SECTION_SHORT_LABEL, todayIso } from '../utils/bei';
import {
  buildSuggestOptions,
  CatalogRow,
  projectToCatalogRow,
} from '../utils/beiCatalog';
import {
  BeiProjectDraft,
  DraftAutoReason,
  draftReasonLabel,
  hasDraftableInput,
} from '../utils/beiDrafts';
import {
  DATE_FIELDS,
  DateFieldKey,
  InlineMonthCalendar,
} from './InlineMonthCalendar';
import { CascadingSuggestInput } from './CascadingSuggestInput';
import {
  BatchPasteGrid,
  BatchRowItem,
  batchRowToInput,
  createEmptyBatchRow,
  isRowBlank,
} from './BatchPasteGrid';
import { ProjectConfirmPreviewModal } from './ProjectConfirmPreviewModal';
import { fetchWorkspaceNextNo } from '../services/beiFirestoreService';

interface NpdProjectFormModalProps {
  open: boolean;
  workspaceId: string;
  defaultPicName?: string;
  projects: ProjectRecord[];
  editingProject: ProjectRecord | null;
  drafts: BeiProjectDraft[];
  activeDraft: BeiProjectDraft | null;
  initialDraftListOpen?: boolean;
  onSelectDraft: (draft: BeiProjectDraft) => void;
  onSaveDraft: (payload: {
    id?: string;
    mode: 'single' | 'batch';
    form: NpdProjectInput;
    batchRows: BatchRowItem[];
    reason: DraftAutoReason;
  }) => BeiProjectDraft;
  onDeleteDraft: (draftId: string) => void;
  onToast: (message: string, type?: 'success' | 'warning' | 'error') => void;
  onClose: () => void;
  onSubmit: (input: NpdProjectInput) => Promise<void>;
  onSubmitBatch: (inputs: NpdProjectInput[]) => Promise<number>;
}

const DEFAULT_FORM: NpdProjectInput = {
  plant: 'HE-EXP',
  oldAssy: '',
  newAssy: '',
  model: '',
  customer: '',
  cct: 0,
  pic: '',
  volume: '',
  requestType: 'RFP',
  changeType: 'New',
  rfqNo: '',
  dwgReceived: todayIso(),
  orderDate: todayIso(),
  etdBei: '',
  etaBee: '',
  totalPo: 0,
};

function createInitialBatchRows(): BatchRowItem[] {
  return Array.from({ length: 5 }, () => createEmptyBatchRow());
}

export function NpdProjectFormModal({
  open,
  workspaceId,
  defaultPicName = '',
  projects,
  editingProject,
  drafts,
  activeDraft,
  initialDraftListOpen = false,
  onSelectDraft,
  onSaveDraft,
  onDeleteDraft,
  onToast,
  onClose,
  onSubmit,
  onSubmitBatch,
}: NpdProjectFormModalProps) {
  const [drawerMounted, setDrawerMounted] = useState(open);
  const [drawerVisible, setDrawerVisible] = useState(false);

  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [form, setForm] = useState<NpdProjectInput>(DEFAULT_FORM);
  const [batchRows, setBatchRows] = useState<BatchRowItem[]>(createInitialBatchRows);
  const [nextNo, setNextNo] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [draftListOpen, setDraftListOpen] = useState(false);
  const [draftConfirmOpen, setDraftConfirmOpen] = useState(false);
  const [pendingBatchInputs, setPendingBatchInputs] = useState<NpdProjectInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<number | null>(null);

  // Track active auto-draft slot so auto-save updates the same draft cleanly
  const sessionDraftIdRef = useRef<string | undefined>(undefined);
  const formSnapshotRef = useRef<{
    mode: 'single' | 'batch';
    form: NpdProjectInput;
    batchRows: BatchRowItem[];
  }>({
    mode: 'single',
    form: DEFAULT_FORM,
    batchRows: createInitialBatchRows(),
  });

  useEffect(() => {
    formSnapshotRef.current = { mode, form, batchRows };
  }, [mode, form, batchRows]);

  // Refs in exact Enter-to-next sequence
  const plantGroupRef = useRef<HTMLDivElement>(null);
  const reqGroupRef = useRef<HTMLDivElement>(null);
  const changeGroupRef = useRef<HTMLDivElement>(null);
  const customerRef = useRef<HTMLInputElement>(null);
  const modelRef = useRef<HTMLInputElement>(null);
  const newAssyRef = useRef<HTMLInputElement>(null);
  const oldAssyRef = useRef<HTMLInputElement>(null);
  const cctRef = useRef<HTMLInputElement>(null);
  const picRef = useRef<HTMLInputElement>(null);
  const volumeRef = useRef<HTMLInputElement>(null);
  const rfqNoRef = useRef<HTMLInputElement>(null);
  const totalPoRef = useRef<HTMLInputElement>(null);
  const dwgDateRef = useRef<HTMLInputElement>(null);
  const orderDateRef = useRef<HTMLInputElement>(null);
  const etdDateRef = useRef<HTMLInputElement>(null);
  const etaDateRef = useRef<HTMLInputElement>(null);

  const dateInputRefs: Record<DateFieldKey, typeof dwgDateRef> = {
    dwgReceived: dwgDateRef,
    orderDate: orderDateRef,
    etdBei: etdDateRef,
    etaBee: etaDateRef,
  };

  // Smooth slide-in / slide-out drawer animation
  useEffect(() => {
    if (open) {
      setDrawerMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setDrawerVisible(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    }
    setDrawerVisible(false);
    const timer = window.setTimeout(() => setDrawerMounted(false), 300);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Sync initial Draft folder open state only when drawer opens
  useEffect(() => {
    if (!open) return;
    setDraftListOpen(Boolean(initialDraftListOpen));
  }, [open, initialDraftListOpen]);

  // Initialize form state from editingProject, activeDraft, or blank defaults
  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmOpen(false);
    setDraftConfirmOpen(false);
    setPendingBatchInputs([]);
    setLastAutoSavedAt(null);

    if (editingProject) {
      sessionDraftIdRef.current = undefined;
      setMode('single');
      setNextNo(editingProject.no);
      setForm({
        plant: editingProject.plant,
        oldAssy: editingProject.oldAssy,
        newAssy: editingProject.newAssy,
        model: editingProject.model,
        customer: editingProject.customer,
        cct: editingProject.cct,
        pic: editingProject.pic,
        volume: editingProject.volume,
        requestType: editingProject.requestType,
        changeType: editingProject.changeType,
        rfqNo: editingProject.rfqNo,
        dwgReceived: editingProject.dwgReceived,
        orderDate: editingProject.orderDate,
        etdBei: editingProject.etdBei,
        etaBee: editingProject.etaBee,
        totalPo: editingProject.totalPo,
      });
    } else if (activeDraft) {
      sessionDraftIdRef.current = activeDraft.id;
      setMode(activeDraft.mode);
      setForm({
        ...DEFAULT_FORM,
        ...activeDraft.form,
        pic: activeDraft.form.pic || defaultPicName,
      });
      setBatchRows(
        activeDraft.batchRows.length > 0 ? activeDraft.batchRows : createInitialBatchRows()
      );
      setLastAutoSavedAt(activeDraft.updatedAtMs);
      void fetchWorkspaceNextNo(workspaceId).then(setNextNo);
    } else {
      sessionDraftIdRef.current = undefined;
      setMode('single');
      setForm({
        ...DEFAULT_FORM,
        pic: defaultPicName,
        dwgReceived: todayIso(),
        orderDate: todayIso(),
      });
      setBatchRows(createInitialBatchRows());
      void fetchWorkspaceNextNo(workspaceId).then(setNextNo);
    }

    const timer = window.setTimeout(() => {
      if (!initialDraftListOpen || activeDraft) {
        plantGroupRef.current?.focus();
      }
    }, 80);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingProject, activeDraft, workspaceId, defaultPicName]);

  const hasUnsavedInput = useMemo(() => {
    if (editingProject) return false;
    return hasDraftableInput(mode, form, batchRows);
  }, [editingProject, mode, form, batchRows]);

  // Helper to immediately persist current input snapshot into Draf
  const persistSnapshotToDraft = useCallback(
    (reason: DraftAutoReason): BeiProjectDraft | null => {
      if (editingProject) return null;
      const snap = formSnapshotRef.current;
      if (!hasDraftableInput(snap.mode, snap.form, snap.batchRows)) return null;
      const saved = onSaveDraft({
        id: sessionDraftIdRef.current,
        mode: snap.mode,
        form: snap.form,
        batchRows: snap.batchRows,
        reason,
      });
      sessionDraftIdRef.current = saved.id;
      setLastAutoSavedAt(saved.updatedAtMs);
      return saved;
    },
    [editingProject, onSaveDraft]
  );

  // Debounced background auto-save to Draf while typing (prevents data loss on crash/disconnect)
  useEffect(() => {
    if (!open || editingProject || !hasUnsavedInput) return;
    const timer = window.setTimeout(() => {
      persistSnapshotToDraft(isOnline ? 'autosave' : 'offline');
    }, 550);
    return () => window.clearTimeout(timer);
  }, [open, editingProject, hasUnsavedInput, isOnline, mode, form, batchRows, persistSnapshotToDraft]);

  // Listen to offline/online & unexpected pagehide/beforeunload to guarantee zero lost input
  useEffect(() => {
    if (!open || editingProject) return;

    const handleOffline = () => {
      setIsOnline(false);
      const saved = persistSnapshotToDraft('offline');
      if (saved) {
        onToast(
          'Koneksi terputus — isian form otomatis diamankan ke folder Draf.',
          'warning'
        );
      }
    };

    const handleOnline = () => {
      setIsOnline(true);
    };

    const handleUnloadOrHide = () => {
      persistSnapshotToDraft('unload');
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handleUnloadOrHide);
    window.addEventListener('beforeunload', handleUnloadOrHide);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handleUnloadOrHide);
      window.removeEventListener('beforeunload', handleUnloadOrHide);
    };
  }, [open, editingProject, persistSnapshotToDraft, onToast]);

  const requestClose = useCallback(() => {
    if (saving) return;
    if (draftListOpen) {
      setDraftListOpen(false);
      return;
    }
    if (!editingProject && hasUnsavedInput) {
      setDraftConfirmOpen(true);
      return;
    }
    onClose();
  }, [saving, draftListOpen, editingProject, hasUnsavedInput, onClose]);

  // Close on Escape when confirmation preview is not open
  useEffect(() => {
    if (!open || confirmOpen) return;
    const onKeyDown = (e: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (draftConfirmOpen) {
          e.preventDefault();
          setDraftConfirmOpen(false);
          return;
        }
        e.preventDefault();
        requestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, confirmOpen, draftConfirmOpen, requestClose]);

  // Build cascading autocomplete catalog exclusively from live Firestore project inputs
  const fullCatalog = useMemo<CatalogRow[]>(
    () => projects.map(projectToCatalogRow),
    [projects]
  );

  const byPlant = useMemo(
    () => fullCatalog.filter((r) => !form.plant || r.plant === form.plant),
    [fullCatalog, form.plant]
  );

  const byPlantAndType = useMemo(
    () => byPlant.filter((r) => !form.requestType || r.requestType === form.requestType),
    [byPlant, form.requestType]
  );

  const byTopSelections = useMemo(() => {
    if (!form.changeType || form.changeType === '-') return byPlantAndType;
    const strict = byPlantAndType.filter(
      (r) => r.changeType.toLowerCase() === form.changeType.toLowerCase()
    );
    return strict.length > 0 ? strict : byPlantAndType;
  }, [byPlantAndType, form.changeType]);

  const byCustomer = useMemo(() => {
    const c = form.customer.trim().toLowerCase();
    if (!c) return byTopSelections;
    const exact = byTopSelections.filter((r) => r.customer.toLowerCase() === c);
    return exact.length > 0
      ? exact
      : byTopSelections.filter((r) => r.customer.toLowerCase().includes(c));
  }, [byTopSelections, form.customer]);

  const byModel = useMemo(() => {
    const m = form.model.trim().toLowerCase();
    if (!m) return byCustomer;
    const exact = byCustomer.filter((r) => r.model.toLowerCase() === m);
    return exact.length > 0
      ? exact
      : byCustomer.filter((r) => r.model.toLowerCase().includes(m));
  }, [byCustomer, form.model]);

  const customerOpts = useMemo(
    () => buildSuggestOptions(byTopSelections, 'customer', form.customer, 50),
    [byTopSelections, form.customer]
  );
  const modelOpts = useMemo(
    () => buildSuggestOptions(byCustomer, 'model', form.model, 50),
    [byCustomer, form.model]
  );
  const newAssyOpts = useMemo(
    () => buildSuggestOptions(byModel, 'newAssy', form.newAssy, 40),
    [byModel, form.newAssy]
  );
  const oldAssyOpts = useMemo(
    () => buildSuggestOptions(byModel, 'oldAssy', form.oldAssy, 40),
    [byModel, form.oldAssy]
  );
  const cctOpts = useMemo(
    () => buildSuggestOptions(byModel, 'cct', form.cct ? String(form.cct) : '', 30),
    [byModel, form.cct]
  );
  const picOpts = useMemo(
    () => buildSuggestOptions(byTopSelections, 'pic', form.pic, 40),
    [byTopSelections, form.pic]
  );
  const volumeOpts = useMemo(
    () => buildSuggestOptions(byCustomer, 'volume', form.volume, 30),
    [byCustomer, form.volume]
  );
  const rfqNoOpts = useMemo(
    () => buildSuggestOptions(byCustomer, 'rfqNo', form.rfqNo, 30),
    [byCustomer, form.rfqNo]
  );
  const totalPoOpts = useMemo(
    () =>
      buildSuggestOptions(
        byTopSelections,
        'totalPo',
        form.totalPo ? String(form.totalPo) : '',
        20
      ),
    [byTopSelections, form.totalPo]
  );

  if (!drawerMounted) return null;

  const openConfirmationPreview = () => {
    if (mode === 'single') {
      if (!form.customer.trim() || !form.newAssy.trim()) {
        setError('Customer dan New Assy wajib diisi sebelum mengirim ke antrian.');
        if (!form.customer.trim()) customerRef.current?.focus();
        else newAssyRef.current?.focus();
        return;
      }
      setError(null);
      setConfirmOpen(true);
      return;
    }

    const nonBlank = batchRows.filter((r) => !isRowBlank(r));
    if (nonBlank.length === 0) {
      setError('Belum ada baris data. Paste data dari Excel atau isi minimal 1 baris.');
      return;
    }

    const validInputs: NpdProjectInput[] = [];
    const invalidRowNums: number[] = [];
    batchRows.forEach((r, idx) => {
      if (isRowBlank(r)) return;
      const converted = batchRowToInput(r);
      if (converted) validInputs.push(converted);
      else invalidRowNums.push(idx + 1);
    });

    if (invalidRowNums.length > 0) {
      setError(
        `Baris ${invalidRowNums.join(', ')} belum lengkap. Pastikan kolom New Assy dan Customer terisi.`
      );
      return;
    }

    setError(null);
    setPendingBatchInputs(validInputs);
    setConfirmOpen(true);
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    openConfirmationPreview();
  };

  const handleConfirmedSave = async () => {
    // If browser is currently offline, auto-save into Draf instead of failing & losing context
    if (!navigator.onLine) {
      persistSnapshotToDraft('offline');
      setConfirmOpen(false);
      onToast(
        'Sedang offline — data otomatis tersimpan di folder Draf. Kirim ulang saat koneksi pulih.',
        'warning'
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (mode === 'single') {
        await onSubmit(form);
      } else {
        await onSubmitBatch(pendingBatchInputs);
      }
      // Clear any linked draft on successful send
      if (sessionDraftIdRef.current) {
        onDeleteDraft(sessionDraftIdRef.current);
        sessionDraftIdRef.current = undefined;
      }
      setConfirmOpen(false);
      onClose();
    } catch (err) {
      setConfirmOpen(false);
      persistSnapshotToDraft('error');
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan data project.';
      setError(`${msg} Data Anda otomatis diamankan ke Draf.`);
      onToast('Pengiriman gagal — data otomatis disimpan ke Draf agar tidak hilang.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveManualDraft = () => {
    if (!hasUnsavedInput) {
      onToast('Isi minimal satu kolom terlebih dahulu sebelum menyimpan ke Draf.', 'warning');
      return;
    }
    persistSnapshotToDraft('manual');
    onToast('Isian berhasil disimpan ke folder Draf.', 'success');
  };

  const handleSaveDraftAndClose = () => {
    persistSnapshotToDraft('manual');
    setDraftConfirmOpen(false);
    onToast('Isian disimpan ke folder Draf.', 'success');
    onClose();
  };

  const handleDiscardAndClose = () => {
    if (sessionDraftIdRef.current) {
      onDeleteDraft(sessionDraftIdRef.current);
      sessionDraftIdRef.current = undefined;
    }
    setDraftConfirmOpen(false);
    onClose();
  };

  const handleSegmentedKeyDown = <T extends string>(
    e: KeyboardEvent<HTMLDivElement>,
    options: T[],
    current: T,
    onSelect: (val: T) => void,
    onEnterNext: () => void
  ) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const idx = options.indexOf(current);
      onSelect(options[(idx + 1) % options.length]);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const idx = options.indexOf(current);
      onSelect(options[(idx - 1 + options.length) % options.length]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      onEnterNext();
    }
  };

  return (
    <>
      {/* RIGHT-DOCKED SLIDE-IN / SLIDE-OUT DRAWER MATCHING ENDOC */}
      <div
        className={`fixed inset-0 z-110 flex justify-end transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          drawerVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="npdProjectFormTitle"
      >
        <div
          onClick={() => {
            if (!saving && !confirmOpen && !draftConfirmOpen) requestClose();
          }}
          className="absolute inset-0 bg-[#0B162C]/45 backdrop-blur-[2px]"
        />

        <div
          className={`relative w-full ${
            mode === 'batch' ? 'max-w-[1320px]' : 'max-w-[1260px]'
          } h-full p-2 sm:p-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
            drawerVisible ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="endoc-modal-frame rounded-xl h-full overflow-hidden bg-white flex flex-col relative">
            {/* Colored Customer Composer Header mirroring ENDOC InlineComposePanel */}
            <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#F97316] text-white border-b border-[#C2410C]/30 flex items-center justify-between gap-3 flex-wrap shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={requestClose}
                  disabled={saving}
                  title="Kembali ke daftar antrian (Esc)"
                  aria-label="Kembali ke daftar antrian (Esc)"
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

                <span
                  id="npdProjectFormTitle"
                  className="font-display text-base sm:text-xl font-extrabold text-white truncate"
                >
                  {editingProject
                    ? `Edit Project #${editingProject.no}`
                    : activeDraft
                      ? 'Lanjutkan Draf Project'
                      : 'Input Project Baru'}
                </span>

                <span className="font-mono-tabular text-xs font-extrabold text-white bg-white/18 border border-white/25 px-2 py-0.5 rounded-md shrink-0">
                  {editingProject
                    ? `#${editingProject.no}`
                    : nextNo != null
                      ? `#${nextNo}`
                      : 'NPD BEI'}
                </span>

                <span className="text-xs font-medium text-orange-100/95 hidden lg:inline truncate">
                  · {mode === 'single'
                    ? 'Customer dan New Assy wajib diisi'
                    : 'Paste multi-row dari Excel / Google Sheets'}
                </span>
              </div>

              {!editingProject && (
                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-black/15 border border-white/20">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftListOpen(false);
                        setMode('single');
                        setError(null);
                      }}
                      className={`px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        mode === 'single' && !draftListOpen
                          ? 'bg-white text-[#C2410C] shadow-xs'
                          : 'text-white hover:bg-white/15'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Form Satuan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftListOpen(false);
                        setMode('batch');
                        setError(null);
                      }}
                      className={`px-3 py-1.5 text-xs font-bold rounded-md cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        mode === 'batch' && !draftListOpen
                          ? 'bg-white text-[#C2410C] shadow-xs'
                          : 'text-white hover:bg-white/15'
                      }`}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Batch (Excel)</span>
                    </button>
                  </div>

                  {/* ENDOC Draf (N) Button */}
                  <button
                    type="button"
                    onClick={() => setDraftListOpen((prev) => !prev)}
                    className={`px-3 py-2 text-xs font-bold rounded-lg cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap border transition-colors ${
                      draftListOpen
                        ? 'bg-white text-[#0B162C] border-white shadow-xs'
                        : 'text-white bg-white/15 border-white/25 hover:bg-white hover:text-[#0B162C]'
                    }`}
                  >
                    <FileEdit className="w-3.5 h-3.5" />
                    <span>Draf ({drafts.length})</span>
                  </button>
                </div>
              )}
            </div>

            {/* Offline Disconnect Warning Banner */}
            {!isOnline && (
              <div className="px-5 py-2 bg-amber-50 border-b border-amber-300 flex items-center justify-between gap-2 text-xs font-bold text-amber-900 shrink-0">
                <div className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Koneksi internet terputus — seluruh ketikan &amp; batch otomatis diamankan ke Draf lokal agar tidak hilang.
                  </span>
                </div>
                <span className="font-mono-tabular text-[10.5px] px-2 py-0.5 rounded bg-amber-200/70 text-amber-950 shrink-0">
                  AUTO-DRAF AKTIF
                </span>
              </div>
            )}

            {/* DRAF LIST OVERLAY VIEW (when Draf(N) clicked) */}
            {draftListOpen ? (
              <div className="flex-1 overflow-y-auto p-5 bg-[#F4F7FC] space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-extrabold text-base text-[#0B162C]">
                      Folder Draf Project ({drafts.length})
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      Berisi draf manual maupun cadangan otomatis jika koneksi terputus atau halaman tertutup mendadak.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraftListOpen(false)}
                    className="h-9 px-3.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#0B162C] cursor-pointer"
                  >
                    Kembali ke Form
                  </button>
                </div>

                {drafts.length === 0 ? (
                  <div className="bg-white border border-[#D8E2F0] rounded-xl p-12 text-center space-y-1.5">
                    <p className="font-display font-bold text-base text-[#0B162C]">
                      Belum ada draf tersimpan
                    </p>
                    <p className="text-xs text-[#64748B]">
                      Saat Anda mulai mengisi form, sistem otomatis mencadangkan isian di Draf jika koneksi putus atau menekan tombol &ldquo;Simpan ke Draf&rdquo;.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {drafts.map((d) => {
                      const batchCount = d.batchRows.filter((r) => !isRowBlank(r)).length;
                      const isAutoWarning =
                        d.reason === 'offline' || d.reason === 'unload' || d.reason === 'error';
                      return (
                        <div
                          key={d.id}
                          className={`bg-white border rounded-xl p-4 flex flex-col justify-between gap-3 shadow-xs ${
                            activeDraft?.id === d.id
                              ? 'border-orange-400 ring-2 ring-orange-500/15'
                              : 'border-[#D8E2F0]'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-extrabold border ${
                                  isAutoWarning
                                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                                    : d.reason === 'autosave'
                                      ? 'bg-blue-50 border-blue-200 text-blue-700'
                                      : 'bg-slate-100 border-slate-200 text-slate-700'
                                }`}
                              >
                                {draftReasonLabel(d.reason)}
                              </span>
                              <span className="font-mono-tabular text-[11px] text-[#64748B]">
                                {formatDateTimeId(d.updatedAtMs)}
                              </span>
                            </div>

                            {d.mode === 'batch' ? (
                              <div>
                                <div className="font-display font-extrabold text-sm text-[#0B162C]">
                                  Batch Input ({batchCount} baris terisi)
                                </div>
                                <div className="text-xs text-[#64748B] truncate mt-0.5">
                                  {d.batchRows
                                    .filter((r) => !isRowBlank(r))
                                    .slice(0, 3)
                                    .map((r) => r.newAssy || r.customer)
                                    .join(', ')}
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                    {d.form.plant}
                                  </span>
                                  <span
                                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                                      d.form.requestType === 'RFP'
                                        ? 'bg-orange-50 text-orange-700'
                                        : 'bg-blue-50 text-blue-700'
                                    }`}
                                  >
                                    {d.form.requestType}
                                  </span>
                                </div>
                                <div className="font-mono-tabular font-extrabold text-sm text-[#0B162C] mt-1 truncate">
                                  {d.form.newAssy || '(New Assy kosong)'}
                                </div>
                                <div className="text-xs text-[#64748B] truncate">
                                  {d.form.customer || '(Customer kosong)'}
                                  {d.form.model ? ` • ${d.form.model}` : ''}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="pt-2.5 border-t border-[#E6EDF7] flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (sessionDraftIdRef.current === d.id) {
                                  sessionDraftIdRef.current = undefined;
                                }
                                onDeleteDraft(d.id);
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-red-600 hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onSelectDraft(d);
                                setDraftListOpen(false);
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                            >
                              <FileEdit className="w-3.5 h-3.5" />
                              Lanjutkan Draf
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* Body Form */
              <form
                onSubmit={handleFormSubmit}
                autoComplete="off"
                className="flex-1 overflow-y-auto flex flex-col min-h-0 bg-white"
              >
                {error && (
                  <div className="mx-5 mt-4 p-3 rounded-lg bg-red-50/90 border border-red-300 flex items-center gap-2 text-xs font-bold text-red-900 shrink-0">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {mode === 'batch' ? (
                  <div className="p-5 flex-1">
                    <BatchPasteGrid rows={batchRows} onChangeRows={setBatchRows} />
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col xl:flex-row min-h-0">
                    {/* LEFT EXTENSION PANEL: 4 Independent Highlighted Calendars */}
                    <aside className="w-full xl:w-[468px] shrink-0 bg-[#F8FAFD] border-b xl:border-b-0 xl:border-r border-[#D8E2F0] p-3.5 space-y-2.5 overflow-y-auto">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0B162C]">
                          <CalendarIcon className="w-3.5 h-3.5 text-[#EA580C]" />
                          <span>Tanggal Project (4 Kalender)</span>
                        </div>
                        <span className="text-[10px] font-semibold text-slate-500">
                          Klik tanggal langsung
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {DATE_FIELDS.map((df, idx) => {
                          const isLast = idx === DATE_FIELDS.length - 1;
                          return (
                            <InlineMonthCalendar
                              key={df.key}
                              meta={df}
                              value={form[df.key]}
                              onChange={(iso) => setForm((f) => ({ ...f, [df.key]: iso }))}
                              inputRef={dateInputRefs[df.key]}
                              enterLabel={isLast ? 'Preview' : 'Enter ↵'}
                              onEnterNext={() => {
                                if (!isLast) {
                                  dateInputRefs[DATE_FIELDS[idx + 1].key].current?.focus();
                                } else {
                                  openConfirmationPreview();
                                }
                              }}
                            />
                          );
                        })}
                      </div>
                    </aside>

                    {/* RIGHT MAIN COMPOSER AREA + LIVE TICKET PREVIEW CARD */}
                    <div className="flex-1 p-4 sm:p-5 space-y-4 min-w-0 overflow-y-auto flex flex-col justify-between">
                      <div className="space-y-4">
                        {/* 1. TOP ROW: Segmented Selection for Plant, RFP/RFQ, New/Modif */}
                        <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200 space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {/* Plant */}
                            <div>
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span className="text-xs font-bold text-slate-900">
                                  Plant <span className="text-red-600">*</span>
                                </span>
                                <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400">
                                  <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
                                    Enter ↵
                                  </kbd>
                                  <span>Lanjut</span>
                                </span>
                              </div>
                              <div
                                ref={plantGroupRef}
                                tabIndex={0}
                                role="radiogroup"
                                aria-label="Plant"
                                onKeyDown={(e) =>
                                  handleSegmentedKeyDown(
                                    e,
                                    ['HE-EXP', 'HE-DOM'] as PlantCode[],
                                    form.plant,
                                    (val) => setForm((f) => ({ ...f, plant: val })),
                                    () => reqGroupRef.current?.focus()
                                  )
                                }
                                className="grid grid-cols-2 gap-1 p-1 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20"
                              >
                                {(['HE-EXP', 'HE-DOM'] as PlantCode[]).map((p) => {
                                  const active = form.plant === p;
                                  return (
                                    <button
                                      key={p}
                                      type="button"
                                      tabIndex={-1}
                                      onClick={() => {
                                        setForm((f) => ({ ...f, plant: p }));
                                        reqGroupRef.current?.focus();
                                      }}
                                      className={`px-2 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                                        active
                                          ? 'bg-slate-900 text-white'
                                          : 'text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      {p}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* RFP / RFQ */}
                            <div>
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span className="text-xs font-bold text-slate-900">
                                  RFP / RFQ <span className="text-red-600">*</span>
                                </span>
                                <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400">
                                  <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
                                    Enter ↵
                                  </kbd>
                                  <span>Lanjut</span>
                                </span>
                              </div>
                              <div
                                ref={reqGroupRef}
                                tabIndex={0}
                                role="radiogroup"
                                aria-label="RFP atau RFQ"
                                onKeyDown={(e) =>
                                  handleSegmentedKeyDown(
                                    e,
                                    ['RFP', 'RFQ'] as RequestType[],
                                    form.requestType,
                                    (val) => setForm((f) => ({ ...f, requestType: val })),
                                    () => changeGroupRef.current?.focus()
                                  )
                                }
                                className="grid grid-cols-2 gap-1 p-1 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20"
                              >
                                {(['RFP', 'RFQ'] as RequestType[]).map((r) => {
                                  const active = form.requestType === r;
                                  const activeCls =
                                    r === 'RFP'
                                      ? 'bg-[#EA580C] text-white'
                                      : 'bg-[#1D6BFF] text-white';
                                  return (
                                    <button
                                      key={r}
                                      type="button"
                                      tabIndex={-1}
                                      onClick={() => {
                                        setForm((f) => ({ ...f, requestType: r }));
                                        changeGroupRef.current?.focus();
                                      }}
                                      className={`px-2 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                                        active ? activeCls : 'text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      {r}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* New / Modif */}
                            <div>
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span className="text-xs font-bold text-slate-900">New / Modif</span>
                                <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400">
                                  <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
                                    Enter ↵
                                  </kbd>
                                  <span>Lanjut</span>
                                </span>
                              </div>
                              <div
                                ref={changeGroupRef}
                                tabIndex={0}
                                role="radiogroup"
                                aria-label="New atau Modif"
                                onKeyDown={(e) =>
                                  handleSegmentedKeyDown(
                                    e,
                                    ['New', 'Modif', '-'] as ChangeType[],
                                    form.changeType,
                                    (val) => setForm((f) => ({ ...f, changeType: val })),
                                    () => customerRef.current?.focus()
                                  )
                                }
                                className="grid grid-cols-3 gap-1 p-1 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20"
                              >
                                {(['New', 'Modif', '-'] as ChangeType[]).map((c) => {
                                  const active = form.changeType === c;
                                  return (
                                    <button
                                      key={c}
                                      type="button"
                                      tabIndex={-1}
                                      onClick={() => {
                                        setForm((f) => ({ ...f, changeType: c }));
                                        customerRef.current?.focus();
                                      }}
                                      className={`px-1.5 py-1.5 text-xs font-bold rounded-md cursor-pointer transition-colors ${
                                        active
                                          ? 'bg-slate-900 text-white'
                                          : 'text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      {c}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-1.5 border-t border-slate-200/80">
                            <span>
                              {form.requestType === 'RFP' ? (
                                <>
                                  <strong className="text-orange-700">RFP</strong> → Membuka
                                  otomatis <strong>6 section ENG Production</strong> sebelum ENG
                                  Breakdown.
                                </>
                              ) : (
                                <>
                                  <strong className="text-blue-700">RFQ</strong> → Melewati ENG
                                  Production dan langsung ke <strong>ENG Breakdown</strong>.
                                </>
                              )}
                            </span>
                            <span className="font-mono-tabular font-semibold text-slate-500">
                              {byTopSelections.length} / {fullCatalog.length} ref database cocok
                            </span>
                          </div>
                        </div>

                        {/* 2. CASCADING FORM FIELDS (strict Enter sequence) */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          <CascadingSuggestInput
                            id="npdCustomer"
                            label="Customer"
                            required
                            uppercaseOnPick
                            value={form.customer}
                            onChange={(v) => setForm((f) => ({ ...f, customer: v }))}
                            options={customerOpts}
                            hintCount={customerOpts.length}
                            placeholder="KUBOTA / HITACHI"
                            inputRef={customerRef}
                            onEnterNext={() => modelRef.current?.focus()}
                          />

                          <CascadingSuggestInput
                            id="npdModel"
                            label="Model"
                            value={form.model}
                            onChange={(v) => setForm((f) => ({ ...f, model: v }))}
                            options={modelOpts}
                            hintCount={modelOpts.length}
                            placeholder="D71 / ZX55UR"
                            inputRef={modelRef}
                            onEnterNext={() => newAssyRef.current?.focus()}
                          />

                          <CascadingSuggestInput
                            id="npdNewAssy"
                            label="New Assy"
                            required
                            mono
                            value={form.newAssy}
                            onChange={(v) => setForm((f) => ({ ...f, newAssy: v }))}
                            options={newAssyOpts}
                            hintCount={newAssyOpts.length}
                            placeholder="14Y065644E//00"
                            inputRef={newAssyRef}
                            onEnterNext={() => oldAssyRef.current?.focus()}
                          />

                          <CascadingSuggestInput
                            id="npdOldAssy"
                            label="Old / Similar Assy"
                            mono
                            value={form.oldAssy}
                            onChange={(v) => setForm((f) => ({ ...f, oldAssy: v }))}
                            options={oldAssyOpts}
                            hintCount={oldAssyOpts.length}
                            placeholder="Opsional"
                            inputRef={oldAssyRef}
                            onEnterNext={() => cctRef.current?.focus()}
                          />

                          <CascadingSuggestInput
                            id="npdCct"
                            label="CCT (Circuit)"
                            numeric
                            mono
                            value={form.cct ? String(form.cct) : ''}
                            onChange={(v) => setForm((f) => ({ ...f, cct: Number(v) || 0 }))}
                            options={cctOpts}
                            hintCount={cctOpts.length}
                            placeholder="0"
                            inputRef={cctRef}
                            onEnterNext={() => picRef.current?.focus()}
                          />

                          <CascadingSuggestInput
                            id="npdPic"
                            label="PIC (Auto dari Lisensi)"
                            value={form.pic}
                            onChange={(v) => setForm((f) => ({ ...f, pic: v }))}
                            options={picOpts}
                            hintCount={picOpts.length}
                            placeholder={defaultPicName || 'Otomatis dari lisensi'}
                            inputRef={picRef}
                            onEnterNext={() => volumeRef.current?.focus()}
                          />

                          <CascadingSuggestInput
                            id="npdVolume"
                            label="Volume"
                            value={form.volume}
                            onChange={(v) => setForm((f) => ({ ...f, volume: v }))}
                            options={volumeOpts}
                            hintCount={volumeOpts.length}
                            placeholder="300pcs/y"
                            inputRef={volumeRef}
                            onEnterNext={() => rfqNoRef.current?.focus()}
                          />

                          <CascadingSuggestInput
                            id="npdRfqNo"
                            label="Rocket / RFQ No."
                            mono
                            value={form.rfqNo}
                            onChange={(v) => setForm((f) => ({ ...f, rfqNo: v }))}
                            options={rfqNoOpts}
                            hintCount={rfqNoOpts.length}
                            placeholder="RFQ0390"
                            inputRef={rfqNoRef}
                            onEnterNext={() => totalPoRef.current?.focus()}
                          />

                          <CascadingSuggestInput
                            id="npdTotalPo"
                            label="Total PO (Sample)"
                            numeric
                            mono
                            value={form.totalPo ? String(form.totalPo) : ''}
                            onChange={(v) => setForm((f) => ({ ...f, totalPo: Number(v) || 0 }))}
                            options={totalPoOpts}
                            hintCount={totalPoOpts.length}
                            placeholder="0"
                            inputRef={totalPoRef}
                            onEnterNext={() => dateInputRefs.dwgReceived.current?.focus()}
                          />
                        </div>
                      </div>

                      {/* 3. LIVE TICKET-STYLE PROJECT PREVIEW CARD */}
                      <div className="rounded-xl border border-[#D8E2F0] bg-[#F4F7FC] p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#3B4B68]">
                            <TicketIcon className="w-3.5 h-3.5 text-[#1D6BFF]" />
                            <span>Live Preview Tiket Project</span>
                          </div>
                          <span className="text-[10.5px] font-medium text-[#64748B]">
                            Otomatis terupdate sesuai isian form
                          </span>
                        </div>

                        <div
                          className={`relative bg-white rounded-xl border border-[#D8E2F0] shadow-xs overflow-hidden border-l-4 ${
                            form.requestType === 'RFP'
                              ? 'border-l-[#EA580C]'
                              : 'border-l-[#1D6BFF]'
                          }`}
                        >
                          <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-dashed border-[#CBD5E1] flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono-tabular text-xs font-extrabold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded">
                                #{editingProject ? editingProject.no : nextNo ?? 'BARU'}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-white border border-[#D8E2F0] text-[11px] font-bold text-[#3B4B68]">
                                {form.plant}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded border text-[11px] font-extrabold ${
                                  form.requestType === 'RFP'
                                    ? 'bg-orange-50 border-orange-200 text-orange-700'
                                    : 'bg-blue-50 border-blue-200 text-blue-700'
                                }`}
                              >
                                {form.requestType}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700">
                                {form.changeType}
                              </span>
                              {form.rfqNo.trim() && (
                                <span className="font-mono-tabular px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                                  {form.rfqNo.trim()}
                                </span>
                              )}
                            </div>

                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border bg-orange-50 border-orange-200 text-orange-700 text-[11px] font-extrabold">
                              <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
                              {editingProject ? 'EDIT MODE' : 'OPEN QUEUE'}
                            </span>
                          </div>

                          <div className="p-4 space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="font-mono-tabular text-base sm:text-lg font-extrabold text-[#0B162C] truncate">
                                  {form.newAssy.trim() || (
                                    <span className="text-slate-300 italic font-normal">
                                      New Assy belum diisi…
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-[#3B4B68] mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <strong
                                    className={
                                      form.customer.trim()
                                        ? 'text-[#0B162C]'
                                        : 'text-slate-400 italic font-normal'
                                    }
                                  >
                                    {form.customer.trim()
                                      ? form.customer.trim().toUpperCase()
                                      : 'Customer belum diisi'}
                                  </strong>
                                  <span className="text-slate-300">•</span>
                                  <span>{form.model.trim() || 'Model —'}</span>
                                  {form.oldAssy.trim() && (
                                    <>
                                      <span className="text-slate-300">•</span>
                                      <span className="font-mono-tabular text-[#64748B]">
                                        Old: {form.oldAssy.trim()}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <div className="px-2.5 py-1 rounded-lg bg-[#F8FAFD] border border-[#E6EDF7] text-center">
                                  <div className="text-[9.5px] font-bold uppercase text-[#64748B]">
                                    CCT
                                  </div>
                                  <div className="font-mono-tabular font-extrabold text-[#0B162C]">
                                    {form.cct || 0}
                                  </div>
                                </div>
                                <div className="px-2.5 py-1 rounded-lg bg-[#F8FAFD] border border-[#E6EDF7] text-center">
                                  <div className="text-[9.5px] font-bold uppercase text-[#64748B]">
                                    PIC
                                  </div>
                                  <div className="font-bold text-[#0B162C]">
                                    {form.pic.trim() || '—'}
                                  </div>
                                </div>
                                <div className="px-2.5 py-1 rounded-lg bg-[#F8FAFD] border border-[#E6EDF7] text-center">
                                  <div className="text-[9.5px] font-bold uppercase text-[#64748B]">
                                    Vol
                                  </div>
                                  <div className="font-bold text-[#0B162C]">
                                    {form.volume.trim() || '—'}
                                  </div>
                                </div>
                                <div className="px-2.5 py-1 rounded-lg bg-[#F8FAFD] border border-[#E6EDF7] text-center">
                                  <div className="text-[9.5px] font-bold uppercase text-[#64748B]">
                                    PO
                                  </div>
                                  <div className="font-mono-tabular font-extrabold text-[#0B162C]">
                                    {form.totalPo || 0}
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {DATE_FIELDS.map((df) => (
                                <div
                                  key={`preview-${df.key}`}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#E6EDF7] bg-[#F8FAFD] flex items-center justify-between gap-1.5 text-[11px]"
                                >
                                  <span className="inline-flex items-center gap-1 font-bold text-[#64748B] truncate">
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${df.colorDot}`}
                                    />
                                    {df.label}
                                  </span>
                                  <span className="font-mono-tabular font-extrabold text-[#0B162C] shrink-0">
                                    {form[df.key] ? formatDateShort(form[df.key]) : '—'}
                                  </span>
                                </div>
                              ))}
                            </div>

                            <div className="pt-2 border-t border-dashed border-[#E2E8F0] flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold">
                                <CheckCircle2 className="w-3 h-3" />
                                NPD
                              </span>
                              {ENG_PROD_SECTIONS.map((sec) => (
                                <span
                                  key={`pv-${sec}`}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                                    form.requestType === 'RFP'
                                      ? 'bg-orange-50 border-orange-200 text-orange-700'
                                      : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                                  }`}
                                >
                                  {SECTION_SHORT_LABEL[sec]}
                                </span>
                              ))}
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-l-[3px] bg-indigo-50 border-indigo-200 border-l-indigo-600 text-indigo-800 text-[10px] font-extrabold">
                                <Clock className="w-3 h-3" />
                                BD
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-l-[3px] bg-slate-50 border-slate-200 border-l-slate-300 text-slate-500 text-[10px] font-extrabold">
                                MKT
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Footer Action Bar mirroring ENDOC InlineComposePanel */}
                <div className="px-5 py-3 border-t border-[#D8E2F0] bg-white flex items-center justify-between gap-3 flex-wrap shrink-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {!editingProject && (
                      <button
                        type="button"
                        onClick={handleSaveManualDraft}
                        disabled={saving}
                        className="px-3.5 py-2 text-xs font-semibold text-[#0B162C] bg-[#F8FAFD] border border-[#D8E2F0] rounded-lg hover:bg-[#EEF3FA] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <FileEdit className="w-4 h-4 text-[#D97706]" />
                        <span>{activeDraft ? 'Perbarui Draf' : 'Simpan ke Draf'}</span>
                      </button>
                    )}

                    {activeDraft && !editingProject && (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteDraft(activeDraft.id);
                          sessionDraftIdRef.current = undefined;
                          onToast('Draf dihapus.', 'warning');
                          onClose();
                        }}
                        disabled={saving}
                        className="px-3 py-2 text-xs font-semibold text-[#DC2626] hover:underline cursor-pointer inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Hapus Draf
                      </button>
                    )}

                    {!editingProject && lastAutoSavedAt && (
                      <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        Cadangan otomatis aman
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 ml-auto">
                    <button
                      type="button"
                      onClick={requestClose}
                      disabled={saving}
                      className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 text-sm font-bold text-white bg-[#EA580C] rounded-lg cursor-pointer inline-flex items-center gap-1.5 hover:bg-[#C2410C] disabled:opacity-60 transition-colors shadow-sm"
                    >
                      {editingProject ? (
                        <Save className="w-4 h-4" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      {saving
                        ? 'Menyimpan...'
                        : editingProject
                          ? 'Preview & Simpan'
                          : mode === 'batch'
                            ? 'Preview & Kirim Batch'
                            : 'Kirim ke Antrian'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* SAVE-TO-DRAFT CONFIRMATION MODAL WHEN CLOSING WITH UNSAVED INPUT */}
            {draftConfirmOpen && (
              <div
                className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px] z-125 flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="saveNpdDraftTitle"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setDraftConfirmOpen(false);
                }}
              >
                <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full shadow-2xl overflow-hidden animate-modal-enter">
                  <div className="px-5 py-4 bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#F59E0B] text-white border-b border-amber-700/30 flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-white/18 border border-white/25 text-white flex items-center justify-center shrink-0">
                      <Save className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 id="saveNpdDraftTitle" className="text-sm sm:text-base font-extrabold text-white">
                        Simpan Input ke Draf?
                      </h3>
                      <p className="text-xs text-amber-50/95 mt-0.5 leading-relaxed">
                        Anda sudah mengisi sebagian form project namun belum mengirimnya ke antrian. Ingin menyimpannya di folder <strong>Draf</strong> terlebih dahulu?
                      </p>
                    </div>
                  </div>

                  <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 text-xs">
                    {mode === 'batch' ? (
                      <div className="font-bold text-slate-800">
                        Mode Batch ({batchRows.filter((r) => !isRowBlank(r)).length} baris terisi)
                      </div>
                    ) : (
                      <div className="font-mono-tabular font-bold text-slate-800 truncate">
                        {form.newAssy.trim() || '(New Assy kosong)'} ·{' '}
                        {form.customer.trim() || '(Customer kosong)'}
                      </div>
                    )}
                  </div>

                  <div className="px-5 py-3.5 bg-white flex items-center justify-between gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleDiscardAndClose}
                      className="px-3 py-2 text-xs font-bold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer whitespace-nowrap"
                    >
                      Buang Perubahan
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDraftConfirmOpen(false)}
                        className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Lanjut Mengisi
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveDraftAndClose}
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
        </div>
      </div>

      {/* Confirmation Preview Modal */}
      <ProjectConfirmPreviewModal
        open={confirmOpen}
        mode={mode}
        singleInput={mode === 'single' ? form : null}
        batchInputs={pendingBatchInputs}
        nextNo={nextNo}
        isEditing={Boolean(editingProject)}
        saving={saving}
        onBack={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmedSave()}
      />
    </>
  );
}
