import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Pencil,
  Power,
  RotateCcw,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ENG_SECTION_IDS,
  EngSectionId,
  PicEngUser,
  Ticket,
  ToastType,
} from '../types/ngflow';
import {
  ENG_SECTION_META,
  formatCanonicalMpName,
  formatPhaseDateTime,
  getPicUserSections,
  getTicketSectionState,
  normalizeMpNameKey,
} from '../utils/ngflow';
import { GeneralSearchBar } from './GeneralSearchBar';
import { PicUsersPdfModal } from './PicUsersPdfModal';
import { StatusFilterBar } from './StatusFilterBar';

interface AdminPicUsersViewProps {
  workspaceName: string;
  picUsers: PicEngUser[];
  tickets: Ticket[];
  submitting: boolean;
  onCreatePicUser: (payload: {
    name: string;
    defaultSection: EngSectionId | '';
    defaultSections?: EngSectionId[];
  }) => Promise<PicEngUser | null>;
  onUpdatePicUser: (
    userId: string,
    updates: {
      name?: string;
      defaultSection?: EngSectionId | '';
      defaultSections?: EngSectionId[];
      active?: boolean;
    }
  ) => Promise<void>;
  onDeletePicUser: (user: PicEngUser) => Promise<void>;
  onShowToast: (message: string, type: ToastType) => void;
}

type SectionDirectoryFilter = 'all' | 'general' | 'multi' | EngSectionId;

function getUserInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'PE';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AdminPicUsersView({
  workspaceName,
  picUsers,
  tickets,
  submitting,
  onCreatePicUser,
  onUpdatePicUser,
  onDeletePicUser,
  onShowToast,
}: AdminPicUsersViewProps) {
  const [newName, setNewName] = useState('');
  const [newSections, setNewSections] = useState<EngSectionId[]>([]);
  const [justCreatedUser, setJustCreatedUser] = useState<PicEngUser | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sectionFilter, setSectionFilter] = useState<SectionDirectoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSections, setEditSections] = useState<EngSectionId[]>([]);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  const toggleSectionInList = (list: EngSectionId[], secId: EngSectionId): EngSectionId[] =>
    list.includes(secId) ? list.filter((s) => s !== secId) : [...list, secId];

  const canonicalNewName = formatCanonicalMpName(newName);
  const newNameKey = normalizeMpNameKey(newName);

  const duplicateExistingUser = useMemo(() => {
    if (!newNameKey) return null;
    return picUsers.find((u) => (u.nameKey || normalizeMpNameKey(u.name)) === newNameKey) || null;
  }, [picUsers, newNameKey]);

  const taskStatsByUserId = useMemo(() => {
    const byId = new Map<string, { total: number; closed: number }>();
    const idByNameKey = new Map<string, string>();
    for (const u of picUsers) {
      byId.set(u.id, { total: 0, closed: 0 });
      idByNameKey.set(u.nameKey || normalizeMpNameKey(u.name), u.id);
    }

    for (const ticket of tickets) {
      const affected = ticket.affectedSections || [];
      for (const sec of affected) {
        const st = getTicketSectionState(ticket, sec);
        const matchedId =
          (st.picUserId && byId.has(st.picUserId) ? st.picUserId : null) ||
          idByNameKey.get(normalizeMpNameKey(st.picName)) ||
          null;
        if (!matchedId) continue;
        const stat = byId.get(matchedId)!;
        stat.total += 1;
        if (st.status === 'close') stat.closed += 1;
      }
    }
    return byId;
  }, [picUsers, tickets]);

  const counts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let multi = 0;
    let general = 0;
    let totalClosed = 0;
    let totalTasks = 0;
    for (const u of picUsers) {
      if (u.active) active += 1;
      else inactive += 1;
      const secs = getPicUserSections(u);
      if (secs.length >= 2) multi += 1;
      else if (secs.length === 0) general += 1;
      const stat = taskStatsByUserId.get(u.id);
      if (stat) {
        totalClosed += stat.closed;
        totalTasks += stat.total;
      }
    }
    return {
      total: picUsers.length,
      active,
      inactive,
      multi,
      general,
      totalClosed,
      totalTasks,
    };
  }, [picUsers, taskStatsByUserId]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qKey = normalizeMpNameKey(searchQuery);
    return picUsers.filter((u) => {
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'inactive' && u.active) return false;

      const userSections = getPicUserSections(u);
      if (sectionFilter === 'general' && userSections.length > 0) return false;
      if (sectionFilter === 'multi' && userSections.length < 2) return false;
      if (
        sectionFilter !== 'all' &&
        sectionFilter !== 'general' &&
        sectionFilter !== 'multi' &&
        !userSections.includes(sectionFilter)
      ) {
        return false;
      }

      if (!q) return true;
      if (u.name.toLowerCase().includes(q)) return true;
      if (qKey && (u.nameKey || '').includes(qKey)) return true;
      if (u.userCode.includes(q) || `00${u.userCode}`.includes(q)) return true;
      if (
        userSections.some(
          (secId) =>
            ENG_SECTION_META[secId].label.toLowerCase().includes(q) ||
            ENG_SECTION_META[secId].shortTag.toLowerCase().includes(q)
        )
      ) {
        return true;
      }
      return false;
    });
  }, [picUsers, statusFilter, sectionFilter, searchQuery]);

  const handleCopyCode = async (id: string, name: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      onShowToast(`Kode ${code} (${name}) disalin.`, 'success');
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      onShowToast(`Kode user ${name}: ${code}`, 'success');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNameKey || !canonicalNewName) {
      onShowToast('Nama User PIC ENG wajib diisi.', 'error');
      return;
    }
    if (duplicateExistingUser) {
      onShowToast(
        `User PIC "${duplicateExistingUser.name}" sudah terdaftar (kode ${duplicateExistingUser.userCode}).`,
        'error'
      );
      return;
    }

    const created = await onCreatePicUser({
      name: canonicalNewName,
      defaultSection: newSections[0] || '',
      defaultSections: newSections,
    });
    if (created) {
      setJustCreatedUser(created);
      setNewName('');
      setNewSections([]);
    }
  };

  const startEdit = (user: PicEngUser) => {
    setEditingId(user.id);
    setEditName(user.name);
    setEditSections(getPicUserSections(user));
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = async (user: PicEngUser) => {
    const cleanName = formatCanonicalMpName(editName) || editName.trim();
    const key = normalizeMpNameKey(cleanName);
    if (!key || !cleanName) {
      onShowToast('Nama User PIC tidak boleh kosong.', 'error');
      return;
    }
    const conflict = picUsers.find(
      (u) => u.id !== user.id && (u.nameKey || normalizeMpNameKey(u.name)) === key
    );
    if (conflict) {
      onShowToast(`Nama "${conflict.name}" sudah digunakan user PIC lain.`, 'error');
      return;
    }
    await onUpdatePicUser(user.id, {
      name: cleanName,
      defaultSection: editSections[0] || '',
      defaultSections: editSections,
    });
    setEditingId(null);
  };

  const hasActiveFilter = statusFilter !== 'all' || sectionFilter !== 'all' || Boolean(searchQuery.trim());

  return (
    <div className="space-y-5 pb-10 max-w-[1440px] w-full mx-auto">
      {/* HEADER */}
      <div className="flex items-end justify-between gap-4 flex-wrap pb-4 border-b border-[#D8E2F0]">
        <div>
          <p className="text-xs font-semibold tracking-wide text-[#1D6BFF]">
            Manajemen User PIC ENG · {workspaceName}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B162C] leading-tight mt-0.5">
            Daftar <span className="endoc-gradient-text">User PIC</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-1">
            Kelola penugasan section (mendukung multi-section) dan kode login portal 6 angka tiap PIC.
          </p>
        </div>

        <button
          type="button"
          disabled={picUsers.length === 0}
          onClick={() => setPdfModalOpen(true)}
          className="h-9 px-4 text-xs font-bold text-white bg-[#0B162C] hover:bg-[#1D6BFF] rounded-lg cursor-pointer inline-flex items-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Resume Tabel PDF</span>
        </button>
      </div>

      {/* SINGLE-ELEVATION 4-COLUMN SUMMARY STRIP */}
      <div className="bg-white border border-[#D8E2F0] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#D8E2F0] overflow-hidden">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#64748B]">Total User PIC</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono-tabular text-[#0B162C]">
              {counts.total}
            </span>
            <span className="text-xs text-[#64748B] font-mono-tabular">
              · {counts.general} lintas section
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
          <div className="text-xs font-medium text-[#64748B]">PIC Multi-Section</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono-tabular text-[#1D6BFF]">
              {counts.multi}
            </span>
            <span className="text-xs text-[#64748B]">pegang ≥ 2 section</span>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#64748B]">Penyelesaian Tugas</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold font-mono-tabular text-[#0B162C]">
              {counts.totalClosed}
            </span>
            <span className="text-xs text-[#64748B] font-mono-tabular">
              / {counts.totalTasks} close
            </span>
          </div>
        </div>
      </div>

      {/* MAIN GRID: REGISTER FORM + DIRECTORY TABLE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: ADD USER PIC FORM */}
        <section className="lg:col-span-4 bg-white border border-[#D8E2F0] rounded-xl overflow-hidden lg:sticky lg:top-20">
          <div className="h-[3px] w-full endoc-gradient-bar" aria-hidden="true" />
          <div className="px-5 py-4 bg-[#F8FAFD] border-b border-[#D8E2F0]">
            <h2 className="font-display text-base font-bold text-[#0B162C] inline-flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#1D6BFF]" />
              <span>Tambah User PIC ENG</span>
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
              Otomatis membuat PIN login <span className="font-mono-tabular font-semibold text-[#0B162C]">00XXXX</span> dan kode validasi 4 angka unik.
            </p>
          </div>

          <form onSubmit={handleCreateSubmit} className="p-5 space-y-5">
            <div className="space-y-1.5">
              <label
                htmlFor="newPicUserName"
                className="block text-xs font-bold text-[#0B162C]"
              >
                Nama MP / User PIC <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="newPicUserName"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                maxLength={80}
                required
                className="w-full px-3 py-2.5 text-sm font-medium border border-[#D8E2F0] rounded-lg bg-white text-[#0B162C] focus:outline-none focus:border-[#1D6BFF] focus:ring-2 focus:ring-[#1D6BFF]/15 transition-colors"
              />
              {duplicateExistingUser ? (
                <p className="text-xs font-semibold text-[#DC2626]">
                  Sudah terdaftar sebagai &ldquo;{duplicateExistingUser.name}&rdquo; (kode{' '}
                  <span className="font-mono-tabular">{duplicateExistingUser.userCode}</span>).
                </p>
              ) : newName.trim() && canonicalNewName && newName.trim() !== canonicalNewName ? (
                <p className="text-xs text-[#1D6BFF]">
                  Diseragamkan menjadi: <strong className="font-bold">{canonicalNewName}</strong>
                </p>
              ) : (
                <p className="text-[0.72rem] text-[#64748B]">
                  Huruf kapital &amp; spasi otomatis dirapikan agar tidak ada duplikat.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0B162C]">
                  Section Tugas
                </span>
                {newSections.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setNewSections([])}
                    className="text-[0.7rem] font-semibold text-[#1D6BFF] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                ) : (
                  <span className="text-[0.7rem] text-[#64748B]">Opsional, multi-pilih</span>
                )}
              </div>

              <div
                className="grid grid-cols-2 gap-1.5"
                role="group"
                aria-label="Pilih section tugas"
              >
                {ENG_SECTION_IDS.map((secId) => {
                  const active = newSections.includes(secId);
                  return (
                    <button
                      key={secId}
                      type="button"
                      onClick={() => setNewSections((prev) => toggleSectionInList(prev, secId))}
                      aria-pressed={active}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer inline-flex items-center justify-between gap-1.5 text-left transition-colors ${
                        active
                          ? 'bg-[#EFF6FF] border-[#1D6BFF] text-[#1D6BFF]'
                          : 'bg-white border-[#D8E2F0] text-[#3B4B68] hover:bg-[#F4F8FF] hover:text-[#0B162C]'
                      }`}
                    >
                      <span className="truncate">{ENG_SECTION_META[secId].shortTag}</span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <p className="text-[0.72rem] text-[#64748B] leading-relaxed">
                {newSections.length === 0
                  ? 'Tanpa pilihan = Lintas Section (tampil di daftar umum semua modul).'
                  : `${newSections.length} section dipilih: ${newSections
                      .map((s) => ENG_SECTION_META[s].label)
                      .join(' · ')}.`}
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || !newNameKey || Boolean(duplicateExistingUser)}
              className="w-full py-2.5 px-4 text-xs font-bold text-white endoc-gradient hover:brightness-105 rounded-lg cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {submitting ? 'Mendaftarkan...' : 'Daftarkan & Buat Kode PIC'}
              </span>
            </button>

            {justCreatedUser && (
              <div className="p-4 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] space-y-2.5 animate-modal-enter">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[0.68rem] font-semibold text-[#1D6BFF]">
                      Berhasil Didaftarkan
                    </div>
                    <div className="text-sm font-bold text-[#0B162C] truncate">
                      {justCreatedUser.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setJustCreatedUser(null)}
                    aria-label="Tutup notifikasi kode baru"
                    className="text-[#64748B] hover:text-[#0B162C] p-0.5 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#BFDBFE]">
                  <div>
                    <div className="text-[0.66rem] text-[#64748B]">PIN Login Portal</div>
                    <div className="font-mono-tabular text-xl font-extrabold tracking-[0.18em] text-[#1D6BFF]">
                      00{justCreatedUser.userCode}
                    </div>
                    <div className="text-[0.68rem] text-[#3B4B68] font-mono-tabular mt-0.5">
                      Validasi: <strong className="text-[#0B162C]">{justCreatedUser.userCode}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyCode(
                        `created-${justCreatedUser.id}`,
                        justCreatedUser.name,
                        `00${justCreatedUser.userCode}`
                      )
                    }
                    className="px-3 py-2 text-xs font-bold text-[#1D6BFF] bg-white border border-[#BFDBFE] hover:bg-[#1D6BFF] hover:text-white rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition-colors shrink-0"
                  >
                    {copiedId === `created-${justCreatedUser.id}` ? (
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

        {/* RIGHT: REGISTERED USER PIC DIRECTORY */}
        <section className="lg:col-span-8 bg-white border border-[#D8E2F0] rounded-xl overflow-hidden min-w-0">
          {/* DIRECTORY TOOLBAR */}
          <div className="p-4 bg-[#F8FAFD] border-b border-[#D8E2F0] space-y-3">
            <GeneralSearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Cari nama MP, section, kode 4 angka, atau PIN 00XXXX..."
              ariaLabel="Pencarian umum User PIC ENG"
              accent="blue"
              resultHint={searchQuery.trim() ? `${filteredUsers.length} hasil` : undefined}
            />

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <StatusFilterBar
                ariaLabel="Filter Status User PIC ENG"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'all', label: 'Semua', count: counts.total, tone: 'all' },
                  { value: 'active', label: 'Aktif', count: counts.active, tone: 'close' },
                  { value: 'inactive', label: 'Nonaktif', count: counts.inactive, tone: 'neutral' },
                ]}
              />

              <div className="flex items-center gap-2 ml-auto flex-wrap">
                <select
                  aria-label="Filter berdasarkan Section"
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value as SectionDirectoryFilter)}
                  className="h-8 px-2.5 text-xs font-semibold border border-[#D8E2F0] rounded-lg bg-white text-[#0B162C] focus:outline-none focus:border-[#1D6BFF] cursor-pointer"
                >
                  <option value="all">Semua Section</option>
                  <option value="multi">Multi-Section ({counts.multi})</option>
                  <option value="general">Lintas Section ({counts.general})</option>
                  <optgroup label="Per Section">
                    {ENG_SECTION_IDS.map((secId) => (
                      <option key={secId} value={secId}>
                        {ENG_SECTION_META[secId].label}
                      </option>
                    ))}
                  </optgroup>
                </select>

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all');
                      setSectionFilter('all');
                      setSearchQuery('');
                    }}
                    className="h-8 px-2.5 text-xs font-semibold text-[#1D6BFF] hover:bg-[#EFF6FF] rounded-lg cursor-pointer inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}

                <span className="font-mono-tabular text-xs text-[#64748B] whitespace-nowrap">
                  {filteredUsers.length} / {picUsers.length} user
                </span>
              </div>
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="p-12 text-center space-y-3 bg-white">
              <div className="w-11 h-11 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D6BFF] flex items-center justify-center mx-auto">
                <Users className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="font-display text-lg font-bold text-[#0B162C]">
                  {picUsers.length === 0
                    ? 'Belum ada User PIC ENG terdaftar'
                    : 'Tidak ada User PIC yang cocok'}
                </p>
                <p className="text-xs text-[#64748B] max-w-sm mx-auto">
                  {picUsers.length === 0
                    ? 'Daftarkan nama MP PIC ENG di form sebelah kiri untuk membuat PIN login dan menugaskan section.'
                    : 'Ubah kata kunci pencarian atau reset filter status dan section.'}
                </p>
              </div>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setSectionFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-3.5 py-2 text-xs font-bold text-[#1D6BFF] bg-[#EFF6FF] hover:bg-[#1D6BFF] hover:text-white border border-[#BFDBFE] rounded-lg cursor-pointer transition-colors"
                >
                  Tampilkan Semua User
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#0B162C] text-white text-[0.68rem] font-semibold tracking-wider">
                    <th className="py-3 px-4 whitespace-nowrap">NAMA MP / USER PIC</th>
                    <th className="py-3 px-3 whitespace-nowrap">SECTION TUGAS</th>
                    <th className="py-3 px-3 whitespace-nowrap">KODE LOGIN &amp; VALIDASI</th>
                    <th className="py-3 px-3 whitespace-nowrap text-right w-[108px]">TUGAS</th>
                    <th className="py-3 px-3 whitespace-nowrap">STATUS</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">AKSI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8E2F0] text-xs">
                  {filteredUsers.map((user) => {
                    const isEditing = editingId === user.id;
                    const stat = taskStatsByUserId.get(user.id) || { total: 0, closed: 0 };
                    const completionPct =
                      stat.total > 0 ? Math.round((stat.closed / stat.total) * 100) : 0;
                    const userSections = getPicUserSections(user);

                    return (
                      <tr
                        key={user.id}
                        className={`transition-colors align-middle ${
                          isEditing
                            ? 'bg-[#EFF6FF]'
                            : user.active
                              ? 'bg-white hover:bg-[#F8FAFD]'
                              : 'bg-[#F8FAFD] opacity-75'
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              maxLength={80}
                              aria-label={`Edit nama ${user.name}`}
                              className="w-full min-w-[160px] px-2.5 py-1.5 text-xs font-semibold border border-[#1D6BFF] rounded-lg bg-white text-[#0B162C] focus:outline-none"
                            />
                          ) : (
                            <div className="flex items-center gap-3 min-w-[180px]">
                              <div
                                aria-hidden="true"
                                className={`w-9 h-9 rounded-lg flex items-center justify-center font-display text-xs font-bold shrink-0 border ${
                                  user.active
                                    ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D6BFF]'
                                    : 'bg-[#F8FAFD] border-[#D8E2F0] text-[#64748B]'
                                }`}
                              >
                                {getUserInitials(user.name)}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-[#0B162C] text-[0.82rem] leading-snug truncate">
                                  {user.name}
                                </div>
                                <div className="font-mono-tabular text-[0.68rem] text-[#64748B] mt-0.5">
                                  Terdaftar {formatPhaseDateTime(user.createdAtMs)}
                                </div>
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-[#3B4B68]">
                          {isEditing ? (
                            <div className="min-w-[230px] max-w-[320px] space-y-1.5">
                              <div
                                className="flex flex-wrap gap-1"
                                role="group"
                                aria-label={`Edit section untuk ${user.name}`}
                              >
                                {ENG_SECTION_IDS.map((secId) => {
                                  const active = editSections.includes(secId);
                                  return (
                                    <button
                                      key={secId}
                                      type="button"
                                      onClick={() =>
                                        setEditSections((prev) => toggleSectionInList(prev, secId))
                                      }
                                      aria-pressed={active}
                                      className={`px-2 py-1 rounded-md border text-[0.68rem] font-semibold cursor-pointer inline-flex items-center gap-1 transition-colors ${
                                        active
                                          ? 'bg-[#EFF6FF] border-[#1D6BFF] text-[#1D6BFF]'
                                          : 'bg-white border-[#D8E2F0] text-[#3B4B68] hover:bg-[#F4F8FF]'
                                      }`}
                                    >
                                      {active && <Check className="w-3 h-3 shrink-0" />}
                                      <span>{ENG_SECTION_META[secId].shortTag}</span>
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex items-center justify-between text-[0.66rem] text-[#64748B]">
                                <span>
                                  {editSections.length === 0
                                    ? 'Lintas Section'
                                    : `${editSections.length} section dipilih`}
                                </span>
                                {editSections.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setEditSections([])}
                                    className="text-[#1D6BFF] font-semibold hover:underline cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : userSections.length === 0 ? (
                            <span className="text-[#64748B] font-medium">Lintas Section</span>
                          ) : (
                            <div className="max-w-[230px]">
                              <div className="font-semibold text-[#0B162C] leading-snug">
                                {userSections.map((secId) => ENG_SECTION_META[secId].label).join(' · ')}
                              </div>
                              {userSections.length >= 2 && (
                                <div className="text-[0.68rem] text-[#1D6BFF] font-medium mt-0.5">
                                  Multi-section ({userSections.length})
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="space-y-0.5">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyCode(`login-${user.id}`, user.name, `00${user.userCode}`)
                                }
                                title="Klik untuk menyalin PIN login 00XXXX"
                                className="font-mono-tabular text-[0.8rem] font-extrabold tracking-[0.12em] text-[#1D6BFF] hover:underline cursor-pointer inline-flex items-center gap-1"
                              >
                                <span>00{user.userCode}</span>
                                {copiedId === `login-${user.id}` ? (
                                  <Check className="w-3 h-3 text-[#059669]" />
                                ) : (
                                  <Copy className="w-3 h-3 opacity-70" />
                                )}
                              </button>
                              <span
                                title="Kode login bersifat permanen"
                                className="text-[#94A3B8]"
                              >
                                <Lock className="w-3 h-3" />
                              </span>
                            </div>
                            <div className="font-mono-tabular text-[0.68rem] text-[#64748B]">
                              Validasi:{' '}
                              <button
                                type="button"
                                onClick={() => handleCopyCode(user.id, user.name, user.userCode)}
                                title="Klik untuk menyalin kode validasi 4 angka"
                                className="font-bold text-[#0B162C] hover:text-[#1D6BFF] cursor-pointer"
                              >
                                {user.userCode}
                              </button>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                          <div className="inline-flex flex-col items-end gap-1 w-20">
                            <div>
                              <span className="font-bold text-[#059669]">{stat.closed}</span>
                              <span className="text-[#94A3B8]"> / </span>
                              <span className="font-semibold text-[#0B162C]">{stat.total}</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#059669] transition-all"
                                style={{ width: `${completionPct}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-bold ${
                              user.active ? 'text-[#059669]' : 'text-[#64748B]'
                            }`}
                          >
                            {user.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleSaveEdit(user)}
                                className="px-2.5 py-1.5 text-xs font-bold text-white bg-[#059669] hover:bg-[#047857] rounded-md cursor-pointer transition-colors"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-2 py-1.5 text-xs font-semibold text-[#64748B] hover:text-[#0B162C] cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : confirmDeleteId === user.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={async () => {
                                  await onDeletePicUser(user);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2.5 py-1.5 text-xs font-bold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-md cursor-pointer transition-colors"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 text-xs font-semibold text-[#64748B] hover:text-[#0B162C] cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => startEdit(user)}
                                title="Ubah nama atau section"
                                aria-label={`Edit ${user.name}`}
                                className="p-1.5 text-[#3B4B68] hover:text-[#1D6BFF] hover:bg-[#EFF6FF] rounded-lg cursor-pointer transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() =>
                                  onUpdatePicUser(user.id, { active: !user.active })
                                }
                                title={user.active ? 'Nonaktifkan User PIC' : 'Aktifkan User PIC'}
                                aria-label={user.active ? `Nonaktifkan ${user.name}` : `Aktifkan ${user.name}`}
                                className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                                  user.active
                                    ? 'text-[#3B4B68] hover:text-[#D97706] hover:bg-amber-50'
                                    : 'text-[#059669] hover:bg-emerald-50'
                                }`}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => setConfirmDeleteId(user.id)}
                                title="Hapus User PIC"
                                aria-label={`Hapus ${user.name}`}
                                className="p-1.5 text-[#3B4B68] hover:text-[#DC2626] hover:bg-red-50 rounded-lg cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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

      <PicUsersPdfModal
        open={pdfModalOpen}
        workspaceName={workspaceName}
        picUsers={picUsers}
        tickets={tickets}
        onClose={() => setPdfModalOpen(false)}
        onShowToast={onShowToast}
      />
    </div>
  );
}
