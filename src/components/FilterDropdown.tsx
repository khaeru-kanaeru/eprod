import { useEffect, useRef, useState } from 'react';
import { ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { DateRangeFilter, QueueStatusFilter, TicketPriority } from '../types/ngflow';

interface FilterDropdownProps {
  priorityFilter: 'all' | TicketPriority;
  queueStatusFilter: QueueStatusFilter;
  dateRangeFilter: DateRangeFilter;
  accentColor?: 'orange' | 'blue';
  showQueueStatus?: boolean;
  onPriorityChange: (val: 'all' | TicketPriority) => void;
  onQueueStatusChange: (val: QueueStatusFilter) => void;
  onDateRangeChange: (val: DateRangeFilter) => void;
  onReset: () => void;
}

export function FilterDropdown({
  priorityFilter,
  queueStatusFilter,
  dateRangeFilter,
  accentColor = 'blue',
  showQueueStatus = true,
  onPriorityChange,
  onQueueStatusChange,
  onDateRangeChange,
  onReset,
}: FilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const activeCount =
    (priorityFilter !== 'all' ? 1 : 0) +
    (showQueueStatus && queueStatusFilter !== 'all' ? 1 : 0) +
    (dateRangeFilter !== 'all' ? 1 : 0);

  const activeRingClass =
    accentColor === 'orange'
      ? 'border-orange-500 bg-orange-50/70 text-orange-800'
      : 'border-blue-600 bg-blue-50/70 text-blue-800';

  return (
    <div ref={containerRef} className="relative inline-flex z-40">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className={`px-2.5 py-1.5 text-xs font-bold rounded-xl border cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-2xs ${
          activeCount > 0
            ? activeRingClass
            : 'bg-white/85 border-slate-200/90 text-slate-700 hover:border-slate-300 hover:bg-white'
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
        <span>Filter</span>
        {activeCount > 0 && (
          <span className="font-mono-tabular text-[0.65rem] font-extrabold px-1.5 py-0.2 rounded bg-white border border-current/20">
            {activeCount}
          </span>
        )}
        <ChevronDown
          className={`w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Filter Dokumen NG"
          className="absolute right-0 top-full mt-1.5 w-64 sm:w-72 bg-white border border-slate-200/95 rounded-2xl shadow-xl z-[100] p-3.5 space-y-3 animate-modal-enter"
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-900">Filter Tampilan</span>
            {activeCount > 0 && (
              <button
                type="button"
                onClick={onReset}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>

          {/* Priority Dropdown */}
          <div className="space-y-1">
            <label
              htmlFor="filterPrioritySelect"
              className="block text-xs font-semibold text-slate-600"
            >
              Tingkat Prioritas
            </label>
            <select
              id="filterPrioritySelect"
              value={priorityFilter}
              onChange={(e) => onPriorityChange(e.target.value as 'all' | TicketPriority)}
              className="w-full px-3 py-2 text-xs sm:text-sm font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900 cursor-pointer"
            >
              <option value="all">Semua Prioritas</option>
              <option value="critical">Kritis / Stop Line</option>
              <option value="high">Prioritas Tinggi</option>
              <option value="normal">Normal</option>
            </select>
          </div>

          {/* Queue Status Dropdown */}
          {showQueueStatus && (
            <div className="space-y-1">
              <label
                htmlFor="filterQueueStatusSelect"
                className="block text-xs font-semibold text-slate-600"
              >
                Status Antrean
              </label>
              <select
                id="filterQueueStatusSelect"
                value={queueStatusFilter}
                onChange={(e) => onQueueStatusChange(e.target.value as QueueStatusFilter)}
                className="w-full px-3 py-2 text-xs sm:text-sm font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900 cursor-pointer"
              >
                <option value="all">Semua Status Antrean</option>
                <option value="need_info">Perlu Info (Revisi)</option>
                <option value="pending">Menunggu Validasi</option>
              </select>
            </div>
          )}

          {/* Date Range Dropdown */}
          <div className="space-y-1">
            <label
              htmlFor="filterDateSelect"
              className="block text-xs font-semibold text-slate-600"
            >
              Rentang Tanggal
            </label>
            <select
              id="filterDateSelect"
              value={dateRangeFilter}
              onChange={(e) => onDateRangeChange(e.target.value as DateRangeFilter)}
              className="w-full px-3 py-2 text-xs sm:text-sm font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900 cursor-pointer"
            >
              <option value="all">Semua Tanggal</option>
              <option value="today">Hari Ini</option>
              <option value="7d">7 Hari Terakhir</option>
              <option value="30d">30 Hari Terakhir</option>
            </select>
          </div>

          <div className="pt-2 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3.5 py-1.5 text-xs font-bold bg-slate-900 text-white rounded-lg cursor-pointer hover:bg-slate-800"
            >
              Terapkan
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
