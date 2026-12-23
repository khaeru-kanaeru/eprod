import { useState } from 'react';
import { Check, Cloud, Copy, Cpu, Database, Factory, KeyRound, Lock, LogOut, X } from 'lucide-react';
import { Role, Workspace, WorkspaceMember } from '../types/ngflow';

interface WorkspaceModalProps {
  open: boolean;
  workspace: Workspace | null;
  members: WorkspaceMember[];
  currentRole: Role;
  activeCode: string;
  userDisplayName: string;
  busy: boolean;
  onClose: () => void;
  onLoadSampleData: () => Promise<void>;
  onSignOut: () => void;
}

export function WorkspaceModal({
  open,
  workspace,
  members,
  currentRole,
  activeCode,
  userDisplayName,
  busy,
  onClose,
  onLoadSampleData,
  onSignOut,
}: WorkspaceModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const isEng = currentRole === 'engineering';
  const isPicEng = currentRole === 'pic_eng';
  const isManager = currentRole === 'manager';
  const roleLabel = isEng
    ? 'Admin ENG'
    : isPicEng
      ? 'PIC ENG'
      : isManager
        ? 'Manager'
        : 'Customer';
  const ownCode =
    activeCode ||
    (workspace
      ? isEng
        ? workspace.engCode
        : isPicEng
          ? workspace.picEngCode
          : isManager
            ? workspace.managerCode || ''
            : workspace.prodCodeHA || workspace.prodCode
      : '');

  const handleCopyOwnCode = async () => {
    try {
      await navigator.clipboard.writeText(ownCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-120 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspaceModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full overflow-hidden shadow-xl animate-modal-enter my-auto">
        <div
          className={`px-5 py-4 text-white border-b flex items-center justify-between gap-3 ${
            isEng
              ? 'bg-gradient-to-r from-[#0B162C] via-[#153166] to-[#1D6BFF] border-[#0B162C]/30'
              : isPicEng
                ? 'bg-gradient-to-r from-[#1E1B4B] via-[#3730A3] to-[#4F46E5] border-[#1E1B4B]/30'
                : isManager
                  ? 'bg-gradient-to-r from-[#0F766E] via-[#0D9488] to-[#14B8A6] border-[#0F766E]/30'
                  : 'bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#F97316] border-[#C2410C]/30'
          }`}
        >
          <h2
            id="workspaceModalTitle"
            className="text-base font-extrabold text-white inline-flex items-center gap-2"
          >
            <KeyRound className="w-4 h-4 text-white/90" />
            <span>Informasi Akun {roleLabel}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Firebase Cloud Sync Status Banner */}
          <div className="px-3.5 py-2.5 bg-emerald-50/90 border border-emerald-200/90 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
              <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Penyimpanan Cloud: Firebase Firestore Aktif</span>
            </div>
            <span className="text-[0.68rem] font-extrabold text-emerald-700 bg-white px-2 py-0.5 rounded-md border border-emerald-200">
              Real-Time Sync
            </span>
          </div>

          {/* Active Workspace & Separated Department Account Credential */}
          {workspace && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-500">Ruang Kerja Aktif</div>
                  <div className="text-base font-extrabold text-slate-900">{workspace.name}</div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 ${
                    isEng
                      ? 'bg-sky-100 text-blue-800 border border-blue-200'
                      : isPicEng
                        ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                        : isManager
                          ? 'bg-teal-100 text-teal-800 border border-teal-200'
                          : 'bg-orange-100 text-orange-800 border border-orange-200'
                  }`}
                >
                  {isEng || isPicEng || isManager ? <Cpu className="w-3.5 h-3.5" /> : <Factory className="w-3.5 h-3.5" />}
                  <span>Akun {roleLabel}</span>
                </span>
              </div>

              {/* ONLY show the logged-in department's own code — strictly isolated */}
              <div
                className={`p-3.5 bg-white border rounded-xl flex items-center justify-between gap-3 ${
                  isEng
                    ? 'border-blue-200'
                    : isPicEng
                      ? 'border-indigo-200'
                      : isManager
                        ? 'border-teal-200'
                        : 'border-orange-200'
                }`}
              >
                <div>
                  <div
                    className={`text-xs font-extrabold inline-flex items-center gap-1.5 ${
                      isEng
                        ? 'text-blue-700'
                        : isPicEng
                          ? 'text-indigo-700'
                          : isManager
                            ? 'text-teal-700'
                            : 'text-orange-700'
                    }`}
                  >
                    {isEng || isPicEng || isManager ? <Cpu className="w-3.5 h-3.5" /> : <Factory className="w-3.5 h-3.5" />}
                    <span>Kode Kredensial Akun {roleLabel}</span>
                  </div>
                  <div className="font-mono-tabular text-xl font-extrabold tracking-[0.2em] text-slate-900 mt-0.5">
                    {ownCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyOwnCode}
                  className="px-3 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                  title="Salin Kode Akun"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Kode</span>
                    </>
                  )}
                </button>
              </div>

              <div className="px-3 py-2 bg-white/80 border border-slate-200/80 rounded-lg flex items-start gap-2 text-xs text-slate-600 leading-relaxed">
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                <span>
                  Akun <strong>Customer</strong> (PP / HA / VCFP / Proto / HE-DOM) dan{' '}
                  <strong>Engineering</strong> dipisahkan secara penuh. Untuk berganti akun
                  departemen, klik tombol <strong>Keluar Akun</strong> di bawah lalu login manual
                  dengan mengetik kode 6 digit.
                </span>
              </div>

              {members.length > 0 && (
                <div className="pt-2.5 border-t border-slate-200">
                  <div className="text-xs font-bold text-slate-600 mb-1.5">
                    Perangkat Terhubung di Ruang Kerja ({members.length})
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
                    {members.map((m) => (
                      <span key={m.uid}>
                        <strong>{m.displayName}</strong>{' '}
                        <span
                          className={
                            m.activeRole === 'engineering'
                              ? 'text-blue-700 font-semibold'
                              : m.activeRole === 'pic_eng'
                                ? 'text-indigo-700 font-semibold'
                                : m.activeRole === 'manager'
                                  ? 'text-teal-700 font-semibold'
                                  : 'text-orange-700 font-semibold'
                          }
                        >
                          (
                          {m.activeRole === 'engineering'
                            ? 'Admin ENG'
                            : m.activeRole === 'pic_eng'
                              ? 'PIC ENG'
                              : m.activeRole === 'manager'
                                ? 'Manager'
                                : 'Customer'}
                          )
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="text-sm font-bold text-slate-900">Data Contoh Firebase</div>
              <div className="text-xs text-slate-500">
                Tambahkan 8 pesan contoh ke database Firebase Firestore ruang kerja ini.
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onLoadSampleData}
              className="px-3.5 py-2 text-xs font-bold bg-slate-100 border border-slate-300 text-slate-800 rounded-xl cursor-pointer inline-flex items-center gap-1.5 hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              Muat Contoh Data
            </button>
          </div>
        </div>

        {/* Session Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-xs text-slate-600">
            Sesi Akun <strong>{roleLabel}</strong>
            {userDisplayName &&
            userDisplayName !== 'Operator Produksi' &&
            userDisplayName !== 'Customer' &&
            userDisplayName !== 'Engineer' &&
            userDisplayName !== 'Admin ENG' &&
            userDisplayName !== 'PIC ENG' &&
            userDisplayName !== 'Manager' ? (
              <>
                {' '}
                · <strong className="text-slate-900">{userDisplayName}</strong>
              </>
            ) : null}{' '}
            <span className="font-mono-tabular text-slate-500">({activeCode})</span>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            disabled={busy}
            className="px-3.5 py-2 text-xs font-extrabold text-white bg-red-600 hover:bg-red-700 rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-colors shadow-2xs"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar Akun &amp; Login Manual
          </button>
        </div>
      </div>
    </div>
  );
}
