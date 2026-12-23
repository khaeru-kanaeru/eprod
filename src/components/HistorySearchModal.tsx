import React, { useEffect, useRef, useState } from 'react';
import { Archive, ArrowUpRight, Clock, Loader2, Search, X } from 'lucide-react';
import {
  HistorySearchResult,
  searchHistoryTicketsInFirestore,
} from '../services/firestoreService';
import { ProdDept, Role, Ticket, TicketPriority } from '../types/ngflow';
import {
  FALLBACK_TAG,
  formatPhaseDateTime,
  PRIORITY_META,
  summarizeComplaintTitle,
} from '../utils/ngflow';
import { ValidationStampBadge } from './ValidationStampBadge';

interface HistorySearchModalProps {
  open: boolean;
  workspaceId: string;
  role: Role;
  prodDept?: 'all' | ProdDept;
  liveBoardIds: string[];
  liveBoardCount: number;
  overflowHistoryCount: number;
  availableTags: { tag: string; count: number }[];
  onClose: () => void;
  onOpenTicket: (ticketId: string) => void;
}

export function HistorySearchModal({
  open,
  workspaceId,
  role,
  prodDept = 'all',
  liveBoardIds,
  liveBoardCount,
  overflowHistoryCount,
  availableTags,
  onClose,
  onOpenTicket,
}: HistorySearchModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [priority, setPriority] = useState<'all' | TicketPriority>('all');
  const [tag, setTag] = useState<string>('ALL');
  const [scope, setScope] = useState<'archive' | 'all_solved'>('archive');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [result, setResult] = useState<HistorySearchResult | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setSearchQuery('');
    setPriority('all');
    setTag('ALL');
    setScope('archive');
    setLoading(false);
    setErrorMsg(null);
    setHasSearched(false);
    setResult(null);

    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-lightbox-open="true"]')) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const canSearch =
    Boolean(searchQuery.trim()) || priority !== 'all' || tag !== 'ALL';

  const executeServerSearch = async (
    nextScope: 'archive' | 'all_solved' = scope,
    overrideQuery?: string
  ) => {
    const qText = overrideQuery !== undefined ? overrideQuery : searchQuery;
    const hasCriteria =
      Boolean(qText.trim()) || priority !== 'all' || tag !== 'ALL';

    if (!hasCriteria) {
      setErrorMsg('Masukkan kata kunci (No. Assy, CCT, WP, isi) atau pilih filter terlebih dahulu.');
      inputRef.current?.focus();
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setHasSearched(true);

    try {
      const res = await searchHistoryTicketsInFirestore(workspaceId, role, {
        searchQuery: qText,
        priority,
        tag,
        prodDept,
        scope: nextScope,
        liveBoardIds,
      });
      setResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengambil data History dari server.';
      setErrorMsg(
        msg.includes('permission')
          ? 'Akses History ditolak. Silakan muat ulang sesi portal.'
          : 'Gagal mengambil data History dari server. Periksa koneksi Anda.'
      );
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeServerSearch(scope);
  };

  const handleScopeSwitch = (nextScope: 'archive' | 'all_solved') => {
    setScope(nextScope);
    if (canSearch && hasSearched) {
      void executeServerSearch(nextScope);
    }
  };

  const handleReset = () => {
    setSearchQuery('');
    setPriority('all');
    setTag('ALL');
    setErrorMsg(null);
    setHasSearched(false);
    setResult(null);
    inputRef.current?.focus();
  };

  const columnSourceLabel =
    role === 'produksi'
      ? '03. Document NG Validation Report'
      : '04. Diterima User';
  const accentFocus =
    role === 'engineering' ? 'focus:border-blue-500' : 'focus:border-orange-500';
  const accentButton =
    role === 'engineering'
      ? 'bg-blue-600 hover:bg-blue-700'
      : 'bg-orange-600 hover:bg-orange-700';

  const items: Ticket[] = result?.items || [];

  return (
    <div
      className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs z-120 flex items-start justify-center p-4 sm:pt-12"
      role="dialog"
      aria-modal="true"
      aria-labelledby="historyModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel bg-white/92 rounded-2xl w-full max-w-3xl max-h-[84vh] flex flex-col overflow-hidden shadow-2xl animate-modal-enter">
        {/* Colored Portal Header */}
        <div
          className={`px-5 py-3.5 text-white border-b flex items-center justify-between gap-3 shrink-0 ${
            role === 'engineering'
              ? 'bg-gradient-to-r from-[#0B162C] via-[#153166] to-[#1D6BFF] border-[#0B162C]/30'
              : 'bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#F97316] border-[#C2410C]/30'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Archive className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2
                id="historyModalTitle"
                className="text-sm font-extrabold text-white truncate"
              >
                History · {columnSourceLabel}
              </h2>
              <p className="text-[0.7rem] text-white/85 truncate font-mono-tabular">
                Kolom aktif: {liveBoardCount}/33 terbaru · Arsip terdeteksi: {overflowHistoryCount}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal History"
            className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Targeted Search Form (Fetches from Firestore ONLY when searched) */}
        <form
          onSubmit={handleSubmit}
          className="px-5 py-3.5 bg-white/60 border-b border-slate-200/75 space-y-2.5 shrink-0"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari No. Assy, CCT, WP, PIC, atau kata kunci solusi..."
                className={`w-full pl-9 pr-28 py-2 text-xs font-medium border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none ${accentFocus}`}
              />
              <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[0.62rem] font-semibold text-slate-400 bg-slate-100 border border-slate-200 rounded-md absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                ↵ Enter cari
              </span>
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`px-4 py-2 text-xs font-bold text-white rounded-xl cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${accentButton}`}
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Mengambil...</span>
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5" />
                  <span>Cari History</span>
                </>
              )}
            </button>
          </div>

          {/* Secondary Filter Controls & Scope */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <select
                aria-label="Filter Prioritas History"
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'all' | TicketPriority)}
                className={`px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none cursor-pointer ${accentFocus}`}
              >
                <option value="all">Semua Prioritas</option>
                <option value="critical">Kritis</option>
                <option value="high">Tinggi</option>
                <option value="normal">Normal</option>
              </select>

              {availableTags.length > 0 && (
                <select
                  aria-label="Filter Kategori History"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  className={`px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none cursor-pointer max-w-[200px] truncate ${accentFocus}`}
                >
                  <option value="ALL">Semua Kategori</option>
                  {availableTags.map((item) => (
                    <option key={item.tag} value={item.tag}>
                      {item.tag}
                    </option>
                  ))}
                </select>
              )}

              {(hasSearched || canSearch) && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            {/* Scope Toggle: Archive (>33 newest) vs All Solved */}
            <div
              className="flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200/80 rounded-lg shrink-0"
              role="group"
              aria-label="Cakupan Pencarian History"
            >
              <button
                type="button"
                onClick={() => handleScopeSwitch('archive')}
                className={`px-2.5 py-1 text-[0.7rem] font-bold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  scope === 'archive'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Arsip (&gt;33 Terbaru)
              </button>
              <button
                type="button"
                onClick={() => handleScopeSwitch('all_solved')}
                className={`px-2.5 py-1 text-[0.7rem] font-bold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  scope === 'all_solved'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua Solved
              </button>
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}
        </form>

        {/* Results Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70 bg-white/45 min-h-[240px]">
          {loading ? (
            <div className="p-6 space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-16 rounded-xl bg-slate-100/90 border border-slate-200/60 animate-pulse"
                />
              ))}
            </div>
          ) : !hasSearched ? (
            <div className="p-10 text-center space-y-2 max-w-md mx-auto">
              <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center mx-auto">
                <Search className="w-4 h-4 text-slate-500" />
              </div>
              <p className="text-xs font-bold text-slate-800">
                Cari Data History Sesuai Kebutuhan
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Sistem hanya mengambil data dari server sesuai kata kunci atau filter yang Anda cari
                (No. Assy, No. CCT, WP, kategori, atau isi solusi). Tekan{' '}
                <strong className="text-slate-700">Enter</strong> atau tombol{' '}
                <strong className="text-slate-700">Cari History</strong> untuk mulai mencari.
              </p>
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2 max-w-md mx-auto">
              <p className="text-xs font-bold text-slate-800">
                Tidak ada data History yang cocok
              </p>
              {result && result.skippedInLiveBoard > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Ditemukan{' '}
                    <strong className="font-mono-tabular text-slate-800">
                      {result.skippedInLiveBoard}
                    </strong>{' '}
                    dokumen yang cocok, namun masih berada di daftar 33 terbaru pada kolom{' '}
                    <strong className="text-slate-700">{columnSourceLabel}</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleScopeSwitch('all_solved')}
                    className={`px-3 py-1.5 text-xs font-bold text-white rounded-lg cursor-pointer ${accentButton}`}
                  >
                    Tampilkan dari Semua Solved
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500 leading-relaxed">
                  Coba ubah kata kunci No. Assy/CCT, pilih kategori lain, atau periksa ejaan.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="px-5 py-2 bg-slate-50/90 text-[0.7rem] font-semibold text-slate-500 flex items-center justify-between gap-2">
                <span className="font-mono-tabular">
                  Menampilkan <strong>{items.length}</strong> hasil yang dicari
                </span>
                <span className="font-mono-tabular">
                  {scope === 'archive' ? 'Cakupan: Arsip (>33 Terbaru)' : 'Cakupan: Semua Solved'}
                </span>
              </div>

              {items.map((ticket) => {
                const pMeta = PRIORITY_META[ticket.priority];
                const summaryTitle = summarizeComplaintTitle(
                  ticket.rawText,
                  ticket.tags[0] || FALLBACK_TAG
                );
                const timestampMs =
                  role === 'engineering'
                    ? ticket.prodReceivedAtMs || ticket.validatedAtMs || ticket.lastMessageAtMs
                    : ticket.validatedAtMs || ticket.lastMessageAtMs;

                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => {
                      onOpenTicket(ticket.id);
                      onClose();
                    }}
                    className="w-full text-left px-5 py-3 hover:bg-white/95 transition-colors cursor-pointer flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className="font-mono-tabular font-extrabold text-slate-900">
                          {ticket.assyNo} · {ticket.cctNo}
                        </span>
                        {ticket.wpNo && (
                          <span className="font-mono-tabular text-slate-500">
                            · {ticket.wpNo.toUpperCase().startsWith('WP') ? ticket.wpNo : `WP ${ticket.wpNo}`}
                          </span>
                        )}
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className={`font-bold ${pMeta.textClass}`}>{pMeta.shortLabel}</span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-600 truncate">
                          {ticket.prodPic} → {ticket.engPic || 'Engineering'}
                        </span>
                      </div>

                      <p className="text-xs font-bold text-slate-800 line-clamp-1">
                        {summaryTitle}
                      </p>

                      {ticket.engSolution && (
                        <p className="text-[0.72rem] text-slate-600 line-clamp-2 leading-snug">
                          Solusi: {ticket.engSolution.replace(/\s+/g, ' ').trim()}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="flex items-center gap-1.5 font-mono-tabular text-[0.7rem] text-slate-500 whitespace-nowrap">
                        <Clock className="w-3 h-3 text-slate-400" />
                        <span>{formatPhaseDateTime(timestampMs)}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                      </div>
                      <ValidationStampBadge variant="solved" size="list" />
                    </div>
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
