import { ChevronLeft, ChevronRight, ChevronsLeft, Loader2, RefreshCw } from 'lucide-react';
import { SERVER_PAGE_SIZE } from '../services/beiFirestoreService';

interface ServerPaginationBarProps {
  page: number;
  pageSize?: number;
  itemCountOnPage: number;
  totalCount: number | null;
  totalPages: number;
  hasPrev: boolean;
  hasMore: boolean;
  loading?: boolean;
  isSearchMode?: boolean;
  label?: string;
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRefresh?: () => void;
}

export function ServerPaginationBar({
  page,
  pageSize = SERVER_PAGE_SIZE,
  itemCountOnPage,
  totalCount,
  totalPages,
  hasPrev,
  hasMore,
  loading = false,
  isSearchMode = false,
  label = 'project',
  onFirst,
  onPrev,
  onNext,
  onRefresh,
}: ServerPaginationBarProps) {
  const startIdx = itemCountOnPage === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = itemCountOnPage === 0 ? 0 : (page - 1) * pageSize + itemCountOnPage;

  return (
    <div className="px-4 py-2.5 border-t border-[#D8E2F0] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#64748B]">
      <div className="flex flex-wrap items-center gap-2">
        <span>
          Menampilkan{' '}
          <strong className="font-mono-tabular text-[#0B162C]">
            {startIdx}–{endIdx}
          </strong>{' '}
          {totalCount !== null ? (
            <>
              dari{' '}
              <strong className="font-mono-tabular text-[#0B162C]">
                {totalCount.toLocaleString('id-ID')}
              </strong>{' '}
              {label}
            </>
          ) : (
            label
          )}
        </span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D6BFF] text-[0.65rem] font-extrabold font-mono-tabular">
          {isSearchMode ? `Pencarian · ${pageSize}/hal` : `Server-Side · ${pageSize}/hal`}
        </span>
        {loading && (
          <span className="inline-flex items-center gap-1 text-[#1D6BFF] font-semibold">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Memuat…
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        {onRefresh && (
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            title="Muat ulang halaman ini dari server"
            className="h-7 px-2 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-[#3B4B68] inline-flex items-center gap-1 font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
        )}

        <button
          type="button"
          disabled={!hasPrev || loading}
          onClick={onFirst}
          title="Kembali ke halaman 1"
          className="h-7 px-2 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-[#3B4B68] inline-flex items-center gap-1 font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ChevronsLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Awal</span>
        </button>

        <button
          type="button"
          disabled={!hasPrev || loading}
          onClick={onPrev}
          className="h-7 px-2.5 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-[#3B4B68] inline-flex items-center gap-1 font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Prev</span>
        </button>

        <span className="h-7 px-2.5 rounded-lg border border-[#D8E2F0] bg-white font-mono-tabular font-extrabold text-[#0B162C] inline-flex items-center">
          Hal {page} / {totalPages}
        </span>

        <button
          type="button"
          disabled={!hasMore || loading}
          onClick={onNext}
          className="h-7 px-2.5 rounded-lg border border-[#D8E2F0] bg-[#1D6BFF] hover:bg-[#1557D6] text-white inline-flex items-center gap-1 font-bold cursor-pointer disabled:opacity-40 disabled:bg-slate-200 disabled:text-slate-500 disabled:border-[#D8E2F0] disabled:cursor-not-allowed"
        >
          <span>Next (+{pageSize})</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
