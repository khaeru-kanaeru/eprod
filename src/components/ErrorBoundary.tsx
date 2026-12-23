import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan saat memproses data.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('NG-Flow ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string };
        if (parsed.error) {
          if (parsed.error.includes('does not exist')) {
            friendlyMessage =
              'Database Firestore "(default)" belum dibuat di project Firebase Anda. Buka Firebase Console → Build → Firestore Database → Create database, lalu muat ulang aplikasi.';
          } else {
            friendlyMessage = `Kesalahan sinkronisasi (${parsed.operationType || 'firestore'}): ${parsed.error}`;
          }
        }
      } catch {
        // use raw message
      }

      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-300 rounded-lg p-6">
            <div className="flex items-center gap-2.5 text-red-700 font-bold text-base mb-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>Terjadi Kendala Koneksi atau Izin Data</span>
            </div>
            <p className="text-sm text-slate-700 mb-4 break-words">{friendlyMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-slate-900 text-white text-sm font-semibold rounded-md inline-flex items-center gap-2 cursor-pointer hover:bg-slate-800 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
