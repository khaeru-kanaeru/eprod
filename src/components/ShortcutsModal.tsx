import { Keyboard, X } from 'lucide-react';
import { Role } from '../types/ngflow';

interface ShortcutsModalProps {
  open: boolean;
  role: Role;
  onClose: () => void;
}

export function ShortcutsModal({ open, role, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  const roleLabel =
    role === 'engineering'
      ? 'Admin ENG'
      : role === 'pic_eng'
        ? 'PIC ENG'
        : role === 'manager'
          ? 'Manager'
          : 'Customer';

  const shortcuts = [
    { key: 'Alt + X', desc: 'Pindah cepat Portal Customer ↔ Admin ENG ↔ PIC ENG ↔ Manager (Mode Demo)' },
    ...(role !== 'pic_eng' && role !== 'manager'
      ? [
          {
            key: 'Ctrl + K',
            desc: 'Buka pencarian global semua pesan, Assy, terminal & solusi lama',
          },
          { key: '/', desc: 'Fokus langsung ke kolom filter folder aktif' },
        ]
      : []),
    ...(role === 'produksi'
      ? [
          { key: 'Alt + Q', desc: 'Buka form Buat Report NG Document Baru (kapan saja)' },
          { key: 'N', desc: 'Buka form Report NG Document baru (saat tidak mengetik)' },
        ]
      : []),
    { key: 'Esc', desc: 'Tutup pesan yang sedang dibuka, modal, atau preview foto' },
    ...(role !== 'manager'
      ? [
          {
            key: 'Ctrl + V',
            desc:
              role === 'produksi'
                ? 'Tempel screenshot foto bukti pada form input / klarifikasi'
                : role === 'pic_eng'
                  ? 'Tempel screenshot foto evidence penyelesaian pada modal section'
                  : 'Tempel screenshot foto standar pada form validasi Engineering',
          },
        ]
      : []),
    ...(role !== 'manager'
      ? [{ key: 'Alt + Delete', desc: 'Hapus seluruh data contoh dari ruang kerja' }]
      : []),
    { key: '?', desc: 'Tampilkan atau tutup panduan pintasan keyboard' },
  ];

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 z-120 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcutsModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden shadow-xl animate-modal-enter">
        <div className="px-5 py-4 bg-gradient-to-r from-[#0B162C] via-[#153166] to-[#1D6BFF] text-white border-b border-[#0B162C]/30 flex items-center justify-between gap-3">
          <h2
            id="shortcutsModalTitle"
            className="text-base font-extrabold text-white inline-flex items-center gap-2"
          >
            <Keyboard className="w-4 h-4 text-[#93C5FD]" />
            Pintasan Keyboard ({roleLabel})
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

        <div className="divide-y divide-slate-100 px-5 py-2">
          {shortcuts.map((item) => (
            <div key={item.key} className="py-3 flex items-center justify-between gap-4">
              <span className="text-sm text-slate-700">{item.desc}</span>
              <kbd className="font-mono-tabular text-xs font-bold px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-lg text-slate-900 whitespace-nowrap shrink-0">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-100"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
