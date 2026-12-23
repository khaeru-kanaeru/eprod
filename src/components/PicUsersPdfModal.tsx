import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Lock, X } from 'lucide-react';
import { PicEngUser, Ticket, ToastType } from '../types/ngflow';
import { formatDateTime, formatPicUserSectionsLabel } from '../utils/ngflow';
import {
  downloadPicUsersSummaryPdf,
  getPicUsersOrderedForPdf,
} from '../utils/pdfReports';

interface PicUsersPdfModalProps {
  open: boolean;
  workspaceName: string;
  picUsers: PicEngUser[];
  tickets: Ticket[];
  onClose: () => void;
  onShowToast: (message: string, type: ToastType) => void;
}

export function PicUsersPdfModal({
  open,
  workspaceName,
  picUsers,
  tickets,
  onClose,
  onShowToast,
}: PicUsersPdfModalProps) {
  const [onlyActive, setOnlyActive] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const rows = useMemo(
    () => getPicUsersOrderedForPdf(picUsers, tickets, onlyActive),
    [picUsers, tickets, onlyActive]
  );

  const activeCount = useMemo(() => rows.filter((r) => r.user.active).length, [rows]);
  const inactiveCount = rows.length - activeCount;

  if (!open) return null;

  const filterLabel = onlyActive ? 'Hanya User Aktif' : 'Semua User Terdaftar';

  const handleDownload = async () => {
    if (rows.length === 0) {
      onShowToast('Tidak ada data User PIC untuk diekspor ke PDF.', 'warning');
      return;
    }
    setDownloading(true);
    try {
      await downloadPicUsersSummaryPdf({
        workspaceName,
        rows,
        filterLabel,
      });
      onShowToast('Resume Tabel User PIC & Kode Login (PDF) berhasil diunduh.', 'success');
    } catch {
      onShowToast('Gagal membuat file PDF User PIC.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      data-pic-pdf-open="true"
      className="fixed inset-0 z-70 bg-[#0B162C]/65 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Resume Tabel PDF User PIC ENG"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] bg-[#E8EEF7] rounded-xl overflow-hidden endoc-modal-frame flex flex-col animate-modal-enter"
      >
        {/* TOP MODAL BAR */}
        <div className="px-5 py-3.5 bg-[#0B162C] text-white border-b border-[#1E335A] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#1D6BFF] text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white leading-tight truncate">
                Pratinjau Resume Tabel PDF · User PIC &amp; Kode Login
              </h2>
              <p className="text-[0.72rem] text-[#94A3B8] truncate">
                {workspaceName} · {rows.length} User ({activeCount} Aktif)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-white/10 border border-white/15 gap-0.5">
              <button
                type="button"
                onClick={() => setOnlyActive(false)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  !onlyActive ? 'bg-white text-[#0B162C]' : 'text-white/80 hover:text-white'
                }`}
              >
                Semua ({picUsers.length})
              </button>
              <button
                type="button"
                onClick={() => setOnlyActive(true)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  onlyActive ? 'bg-white text-[#0B162C]' : 'text-white/80 hover:text-white'
                }`}
              >
                Aktif Saja ({picUsers.filter((u) => u.active).length})
              </button>
            </div>

            <button
              type="button"
              disabled={downloading || rows.length === 0}
              onClick={handleDownload}
              className="h-9 px-3.5 text-xs font-bold text-white bg-[#1D6BFF] hover:bg-[#1557D0] rounded-lg cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap transition-colors shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading ? 'Menyiapkan PDF...' : 'Unduh PDF'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau PDF (Esc)"
              className="h-9 px-2.5 text-xs font-semibold text-white bg-white/12 border border-white/20 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer inline-flex items-center gap-1 transition-colors"
            >
              <kbd className="hidden sm:inline px-1 py-0.5 text-[0.6rem] font-mono-tabular bg-white/15 rounded">
                Esc
              </kbd>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* A4 SHEET PREVIEW CANVAS */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-[820px] mx-auto bg-white border border-[#94A3B8] shadow-md p-6 sm:p-8 space-y-5">
            {/* Formal Japanese Controlled Table Header */}
            <div className="border-2 border-[#0B162C] border-t-4 border-t-[#0B162C]">
              <div className="px-4 py-3 flex items-start justify-between gap-4 border-b border-[#0B162C] bg-[#F8FAFD]">
                <div className="space-y-1">
                  <div className="font-mono-tabular text-[0.65rem] font-bold tracking-widest text-[#1D6BFF]">
                    ENDOC · CONTROLLED PERSONNEL DIRECTORY
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#0B162C] tracking-tight">
                    RESUME DAFTAR USER PIC ENG &amp; KODE LOGIN
                  </h3>
                  <p className="text-xs text-[#475569]">
                    Workspace: <strong className="text-[#0B162C]">{workspaceName}</strong> · Filter:{' '}
                    {filterLabel}
                  </p>
                </div>
                <div className="text-right font-mono-tabular text-[0.7rem] text-[#475569] space-y-0.5 shrink-0">
                  <div>Dicetak: {formatDateTime(Date.now())}</div>
                  <div>
                    Aktif: <strong className="text-[#059669]">{activeCount}</strong> · Nonaktif:{' '}
                    <strong className="text-[#0B162C]">{inactiveCount}</strong>
                  </div>
                  <div className="inline-flex items-center gap-1 text-[#0B162C] font-semibold">
                    <Lock className="w-3 h-3 text-[#64748B]" />
                    <span>Kode Permanen</span>
                  </div>
                </div>
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-[#CBD5E1] text-sm text-[#64748B]">
                Belum ada data User PIC ENG untuk filter ini.
              </div>
            ) : (
              <div className="border border-[#0B162C] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#0B162C] text-white text-[0.68rem] font-bold tracking-wider">
                      <th className="py-2.5 px-3 text-center border-r border-white/15 w-11">NO</th>
                      <th className="py-2.5 px-3 border-r border-white/15">NAMA USER PIC ENG</th>
                      <th className="py-2.5 px-3 border-r border-white/15">SECTION UTAMA</th>
                      <th className="py-2.5 px-3 text-center border-r border-white/15">
                        KODE LOGIN PORTAL
                      </th>
                      <th className="py-2.5 px-3 text-center border-r border-white/15">
                        KODE VALIDASI
                      </th>
                      <th className="py-2.5 px-3 text-center border-r border-white/15">
                        TUGAS (CLOSE/TOTAL)
                      </th>
                      <th className="py-2.5 px-3 text-center">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#CBD5E1]">
                    {rows.map((item, idx) => {
                      const { user, closedTasks, totalTasks } = item;
                      return (
                        <tr
                          key={user.id}
                          className={idx % 2 === 1 ? 'bg-[#F8FAFD]' : 'bg-white'}
                        >
                          <td className="py-2.5 px-3 text-center font-mono-tabular text-[#64748B] border-r border-[#CBD5E1]">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-[#0B162C] border-r border-[#CBD5E1]">
                            {user.name}
                          </td>
                          <td className="py-2.5 px-3 text-[#334155] border-r border-[#CBD5E1]">
                            {formatPicUserSectionsLabel(user)}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-tabular font-extrabold text-sm tracking-[0.14em] text-[#1D6BFF] border-r border-[#CBD5E1]">
                            00{user.userCode}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-tabular font-bold text-[#0B162C] tracking-wider border-r border-[#CBD5E1]">
                            {user.userCode}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-tabular font-bold text-[#0B162C] border-r border-[#CBD5E1]">
                            <span className="text-[#059669]">{closedTasks}</span> / {totalTasks}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold">
                            <span className={user.active ? 'text-[#059669]' : 'text-[#64748B]'}>
                              {user.active ? 'AKTIF' : 'NONAKTIF'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="pt-2 border-t border-[#CBD5E1] flex items-center justify-between text-[0.7rem] text-[#64748B] font-mono-tabular">
              <span>ENDOC · Daftar User PIC ENG ({workspaceName})</span>
              <span>Format A4 Siap Cetak PDF</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
