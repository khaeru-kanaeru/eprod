import { AlertTriangle, ArrowUpRight, Bell, CheckCircle2, RotateCcw, X, XCircle } from 'lucide-react';
import { ToastItem } from '../types/ngflow';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-300 flex flex-col gap-2.5 max-w-md w-[calc(100vw-2.5rem)] sm:w-auto pointer-events-none">
      {toasts.map((toast) => {
        const isNotif = toast.actionLabel === 'Buka';
        const toneClasses =
          toast.type === 'success'
            ? 'border-emerald-500/70 bg-[#0F172A] text-white'
            : toast.type === 'warning'
              ? 'border-amber-500/80 bg-[#0F172A] text-white'
              : 'border-rose-500/80 bg-[#2A0E16] text-white';

        return (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className={`px-4 py-3 rounded-xl border text-[0.82rem] font-medium shadow-2xl flex items-center justify-between gap-3 animate-toast-enter pointer-events-auto ${toneClasses}`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {isNotif ? (
                <Bell className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
              ) : toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : toast.type === 'warning' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              )}
              <span className="leading-snug text-white break-words">{toast.message}</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    onDismiss(toast.id);
                  }}
                  className="toast-action-btn shrink-0 px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                >
                  {isNotif ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <RotateCcw className="w-3 h-3" />
                  )}
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Tutup notifikasi"
                className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
