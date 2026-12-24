import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Pencil,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  BeiLicenseRecord,
  BeiRole,
  BeiSession,
  BeiWorkspace,
  ENG_PROD_SECTIONS,
  EngProdSectionId,
} from '../types/bei';
import {
  formatCanonicalLicenseName,
  formatDateTimeId,
  LICENSE_SLOT_META,
  normalizeLicenseNameKey,
  ROLE_META,
} from '../utils/bei';
import {
  createAutoLicense,
  deleteBeiLicense,
  ensureCoreLicensesSeeded,
  regenerateBeiLicensePin,
  subscribeBeiLicenses,
  updateBeiLicense,
} from '../services/beiFirestoreService';

interface AdminPortalProps {
  session: BeiSession;
  workspace: BeiWorkspace | null;
  onToast: (message: string, type?: 'success' | 'warning' | 'error') => void;
  onAdminSessionSync: (nextCode: string, nextDisplayName: string) => void;
  onSelfPinRotationLock: (locked: boolean) => void;
}

const ASSIGNABLE_ROLES: Array<{ role: BeiRole; label: string; hint: string }> = [
  { role: 'npd', label: 'NPD', hint: 'Input project baru & kelola antrian' },
  { role: 'eng_production', label: 'ENG Production', hint: '6 section progress drawing (RFP)' },
  { role: 'eng_breakdown', label: 'ENG Breakdown', hint: 'Start Plan & Close Breakdown' },
  { role: 'eng_marketing', label: 'Send PL to Marketing', hint: 'Kirim PL (RFP → ENG Prod, RFQ → Close Total)' },
  { role: 'manager', label: 'Manager', hint: 'Monitoring & Dashboard (Read-Only)' },
  { role: 'admin', label: 'Admin Lisensi', hint: 'Kelola seluruh lisensi & PIN' },
];

type LicenseRoleFilter = 'all' | 'core' | 'custom' | BeiRole;

function getLicenseInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AdminPortal({
  session,
  workspace,
  onToast,
  onAdminSessionSync,
  onSelfPinRotationLock,
}: AdminPortalProps) {
  const [licenses, setLicenses] = useState<BeiLicenseRecord[]>([]);
  const [licensesLoaded, setLicensesLoaded] = useState(false);
  const [seedingCore, setSeedingCore] = useState(false);
  const seededWsRef = useRef<string | null>(null);

  // Create form state (ENDOC-style automatic 6-digit PIN generation)
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<BeiRole>('npd');
  const [newSectionId, setNewSectionId] = useState<EngProdSectionId>('Joint Drawing');
  const [submitting, setSubmitting] = useState(false);
  const [justCreatedLicense, setJustCreatedLicense] = useState<BeiLicenseRecord | null>(null);

  // Directory toolbar state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [roleFilter, setRoleFilter] = useState<LicenseRoleFilter>('all');
  const [revealPins, setRevealPins] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedTable, setCopiedTable] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Row inline edit / confirm states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<BeiRole>('npd');
  const [editSectionId, setEditSectionId] = useState<EngProdSectionId>('Joint Drawing');

  const [confirmRotateId, setConfirmRotateId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Subscribe to workspace licenses collection
  useEffect(() => {
    if (!session.workspaceId) return;
    setLicensesLoaded(false);
    const unsub = subscribeBeiLicenses(
      session.workspaceId,
      (items) => {
        setLicenses(items);
        setLicensesLoaded(true);
      },
      (err) => {
        setLicensesLoaded(true);
        setErrorBanner(err.message);
      }
    );
    return () => unsub();
  }, [session.workspaceId]);

  // One-time seed of any missing core workspace slots into /licenses
  useEffect(() => {
    if (!licensesLoaded || !workspace || session.role !== 'admin') return;
    if (seededWsRef.current === workspace.id) return;

    const missingCount = LICENSE_SLOT_META.filter(
      (slot) =>
        !licenses.some(
          (l) => l.id === `lic-core-${slot.slotKey}` || (l.slotKey && l.slotKey === slot.slotKey)
        )
    ).length;

    seededWsRef.current = workspace.id;
    if (missingCount === 0) return;

    setSeedingCore(true);
    void ensureCoreLicensesSeeded(session, workspace, licenses)
      .catch((err) => {
        seededWsRef.current = null;
        setErrorBanner(
          err instanceof Error ? err.message : 'Gagal menyinkronkan lisensi bawaan.'
        );
      })
      .finally(() => {
        setSeedingCore(false);
      });
  }, [licensesLoaded, workspace, licenses, session]);

  const existingPins = useMemo(() => {
    const pins = new Set<string>(licenses.map((l) => l.code).filter(Boolean));
    if (workspace) {
      LICENSE_SLOT_META.forEach((slot) => {
        const c = workspace[slot.codeField];
        if (c) pins.add(c);
      });
    }
    return pins;
  }, [licenses, workspace]);

  const canonicalNewName = formatCanonicalLicenseName(newName);
  const newNameKey = normalizeLicenseNameKey(newName);

  const duplicateSameRoleLicense = useMemo(() => {
    if (!newNameKey) return null;
    const targetSection = newRole === 'eng_production' ? newSectionId : '';
    return (
      licenses.find(
        (l) =>
          normalizeLicenseNameKey(l.displayName) === newNameKey &&
          l.role === newRole &&
          l.sectionId === targetSection
      ) || null
    );
  }, [licenses, newNameKey, newRole, newSectionId]);

  const counts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let core = 0;
    let custom = 0;
    let engProd = 0;
    for (const lic of licenses) {
      if (lic.active) active += 1;
      else inactive += 1;
      if (lic.isCore) core += 1;
      else custom += 1;
      if (lic.role === 'eng_production') engProd += 1;
    }
    return {
      total: licenses.length,
      active,
      inactive,
      core,
      custom,
      engProd,
    };
  }, [licenses]);

  const filteredLicenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return licenses.filter((lic) => {
      if (statusFilter === 'active' && !lic.active) return false;
      if (statusFilter === 'inactive' && lic.active) return false;

      if (roleFilter === 'core' && !lic.isCore) return false;
      if (roleFilter === 'custom' && lic.isCore) return false;
      if (
        roleFilter !== 'all' &&
        roleFilter !== 'core' &&
        roleFilter !== 'custom' &&
        lic.role !== roleFilter
      ) {
        return false;
      }

      if (!q) return true;
      const roleInfo = ROLE_META[lic.role];
      return (
        lic.displayName.toLowerCase().includes(q) ||
        lic.code.includes(q) ||
        roleInfo.label.toLowerCase().includes(q) ||
        roleInfo.shortLabel.toLowerCase().includes(q) ||
        (lic.sectionId || '').toLowerCase().includes(q)
      );
    });
  }, [licenses, statusFilter, roleFilter, searchQuery]);

  const hasActiveFilter =
    statusFilter !== 'all' || roleFilter !== 'all' || Boolean(searchQuery.trim());

  const handleCopyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onToast(`PIN ${value} (${label}) disalin ke clipboard.`, 'success');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      onToast(`PIN ${label}: ${value}`, 'success');
    }
  };

  const handleCopyLicenseTable = async () => {
    const activeRows = licenses.filter((l) => l.active);
    if (activeRows.length === 0) {
      onToast('Belum ada lisensi aktif untuk disalin.', 'warning');
      return;
    }
    const header = '| No | Nama PIC / Pemegang | Divisi / Section | PIN Akses | Tipe |';
    const sep = '| --- | --- | --- | --- | --- |';
    const body = activeRows.map((lic, idx) => {
      const divLabel =
        lic.role === 'eng_production' && lic.sectionId
          ? `ENG Prod — ${lic.sectionId}`
          : ROLE_META[lic.role].label;
      return `| ${idx + 1} | ${lic.displayName} | ${divLabel} | \`${lic.code}\` | ${
        lic.isCore ? 'Utama' : 'Tambahan'
      } |`;
    });
    const text = [header, sep, ...body].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTable(true);
      onToast(`Tabel ${activeRows.length} lisensi aktif disalin (siap tempel).`, 'success');
      window.setTimeout(() => setCopiedTable(false), 2200);
    } catch {
      onToast('Gagal mengakses clipboard browser.', 'error');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspace) return;
    setErrorBanner(null);

    if (!canonicalNewName) {
      setErrorBanner('Nama PIC / Pemegang Lisensi wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createAutoLicense(
        session,
        workspace,
        {
          displayName: canonicalNewName,
          role: newRole,
          sectionId: newRole === 'eng_production' ? newSectionId : '',
        },
        existingPins
      );
      setJustCreatedLicense(created);
      setNewName('');
      onToast(
        `Lisensi "${created.displayName}" dibuat dengan PIN otomatis ${created.code}.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat lisensi otomatis.';
      setErrorBanner(msg);
      onToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (lic: BeiLicenseRecord) => {
    setEditingId(lic.id);
    setEditName(lic.displayName);
    setEditRole(lic.role);
    setEditSectionId(lic.sectionId || 'Joint Drawing');
    setConfirmRotateId(null);
    setConfirmDeleteId(null);
    setErrorBanner(null);
  };

  const handleSaveEdit = async (lic: BeiLicenseRecord) => {
    if (!workspace) return;
    setErrorBanner(null);
    setSubmitting(true);
    try {
      await updateBeiLicense(session, workspace, lic, {
        displayName: editName,
        role: lic.isCore ? lic.role : editRole,
        sectionId:
          (lic.isCore ? lic.role : editRole) === 'eng_production'
            ? lic.isCore
              ? lic.sectionId
              : editSectionId
            : '',
      });
      if (lic.code === session.code) {
        onAdminSessionSync(session.code, formatCanonicalLicenseName(editName) || editName.trim());
      }
      setEditingId(null);
      onToast(`Data lisensi "${formatCanonicalLicenseName(editName)}" diperbarui.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memperbarui lisensi.';
      setErrorBanner(msg);
      onToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (lic: BeiLicenseRecord) => {
    if (!workspace) return;
    setErrorBanner(null);
    setSubmitting(true);
    try {
      await updateBeiLicense(session, workspace, lic, { active: !lic.active });
      onToast(
        `Lisensi "${lic.displayName}" ${!lic.active ? 'diaktifkan kembali' : 'dinonaktifkan'}.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengubah status lisensi.';
      setErrorBanner(msg);
      onToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRotatePin = async (lic: BeiLicenseRecord) => {
    if (!workspace) return;
    const isSelf = lic.code === session.code;
    setErrorBanner(null);
    setSubmitting(true);
    if (isSelf) onSelfPinRotationLock(true);
    try {
      const nextPin = await regenerateBeiLicensePin(session, workspace, lic, existingPins);
      if (isSelf) {
        onAdminSessionSync(nextPin, lic.displayName);
      }
      setConfirmRotateId(null);
      onToast(`PIN baru untuk "${lic.displayName}": ${nextPin}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memperbarui PIN otomatis.';
      setErrorBanner(msg);
      onToast(msg, 'error');
    } finally {
      if (isSelf) onSelfPinRotationLock(false);
      setSubmitting(false);
    }
  };

  const handleDelete = async (lic: BeiLicenseRecord) => {
    if (!workspace) return;
    setErrorBanner(null);
    setSubmitting(true);
    try {
      await deleteBeiLicense(session, workspace, lic);
      setConfirmDeleteId(null);
      if (justCreatedLicense?.id === lic.id) {
        setJustCreatedLicense(null);
      }
      onToast(`Lisensi "${lic.displayName}" (${lic.code}) berhasil dihapus.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus lisensi.';
      setErrorBanner(msg);
      onToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (!workspace || (!licensesLoaded && licenses.length === 0)) {
    return (
      <div className="w-full px-4 sm:px-6 py-10 max-w-[1440px] mx-auto">
        <div className="glass-card rounded-xl p-10 text-center text-sm text-[#64748B]">
          Memuat sistem lisensi otomatis EPROD…
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-4 sm:px-6 py-5 space-y-5 max-w-[1440px] mx-auto pb-10">
      {/* HEADER */}
      <div className="flex items-end justify-between gap-4 flex-wrap pb-4 border-b border-[#D8E2F0]">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#1D6BFF]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Sistem Lisensi Otomatis · {workspace.name}</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B162C] leading-tight mt-0.5">
            Kelola <span className="endoc-gradient-text">Lisensi &amp; PIN PIC</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-1 max-w-3xl">
            Daftarkan nama pemegang lisensi &amp; divisi untuk membuat PIN 6 digit otomatis. Nama PIC pada portal dan laporan terisi langsung dari lisensi aktif.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRevealPins((prev) => !prev)}
            className="h-9 px-3 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#3B4B68] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            {revealPins ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{revealPins ? 'Sembunyikan PIN' : 'Tampilkan PIN'}</span>
          </button>

          <button
            type="button"
            disabled={counts.active === 0}
            onClick={() => void handleCopyLicenseTable()}
            className="h-9 px-4 text-xs font-bold text-white bg-[#0B162C] hover:bg-[#1D6BFF] rounded-lg cursor-pointer inline-flex items-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            {copiedTable ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" />
                <span>Tabel Lisensi Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Tabel Lisensi</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* SINGLE-ELEVATION 4-COLUMN SUMMARY STRIP */}
      <div className="bg-white border border-[#D8E2F0] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#D8E2F0] overflow-hidden">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#64748B]">Total Lisensi</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono-tabular text-[#0B162C]">
              {counts.total}
            </span>
            <span className="text-xs text-[#64748B] font-mono-tabular">
              · {counts.core} utama · {counts.custom} tambahan
            </span>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#64748B]">Status Aktif</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono-tabular text-[#059669]">
              {counts.active}
            </span>
            <span className="text-xs text-[#64748B] font-mono-tabular">
              · {counts.inactive} nonaktif
            </span>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#64748B]">Lisensi ENG Production</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono-tabular text-[#1D6BFF]">
              {counts.engProd}
            </span>
            <span className="text-xs text-[#64748B]">mencakup 6 section</span>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#64748B]">Status Cloud Sync</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`font-display text-lg font-bold ${
                seedingCore ? 'text-amber-600' : 'text-[#059669]'
              }`}
            >
              {seedingCore ? 'Menyinkronkan…' : 'Sinkron Real-Time'}
            </span>
          </div>
        </div>
      </div>

      {errorBanner && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs font-bold text-red-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-red-500 hover:text-red-700 p-0.5 cursor-pointer"
            aria-label="Tutup pesan error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* MAIN GRID: AUTO-CREATE FORM + LICENSE DIRECTORY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: ADD AUTO LICENSE FORM */}
        <section className="lg:col-span-4 bg-white border border-[#D8E2F0] rounded-xl overflow-hidden lg:sticky lg:top-20">
          <div className="h-[3px] w-full endoc-gradient-bar" aria-hidden="true" />
          <div className="px-5 py-4 bg-[#F8FAFD] border-b border-[#D8E2F0]">
            <h2 className="font-display text-base font-bold text-[#0B162C] inline-flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#1D6BFF]" />
              <span>Tambah Lisensi Baru</span>
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
              Sistem otomatis membuat PIN login <span className="font-mono-tabular font-semibold text-[#0B162C]">6 digit</span> unik dan langsung mengaktifkannya.
            </p>
          </div>

          <form onSubmit={(e) => void handleCreateSubmit(e)} className="p-5 space-y-5">
            {/* Nama PIC */}
            <div className="space-y-1.5">
              <label
                htmlFor="newLicenseHolderName"
                className="block text-xs font-bold text-[#0B162C]"
              >
                Nama PIC / Pemegang Lisensi <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="newLicenseHolderName"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                maxLength={80}
                required
                className="w-full px-3 py-2.5 text-sm font-medium border border-[#D8E2F0] rounded-lg bg-white text-[#0B162C] focus:outline-none focus:border-[#1D6BFF] focus:ring-2 focus:ring-[#1D6BFF]/15 transition-colors"
              />
              {duplicateSameRoleLicense ? (
                <p className="text-xs font-semibold text-amber-700">
                  Catatan: &ldquo;{duplicateSameRoleLicense.displayName}&rdquo; sudah terdaftar di divisi yang sama (PIN{' '}
                  <span className="font-mono-tabular">{duplicateSameRoleLicense.code}</span>). Anda tetap dapat membuat lisensi tambahan jika perlu.
                </p>
              ) : newName.trim() && canonicalNewName && newName.trim() !== canonicalNewName ? (
                <p className="text-xs text-[#1D6BFF]">
                  Diseragamkan menjadi: <strong className="font-bold">{canonicalNewName}</strong>
                </p>
              ) : (
                <p className="text-[0.72rem] text-[#64748B]">
                  Nama ini akan terisi otomatis sebagai PIC saat login menggunakan PIN-nya.
                </p>
              )}
            </div>

            {/* Divisi / Role */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0B162C]">
                  Divisi / Peran Akses <span className="text-[#DC2626]">*</span>
                </span>
                <span className="text-[0.7rem] text-[#64748B]">
                  {ROLE_META[newRole].shortLabel}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Pilih divisi lisensi">
                {ASSIGNABLE_ROLES.map((item) => {
                  const active = newRole === item.role;
                  return (
                    <button
                      key={item.role}
                      type="button"
                      onClick={() => setNewRole(item.role)}
                      aria-pressed={active}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer inline-flex items-center justify-between gap-1.5 text-left transition-colors ${
                        active
                          ? 'bg-[#EFF6FF] border-[#1D6BFF] text-[#1D6BFF]'
                          : 'bg-white border-[#D8E2F0] text-[#3B4B68] hover:bg-[#F4F8FF] hover:text-[#0B162C]'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              <p className="text-[0.72rem] text-[#64748B] leading-relaxed">
                {ASSIGNABLE_ROLES.find((r) => r.role === newRole)?.hint}
              </p>
            </div>

            {/* Section selector when ENG Production */}
            {newRole === 'eng_production' && (
              <div className="space-y-2 pt-1 border-t border-[#E6EDF7]">
                <span className="block text-xs font-bold text-[#0B162C]">
                  Section Tugas ENG Production <span className="text-[#DC2626]">*</span>
                </span>
                <div
                  className="grid grid-cols-2 gap-1.5"
                  role="radiogroup"
                  aria-label="Pilih section ENG Production"
                >
                  {ENG_PROD_SECTIONS.map((secId) => {
                    const active = newSectionId === secId;
                    return (
                      <button
                        key={secId}
                        type="button"
                        onClick={() => setNewSectionId(secId)}
                        aria-pressed={active}
                        className={`px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer inline-flex items-center justify-between gap-1.5 text-left transition-colors ${
                          active
                            ? 'bg-orange-50 border-orange-500 text-orange-700'
                            : 'bg-white border-[#D8E2F0] text-[#3B4B68] hover:bg-[#F4F8FF] hover:text-[#0B162C]'
                        }`}
                      >
                        <span className="truncate">{secId}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !newNameKey}
              className="w-full py-2.5 px-4 text-xs font-bold text-white endoc-gradient hover:brightness-105 rounded-lg cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4" />
              <span>{submitting ? 'Membuat PIN…' : 'Daftarkan & Buat PIN Otomatis'}</span>
            </button>

            {/* ENDOC-STYLE CREATED LICENSE CARD */}
            {justCreatedLicense && (
              <div className="p-4 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] space-y-2.5 animate-modal-enter">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[0.68rem] font-semibold text-[#1D6BFF]">
                      Berhasil Didaftarkan
                    </div>
                    <div className="text-sm font-bold text-[#0B162C] truncate">
                      {justCreatedLicense.displayName}
                    </div>
                    <div className="text-[0.68rem] text-[#3B4B68] font-medium mt-0.5">
                      {justCreatedLicense.role === 'eng_production' && justCreatedLicense.sectionId
                        ? `ENG Production · ${justCreatedLicense.sectionId}`
                        : ROLE_META[justCreatedLicense.role].label}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setJustCreatedLicense(null)}
                    aria-label="Tutup notifikasi PIN baru"
                    className="text-[#64748B] hover:text-[#0B162C] p-0.5 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#BFDBFE]">
                  <div>
                    <div className="text-[0.66rem] text-[#64748B]">PIN Login EPROD</div>
                    <div className="font-mono-tabular text-2xl font-extrabold tracking-[0.2em] text-[#1D6BFF]">
                      {justCreatedLicense.code}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        `created-${justCreatedLicense.id}`,
                        justCreatedLicense.code,
                        justCreatedLicense.displayName
                      )
                    }
                    className="px-3 py-2 text-xs font-bold text-[#1D6BFF] bg-white border border-[#BFDBFE] hover:bg-[#1D6BFF] hover:text-white rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
                  >
                    {copiedKey === `created-${justCreatedLicense.id}` ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin PIN</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </form>
        </section>

        {/* RIGHT: REGISTERED LICENSES DIRECTORY */}
        <section className="lg:col-span-8 bg-white border border-[#D8E2F0] rounded-xl overflow-hidden min-w-0">
          {/* DIRECTORY TOOLBAR */}
          <div className="p-4 bg-[#F8FAFD] border-b border-[#D8E2F0] space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama PIC, divisi, section, atau PIN 6 digit…"
                aria-label="Pencarian lisensi"
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D8E2F0] bg-white focus:border-[#1D6BFF] focus:ring-2 focus:ring-[#1D6BFF]/15 outline-none text-xs text-[#0B162C]"
              />
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EEF3FA] border border-[#D8E2F0]"
                role="group"
                aria-label="Filter Status Lisensi"
              >
                {[
                  { id: 'all' as const, label: 'Semua', count: counts.total },
                  { id: 'active' as const, label: 'Aktif', count: counts.active },
                  { id: 'inactive' as const, label: 'Nonaktif', count: counts.inactive },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`h-7 px-2.5 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 transition-all ${
                      statusFilter === opt.id
                        ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
                        : 'text-[#3B4B68] hover:text-[#0B162C]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="font-mono-tabular text-[0.68rem] text-[#64748B]">
                      {opt.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 ml-auto flex-wrap">
                <select
                  aria-label="Filter berdasarkan Divisi"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as LicenseRoleFilter)}
                  className="h-8 px-2.5 text-xs font-semibold border border-[#D8E2F0] rounded-lg bg-white text-[#0B162C] focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
                >
                  <option value="all">Semua Divisi</option>
                  <option value="custom">Lisensi Tambahan ({counts.custom})</option>
                  <option value="core">Lisensi Utama ({counts.core})</option>
                  <optgroup label="Per Divisi">
                    {ASSIGNABLE_ROLES.map((r) => (
                      <option key={r.role} value={r.role}>
                        {r.label}
                      </option>
                    ))}
                  </optgroup>
                </select>

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all');
                      setRoleFilter('all');
                      setSearchQuery('');
                    }}
                    className="h-8 px-2.5 text-xs font-semibold text-[#1D6BFF] hover:bg-[#EFF6FF] rounded-lg cursor-pointer inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}

                <span className="font-mono-tabular text-xs text-[#64748B] whitespace-nowrap">
                  {filteredLicenses.length} / {licenses.length} lisensi
                </span>
              </div>
            </div>
          </div>

          {filteredLicenses.length === 0 ? (
            <div className="p-12 text-center space-y-3 bg-white">
              <div className="w-11 h-11 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D6BFF] flex items-center justify-center mx-auto">
                <Users className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-lg font-bold text-[#0B162C]">
                  {licenses.length === 0
                    ? 'Belum ada lisensi terdaftar'
                    : 'Tidak ada lisensi yang cocok'}
                </p>
                <p className="text-xs text-[#64748B] max-w-sm mx-auto">
                  {licenses.length === 0
                    ? 'Tambahkan nama PIC di form sebelah kiri untuk membuat lisensi dan PIN login otomatis.'
                    : 'Ubah kata kunci pencarian atau reset filter status dan divisi.'}
                </p>
              </div>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setRoleFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-3.5 py-2 text-xs font-bold text-[#1D6BFF] bg-[#EFF6FF] hover:bg-[#1D6BFF] hover:text-white border border-[#BFDBFE] rounded-lg cursor-pointer transition-colors"
                >
                  Tampilkan Semua Lisensi
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto bg-white">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                  <tr className="bg-[#0B162C] text-white text-[0.68rem] font-semibold tracking-wider">
                    <th className="py-3 px-4 whitespace-nowrap">NAMA PIC / PEMEGANG</th>
                    <th className="py-3 px-3 whitespace-nowrap">DIVISI / SECTION</th>
                    <th className="py-3 px-3 whitespace-nowrap">PIN LOGIN (6 DIGIT)</th>
                    <th className="py-3 px-3 whitespace-nowrap">STATUS</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">AKSI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8E2F0] text-xs">
                  {filteredLicenses.map((lic) => {
                    const isEditing = editingId === lic.id;
                    const isSelf = lic.code === session.code;
                    const roleMeta = ROLE_META[lic.role];

                    return (
                      <tr
                        key={lic.id}
                        className={`transition-colors align-middle ${
                          isEditing
                            ? 'bg-[#EFF6FF]'
                            : lic.active
                              ? 'bg-white hover:bg-[#F8FAFD]'
                              : 'bg-[#F8FAFD] opacity-75'
                        }`}
                      >
                        {/* NAMA PIC */}
                        <td className="py-3.5 px-4">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              maxLength={80}
                              aria-label={`Edit nama ${lic.displayName}`}
                              className="w-full min-w-[170px] px-2.5 py-1.5 text-xs font-semibold border border-[#1D6BFF] rounded-lg bg-white text-[#0B162C] focus:outline-none"
                            />
                          ) : (
                            <div className="flex items-center gap-3 min-w-[190px]">
                              <div
                                aria-hidden="true"
                                className={`w-9 h-9 rounded-lg flex items-center justify-center font-display text-xs font-bold shrink-0 border ${
                                  lic.active
                                    ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D6BFF]'
                                    : 'bg-[#F8FAFD] border-[#D8E2F0] text-[#64748B]'
                                }`}
                              >
                                {getLicenseInitials(lic.displayName)}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-[#0B162C] text-[0.82rem] leading-snug truncate">
                                    {lic.displayName}
                                  </span>
                                  {isSelf && (
                                    <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[0.6rem] font-extrabold whitespace-nowrap">
                                      AKUN ANDA
                                    </span>
                                  )}
                                  {lic.isCore && (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[0.6rem] font-bold whitespace-nowrap">
                                      Utama
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono-tabular text-[0.68rem] text-[#64748B] mt-0.5">
                                  Terdaftar {formatDateTimeId(lic.createdAtMs)}
                                </div>
                              </div>
                            </div>
                          )}
                        </td>

                        {/* DIVISI / SECTION */}
                        <td className="py-3.5 px-3 text-[#3B4B68]">
                          {isEditing ? (
                            lic.isCore ? (
                              <div className="space-y-1">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded border text-[0.68rem] font-extrabold ${roleMeta.badgeClass}`}
                                >
                                  {lic.role === 'eng_production' && lic.sectionId
                                    ? `ENG Prod · ${lic.sectionId}`
                                    : roleMeta.label}
                                </span>
                                <div className="text-[0.65rem] text-[#64748B]">
                                  Divisi slot utama bersifat tetap
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1.5 min-w-[180px]">
                                <select
                                  value={editRole}
                                  onChange={(e) => setEditRole(e.target.value as BeiRole)}
                                  aria-label={`Edit divisi ${lic.displayName}`}
                                  className="w-full h-8 px-2 text-xs font-semibold border border-[#1D6BFF] rounded-md bg-white text-[#0B162C] focus:outline-none"
                                >
                                  {ASSIGNABLE_ROLES.map((r) => (
                                    <option key={r.role} value={r.role}>
                                      {r.label}
                                    </option>
                                  ))}
                                </select>
                                {editRole === 'eng_production' && (
                                  <select
                                    value={editSectionId}
                                    onChange={(e) =>
                                      setEditSectionId(e.target.value as EngProdSectionId)
                                    }
                                    aria-label={`Edit section ${lic.displayName}`}
                                    className="w-full h-8 px-2 text-xs font-semibold border border-orange-400 rounded-md bg-white text-[#0B162C] focus:outline-none"
                                  >
                                    {ENG_PROD_SECTIONS.map((sec) => (
                                      <option key={sec} value={sec}>
                                        {sec}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            )
                          ) : (
                            <div className="space-y-0.5">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded border text-[0.68rem] font-extrabold whitespace-nowrap ${roleMeta.badgeClass}`}
                              >
                                {roleMeta.label}
                              </span>
                              {lic.role === 'eng_production' && lic.sectionId && (
                                <div className="text-[0.7rem] font-semibold text-[#0B162C] mt-0.5">
                                  Section: {lic.sectionId}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        {/* PIN LOGIN */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyText(
                                  `pin-${lic.id}`,
                                  lic.code,
                                  lic.displayName
                                )
                              }
                              title="Klik untuk menyalin PIN 6 digit"
                              className="font-mono-tabular text-[0.85rem] font-extrabold tracking-[0.14em] text-[#1D6BFF] hover:underline cursor-pointer inline-flex items-center gap-1.5"
                            >
                              <span>{revealPins ? lic.code : '••••••'}</span>
                              {copiedKey === `pin-${lic.id}` ? (
                                <Check className="w-3.5 h-3.5 text-[#059669]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5 opacity-70" />
                              )}
                            </button>
                            <span
                              title="PIN dibuat otomatis oleh sistem (klik tombol Buat PIN Baru di kolom Aksi untuk merotasi)"
                              className="text-[#94A3B8]"
                            >
                              <Lock className="w-3 h-3" />
                            </span>
                          </div>
                        </td>

                        {/* STATUS */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-bold ${
                              lic.active ? 'text-[#059669]' : 'text-[#64748B]'
                            }`}
                          >
                            {lic.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>

                        {/* AKSI */}
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleSaveEdit(lic)}
                                className="px-2.5 py-1.5 text-xs font-bold text-white bg-[#059669] hover:bg-[#047857] rounded-md cursor-pointer transition-colors whitespace-nowrap"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-2 py-1.5 text-xs font-semibold text-[#64748B] hover:text-[#0B162C] cursor-pointer whitespace-nowrap"
                              >
                                Batal
                              </button>
                            </div>
                          ) : confirmRotateId === lic.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleRotatePin(lic)}
                                className="px-2.5 py-1.5 text-xs font-bold text-white bg-[#1D6BFF] hover:bg-[#1557D0] rounded-md cursor-pointer transition-colors whitespace-nowrap"
                              >
                                Buat PIN Baru
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRotateId(null)}
                                className="px-2 py-1.5 text-xs font-semibold text-[#64748B] hover:text-[#0B162C] cursor-pointer whitespace-nowrap"
                              >
                                Batal
                              </button>
                            </div>
                          ) : confirmDeleteId === lic.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleDelete(lic)}
                                className="px-2.5 py-1.5 text-xs font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-md cursor-pointer transition-colors whitespace-nowrap"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 text-xs font-semibold text-[#64748B] hover:text-[#0B162C] cursor-pointer whitespace-nowrap"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => startEdit(lic)}
                                title="Ubah nama PIC atau divisi"
                                aria-label={`Edit ${lic.displayName}`}
                                className="p-1.5 text-[#3B4B68] hover:text-[#1D6BFF] hover:bg-[#EFF6FF] rounded-lg cursor-pointer transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  setConfirmRotateId(lic.id);
                                  setConfirmDeleteId(null);
                                }}
                                title="Buat ulang PIN 6 digit baru otomatis"
                                aria-label={`Buat ulang PIN ${lic.displayName}`}
                                className="p-1.5 text-[#3B4B68] hover:text-[#1D6BFF] hover:bg-[#EFF6FF] rounded-lg cursor-pointer transition-colors"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={submitting || (isSelf && lic.active)}
                                onClick={() => void handleToggleActive(lic)}
                                title={
                                  isSelf
                                    ? 'Akun Admin yang sedang aktif tidak bisa dinonaktifkan'
                                    : lic.active
                                      ? 'Nonaktifkan Lisensi'
                                      : 'Aktifkan Lisensi'
                                }
                                aria-label={
                                  lic.active
                                    ? `Nonaktifkan ${lic.displayName}`
                                    : `Aktifkan ${lic.displayName}`
                                }
                                className={`p-1.5 rounded-lg cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                                  lic.active
                                    ? 'text-[#3B4B68] hover:text-[#D97706] hover:bg-amber-50'
                                    : 'text-[#059669] hover:bg-emerald-50'
                                }`}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              {!lic.isCore && (
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => {
                                    setConfirmDeleteId(lic.id);
                                    setConfirmRotateId(null);
                                  }}
                                  title="Hapus Lisensi"
                                  aria-label={`Hapus ${lic.displayName}`}
                                  className="p-1.5 text-[#3B4B68] hover:text-[#DC2626] hover:bg-red-50 rounded-lg cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
