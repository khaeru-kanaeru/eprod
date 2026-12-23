import { useEffect } from 'react';
import { X } from 'lucide-react';
import { LightboxState } from '../types/ngflow';

interface LightboxProps {
  lightbox: LightboxState | null;
  onClose: () => void;
}

export function Lightbox({ lightbox, onClose }: LightboxProps) {
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lightbox, onClose]);

  if (!lightbox) return null;

  return (
    <div
      data-lightbox-open="true"
      className="fixed inset-0 bg-slate-950/90 z-200 flex flex-col items-center justify-center p-4 cursor-zoom-out"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup preview"
        className="fixed top-4 right-4 bg-white/15 hover:bg-white/25 text-white border border-white/25 rounded-md p-2 cursor-pointer transition-colors"
      >
        <X className="w-5 h-5" />
      </button>
      <img
        src={lightbox.src}
        alt={lightbox.caption || 'Preview Foto'}
        referrerPolicy="no-referrer"
        className="max-w-[94vw] max-h-[84vh] object-contain rounded-md border border-slate-700 bg-black"
      />
      <div className="text-slate-100 text-sm mt-3 font-medium text-center">
        {lightbox.caption || 'Klik di mana saja atau tekan Esc untuk menutup'}
      </div>
    </div>
  );
}
