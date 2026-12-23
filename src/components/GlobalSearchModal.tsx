import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Clock, Paperclip, Search, X } from 'lucide-react';
import { Role, Ticket } from '../types/ngflow';
import {
  FALLBACK_TAG,
  formatPhaseDateTime,
  matchesSmartQuery,
  PRIORITY_META,
} from '../utils/ngflow';
import { MessageDeliveryBadge } from './MessageDeliveryBadge';
import { StatusFilterBar } from './StatusFilterBar';
import { TicketStatusMarker } from './TicketStatusMarker';

type SearchScope = 'all' | 'solved' | 'open';

interface GlobalSearchModalProps {
  open: boolean;
  role: Role;
  tickets: Ticket[];
  initialQuery?: string;
  onClose: () => void;
  onSelectTicket: (ticket: Ticket) => void;
}

export function GlobalSearchModal({
  open,
  role,
  tickets,
  initialQuery = '',
  onClose,
  onSelectTicket,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<SearchScope>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setScope('all');
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 30);
    }
  }, [open, initialQuery]);

  const { matchedAll, matchedSolvedCount, matchedOpenCount, visibleResults } = useMemo(() => {
    const base = tickets
      .filter((t) => matchesSmartQuery(t, query))
      .sort((a, b) => (b.lastMessageAtMs || b.reportedAtMs) - (a.lastMessageAtMs || a.reportedAtMs));

    const solvedCount = base.filter((t) => t.status === 'solved').length;
    const openCount = base.length - solvedCount;

    const scoped =
      scope === 'solved'
        ? base.filter((t) => t.status === 'solved')
        : scope === 'open'
          ? base.filter((t) => t.status !== 'solved')
          : base;

    return {
      matchedAll: base,
      matchedSolvedCount: solvedCount,
      matchedOpenCount: openCount,
      visibleResults: scoped,
    };
  }, [tickets, query, scope]);

  if (!open) return null;

  const accentFocus =
    role === 'engineering' ? 'focus:border-blue-700' : 'focus:border-orange-600';

  return (
    <div
      className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs z-120 flex items-start justify-center p-4 sm:pt-14"
      role="dialog"
      aria-modal="true"
      aria-labelledby="globalSearchTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-[#CFDCEE] rounded-2xl w-full max-w-3xl max-h-[82vh] flex flex-col overflow-hidden shadow-2xl animate-modal-enter">
        {/* Colored Top Header Strip */}
        <div
          className={`px-5 py-3.5 text-white flex items-center justify-between gap-3 shrink-0 ${
            role === 'engineering'
              ? 'bg-gradient-to-r from-[#0B162C] via-[#153166] to-[#1D6BFF]'
              : 'bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#F97316]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Search className="w-4 h-4 text-white/90 shrink-0" />
            <h2 id="globalSearchTitle" className="text-sm sm:text-base font-extrabold text-white truncate">
              Pencarian Global Semua Pesan &amp; Solusi
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pencarian global"
            className="p-1.5 text-white bg-white/15 border border-white/25 hover:bg-white hover:text-[#0B162C] rounded-lg cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input & Tactile Scope Filter */}
        <div className="p-4 bg-[#F8FAFD] border-b border-[#D8E2F0] space-y-3 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama terminal, No. Assy, CCT, WP, keluhan, atau kata kunci solusi lama..."
              className={`w-full pl-10 pr-10 py-2.5 text-sm border border-[#CBD8EC] rounded-xl bg-white text-slate-900 focus:outline-none transition-colors ${accentFocus}`}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Hapus kata kunci"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Tactile Color-Coded Scope Filter */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <StatusFilterBar
              ariaLabel="Filter Lingkup Pencarian Global"
              compact
              value={scope}
              onChange={setScope}
              options={[
                { value: 'all', label: 'Semua Pesan', count: matchedAll.length, tone: 'all' },
                { value: 'solved', label: 'Ada Solusi (Solved)', count: matchedSolvedCount, tone: 'close' },
                { value: 'open', label: 'Belum Solved', count: matchedOpenCount, tone: 'open' },
              ]}
            />

            <span className="text-[0.7rem] text-slate-500 font-mono-tabular hidden sm:inline">
              Seluruh Kotak Masuk &amp; Keluar · Esc tutup
            </span>
          </div>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {visibleResults.length === 0 ? (
            <div className="p-10 text-center space-y-1.5 card-backdrop-neutral">
              <p className="text-sm font-bold text-slate-700">
                {query.trim()
                  ? `Tidak ditemukan pesan untuk "${query.trim()}"`
                  : 'Belum ada riwayat pesan di ruang kerja ini'}
              </p>
              <p className="text-xs text-slate-500">
                Coba cari dengan No. Assy, nomor CCT, WP, nama terminal/material, atau kata kunci
                dari solusi sebelumnya.
              </p>
            </div>
          ) : (
            visibleResults.map((ticket) => {
              const primaryTag = ticket.tags[0] || FALLBACK_TAG;
              const pMeta = PRIORITY_META[ticket.priority];
              const attachCount =
                ticket.attachmentCount > 0
                  ? ticket.attachmentCount
                  : (ticket.hasProdPhoto ? 1 : 0) + (ticket.hasEngPhoto ? 1 : 0);

              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    onSelectTicket(ticket);
                    onClose();
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer space-y-1.5"
                >
                  {/* Row 1: Assy · CCT · WP + Status + Date */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="font-mono-tabular text-xs font-extrabold text-slate-900">
                        {ticket.assyNo} · {ticket.cctNo}
                        {ticket.wpNo ? ` · WP ${ticket.wpNo}` : ''}
                      </span>
                      <TicketStatusMarker status={ticket.status} />
                      <MessageDeliveryBadge ticket={ticket} role={role} variant="compact" />
                      <span className="text-xs font-semibold text-slate-600">{primaryTag}</span>
                      {ticket.priority !== 'normal' && (
                        <span className={`font-mono-tabular text-[0.68rem] font-bold ${pMeta.textClass}`}>
                          · {pMeta.shortLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[0.7rem] text-slate-500 font-mono-tabular shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {formatPhaseDateTime(ticket.lastMessageAtMs || ticket.reportedAtMs)}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  </div>

                  {/* Row 2: Complaint snippet */}
                  <p className="text-xs text-slate-700 line-clamp-1">
                    <span className="font-semibold text-orange-800">Customer ({ticket.prodPic}):</span>{' '}
                    {ticket.rawText}
                  </p>

                  {/* Row 3: Solution preview when available */}
                  {ticket.engSolution && (
                    <div className="flex items-start gap-1.5 text-xs text-emerald-900 bg-emerald-50/70 px-2.5 py-1.5 rounded-md">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <p className="line-clamp-2 leading-snug">
                        <span className="font-bold">Solusi ({ticket.engPic || 'Engineering'}):</span>{' '}
                        {ticket.engSolution}
                      </p>
                    </div>
                  )}

                  {/* Row 4: Quiet metadata */}
                  <div className="flex items-center gap-2 text-[0.68rem] text-slate-400">
                    <span>
                      {ticket.messageCount} pesan
                      {ticket.solveCount > 0 ? ` · ${ticket.solveCount} solusi` : ''}
                    </span>
                    {attachCount > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-slate-500 font-semibold">
                        · <Paperclip className="w-2.5 h-2.5" />+{attachCount} lampiran
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
